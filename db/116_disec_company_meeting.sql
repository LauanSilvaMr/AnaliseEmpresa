SET search_path=pg_catalog;
-- Só a análise vigente da empresa da sessão, sem notas, pareceres ou dados da equipe.
CREATE FUNCTION adtis.disec_company_meeting(sid uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT f.analysis_id FROM adtis.analysis_flow f
 JOIN adtis.analysis a ON a.id=f.analysis_id AND a.startup_id=f.startup_id
 JOIN adtis.startup s ON s.id=f.startup_id
 WHERE f.startup_id=sid AND adtis.disec_company_actor(sid)
 AND a.superseded_by IS NULL AND s.archived_at IS NULL AND s.deleted_at IS NULL
 AND f.stage IN (3,4) AND f.data->>'workflow'='2026.12.4'
 ORDER BY a.created_at DESC,a.id DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION adtis.disec_company_meeting(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adtis.disec_company_meeting(uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('116_disec_company_meeting');
