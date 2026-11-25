SET search_path=pg_catalog;

-- The enterprise read contract exposes only the current stage, for the
-- company selected in the authenticated context.
CREATE FUNCTION workflow.enterprise_evaluation_stage(target uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE stage text;
BEGIN
  PERFORM identity.require_permission('enterprise.results.read',target);

  SELECT CASE
    WHEN a.id IS NULL THEN 'REGISTERED'
    WHEN a.state = 'REPROVADA_TRIAGEM' THEN 'TRIAGE_CLOSED'
    WHEN a.state = 'EM_TRIAGEM' THEN 'IN_TRIAGE'
    WHEN release.published THEN 'PUBLISHED'
    WHEN approval.approved THEN 'AWAITING_PUBLICATION'
    WHEN e.completed_at IS NOT NULL OR a.state = 'EM_REVISAO' THEN 'IN_REVIEW'
    ELSE 'IN_EVALUATION'
  END
  INTO stage
  FROM adtis.startup s
  LEFT JOIN LATERAL (
    SELECT current_analysis.id,current_analysis.state
    FROM adtis.analysis current_analysis
    WHERE current_analysis.startup_id=s.id AND current_analysis.superseded_by IS NULL
    ORDER BY (current_analysis.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')) DESC,
             current_analysis.updated_at DESC,current_analysis.id DESC
    LIMIT 1
  ) a ON true
  LEFT JOIN LATERAL (
    SELECT evaluation.id,evaluation.completed_at
    FROM adtis.disec_evaluation evaluation
    WHERE evaluation.analysis_id=a.id
    ORDER BY evaluation.created_at DESC,evaluation.id DESC
    LIMIT 1
  ) e ON true
  LEFT JOIN LATERAL (
    SELECT EXISTS(SELECT 1 FROM adtis.disec_approval ap WHERE ap.evaluation_id=e.id) approved
  ) approval ON true
  LEFT JOIN LATERAL (
    SELECT EXISTS(SELECT 1 FROM workflow.result_release r WHERE r.evaluation_id=e.id) published
  ) release ON true
  WHERE s.id=target AND s.archived_at IS NULL AND s.deleted_at IS NULL;

  RETURN stage;
END $$;

REVOKE ALL ON FUNCTION workflow.enterprise_evaluation_stage(uuid) FROM PUBLIC,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.enterprise_evaluation_stage(uuid) TO app_api;

INSERT INTO adtis.schema_migration(version) VALUES('059_enterprise_evaluation_stage');
