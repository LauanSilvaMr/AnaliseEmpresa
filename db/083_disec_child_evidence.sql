SET search_path=pg_catalog;

-- Read original answers only for a converted company and an authorized internal evaluation.
CREATE FUNCTION captacao.disec_child_evidence(target_analysis uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(source.data ORDER BY source.updated_at DESC, source.instance_id, source.person_id), '[]'::jsonb)
  FROM (
    SELECT d.updated_at, d.instance_id, d.person_id,
           jsonb_build_object(
             'instanceId', d.instance_id,
             'personId', d.person_id,
             'formVersion', d.form_version,
             'revision', d.revision,
             'updatedAt', d.updated_at,
             'questions', (
               SELECT jsonb_agg(
                 q.value || jsonb_build_object('values', answer.value->'valores')
                 ORDER BY (q.value->>'indice')::integer
               )
               FROM jsonb_array_elements(f.questions) AS q(value)
               JOIN LATERAL jsonb_array_elements(d.stages->(q.value->>'etapa')->'dados') AS answer(value)
                 ON answer.value->'indice' = q.value->'indice'
             )
           ) AS data
    FROM adtis.analysis a
    JOIN captacao.child_opportunity o ON o.company_id = a.startup_id
    JOIN captacao.child_diagnostic d USING (instance_id, person_id)
    JOIN captacao.child_form f USING (instance_id, form_version)
    WHERE a.id = target_analysis
      AND o.state = 'CONVERTED'
      AND d.stage = 5
      AND identity.context() = 'INTERNAL'
      AND identity.can('captacao.read')
      AND identity.can_analysis('evaluation.read', target_analysis)
    ORDER BY d.updated_at DESC, d.instance_id, d.person_id
    LIMIT 20
  ) source
$$;

REVOKE ALL ON FUNCTION captacao.disec_child_evidence(uuid) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION captacao.disec_child_evidence(uuid) TO app_api;
INSERT INTO adtis.schema_migration(version) VALUES('083_disec_child_evidence');
