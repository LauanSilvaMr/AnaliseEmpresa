SET search_path=pg_catalog;

-- Protocolos por fase vinculados permanentemente ao perfil da empresa (startup_id).
-- Armazena protocolos gerados automaticamente ao concluir fases na Central de Análises ou
-- emitidos manualmente no perfil da empresa. Registros são imutáveis após emissão.
CREATE SEQUENCE adtis.startup_phase_protocol_seq;

CREATE TABLE adtis.startup_phase_protocol (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 analysis_reference uuid,
 phase text NOT NULL CHECK (phase IN ('CADASTRO','TRIAGEM','DADOS','N1','AGENDA','N2','REVISAO','VALIDACAO','CONFIRMACAO','PUBLICACAO','ACOMPANHAMENTO')),
 protocol text NOT NULL UNIQUE CHECK (protocol ~ '^ADTIS-(CAD|TRI|DAD|N1|AGD|N2|REV|VAL|CNF|PUB|ACO)-[0-9]{4}-[0-9]{6}$'),
 origin text NOT NULL DEFAULT 'AUTOMATIC' CHECK (origin IN ('AUTOMATIC','MANUAL')),
 summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 3 AND 2000),
 metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata)='object' AND octet_length(metadata::text)<=32768),
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX startup_phase_protocol_startup ON adtis.startup_phase_protocol(startup_id, created_at DESC, id);

ALTER TABLE adtis.startup_phase_protocol ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.startup_phase_protocol FORCE ROW LEVEL SECURITY;

CREATE POLICY owner_only ON adtis.startup_phase_protocol TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY phase_protocol_read ON adtis.startup_phase_protocol FOR SELECT TO app_api
 USING(identity.can_startup('startup.read', startup_id) OR identity.can_startup('evaluation.read', startup_id));
CREATE POLICY phase_protocol_insert ON adtis.startup_phase_protocol FOR INSERT TO app_api
 WITH CHECK(created_by=identity.actor() AND (
  identity.can_startup('evaluation.read', startup_id)
  OR identity.can_startup('evaluation.triage', startup_id)
  OR identity.can_startup('workflow.manage', startup_id)
  OR identity.can('superadmin.manage')
 ));

GRANT SELECT, INSERT ON adtis.startup_phase_protocol TO app_api;
GRANT USAGE, SELECT ON SEQUENCE adtis.startup_phase_protocol_seq TO app_api;

CREATE TRIGGER startup_phase_protocol_immutable BEFORE UPDATE ON adtis.startup_phase_protocol
 FOR EACH ROW EXECUTE FUNCTION adtis.prevent_audit_mutation();

INSERT INTO adtis.schema_migration(version) VALUES('113_startup_phase_protocols');
