\set ON_ERROR_STOP on
DO $$ DECLARE n integer; BEGIN
 IF current_database()<>'adtis' THEN RAISE EXCEPTION 'Conecte ao banco adtis'; END IF;
 SELECT count(*) INTO n FROM adtis.schema_migration WHERE version IN('001_core','002_comment_policy','003_admin_archive','004_database_isolation','005_legal_identity','006_criteria_catalog','007_startup_onboarding','008_triage_automation','009_disec_evaluation','010_startup_retention','011_retention_purge');
 IF n<>11 THEN RAISE EXCEPTION 'Migrações incompletas'; END IF;
 SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='adtis' AND c.relname IN('startup','analysis','score','red_flag','analysis_comment','audit_event','idempotency_record','outbox_event','startup_legal_identity','criteria_catalog','disec_method','disec_evaluation') AND c.relrowsecurity AND c.relforcerowsecurity AND pg_get_userbyid(c.relowner)='app_migrator';
 IF n<>12 THEN RAISE EXCEPTION 'Isolamento incompleto: %/12 tabelas protegidas',n; END IF;
 IF has_schema_privilege('app_api','adtis','CREATE') OR has_schema_privilege('app_api','public','CREATE') THEN RAISE EXCEPTION 'API não pode criar estruturas'; END IF;
 IF has_table_privilege('app_api','adtis.audit_event','UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Auditoria não pode ser alterada pela API'; END IF;
 IF has_table_privilege('app_api','adtis.app_user','UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'API não pode administrar papéis de usuários'; END IF;
 IF pg_has_role('app_api','app_migrator','MEMBER') THEN RAISE EXCEPTION 'API não pode assumir papel de migração'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='adtis.audit_event'::regclass AND tgname='audit_guard' AND tgenabled<>'D') THEN RAISE EXCEPTION 'Proteção de auditoria ausente'; END IF;
END $$;
SELECT version,applied_at FROM adtis.schema_migration ORDER BY version;
SELECT c.relname AS tabela,c.relrowsecurity AS rls,c.relforcerowsecurity AS rls_forcado,pg_get_userbyid(c.relowner) AS proprietario
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='adtis' AND c.relkind='r' ORDER BY c.relname;
\echo 'Verificação concluída: estrutura e permissões válidas. TLS e firewall devem ser configurados no servidor.'
