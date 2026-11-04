SET search_path=adtis,pg_catalog;
-- Outbox entries are operational data and must also deny unauthorized row access.
ALTER TABLE outbox_event ADD COLUMN created_by text DEFAULT actor_id();
ALTER TABLE outbox_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_event FORCE ROW LEVEL SECURITY;
CREATE POLICY outbox_insert ON outbox_event FOR INSERT TO app_api WITH CHECK (
 created_by=actor_id() AND actor_role() IN ('ADMIN','ANALISTA')
);
-- Runtime roles do not own objects or inherit migration/operations privileges.
REVOKE ALL ON SCHEMA adtis FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator IN SCHEMA adtis REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
INSERT INTO schema_migration(version) VALUES ('004_database_isolation');
