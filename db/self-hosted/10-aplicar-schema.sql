\set ON_ERROR_STOP on
\if :{?adtis_install_through}
\else
\set adtis_install_through 39
\endif
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('adtis:migrate'));
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='adtis' AND pg_get_userbyid(nspowner)<>'app_migrator') THEN RAISE EXCEPTION 'Schema belongs to another role'; END IF;
END $$;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SET LOCAL ROLE app_migrator;
SELECT 1 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT to_regclass('adtis.schema_migration') IS NOT NULL AS migration_applied \gset
\if :migration_applied
\else
\ir ../001_core.sql
\endif
\endif
SELECT 2 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='002_comment_policy') AS migration_applied \gset
\if :migration_applied
\else
\ir ../002_comment_policy.sql
\endif
\endif
SELECT 3 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='003_admin_archive') AS migration_applied \gset
\if :migration_applied
\else
\ir ../003_admin_archive.sql
\endif
\endif
SELECT 4 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='004_database_isolation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../004_database_isolation.sql
\endif
\endif
SELECT 5 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='005_legal_identity') AS migration_applied \gset
\if :migration_applied
\else
\ir ../005_legal_identity.sql
\endif
\endif
SELECT 6 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='006_criteria_catalog') AS migration_applied \gset
\if :migration_applied
\else
\ir ../006_criteria_catalog.sql
\endif
\endif
SELECT 7 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='007_startup_onboarding') AS migration_applied \gset
\if :migration_applied
\else
\ir ../007_startup_onboarding.sql
\endif
\endif
SELECT 8 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='008_triage_automation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../008_triage_automation.sql
\endif
\endif
SELECT 9 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='009_disec_evaluation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../009_disec_evaluation.sql
\endif
\endif
SELECT 10 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='010_startup_retention') AS migration_applied \gset
\if :migration_applied
\else
\ir ../010_startup_retention.sql
\endif
\endif
SELECT 11 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='011_retention_purge') AS migration_applied \gset
\if :migration_applied
\else
\ir ../011_retention_purge.sql
\endif
\endif
SELECT 12 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='012_disec_approval') AS migration_applied \gset
\if :migration_applied
\else
\ir ../012_disec_approval.sql
\endif
\endif
SELECT 13 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='013_admin_auth') AS migration_applied \gset
\if :migration_applied
\else
\ir ../013_admin_auth.sql
\endif
\endif
SELECT 14 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='014_identity') AS migration_applied \gset
\if :migration_applied
\else
\ir ../014_identity.sql
\endif
\endif
SELECT 15 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='015_unified_auth') AS migration_applied \gset
\if :migration_applied
\else
\ir ../015_unified_auth.sql
\endif
\endif
SELECT 16 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='016_capture_workflow') AS migration_applied \gset
\if :migration_applied
\else
\ir ../016_capture_workflow.sql
\endif
\endif
SELECT 17 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='017_retention_links') AS migration_applied \gset
\if :migration_applied
\else
\ir ../017_retention_links.sql
\endif
\endif
SELECT 18 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='018_security_reconciliation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../018_security_reconciliation.sql
\endif
\endif
SELECT 19 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='019_operations') AS migration_applied \gset
\if :migration_applied
\else
\ir ../019_operations.sql
\endif
\endif
SELECT 20 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='020_capture_completion') AS migration_applied \gset
\if :migration_applied
\else
\ir ../020_capture_completion.sql
\endif
\endif
SELECT 21 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='021_delegated_administration') AS migration_applied \gset
\if :migration_applied
\else
\ir ../021_delegated_administration.sql
\endif
\endif
SELECT 22 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='022_admission_journey') AS migration_applied \gset
\if :migration_applied
\else
\ir ../022_admission_journey.sql
\endif
\endif
SELECT 23 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='023_continuous_development') AS migration_applied \gset
\if :migration_applied
\else
\ir ../023_continuous_development.sql
\endif
\endif
SELECT 24 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='024_portfolio_responsibility') AS migration_applied \gset
\if :migration_applied
\else
\ir ../024_portfolio_responsibility.sql
\endif
\endif
SELECT 25 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='025_enterprise_fields') AS migration_applied \gset
\if :migration_applied
\else
\ir ../025_enterprise_fields.sql
\endif
\endif
SELECT 26 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='026_deadline_automation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../026_deadline_automation.sql
\endif
\endif
SELECT 27 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='027_workflow_completion') AS migration_applied \gset
\if :migration_applied
\else
\ir ../027_workflow_completion.sql
\endif
\endif

SELECT 28 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='028_identity_hardening') AS migration_applied \gset
\if :migration_applied
\else
\ir ../028_identity_hardening.sql
\endif
\endif

SELECT 29 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='029_account_lifecycle') AS migration_applied \gset
\if :migration_applied
\else
\ir ../029_account_lifecycle.sql
\endif
\endif

SELECT 30 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='030_email_verification') AS migration_applied \gset
\if :migration_applied
\else
\ir ../030_email_verification.sql
\endif
\endif
SELECT 31 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='031_activation_phrase') AS migration_applied \gset
\if :migration_applied
\else
\ir ../031_activation_phrase.sql
\endif
\endif

SELECT 32 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='032_invitation_administration') AS migration_applied \gset
\if :migration_applied
\else
\ir ../032_invitation_administration.sql
\endif
\endif

SELECT 33 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='033_security_history') AS migration_applied \gset
\if :migration_applied
\else
\ir ../033_security_history.sql
\endif
\endif
SELECT 34 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='034_legacy_analysis_lock') AS migration_applied \gset
\if :migration_applied
\else
\ir ../034_legacy_analysis_lock.sql
\endif
\endif
SELECT 35 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='035_evaluation_catalog_read') AS migration_applied \gset
\if :migration_applied
\else
\ir ../035_evaluation_catalog_read.sql
\endif
\endif
SELECT 36 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='036_activation_status_metadata') AS migration_applied \gset
\if :migration_applied
\else
\ir ../036_activation_status_metadata.sql
\endif
\endif
SELECT 37 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='037_optional_company_description') AS migration_applied \gset
\if :migration_applied
\else
\ir ../037_optional_company_description.sql
\endif
\endif
SELECT 38 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='038_administrative_ranking_source') AS migration_applied \gset
\if :migration_applied
\else
\ir ../038_administrative_ranking_source.sql
\endif
\endif
SELECT 39 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='039_registration_supervision') AS migration_applied \gset
\if :migration_applied
\else
\ir ../039_registration_supervision.sql
\endif
\endif
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA adtis TO app_api;
GRANT SELECT ON adtis.app_user,adtis.schema_migration TO app_api;
GRANT SELECT,INSERT ON adtis.startup TO app_api;
GRANT SELECT,INSERT,UPDATE ON adtis.analysis,adtis.score,adtis.red_flag TO app_api;
GRANT SELECT,INSERT ON adtis.analysis_comment,adtis.audit_event TO app_api;
GRANT INSERT ON adtis.outbox_event TO app_api;
GRANT SELECT,INSERT ON adtis.idempotency_record TO app_api;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA adtis TO app_api;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA adtis TO app_api;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis FROM PUBLIC;
REVOKE ALL ON FUNCTION adtis.auth_credential(text),adtis.auth_create_session(text,text,text),adtis.auth_session(text),adtis.auth_revoke_session(text),adtis.cleanup_admin_sessions() FROM PUBLIC,app_api;
SELECT :adtis_install_through >= 17 AS apply_runtime \gset
\if :apply_runtime
\ir ../runtime-grants.sql
\endif
COMMIT;
