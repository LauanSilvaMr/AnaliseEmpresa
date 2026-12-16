SET search_path=pg_catalog;

-- Data real de entrada em cada estado da análise. Alimenta o contador "dias nesta etapa" da
-- Central de Análises e o tempo médio por etapa do funil da Visão Geral. Cada mudança de estado
-- (pela API, por automação ou por reabertura) é registrada pelo próprio banco.
CREATE TABLE adtis.analysis_stage_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 -- Exclusão definitiva da startup (purge) apaga a análise e, junto, o seu histórico.
 analysis_id uuid NOT NULL REFERENCES adtis.analysis(id) ON DELETE CASCADE,
 state text NOT NULL,
 entered_at timestamptz NOT NULL,
 -- creation/transition: registrado no momento; audit: reconstruído da trilha de auditoria;
 -- last_update: mudança sem trilha, datada pela última atualização da análise.
 source text NOT NULL CHECK(source IN ('creation','transition','audit','last_update'))
);
CREATE INDEX analysis_stage_history_analysis ON adtis.analysis_stage_history(analysis_id,entered_at,id);
ALTER TABLE adtis.analysis_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE adtis.analysis_stage_history FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON adtis.analysis_stage_history TO app_migrator USING(true) WITH CHECK(true);
-- Visível exatamente para quem pode ler a análise (a política da análise vale dentro do EXISTS).
CREATE POLICY stage_history_read ON adtis.analysis_stage_history FOR SELECT TO app_api
 USING(EXISTS(SELECT 1 FROM adtis.analysis a WHERE a.id=analysis_id));
GRANT SELECT ON adtis.analysis_stage_history TO app_api;
-- Só acrescenta: nenhuma linha é reescrita (a API só tem leitura).
CREATE TRIGGER analysis_stage_history_immutable BEFORE UPDATE ON adtis.analysis_stage_history
 FOR EACH ROW EXECUTE FUNCTION adtis.prevent_audit_mutation();

CREATE FUNCTION adtis.record_analysis_stage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO adtis.analysis_stage_history(analysis_id,state,entered_at,source)
  VALUES(NEW.id,NEW.state,coalesce(NEW.created_at,now()),'creation');
 ELSIF NEW.state IS DISTINCT FROM OLD.state THEN
  INSERT INTO adtis.analysis_stage_history(analysis_id,state,entered_at,source)
  VALUES(NEW.id,NEW.state,now(),'transition');
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION adtis.record_analysis_stage() FROM PUBLIC,app_api,app_auth,app_worker;
CREATE TRIGGER analysis_stage_history_record AFTER INSERT OR UPDATE ON adtis.analysis
 FOR EACH ROW EXECUTE FUNCTION adtis.record_analysis_stage();

-- Histórico das análises existentes: estado inicial na criação, transições auditadas e, se o
-- estado atual não aparece na trilha, a última atualização como data de entrada.
INSERT INTO adtis.analysis_stage_history(analysis_id,state,entered_at,source)
SELECT a.id,
 coalesce((SELECT e.before_data->>'state' FROM adtis.audit_event e
  WHERE e.action='ANALYSIS_TRANSITIONED' AND e.target=a.id::text AND e.before_data ? 'state'
  ORDER BY e.created_at,e.id LIMIT 1),a.state),
 a.created_at,'creation'
FROM adtis.analysis a;
INSERT INTO adtis.analysis_stage_history(analysis_id,state,entered_at,source)
SELECT a.id,e.after_data->>'state',e.created_at,'audit'
FROM adtis.analysis a JOIN adtis.audit_event e ON e.target=a.id::text
WHERE e.action='ANALYSIS_TRANSITIONED' AND e.after_data ? 'state'
ORDER BY e.created_at,e.id;
INSERT INTO adtis.analysis_stage_history(analysis_id,state,entered_at,source)
SELECT a.id,a.state,greatest(a.updated_at,last.entered_at),'last_update'
FROM adtis.analysis a
JOIN LATERAL (SELECT h.state,h.entered_at FROM adtis.analysis_stage_history h
 WHERE h.analysis_id=a.id ORDER BY h.entered_at DESC,h.id DESC LIMIT 1) last ON true
WHERE last.state IS DISTINCT FROM a.state;
INSERT INTO adtis.schema_migration(version) VALUES('089_analysis_stage_history');
