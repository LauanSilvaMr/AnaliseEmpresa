SET search_path=pg_catalog;

-- Only the signed integration facade calls this function. Browser input never
-- supplies the instance, subject or visitor proof used by that facade.
CREATE FUNCTION captacao.export_child_subject(
  target_instance text, attempt uuid, target_person uuid, proven_visitors uuid[], after_key text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
  IF target_person IS NULL OR attempt IS NULL OR target_instance IS NULL
    OR proven_visitors IS NULL OR cardinality(proven_visitors)>200
    OR after_key IS NULL OR length(after_key)>100
  THEN RAISE EXCEPTION 'INVALID_CHILD_EXPORT' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM captacao.child_instance WHERE id=target_instance) THEN
    RETURN jsonb_build_object('itens','[]'::jsonb,'proxima',NULL);
  END IF;
  INSERT INTO captacao.child_attempt(instance_id,request_id) VALUES(target_instance,attempt) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','replay'); END IF;
  IF EXISTS (SELECT 1 FROM captacao.child_deleted_person WHERE instance_id=target_instance AND person_id=target_person) THEN
    RETURN jsonb_build_object('error','deleted');
  END IF;
  WITH visitors AS MATERIALIZED (
    SELECT v.* FROM captacao.child_visitor v WHERE v.instance_id=target_instance
      AND (v.person_id=target_person OR (v.person_id IS NULL AND v.visitor_id=ANY(proven_visitors)))
  ), records AS (
    SELECT 'diagnostico' secao,'d' chave,to_jsonb(d)-'instance_id' dados
      FROM captacao.child_diagnostic d WHERE d.instance_id=target_instance AND d.person_id=target_person
    UNION ALL
    SELECT 'revisoes','r:'||lpad(r.revision::text,10,'0'),r.snapshot
      FROM captacao.child_diagnostic_revision r WHERE r.instance_id=target_instance AND r.person_id=target_person
    UNION ALL
    SELECT 'catalogos','c:'||f.form_version,jsonb_build_object('versao',f.form_version,'perguntas',f.questions)
      FROM captacao.child_form f WHERE f.instance_id=target_instance AND EXISTS (
        SELECT 1 FROM captacao.child_diagnostic d WHERE d.instance_id=target_instance AND d.person_id=target_person AND d.form_version=f.form_version)
    UNION ALL
    SELECT 'visitantes','v:'||v.visitor_id::text,to_jsonb(v)-'instance_id' FROM visitors v
    UNION ALL
    SELECT 'sessoes','s:'||s.session_id::text,to_jsonb(s)-'instance_id' FROM captacao.child_session s
      JOIN visitors v USING(instance_id,visitor_id)
    UNION ALL
    SELECT 'sinais','t:'||s.kind||':'||s.item_id::text,to_jsonb(s)-'instance_id' FROM captacao.child_signal s
      JOIN visitors v USING(instance_id,visitor_id)
  ), page AS MATERIALIZED (
    SELECT * FROM records WHERE chave COLLATE "C">after_key COLLATE "C" ORDER BY chave COLLATE "C" LIMIT 51
  ), items AS (
    SELECT * FROM page ORDER BY chave COLLATE "C" LIMIT 50
  )
  SELECT jsonb_build_object(
    'itens',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY chave COLLATE "C") FROM items i),'[]'::jsonb),
    'proxima',CASE WHEN (SELECT count(*) FROM page)>50 THEN (SELECT chave FROM items ORDER BY chave COLLATE "C" DESC LIMIT 1) END
  ) INTO result;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION captacao.export_child_subject(text,uuid,uuid,uuid[],text) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION captacao.export_child_subject(text,uuid,uuid,uuid[],text) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('079_child_subject_export');
