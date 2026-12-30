SET search_path=pg_catalog;
-- Melhorias operacionais pós-104 (itens 2.2, 4.1, 4.2, 4.3, 5.1 e 5.2).
-- Migração aditiva: não altera credenciais existentes nem ativa MFA para lsnADMIN ou equipe ANALISTA.

-- =============================================================================
-- 2.2 · MFA seletivo também para ADMIN_DELEGADO com permissão crítica
-- =============================================================================
CREATE OR REPLACE FUNCTION identity.require_privileged_mfa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.user_id<>'lsnADMIN' AND NEW.revoked_at IS NULL
  AND (
   NEW.role='SUPERADMIN'
   OR 'superadmin.manage'=ANY(NEW.actions)
   OR (
    NEW.role='ADMIN_DELEGADO'
    AND EXISTS(
     SELECT 1 FROM identity.permission p
     WHERE p.action=ANY(NEW.actions) AND p.critical
    )
   )
  ) THEN
  INSERT INTO identity.auth_requirement(user_id,mfa_required) VALUES(NEW.user_id,true)
  ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;
 END IF;
 RETURN NEW;
END $$;

INSERT INTO identity.auth_requirement(user_id,mfa_required)
SELECT DISTINCT a.user_id,true
FROM identity.assignment a
WHERE a.user_id<>'lsnADMIN' AND a.revoked_at IS NULL AND a.expires_at>now()
 AND a.role='ADMIN_DELEGADO'
 AND EXISTS(SELECT 1 FROM identity.permission p WHERE p.action=ANY(a.actions) AND p.critical)
ON CONFLICT(user_id) DO UPDATE SET mfa_required=true;

-- =============================================================================
-- 4.1 · Evidências públicas (ANVISA e PNCP): tabela com RLS e apoio ao agendador
-- =============================================================================
CREATE TABLE adtis.public_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 source text NOT NULL CHECK(source IN ('ANVISA','PNCP')),
 source_name text NOT NULL,
 evidence_key text NOT NULL CHECK(evidence_key ~ '^[a-f0-9]{64}$'),
 identifier text NOT NULL,
 title text NOT NULL,
 summary text NOT NULL DEFAULT '',
 criteria text[] NOT NULL DEFAULT '{}' CHECK(cardinality(criteria)<=20),
 data_date text,
 consulted_at timestamptz NOT NULL DEFAULT now(),
 source_url text NOT NULL,
 rule_name text NOT NULL,
 rule_version text NOT NULL,
 state text NOT NULL DEFAULT 'SUGERIDA' CHECK(state IN ('SUGERIDA','CONFIRMADA','DESCARTADA')),
 decided_by text REFERENCES adtis.app_user(id),
 decided_at timestamptz,
 decision_note text CHECK(decision_note IS NULL OR length(decision_note)<=500),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(startup_id, source, evidence_key)
);
CREATE INDEX public_evidence_startup_idx ON adtis.public_evidence(startup_id, state, created_at DESC);
ALTER TABLE adtis.public_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.public_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.public_evidence TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY public_evidence_read ON adtis.public_evidence FOR SELECT TO app_api
 USING(identity.can_startup('evaluation.read', startup_id));
CREATE POLICY public_evidence_insert ON adtis.public_evidence FOR INSERT TO app_api
 WITH CHECK(identity.can_startup('evaluation.triage', startup_id));
CREATE POLICY public_evidence_update ON adtis.public_evidence FOR UPDATE TO app_api
 USING(identity.can_startup('evaluation.triage', startup_id))
 WITH CHECK(identity.can_startup('evaluation.triage', startup_id));
GRANT SELECT,INSERT,UPDATE ON adtis.public_evidence TO app_api;

-- Candidatas em análise ativa para varredura em segundo plano (somente CNPJ válido e empresa ativa na Central).
CREATE FUNCTION adtis.scheduler_public_evidence_candidates()
RETURNS TABLE(startup_id uuid, document_value text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT DISTINCT s.id AS startup_id, li.document_value
 FROM adtis.startup s
 JOIN adtis.startup_legal_identity li ON li.startup_id=s.id
 JOIN adtis.analysis a ON a.startup_id=s.id AND a.superseded_by IS NULL
 WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
  AND li.document_type='CNPJ'
  AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
  AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=s.id AND t.stage='TRIAGEM')
$$;

-- Grava sugestões novas preservando decisões (CONFIRMADA/DESCARTADA) já tomadas pelo analista.
CREATE FUNCTION adtis.scheduler_sync_public_evidence(target_startup_id uuid, items jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb; inserted integer := 0;
BEGIN
 IF items IS NULL OR jsonb_typeof(items)<>'array' THEN RETURN 0; END IF;
 IF NOT EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=target_startup_id AND s.archived_at IS NULL AND s.deleted_at IS NULL) THEN
  RETURN 0;
 END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(items) LOOP
  INSERT INTO adtis.public_evidence(
   startup_id, source, source_name, evidence_key, identifier, title, summary,
   criteria, data_date, consulted_at, source_url, rule_name, rule_version, state
  ) VALUES (
   target_startup_id,
   item->>'fonte',
   coalesce(item->>'fonteNome', item->>'fonte'),
   item->>'chave',
   coalesce(item->>'identificador', ''),
   coalesce(NULLIF(item->>'titulo', ''), NULLIF(item->>'identificador', ''), item->>'fonte'),
   coalesce(item->>'resumo', ''),
   ARRAY(SELECT jsonb_array_elements_text(coalesce(item->'criterios', '[]'::jsonb))),
   NULLIF(item->>'dataDoDado', ''),
   coalesce((item->>'consultadoEm')::timestamptz, now()),
   coalesce(item->>'url', ''),
   coalesce(item->>'regra', ''),
   coalesce(item->>'versao', ''),
   'SUGERIDA'
  )
  ON CONFLICT(startup_id, source, evidence_key) DO NOTHING;
  IF FOUND THEN inserted := inserted + 1; END IF;
 END LOOP;
 RETURN inserted;
END $$;

-- =============================================================================
-- 4.2 · Prazos editáveis pelo Superadmin e leitura agregada segura pelo agendador
-- =============================================================================
CREATE TABLE adtis.stage_sla_config (
 id smallint PRIMARY KEY DEFAULT 1 CHECK(id=1),
 versao integer NOT NULL DEFAULT 1 CHECK(versao>=1),
 dias jsonb NOT NULL CHECK(jsonb_typeof(dias)='object'),
 updated_by text REFERENCES adtis.app_user(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO adtis.stage_sla_config(id, versao, dias)
VALUES(1, 1, '{"DADOS":5,"N1":10,"N2":15,"PUBLICACAO":5}'::jsonb);
ALTER TABLE adtis.stage_sla_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.stage_sla_config FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.stage_sla_config TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY stage_sla_config_read ON adtis.stage_sla_config FOR SELECT TO app_api
 USING(identity.can('evaluation.read') OR identity.can('superadmin.manage'));
CREATE POLICY stage_sla_config_write ON adtis.stage_sla_config FOR UPDATE TO app_api
 USING(identity.can('superadmin.manage'))
 WITH CHECK(updated_by=identity.actor() AND identity.can('superadmin.manage'));
GRANT SELECT,UPDATE ON adtis.stage_sla_config TO app_api;

-- Instantâneo sem dados pessoais para o job hourly_sla_scan (que roda sem sessão interativa sob app_api).
CREATE FUNCTION adtis.scheduler_sla_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object(
  'openCount', (
   SELECT count(*)::integer
   FROM adtis.analysis a
   JOIN adtis.startup s ON s.id=a.startup_id
   WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
    AND a.superseded_by IS NULL
    AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
    AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM')
  ),
  'overSlaCount', (
   SELECT count(*)::integer
   FROM adtis.analysis a
   JOIN adtis.startup s ON s.id=a.startup_id
   WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
    AND a.superseded_by IS NULL
    AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
    AND a.updated_at < now() - interval '7 days'
    AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM')
  ),
  'config', (SELECT jsonb_build_object('versao', versao, 'dias', dias) FROM adtis.stage_sla_config WHERE id=1),
  'rows', coalesce((
   SELECT jsonb_agg(jsonb_build_object('stage', f.stage, 'stage_log', f.stage_log, 'created_at', f.created_at))
   FROM adtis.analysis_flow f
   JOIN adtis.analysis a ON a.id=f.analysis_id
   JOIN adtis.startup s ON s.id=a.startup_id
   WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
    AND a.superseded_by IS NULL
    AND a.state IN ('EM_TRIAGEM','EM_AUDITORIA','EM_REVISAO')
    AND EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM')
  ), '[]'::jsonb)
 )
$$;

-- =============================================================================
-- 5.1 · Rascunho e aprovação da devolutiva + tipo no catálogo institucional
-- =============================================================================
INSERT INTO identity.communication_catalog(kind,category,title,version,critical,has_secret)
VALUES('DEVOLUTIVA_RESULTADO','DISEC','Devolutiva de resultado DISEC',1,false,false)
ON CONFLICT(kind) DO NOTHING;

CREATE TABLE adtis.devolutiva_draft (
 analysis_id uuid PRIMARY KEY REFERENCES adtis.analysis(id) ON DELETE CASCADE,
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 version integer NOT NULL DEFAULT 1 CHECK(version>=1),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 3 AND 200),
 sections jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(sections)='array'),
 body_text text NOT NULL CHECK(length(body_text)<=30000),
 state text NOT NULL DEFAULT 'RASCUNHO' CHECK(state IN ('RASCUNHO','APROVADA','ENVIADA')),
 prepared_by text NOT NULL REFERENCES adtis.app_user(id),
 approved_by text REFERENCES adtis.app_user(id),
 approved_at timestamptz,
 queued_communication_id uuid,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>=1),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE adtis.devolutiva_draft ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.devolutiva_draft FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.devolutiva_draft TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY devolutiva_read ON adtis.devolutiva_draft FOR SELECT TO app_api
 USING(identity.can_analysis('evaluation.read', analysis_id));
CREATE POLICY devolutiva_insert ON adtis.devolutiva_draft FOR INSERT TO app_api
 WITH CHECK(
  prepared_by=identity.actor()
  AND (identity.can_analysis('evaluation.disec.edit', analysis_id) OR identity.can_analysis('evaluation.approve', analysis_id))
 );
CREATE POLICY devolutiva_update ON adtis.devolutiva_draft FOR UPDATE TO app_api
 USING(identity.can_analysis('evaluation.disec.edit', analysis_id) OR identity.can_analysis('evaluation.approve', analysis_id))
 WITH CHECK(identity.can_analysis('evaluation.disec.edit', analysis_id) OR identity.can_analysis('evaluation.approve', analysis_id));
GRANT SELECT,INSERT,UPDATE ON adtis.devolutiva_draft TO app_api;

ALTER FUNCTION identity.communication_valid(uuid) RENAME TO communication_valid_101;
CREATE FUNCTION identity.communication_valid(cid uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.communication;
BEGIN
 SELECT * INTO m FROM identity.communication WHERE id=cid;
 IF NOT FOUND OR m.kind<>'DEVOLUTIVA_RESULTADO' THEN
  RETURN identity.communication_valid_101(cid);
 END IF;
 IF m.expires_at<=now() OR m.user_id IS NULL OR NOT identity.is_active(m.user_id) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM identity.communication previous WHERE previous.recipient=m.recipient AND previous.event_at IS NOT NULL AND previous.state IN ('BOUNCED','COMPLAINED','SUPPRESSED')) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM identity.principal WHERE user_id=m.user_id AND login=m.recipient) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM adtis.devolutiva_draft d WHERE d.analysis_id=m.reference_id AND d.state IN ('APROVADA','ENVIADA')) THEN RETURN false; END IF;
 RETURN coalesce((SELECT email FROM identity.communication_preference WHERE user_id=m.user_id AND category='DISEC'), true);
END $$;

CREATE FUNCTION identity.approve_devolutiva(target_analysis_id uuid, request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d adtis.devolutiva_draft; uid text; queued uuid := NULL; r record;
BEGIN
 uid := identity.actor();
 IF uid IS NULL THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='28000'; END IF;
 IF NOT (identity.can_analysis('evaluation.approve', target_analysis_id) OR identity.can('superadmin.manage')) THEN
  RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
 END IF;
 SELECT * INTO d FROM adtis.devolutiva_draft WHERE analysis_id=target_analysis_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0002'; END IF;
 FOR r IN
  SELECT DISTINCT p.user_id, p.login
  FROM identity.membership m
  JOIN identity.principal p ON p.user_id=m.user_id
  WHERE m.startup_id=d.startup_id AND m.active AND identity.is_active(p.user_id)
  ORDER BY p.user_id LIMIT 20
 LOOP
  queued := coalesce(
   queued,
   identity.enqueue_communication(
    'DEVOLUTIVA_RESULTADO',
    r.user_id,
    r.login,
    target_analysis_id,
    '{}'::jsonb,
    NULL,
    encode(sha256(convert_to('devolutiva:'||target_analysis_id::text||':'||r.user_id||':'||d.version::text||':'||d.revision::text,'UTF8')),'hex'),
    now()+interval '14 days'
   )
  );
 END LOOP;
 UPDATE adtis.devolutiva_draft
 SET state='APROVADA', approved_by=uid, approved_at=now(),
     queued_communication_id=coalesce(queued, queued_communication_id),
     revision=revision+1, updated_at=now()
 WHERE analysis_id=target_analysis_id
 RETURNING * INTO d;
 PERFORM identity.security_event('DEVOLUTIVA_APPROVED', target_analysis_id::text, request);
 RETURN to_jsonb(d);
END $$;

-- =============================================================================
-- 5.2 · Motivo estruturado no arquivamento de empresas
-- =============================================================================
ALTER TABLE adtis.startup
 ADD COLUMN IF NOT EXISTS exit_reason_code text CHECK(exit_reason_code IS NULL OR exit_reason_code IN ('DESISTIU','NAO_ELEGIVEL','SEM_RETORNO','OUTRO_PROGRAMA')),
 ADD COLUMN IF NOT EXISTS exit_reason_note text CHECK(exit_reason_note IS NULL OR length(exit_reason_note)<=280),
 ADD COLUMN IF NOT EXISTS exit_reason_version smallint CHECK(exit_reason_version IS NULL OR exit_reason_version>=1);
GRANT UPDATE(exit_reason_code, exit_reason_note, exit_reason_version) ON adtis.startup TO app_api;

-- =============================================================================
-- 4.3 · Metas configuráveis de previsão (padrão vazio; nunca inventa metas)
-- =============================================================================
CREATE TABLE adtis.meta4_targets (
 id smallint PRIMARY KEY DEFAULT 1 CHECK(id=1),
 targets jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(targets)='object'),
 updated_by text REFERENCES adtis.app_user(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO adtis.meta4_targets(id, targets) VALUES(1, '{}'::jsonb);
ALTER TABLE adtis.meta4_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.meta4_targets FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.meta4_targets TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY meta4_targets_read ON adtis.meta4_targets FOR SELECT TO app_api
 USING(identity.can('reports.read') OR identity.can('superadmin.manage'));
CREATE POLICY meta4_targets_write ON adtis.meta4_targets FOR UPDATE TO app_api
 USING(identity.can('superadmin.manage'))
 WITH CHECK(updated_by=identity.actor() AND identity.can('superadmin.manage'));
GRANT SELECT,UPDATE ON adtis.meta4_targets TO app_api;

REVOKE ALL ON FUNCTION adtis.scheduler_public_evidence_candidates(),adtis.scheduler_sync_public_evidence(uuid,jsonb),adtis.scheduler_sla_snapshot() FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION adtis.scheduler_public_evidence_candidates(),adtis.scheduler_sync_public_evidence(uuid,jsonb),adtis.scheduler_sla_snapshot() TO app_api;
REVOKE ALL ON FUNCTION identity.communication_valid_101(uuid),identity.communication_valid(uuid),identity.approve_devolutiva(uuid,uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION identity.approve_devolutiva(uuid,uuid) TO app_api;

INSERT INTO adtis.schema_migration(version) VALUES('105_melhorias_operacionais');
