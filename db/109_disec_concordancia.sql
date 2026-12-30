SET search_path=pg_catalog;
-- 2.6 · Concordância entre analistas (amostra trimestral, avaliação às cegas). Aditiva.
-- O Superadmin sorteia avaliações DISEC concluídas; cada uma recebe um segundo analista (nunca quem avaliou),
-- que dá as notas sem ver as do primeiro. As notas da segunda avaliação ficam só aqui: não alteram a
-- avaliação nem o resultado publicado. O relatório (shared/disec-concordancia.mjs) serve para âncoras e treino.

CREATE TABLE adtis.disec_agreement_review (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 evaluation_id uuid NOT NULL REFERENCES adtis.disec_evaluation(id) ON DELETE CASCADE,
 quarter text NOT NULL CHECK(quarter ~ '^[0-9]{4}-T[1-4]$'),
 reviewer text NOT NULL REFERENCES adtis.app_user(id),
 seed text NOT NULL CHECK(length(seed) BETWEEN 1 AND 80),
 scores jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(scores)='object'),
 submitted_at timestamptz,
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(evaluation_id, quarter)
);
CREATE INDEX disec_agreement_review_reviewer_idx ON adtis.disec_agreement_review(reviewer, submitted_at);

-- Quem avaliou nunca faz a própria segunda avaliação.
CREATE FUNCTION adtis.disec_agreement_not_self() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM adtis.disec_evaluation e WHERE e.id=NEW.evaluation_id AND e.evaluator=NEW.reviewer) THEN
  RAISE EXCEPTION 'AGREEMENT_SELF_REVIEW' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER disec_agreement_not_self BEFORE INSERT OR UPDATE OF reviewer ON adtis.disec_agreement_review
 FOR EACH ROW EXECUTE FUNCTION adtis.disec_agreement_not_self();
REVOKE ALL ON FUNCTION adtis.disec_agreement_not_self() FROM PUBLIC,app_api,app_auth,app_worker;

ALTER TABLE adtis.disec_agreement_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.disec_agreement_review FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.disec_agreement_review TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY disec_agreement_read ON adtis.disec_agreement_review FOR SELECT TO app_api
 USING(identity.can('superadmin.manage') OR reviewer=identity.actor());
CREATE POLICY disec_agreement_insert ON adtis.disec_agreement_review FOR INSERT TO app_api
 WITH CHECK(identity.can('superadmin.manage') AND created_by=identity.actor());
-- O segundo analista só grava as próprias notas enquanto não enviou.
CREATE POLICY disec_agreement_update ON adtis.disec_agreement_review FOR UPDATE TO app_api
 USING(reviewer=identity.actor() AND submitted_at IS NULL)
 WITH CHECK(reviewer=identity.actor());
GRANT SELECT,INSERT,UPDATE ON adtis.disec_agreement_review TO app_api;

-- Lista do segundo analista, às cegas: só nome da empresa e critérios do método (sem notas, evidências nem
-- avaliador). Não depende de o analista estar atribuído à empresa.
CREATE FUNCTION adtis.disec_agreement_mine()
RETURNS TABLE(id uuid, quarter text, scores jsonb, submitted_at timestamptz, startup_name text, method jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.id, r.quarter, r.scores, r.submitted_at, s.name,
  jsonb_build_object(
   'scaleMin', m.config->'scaleMin',
   'scaleMax', m.config->'scaleMax',
   'criteria', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',c->'id','code',c->'code','name',c->'name','question',c->'question','anchors',c->'anchors') ORDER BY ord),'[]'::jsonb)
                FROM jsonb_array_elements(m.config->'criteria') WITH ORDINALITY AS t(c,ord)))
 FROM adtis.disec_agreement_review r
 JOIN adtis.disec_evaluation e ON e.id=r.evaluation_id
 JOIN adtis.startup s ON s.id=e.startup_id
 JOIN adtis.disec_method m ON m.version=e.method_version
 WHERE r.reviewer=identity.actor() AND identity.is_active(identity.actor()) AND identity.can('evaluation.read')
 ORDER BY r.submitted_at NULLS FIRST, r.created_at
$$;
REVOKE ALL ON FUNCTION adtis.disec_agreement_mine() FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION adtis.disec_agreement_mine() TO app_api;

INSERT INTO adtis.schema_migration(version) VALUES('109_disec_concordancia');
