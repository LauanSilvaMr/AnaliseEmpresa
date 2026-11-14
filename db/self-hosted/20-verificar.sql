
\set ON_ERROR_STOP on
\if :{?adtis_install_through}
\else
\set adtis_install_through 39
\endif

DO $$
DECLARE
    n integer;
BEGIN
    -- Confirma o banco correto.
    IF current_database() <> 'adtis' THEN
        RAISE EXCEPTION 'Conecte ao banco adtis';
    END IF;

    SELECT count(*) INTO n FROM adtis.schema_migration;
    IF n < 13 THEN RAISE EXCEPTION 'Migrações incompletas: %/13 mínimo',n; END IF;
    -- Confirma as 13 tabelas protegidas por RLS.
    SELECT count(*) INTO n
    FROM pg_class c
    JOIN pg_namespace ns
        ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'adtis'
      AND c.relname IN (
          'startup',
          'analysis',
          'score',
          'red_flag',
          'analysis_comment',
          'audit_event',
          'idempotency_record',
          'outbox_event',
          'startup_legal_identity',
          'criteria_catalog',
          'disec_method',
          'disec_evaluation',
          'disec_approval'
      )
      AND c.relrowsecurity
      AND c.relforcerowsecurity
      AND pg_get_userbyid(c.relowner) = 'app_migrator';

    IF n <> 13 THEN
        RAISE EXCEPTION
            'Isolamento incompleto: %/13 tabelas protegidas', n;
    END IF;

    -- Mantém a proteção original contra criação de estruturas.
    IF has_schema_privilege('app_api', 'adtis', 'CREATE')
       OR has_schema_privilege('app_api', 'public', 'CREATE')
    THEN
        RAISE EXCEPTION 'API não pode criar estruturas';
    END IF;

    -- Mantém a proteção original da auditoria.
    IF has_table_privilege(
        'app_api',
        'adtis.audit_event',
        'UPDATE,DELETE,TRUNCATE'
    ) THEN
        RAISE EXCEPTION
            'Auditoria não pode ser alterada pela API';
    END IF;

    -- Mantém a proteção original de usuários.
    IF has_table_privilege(
        'app_api',
        'adtis.app_user',
        'UPDATE,DELETE,TRUNCATE'
    ) THEN
        RAISE EXCEPTION
            'API não pode administrar papéis de usuários';
    END IF;

    -- Impede que a API modifique ou apague aprovações.
    IF has_table_privilege(
        'app_api',
        'adtis.disec_approval',
        'UPDATE,DELETE,TRUNCATE'
    ) THEN
        RAISE EXCEPTION
            'API não pode modificar aprovações DISEC';
    END IF;

    -- Data e modo de aprovação devem ser definidos
    -- pelo PostgreSQL, não pela API.
    IF has_column_privilege(
        'app_api',
        'adtis.disec_approval',
        'approved_at',
        'INSERT'
    )
    OR has_column_privilege(
        'app_api',
        'adtis.disec_approval',
        'approval_mode',
        'INSERT'
    ) THEN
        RAISE EXCEPTION
            'Campos de aprovação não podem ser informados pela API';
    END IF;

    -- Mantém a separação entre API e papel de migração.
    IF pg_has_role(
        'app_api',
        'app_migrator',
        'MEMBER'
    ) THEN
        RAISE EXCEPTION
            'API não pode assumir papel de migração';
    END IF;

    -- Mantém a verificação do gatilho de auditoria.
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgrelid = 'adtis.audit_event'::regclass
          AND tgname = 'audit_guard'
          AND tgenabled <> 'D'
    ) THEN
        RAISE EXCEPTION
            'Proteção de auditoria ausente';
    END IF;

    -- Nova verificação do gatilho de aprovação DISEC.
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgrelid = 'adtis.disec_approval'::regclass
          AND tgname = 'disec_approval_guard'
          AND tgenabled <> 'D'
    ) THEN
        RAISE EXCEPTION
            'Proteção de aprovação DISEC ausente';
    END IF;

END $$;

-- Lista todas as migrações aplicadas.
SELECT version, applied_at
FROM adtis.schema_migration
ORDER BY version;

-- Lista as tabelas e suas proteções.
SELECT
    c.relname AS tabela,
    c.relrowsecurity AS rls,
    c.relforcerowsecurity AS rls_forcado,
    pg_get_userbyid(c.relowner) AS proprietario
FROM pg_class c
JOIN pg_namespace n
    ON n.oid = c.relnamespace
WHERE n.nspname = 'adtis'
  AND c.relkind = 'r'
ORDER BY c.relname;

\echo 'Verificação concluída: estrutura e permissões válidas. TLS e firewall devem ser configurados no servidor.'

SELECT count(*) = :adtis_install_through AS all_migrations FROM adtis.schema_migration \gset
\if :all_migrations
\else
\echo 'Versão de migração diverge do alvo solicitado.'
\quit 1
\endif
