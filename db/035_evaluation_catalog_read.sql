-- An evaluation reader needs its pinned criteria, without catalogue management
-- or access to versions unrelated to an authorized evaluation.
SET search_path=pg_catalog;
DROP POLICY v2_criteria_read ON adtis.criteria_catalog;
CREATE POLICY v2_criteria_read ON adtis.criteria_catalog FOR SELECT TO app_api
USING (
 identity.can('criteria.read')
 OR EXISTS(SELECT 1 FROM adtis.analysis a
           WHERE a.criteria_version=criteria_catalog.version
           AND identity.can_analysis('evaluation.read',a.id))
);
INSERT INTO adtis.schema_migration(version) VALUES('035_evaluation_catalog_read');
