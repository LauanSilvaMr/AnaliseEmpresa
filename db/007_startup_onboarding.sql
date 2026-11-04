SET search_path=adtis,pg_catalog;
ALTER TABLE startup_legal_identity ADD COLUMN profile jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(profile)='object');
INSERT INTO schema_migration(version) VALUES('007_startup_onboarding');
