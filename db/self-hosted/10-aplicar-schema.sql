\set ON_ERROR_STOP on
\ir alvo-migracoes.sql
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
SELECT 40 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='040_company_relationships') AS migration_applied \gset
\if :migration_applied
\else
\ir ../040_company_relationships.sql
\endif
\endif
SELECT 41 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='041_verified_self_registration') AS migration_applied \gset
\if :migration_applied
\else
\ir ../041_verified_self_registration.sql
\endif
\endif
SELECT 42 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='042_document_validity') AS migration_applied \gset
\if :migration_applied
\else
\ir ../042_document_validity.sql
\endif
\endif
SELECT 43 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='043_document_validity_alerts') AS migration_applied \gset
\if :migration_applied
\else
\ir ../043_document_validity_alerts.sql
\endif
\endif
SELECT 44 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='044_document_renewal') AS migration_applied \gset
\if :migration_applied
\else
\ir ../044_document_renewal.sql
\endif
\endif
SELECT 45 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='045_document_replay_indexes') AS migration_applied \gset
\if :migration_applied
\else
\ir ../045_document_replay_indexes.sql
\endif
\endif
SELECT 46 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='046_opportunity_intelligence') AS migration_applied \gset
\if :migration_applied
\else
\ir ../046_opportunity_intelligence.sql
\endif
\endif
SELECT 47 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='047_strategic_intelligence') AS migration_applied \gset
\if :migration_applied
\else
\ir ../047_strategic_intelligence.sql
\endif
\endif
SELECT 48 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='048_intelligence_portfolio_cursor') AS migration_applied \gset
\if :migration_applied
\else
\ir ../048_intelligence_portfolio_cursor.sql
\endif
\endif
SELECT 49 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='049_intelligence_responsibility') AS migration_applied \gset
\if :migration_applied
\else
\ir ../049_intelligence_responsibility.sql
\endif
\endif
SELECT 50 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='050_shared_partner_directory') AS migration_applied \gset
\if :migration_applied
\else
\ir ../050_shared_partner_directory.sql
\endif
\endif
SELECT 51 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='051_strategic_alerts') AS migration_applied \gset
\if :migration_applied
\else
\ir ../051_strategic_alerts.sql
\endif
\endif
SELECT 52 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='052_intelligence_filtered_metrics') AS migration_applied \gset
\if :migration_applied
\else
\ir ../052_intelligence_filtered_metrics.sql
\endif
\endif
SELECT 53 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='053_intelligence_history_and_performance') AS migration_applied \gset
\if :migration_applied
\else
\ir ../053_intelligence_history_and_performance.sql
\endif
\endif
SELECT 54 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='054_intelligence_explainable_recommendations') AS migration_applied \gset
\if :migration_applied
\else
\ir ../054_intelligence_explainable_recommendations.sql
\endif
\endif
SELECT 55 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='055_intelligence_custom_plan') AS migration_applied \gset
\if :migration_applied
\else
\ir ../055_intelligence_custom_plan.sql
\endif
\endif
SELECT 56 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='056_intelligence_scope_argument') AS migration_applied \gset
\if :migration_applied
\else
\ir ../056_intelligence_scope_argument.sql
\endif
\endif
SELECT 57 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='057_opportunity_references') AS migration_applied \gset
\if :migration_applied
\else
\ir ../057_opportunity_references.sql
\endif
\endif
SELECT 58 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='058_scoped_opportunity_search') AS migration_applied \gset
\if :migration_applied
\else
\ir ../058_scoped_opportunity_search.sql
\endif
\endif
SELECT 59 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='059_enterprise_evaluation_stage') AS migration_applied \gset
\if :migration_applied
\else
\ir ../059_enterprise_evaluation_stage.sql
\endif
\endif
SELECT 60 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='060_institution_settings') AS migration_applied \gset
\if :migration_applied
\else
\ir ../060_institution_settings.sql
\endif
\endif
SELECT 61 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='061_integration_management') AS migration_applied \gset
\if :migration_applied
\else
\ir ../061_integration_management.sql
\endif
\endif
SELECT 62 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='062_resend_delivery_receipts') AS migration_applied \gset
\if :migration_applied
\else
\ir ../062_resend_delivery_receipts.sql
\endif
\endif
SELECT 63 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='063_child_integration') AS migration_applied \gset
\if :migration_applied
\else
\ir ../063_child_integration.sql
\endif
\endif
SELECT 64 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='064_child_analytics') AS migration_applied \gset
\if :migration_applied
\else
\ir ../064_child_analytics.sql
\endif
\endif
SELECT 65 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='065_child_opportunities') AS migration_applied \gset
\if :migration_applied
\else
\ir ../065_child_opportunities.sql
\endif
\endif
SELECT 66 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='066_institutional_identity') AS migration_applied \gset
\if :migration_applied
\else
\ir ../066_institutional_identity.sql
\endif
\endif
SELECT 67 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='067_inline_registration') AS migration_applied \gset
\if :migration_applied
\else
\ir ../067_inline_registration.sql
\endif
\endif
SELECT 68 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='068_delivery_diagnostics') AS migration_applied \gset
\if :migration_applied
\else
\ir ../068_delivery_diagnostics.sql
\endif
\endif
SELECT 69 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='069_totp_mfa') AS migration_applied \gset
\if :migration_applied
\else
\ir ../069_totp_mfa.sql
\endif
\endif
SELECT 70 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='070_resend_webhook_history') AS migration_applied \gset
\if :migration_applied
\else
\ir ../070_resend_webhook_history.sql
\endif
\endif
SELECT 71 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='071_capture_institutional_registration') AS migration_applied \gset
\if :migration_applied
\else
\ir ../071_capture_institutional_registration.sql
\endif
\endif
SELECT 72 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='072_registration_metrics') AS migration_applied \gset
\if :migration_applied
\else
\ir ../072_registration_metrics.sql
\endif
\endif
SELECT 73 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='073_registration_review_metadata') AS migration_applied \gset
\if :migration_applied
\else
\ir ../073_registration_review_metadata.sql
\endif
\endif
SELECT 74 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='074_registration_own_status') AS migration_applied \gset
\if :migration_applied
\else
\ir ../074_registration_own_status.sql
\endif
\endif
SELECT 75 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='075_registration_complement') AS migration_applied \gset
\if :migration_applied
\else
\ir ../075_registration_complement.sql
\endif
\endif
SELECT 76 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='076_identity_continuity') AS migration_applied \gset
\if :migration_applied
\else
\ir ../076_identity_continuity.sql
\endif
\endif
SELECT 77 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='077_mailbox_request') AS migration_applied \gset
\if :migration_applied
\else
\ir ../077_mailbox_request.sql
\endif
\endif
SELECT 78 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='078_institutional_communications') AS migration_applied \gset
\if :migration_applied
\else
\ir ../078_institutional_communications.sql
\endif
\endif
SELECT 79 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='079_child_subject_export') AS migration_applied \gset
\if :migration_applied
\else
\ir ../079_child_subject_export.sql
\endif
\endif
SELECT 80 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='080_registration_external_email') AS migration_applied \gset
\if :migration_applied
\else
\ir ../080_registration_external_email.sql
\endif
\endif
SELECT 81 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='081_registration_resend_template') AS migration_applied \gset
\if :migration_applied
\else
\ir ../081_registration_resend_template.sql
\endif
\endif
SELECT 82 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='082_child_conversion_candidates') AS migration_applied \gset
\if :migration_applied
\else
\ir ../082_child_conversion_candidates.sql
\endif
\endif
SELECT 83 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='083_disec_child_evidence') AS migration_applied \gset
\if :migration_applied
\else
\ir ../083_disec_child_evidence.sql
\endif
\endif
SELECT 84 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='084_interview_booking_lifecycle') AS migration_applied \gset
\if :migration_applied
\else
\ir ../084_interview_booking_lifecycle.sql
\endif
\endif
SELECT 85 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='085_registration_delivery_status') AS migration_applied \gset
\if :migration_applied
\else
\ir ../085_registration_delivery_status.sql
\endif
\endif
SELECT 86 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='086_disec_evidence_provenance') AS migration_applied \gset
\if :migration_applied
\else
\ir ../086_disec_evidence_provenance.sql
\endif
\endif
SELECT 87 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='087_analysis_assignment_concurrency') AS migration_applied \gset
\if :migration_applied
\else
\ir ../087_analysis_assignment_concurrency.sql
\endif
\endif
SELECT 88 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='088_disec_independent_approval') AS migration_applied \gset
\if :migration_applied
\else
\ir ../088_disec_independent_approval.sql
\endif
\endif
SELECT 89 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='089_analysis_stage_history') AS migration_applied \gset
\if :migration_applied
\else
\ir ../089_analysis_stage_history.sql
\endif
\endif
SELECT 90 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='090_operational_access_profiles') AS migration_applied \gset
\if :migration_applied
\else
\ir ../090_operational_access_profiles.sql
\endif
\endif
SELECT 91 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='091_startup_stage_protocol') AS migration_applied \gset
\if :migration_applied
\else
\ir ../091_startup_stage_protocol.sql
\endif
\endif
SELECT 92 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='092_persistent_login_sessions') AS migration_applied \gset
\if :migration_applied
\else
\ir ../092_persistent_login_sessions.sql
\endif
\endif
SELECT 93 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='093_superadmin_supervised_invitation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../093_superadmin_supervised_invitation.sql
\endif
\endif
SELECT 94 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='094_form_company_optional_document') AS migration_applied \gset
\if :migration_applied
\else
\ir ../094_form_company_optional_document.sql
\endif
\endif
SELECT 95 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='095_analysis_flow') AS migration_applied \gset
\if :migration_applied
\else
\ir ../095_analysis_flow.sql
\endif
\endif
SELECT 96 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='096_superadmin_invitation') AS migration_applied \gset
\if :migration_applied
\else
\ir ../096_superadmin_invitation.sql
\endif
\endif
SELECT 97 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='097_readonly_viewer_access') AS migration_applied \gset
\if :migration_applied
\else
\ir ../097_readonly_viewer_access.sql
\endif
\endif
SELECT 98 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='098_disec_meta4_weights') AS migration_applied \gset
\if :migration_applied
\else
\ir ../098_disec_meta4_weights.sql
\endif
\endif
SELECT 99 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='099_login_sem_mfa') AS migration_applied \gset
\if :migration_applied
\else
\ir ../099_login_sem_mfa.sql
\endif
\endif
SELECT 100 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='100_superadmin_mfa_only') AS migration_applied \gset
\if :migration_applied
\else
\ir ../100_superadmin_mfa_only.sql
\endif
\endif
SELECT 101 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='101_superadmin_broadcast') AS migration_applied \gset
\if :migration_applied
\else
\ir ../101_superadmin_broadcast.sql
\endif
\endif
SELECT 102 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='102_child_form_2026_11_2') AS migration_applied \gset
\if :migration_applied
\else
\ir ../102_child_form_2026_11_2.sql
\endif
\endif
SELECT 103 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='103_grant_team_analista_role') AS migration_applied \gset
\if :migration_applied
\else
\ir ../103_grant_team_analista_role.sql
\endif
\endif
SELECT 104 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='104_child_company_projection') AS migration_applied \gset
\if :migration_applied
\else
\ir ../104_child_company_projection.sql
\endif
\endif
SELECT 105 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='105_melhorias_operacionais') AS migration_applied \gset
\if :migration_applied
\else
\ir ../105_melhorias_operacionais.sql
\endif
\endif
SELECT 106 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='106_broadcast_templates') AS migration_applied \gset
\if :migration_applied
\else
\ir ../106_broadcast_templates.sql
\endif
\endif
SELECT 107 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='107_mfa_disec_edit') AS migration_applied \gset
\if :migration_applied
\else
\ir ../107_mfa_disec_edit.sql
\endif
\endif
SELECT 108 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='108_broadcast_template_studio') AS migration_applied \gset
\if :migration_applied
\else
\ir ../108_broadcast_template_studio.sql
\endif
\endif
SELECT 109 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='109_disec_concordancia') AS migration_applied \gset
\if :migration_applied
\else
\ir ../109_disec_concordancia.sql
\endif
\endif
SELECT 110 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='110_startup_milestone') AS migration_applied \gset
\if :migration_applied
\else
\ir ../110_startup_milestone.sql
\endif
\endif
SELECT 111 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='111_child_form_2026_12_1') AS migration_applied \gset
\if :migration_applied
\else
\ir ../111_child_form_2026_12_1.sql
\endif
\endif
SELECT 112 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='112_prazos_fluxo_enxuto') AS migration_applied \gset
\if :migration_applied
\else
\ir ../112_prazos_fluxo_enxuto.sql
\endif
\endif
SELECT 113 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='113_startup_phase_protocols') AS migration_applied \gset
\if :migration_applied
\else
\ir ../113_startup_phase_protocols.sql
\endif
\endif
SELECT 114 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='114_disec_governance') AS migration_applied \gset
\if :migration_applied
\else
\ir ../114_disec_governance.sql
\endif
\endif
SELECT 115 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='115_login_sem_mfa') AS migration_applied \gset
\if :migration_applied
\else
\ir ../115_login_sem_mfa.sql
\endif
\endif
SELECT 116 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='116_disec_company_meeting') AS migration_applied \gset
\if :migration_applied
\else
\ir ../116_disec_company_meeting.sql
\endif
\endif
SELECT 117 <= :adtis_install_through AS apply_target \gset
\if :apply_target
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='117_startup_import') AS migration_applied \gset
\if :migration_applied
\else
\ir ../117_startup_import.sql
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
