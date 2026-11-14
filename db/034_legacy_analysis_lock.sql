-- Preserve the original runtime's SELECT FOR UPDATE domain checks in the
-- explicit legacy gate. Archived analyses remain impossible to update.
SET search_path=pg_catalog;
DROP POLICY v2_analysis_update ON adtis.analysis;
CREATE POLICY v2_analysis_update ON adtis.analysis FOR UPDATE TO app_api
USING (
 identity.can_analysis('evaluation.edit',id)
 OR identity.can_analysis('evaluation.triage',id)
 OR identity.can_analysis('evaluation.review',id)
 OR identity.can_analysis('evaluation.submit_review',id)
 OR (identity.legacy_mode() AND identity.actor()='lsnADMIN'
     AND identity.can_analysis('evaluation.read',id))
)
WITH CHECK (
 identity.can('evaluation.read',startup_id)
 AND EXISTS(SELECT 1 FROM adtis.startup s WHERE s.id=startup_id AND s.archived_at IS NULL)
);
INSERT INTO adtis.schema_migration(version) VALUES('034_legacy_analysis_lock');
