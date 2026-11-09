\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('adtis:migrate'));
-- Não assumir propriedade de estruturas de outra aplicação.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='adtis' AND pg_get_userbyid(nspowner)<>'app_migrator') THEN
   RAISE EXCEPTION 'O schema adtis existente pertence a outro papel. Instalação interrompida sem sobrescrever os dados.';
 END IF;
END $$;
SET LOCAL ROLE app_migrator;

SELECT to_regclass('adtis.schema_migration') IS NOT NULL AS core_aplicado \gset
\if :core_aplicado
  \echo 'Schema existente: verificando migrações pendentes.'
\else
  \ir ../001_core.sql
\endif
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='002_comment_policy') AS v2_aplicada \gset
\if :v2_aplicada
\else
  \ir ../002_comment_policy.sql
\endif
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='003_admin_archive') AS v3_aplicada \gset
\if :v3_aplicada
\else
  \ir ../003_admin_archive.sql
\endif
SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='004_database_isolation') AS v4_aplicada \gset
\if :v4_aplicada
\else
  \ir ../004_database_isolation.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='005_legal_identity') AS v5_aplicada \gset
\if :v5_aplicada
\else
  \ir ../005_legal_identity.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='006_criteria_catalog') AS v6_aplicada \gset
\if :v6_aplicada
\else
  \ir ../006_criteria_catalog.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='007_startup_onboarding') AS v7_aplicada \gset
\if :v7_aplicada
\else
  \ir ../007_startup_onboarding.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='008_triage_automation') AS v8_aplicada \gset
\if :v8_aplicada
\else
  \ir ../008_triage_automation.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='009_disec_evaluation') AS v9_aplicada \gset
\if :v9_aplicada
\else
  \ir ../009_disec_evaluation.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='010_startup_retention') AS v10_aplicada \gset
\if :v10_aplicada
\else
  \ir ../010_startup_retention.sql
\endif

SELECT EXISTS(SELECT 1 FROM adtis.schema_migration WHERE version='011_retention_purge') AS v11_aplicada \gset
\if :v11_aplicada
\else
  \ir ../011_retention_purge.sql
\endif


-- Migração 012: aprovação administrativa DISEC.
SELECT EXISTS(
  SELECT 1
  FROM adtis.schema_migration
  WHERE version='012_disec_approval'
) AS v12_aplicada \gset

\if :v12_aplicada
  \echo 'Migração 012 já aplicada.'
\else
  \ir ../012_disec_approval.sql
\endif


REVOKE ALL ON SCHEMA adtis FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA adtis FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA adtis FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator IN SCHEMA adtis REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
GRANT USAGE ON SCHEMA adtis TO app_api;
GRANT SELECT ON adtis.app_user,adtis.schema_migration TO app_api;
GRANT SELECT,INSERT ON adtis.startup TO app_api;
GRANT UPDATE(archived_at,archived_by,archive_reason,archive_revision) ON adtis.startup TO app_api;
GRANT SELECT,INSERT,UPDATE ON adtis.analysis,adtis.score,adtis.red_flag TO app_api;
GRANT SELECT,INSERT ON adtis.analysis_comment,adtis.audit_event TO app_api;
GRANT INSERT ON adtis.outbox_event TO app_api;
GRANT SELECT,INSERT ON adtis.idempotency_record TO app_api;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA adtis TO app_api;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA adtis TO app_api;


-- Permissões mínimas para aprovação DISEC.
GRANT SELECT ON adtis.disec_approval TO app_api;

GRANT INSERT (
  evaluation_id,
  approved_by,
  justification
) ON adtis.disec_approval TO app_api;

RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
COMMIT;
