
/**
 * GUIA DE LEITURA — server/database-status.mjs
 *
 * Função:
 * Diagnóstico de segurança, permissões, TLS, isolamento,
 * migrações e integridade do PostgreSQL.
 *
 * Inclui a proteção da aprovação administrativa DISEC.
 *
 * O diagnóstico consulta metadados operacionais.
 * Não expõe senhas ou informações de conexão.
 */

// Tabelas que devem possuir RLS obrigatório.
const protectedTables = [
  "startup",
  "analysis",
  "score",
  "red_flag",
  "analysis_comment",
  "audit_event",
  "idempotency_record",
  "outbox_event",
  "startup_legal_identity",
  "criteria_catalog",
  "disec_method",
  "disec_evaluation",
  "disec_approval",
];

// Migrações necessárias para a estrutura atual.
const requiredMigrations = [
  "001_core",
  "002_comment_policy",
  "003_admin_archive",
  "004_database_isolation",
  "005_legal_identity",
  "006_criteria_catalog",
  "007_startup_onboarding",
  "008_triage_automation",
  "009_disec_evaluation",
  "010_startup_retention",
  "011_retention_purge",
  "012_disec_approval",
];

export async function databaseStatus(pool) {
  const started = Date.now();
  const checkedAt = new Date().toISOString();

  let client;

  try {
    client = await pool.connect();

    // ======================================================
    // INFORMAÇÕES DO POSTGRESQL
    // ======================================================

    const info = (
      await client.query(
        `SELECT
           current_user AS role,
           current_setting('server_version_num')::int
             AS version,
           current_setting('statement_timeout')
             AS statement_timeout,
           current_setting(
             'idle_in_transaction_session_timeout'
           ) AS idle_timeout,
           r.rolsuper,
           r.rolbypassrls,
           r.rolcreatedb,
           r.rolcreaterole,
           r.rolreplication,
           r.rolconnlimit,
           s.ssl,
           s.version AS tls_version,
           has_schema_privilege(
             current_user, 'adtis', 'CREATE'
           ) AS schema_create,
           has_schema_privilege(
             current_user, 'public', 'CREATE'
           ) AS public_create,
           has_table_privilege(
             current_user,
             'adtis.audit_event',
             'UPDATE,DELETE,TRUNCATE'
           ) AS audit_mutation,
           has_table_privilege(
             current_user,
             'adtis.app_user',
             'UPDATE,DELETE,TRUNCATE'
           ) AS identity_mutation,
           (SELECT count(*)::int
            FROM pg_auth_members
            WHERE member = r.oid
           ) AS memberships
         FROM pg_roles r
         LEFT JOIN pg_stat_ssl s
           ON s.pid = pg_backend_pid()
         WHERE r.rolname = current_user`,
      )
    ).rows[0];

    // ======================================================
    // TABELAS PROTEGIDAS POR RLS
    // ======================================================

    const tables = (
      await client.query(
        `SELECT
           c.relname AS name,
           c.relrowsecurity AS enabled,
           c.relforcerowsecurity AS forced,
           pg_get_userbyid(c.relowner) AS owner,
           (
             SELECT count(*)::int
             FROM pg_policy p
             WHERE p.polrelid = c.oid
           ) AS policies
         FROM pg_class c
         JOIN pg_namespace n
           ON n.oid = c.relnamespace
         WHERE
           n.nspname = 'adtis'
           AND c.relname = ANY($1::text[])
         ORDER BY c.relname`,
        [protectedTables],
      )
    ).rows;

    // ======================================================
    // GATILHOS DE SEGURANÇA
    // ======================================================

    const triggers = (
      await client.query(
        `SELECT
           tgname AS name,
           tgenabled <> 'D' AS enabled
         FROM pg_trigger t
         JOIN pg_class c
           ON c.oid = t.tgrelid
         JOIN pg_namespace n
           ON n.oid = c.relnamespace
         WHERE
           n.nspname = 'adtis'
           AND NOT t.tgisinternal`,
      )
    ).rows;

    // ======================================================
    // PAPÉIS DO POSTGRESQL
    // ======================================================

    const roles = (
      await client.query(
        `SELECT
           rolname AS name,
           rolcanlogin AS login,
           rolsuper AS superuser,
           rolbypassrls AS bypass_rls
         FROM pg_roles
         WHERE rolname = ANY($1::text[])
         ORDER BY rolname`,
        [[
          "app_api",
          "app_migrator",
          "app_worker",
          "app_leitor",
        ]],
      )
    ).rows;

    // ======================================================
    // MIGRAÇÕES APLICADAS
    // ======================================================

    const migrations = (
      await client.query(
        `SELECT version
         FROM adtis.schema_migration
         ORDER BY version`,
      )
    ).rows.map((x) => x.version);

    // ======================================================
    // FUNÇÃO DE IDENTIFICAÇÃO DOS USUÁRIOS
    // ======================================================

    const safeFunction = (
      await client.query(
        `SELECT
           p.proconfig,
           pg_get_userbyid(p.proowner) AS owner
         FROM pg_proc p
         JOIN pg_namespace n
           ON n.oid = p.pronamespace
         WHERE
           n.nspname = 'adtis'
           AND p.proname = 'actor_role'`,
      )
    ).rows[0];

    // ======================================================
    // PERMISSÕES DA APROVAÇÃO DISEC
    // ======================================================

    const approvalPermissions = (
      await client.query(
        `SELECT
           has_table_privilege(
             'app_api',
             'adtis.disec_approval',
             'SELECT'
           ) AS can_read,

           has_column_privilege(
             'app_api',
             'adtis.disec_approval',
             'evaluation_id',
             'INSERT'
           ) AS can_insert_evaluation,

           has_column_privilege(
             'app_api',
             'adtis.disec_approval',
             'approved_by',
             'INSERT'
           ) AS can_insert_approver,

           has_column_privilege(
             'app_api',
             'adtis.disec_approval',
             'justification',
             'INSERT'
           ) AS can_insert_justification,

           has_column_privilege(
             'app_api',
             'adtis.disec_approval',
             'approved_at',
             'INSERT'
           ) AS can_insert_date,

           has_column_privilege(
             'app_api',
             'adtis.disec_approval',
             'approval_mode',
             'INSERT'
           ) AS can_insert_mode,

           has_table_privilege(
             'app_api',
             'adtis.disec_approval',
             'UPDATE,DELETE,TRUNCATE'
           ) AS can_mutate`,
      )
    ).rows[0];

    // ======================================================
    // ORGANIZAÇÃO DAS VERIFICAÇÕES
    // ======================================================

    const checks = [];

    const add = (id, label, passed, detail) => {
      checks.push({
        id,
        label,
        status: passed ? "passed" : "failed",
        detail,
      });
    };

    // 1. Versão PostgreSQL.
    add(
      "postgres",
      "PostgreSQL 16 ou superior",
      info.version >= 160000,
      "Versão principal " +
        Math.floor(info.version / 10000),
    );

    // 2. Segurança TLS.
    add(
      "tls",
      "Conexão TLS com certificado verificado",
      !!info.ssl &&
        client.connection.stream.authorized === true &&
        ["TLSv1.2", "TLSv1.3"].includes(
          info.tls_version,
        ),
      info.tls_version || "TLS não confirmado",
    );

    // 3. Privilégios mínimos.
    add(
      "runtime-role",
      "API com privilégio mínimo",
      info.role === "app_api" &&
        !info.rolsuper &&
        !info.rolbypassrls &&
        !info.rolcreatedb &&
        !info.rolcreaterole &&
        !info.rolreplication &&
        info.memberships === 0,
      "Sem superusuário, bypass de RLS ou herança de outros papéis",
    );

    // 4. Separação dos papéis.
    add(
      "ownership",
      "API separada do proprietário do schema",
      !info.schema_create &&
        !info.public_create &&
        tables.every(
          (t) => t.owner !== info.role,
        ),
      "Aplicação sem permissão para criar ou alterar estruturas",
    );

    // 5. RLS obrigatório.
    add(
      "rls",
      "Isolamento por linha obrigatório",
      tables.length === protectedTables.length &&
        tables.every(
          (t) =>
            t.enabled &&
            t.forced &&
            t.policies > 0,
        ),
      `${
        tables.filter(
          (t) => t.enabled && t.forced,
        ).length
      }/${protectedTables.length} tabelas protegidas com RLS forçado`,
    );

    // 6. Auditoria.
    add(
      "audit",
      "Auditoria preservada",
      !info.audit_mutation &&
        triggers.some(
          (t) =>
            t.name === "audit_guard" &&
            t.enabled,
        ),
      "API sem UPDATE, DELETE ou TRUNCATE nos eventos",
    );

    // 7. Proteção de usuários.
    add(
      "identity",
      "Papéis de usuários protegidos",
      !info.identity_mutation,
      "Aplicação sem permissão para promover ou excluir usuários",
    );

    // 8. Proteções de domínio.
    add(
      "domain",
      "Transições e arquivamento protegidos",
      [
        "analysis_guard",
        "archived_analysis_guard",
        "score_guard",
        "flag_guard",
        "archived_comment_guard",
        "startup_identity_required",
        "identity_before_audit",
        "protect_startup_retention",
        "reserve_legal_identity",
        "sync_legal_reservation",
        "replace_previous_retained",
        "disec_approval_guard",
      ].every((name) =>
        triggers.some(
          (t) =>
            t.name === name &&
            t.enabled,
        ),
      ),
      "Regras de avaliação, retenção e aprovação DISEC verificadas pelo PostgreSQL",
    );

    // 9. Separação da execução de migrações.
    add(
      "migration-role",
      "Migração separada da API",
      !!safeFunction &&
        safeFunction.owner === "app_migrator" &&
        (safeFunction.proconfig || []).some(
          (x) =>
            /^search_path=adtis,\s*pg_catalog$/.test(
              x,
            ),
        ) &&
        roles.some(
          (r) =>
            r.name === "app_migrator" &&
            !r.login &&
            !r.superuser &&
            !r.bypass_rls,
        ),
      "DDL como app_migrator; ativação somente pelo bootstrap controlado",
    );

    // 10. Limites das conexões.
    add(
      "timeouts",
      "Limites de consultas e conexões",
      info.statement_timeout === "5s" &&
        info.idle_timeout === "10s" &&
        info.rolconnlimit > 0 &&
        info.rolconnlimit <= 20,
      `Consultas ${info.statement_timeout}; transação ociosa ${info.idle_timeout}; até ${info.rolconnlimit} conexões`,
    );

    // ======================================================
    // NOVAS VERIFICAÇÕES DISEC
    // ======================================================

    // 11. Verifica todas as migrações obrigatórias.
    const missingMigrations =
      requiredMigrations.filter(
        (version) => !migrations.includes(version),
      );

    add(
      "migrations",
      "Migrações obrigatórias aplicadas",
      missingMigrations.length === 0,
      missingMigrations.length === 0
        ? `${requiredMigrations.length} migrações verificadas`
        : "Existem migrações pendentes",
    );

    // 12. Permissões mínimas da aprovação.
    add(
      "disec-approval-permissions",
      "Permissões restritas da aprovação DISEC",
      !!approvalPermissions.can_read &&
        !!approvalPermissions.can_insert_evaluation &&
        !!approvalPermissions.can_insert_approver &&
        !!approvalPermissions.can_insert_justification &&
        !approvalPermissions.can_insert_date &&
        !approvalPermissions.can_insert_mode &&
        !approvalPermissions.can_mutate,
      "Somente leitura e inserção dos campos autorizados",
    );

    // 13. Gatilho de aprovação.
    add(
      "disec-approval-trigger",
      "Aprovações DISEC protegidas",
      triggers.some(
        (t) =>
          t.name === "disec_approval_guard" &&
          t.enabled,
      ),
      "Aprovações administrativas protegidas contra alterações não autorizadas",
    );

    // ======================================================
    // RESULTADO FINAL
    // ======================================================

    return {
      source: "live",
      environment: "development",

      status: checks.every(
        (c) => c.status === "passed",
      )
        ? "healthy"
        : "attention",

      checkedAt,
      latencyMs: Date.now() - started,

      role: info.role,

      postgresMajor: Math.floor(
        info.version / 10000,
      ),

      checks,
      tables,
      roles,
      migrations,

      production: {
        configured: false,
        detail:
          "O diagnóstico do desenvolvimento não comprova conexão do site em produção.",
      },
    };
  } catch {
    return {
      source: "live",
      environment: "development",
      status: "unavailable",
      checkedAt,

      checks: [
        {
          id: "connection",
          label: "Conexão e diagnóstico",
          status: "failed",
          detail:
            "Não foi possível verificar o banco. Consulte os registros operacionais sem expor credenciais.",
        },
      ],

      production: {
        configured: false,
      },
    };
  } finally {
    client?.release();
  }
}

// Bloqueia a inicialização quando o banco não atende
// às verificações obrigatórias de isolamento e segurança.
export async function requireIsolatedDatabase(pool) {
  const result = await databaseStatus(pool);

  if (result.status !== "healthy") {
    throw new Error(
      "Banco recusado: " +
        result.checks
          .filter(
            (x) => x.status !== "passed",
          )
          .map((x) => x.id)
          .join(", "),
    );
  }

  return result;
}
