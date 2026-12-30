SET search_path=pg_catalog;

-- Fluxo da Central de Análises em 8 etapas (Dados → N1 → Agenda → N2 · DISEC → Revisão → Validação →
-- Confirmação → Publicação). Guarda só o que nenhuma tabela existente cobre: a conferência dos dados,
-- a reunião agendada, os registros da reunião N2 (convidados, horários, coleta, notas dos participantes,
-- justificativa), os blocos da revisão e da validação, a decisão da confirmação, os analistas de cada
-- etapa e a data/hora de cada passagem.
-- A triagem, a avaliação DISEC (perguntas e nota oficial), as transições da análise, a aprovação e a
-- publicação continuam nas tabelas e regras existentes; este registro apenas acompanha o fluxo.
-- Só acrescenta: nada é apagado ou reescrito em outras tabelas.
CREATE TABLE adtis.analysis_flow (
 analysis_id uuid PRIMARY KEY REFERENCES adtis.analysis(id) ON DELETE CASCADE,
 startup_id uuid NOT NULL REFERENCES adtis.startup(id) ON DELETE CASCADE,
 stage smallint NOT NULL DEFAULT 1 CHECK(stage BETWEEN 1 AND 8),
 -- Analistas da etapa atual (ids de adtis.app_user); pelo menos um para avançar.
 analysts text[] NOT NULL DEFAULT '{}' CHECK(cardinality(analysts)<=20),
 data jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=262144),
 -- Data e hora em que cada etapa foi concluída: {"1":"2026-12-07T12:00:00Z",...}.
 stage_log jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(stage_log)='object'),
 revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_by text NOT NULL REFERENCES adtis.app_user(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analysis_flow_startup ON adtis.analysis_flow(startup_id);
ALTER TABLE adtis.analysis_flow ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.analysis_flow FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.analysis_flow TO app_migrator USING(true) WITH CHECK(true);
CREATE POLICY analysis_flow_read ON adtis.analysis_flow FOR SELECT TO app_api
 USING(identity.can_analysis('evaluation.read',analysis_id));
-- Escrever exige leitura da análise; a permissão específica de cada ação (triagem, DISEC, revisão,
-- aprovação, atribuição) é exigida pela rota antes da gravação. O autor é sempre a sessão atual.
CREATE POLICY analysis_flow_insert ON adtis.analysis_flow FOR INSERT TO app_api
 WITH CHECK(updated_by=identity.actor() AND identity.can_analysis('evaluation.read',analysis_id));
CREATE POLICY analysis_flow_update ON adtis.analysis_flow FOR UPDATE TO app_api
 USING(identity.can_analysis('evaluation.read',analysis_id))
 WITH CHECK(updated_by=identity.actor() AND identity.can_analysis('evaluation.read',analysis_id));
GRANT SELECT,INSERT,UPDATE ON adtis.analysis_flow TO app_api;

-- Pessoas internas que podem ser analistas de uma etapa (popover "Analistas"). Só nome e papel;
-- disponível apenas para quem lê avaliações em contexto interno.
CREATE FUNCTION adtis.analysis_flow_analysts() RETURNS TABLE(id text,name text,role text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF identity.context() IS DISTINCT FROM 'INTERNAL' THEN
  RAISE EXCEPTION 'Contexto interno exigido' USING ERRCODE='42501';
 END IF;
 PERFORM identity.require_any_permission('evaluation.read');
 RETURN QUERY
  SELECT u.id,u.name,u.role FROM adtis.app_user u
  LEFT JOIN identity.account_state s ON s.user_id=u.id
  WHERE u.role IN ('ADMIN','ANALISTA') AND coalesce(s.state,'ACTIVE')='ACTIVE'
  ORDER BY (u.role='ADMIN') DESC,u.name;
END $$;
REVOKE ALL ON FUNCTION adtis.analysis_flow_analysts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adtis.analysis_flow_analysts() TO app_api;

INSERT INTO adtis.schema_migration(version) VALUES('095_analysis_flow');
