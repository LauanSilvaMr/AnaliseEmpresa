SET search_path=pg_catalog;

-- Protocolos de passagem de etapa do Dash Geral de Empresas. Cada decisão humana de mover a
-- empresa ("Ir para a triagem", "Enviar para acompanhamento") gera um número de protocolo único,
-- com a justificativa, quem decidiu, quando e um retrato dos dados que embasaram a decisão.
-- Só acrescenta: o protocolo emitido nunca é reescrito.
CREATE SEQUENCE adtis.startup_stage_protocol_seq;
CREATE TABLE adtis.startup_stage_entry (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 -- Exclusão definitiva da startup (purge) apaga também os seus protocolos.
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 -- Referência histórica da análise vigente no momento (sem chave estrangeira: a análise pode ser substituída).
 analysis_reference uuid,
 stage text NOT NULL CHECK(stage IN ('TRIAGEM','ACOMPANHAMENTO')),
 protocol text NOT NULL UNIQUE CHECK(protocol ~ '^ADTIS-(TRI|ACO)-[0-9]{4}-[0-9]{6}$'),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 20 AND 2000),
 snapshot jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(snapshot)='object'),
 created_by text NOT NULL REFERENCES adtis.app_user(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 -- Cada empresa entra uma única vez em cada etapa.
 UNIQUE(startup_id,stage)
);
CREATE INDEX startup_stage_entry_startup ON adtis.startup_stage_entry(startup_id,created_at);
ALTER TABLE adtis.startup_stage_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.startup_stage_entry FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.startup_stage_entry TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY stage_entry_read ON adtis.startup_stage_entry FOR SELECT TO app_api
 USING(identity.can_startup('startup.read',startup_id) OR identity.can_startup('evaluation.read',startup_id));
-- Entrar na triagem exige quem tria; enviar para acompanhamento exige quem gere o acompanhamento.
-- O autor é sempre a sessão atual.
CREATE POLICY stage_entry_insert ON adtis.startup_stage_entry FOR INSERT TO app_api
 WITH CHECK(created_by=identity.actor() AND (
  (stage='TRIAGEM' AND identity.can_startup('evaluation.triage',startup_id)) OR
  (stage='ACOMPANHAMENTO' AND identity.can_startup('workflow.manage',startup_id))));
GRANT SELECT,INSERT ON adtis.startup_stage_entry TO app_api;
GRANT USAGE,SELECT ON SEQUENCE adtis.startup_stage_protocol_seq TO app_api;
CREATE TRIGGER startup_stage_entry_immutable BEFORE UPDATE ON adtis.startup_stage_entry
 FOR EACH ROW EXECUTE FUNCTION adtis.prevent_audit_mutation();
INSERT INTO adtis.schema_migration(version) VALUES('091_startup_stage_protocol');
