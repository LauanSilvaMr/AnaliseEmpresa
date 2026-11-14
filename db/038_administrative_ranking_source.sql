SET search_path=pg_catalog;
CREATE OR REPLACE FUNCTION identity.ranking_source(action_name text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM pg_advisory_xact_lock_shared(hashtext('adtis:authorization'));
 IF action_name NOT IN ('ranking.read','reports.read') OR action_name IS NULL THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM identity.require_any_permission(action_name);
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
  SELECT e.id evaluation_id,s.id startup_id,s.name,s.sector,s.city,e.method_version,e.evaluator,coalesce(e.created_at,s.created_at) created_at,e.completed_at,a.approved_at,
  jsonb_build_object('complete',e.result->'complete','final',e.result->'final','notes',e.result->'notes','route',e.result->'route','status',e.result->'status') result,
  (SELECT max(published_at) FROM workflow.result_release r WHERE r.evaluation_id=e.id) published_at,
  EXISTS(SELECT 1 FROM workflow.evaluation_revision r WHERE (r.replacement_id=e.id AND r.state='AUTHORIZED') OR (r.original_id=e.id AND r.state='REQUESTED')) in_review,
  EXISTS(SELECT 1 FROM workflow.document_request d WHERE d.startup_id=s.id AND d.state NOT IN ('APPROVED','UNLINKED')) has_pending
  FROM adtis.startup s LEFT JOIN adtis.disec_evaluation e ON e.startup_id=s.id LEFT JOIN adtis.disec_approval a ON a.evaluation_id=e.id
  WHERE s.archived_at IS NULL AND identity.can_startup(action_name,s.id) ORDER BY coalesce(e.created_at,s.created_at) DESC,e.id DESC
 )x),'[]'::jsonb);
END $$;
INSERT INTO adtis.schema_migration(version) VALUES('038_administrative_ranking_source');
