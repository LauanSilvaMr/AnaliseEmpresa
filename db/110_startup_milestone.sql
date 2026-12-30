SET search_path=pg_catalog;
-- 2.7 · Marcos depois da avaliação DISEC (piloto, registro, contrato, investimento, admissão), lançados pela
-- equipe com data e fonte. Os marcos do radar não são copiados: o relatório lê as evidências públicas
-- CONFIRMADAS (adtis.public_evidence). Só dados da empresa; a fonte é um link ou documento, sem dados pessoais.
-- Aditiva.

CREATE TABLE adtis.startup_milestone (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('PILOTO','REGISTRO','CONTRATO','INVESTIMENTO','ADMISSAO')),
 occurred_on date NOT NULL CHECK(occurred_on <= current_date + 1),
 source text NOT NULL CHECK(length(btrim(source)) BETWEEN 3 AND 500),
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX startup_milestone_startup_idx ON adtis.startup_milestone(startup_id, occurred_on);
ALTER TABLE adtis.startup_milestone ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.startup_milestone FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.startup_milestone TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY startup_milestone_read ON adtis.startup_milestone FOR SELECT TO app_api
 USING(identity.can_startup('evaluation.read', startup_id) OR identity.can('reports.read'));
CREATE POLICY startup_milestone_insert ON adtis.startup_milestone FOR INSERT TO app_api
 WITH CHECK(created_by=identity.actor() AND identity.can_startup('evaluation.triage', startup_id));
GRANT SELECT,INSERT ON adtis.startup_milestone TO app_api;

INSERT INTO adtis.schema_migration(version) VALUES('110_startup_milestone');
