SET search_path=pg_catalog;
INSERT INTO identity.permission(action,context,global_only,critical,delegable)
VALUES('analytics.access','INTERNAL',true,false,true);
-- Root authority can delegate dashboard access without delegating superadmin management.
UPDATE identity.assignment SET actions=array_append(actions,'analytics.access')
WHERE role='SUPERADMIN' AND parent_id IS NULL AND revoked_at IS NULL
 AND NOT 'analytics.access'=ANY(actions);
INSERT INTO adtis.schema_migration(version) VALUES('090_operational_access_profiles');
