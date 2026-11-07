/**
 * GUIA DE LEITURA — server/database-status.mjs
 * Função: Diagnóstico sanitizado de permissões, TLS, isolamento e proteções do banco.
 * Efeitos: Consulta metadados e bloqueia a inicialização quando as verificações obrigatórias falham.
 * Manutenção: Ao acrescentar tabelas ou proteções, atualizar a relação verificada; não remover
 *   verificações para ocultar falhas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Operational metadata only. Never include connection strings, hosts, passwords or SQL errors.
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
];
export async function databaseStatus(pool) {
  const started = Date.now(),
    checkedAt = new Date().toISOString();
  let client;
  try {
    client = await pool.connect();
    const info = (
      await client.query(`SELECT current_user AS role,current_setting('server_version_num')::int AS version,
   current_setting('statement_timeout') AS statement_timeout,current_setting('idle_in_transaction_session_timeout') AS idle_timeout,
   r.rolsuper,r.rolbypassrls,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolconnlimit,
   s.ssl,s.version AS tls_version,
   has_schema_privilege(current_user,'adtis','CREATE') AS schema_create,
   has_schema_privilege(current_user,'public','CREATE') AS public_create,
   has_table_privilege(current_user,'adtis.audit_event','UPDATE,DELETE,TRUNCATE') AS audit_mutation,
   has_table_privilege(current_user,'adtis.app_user','UPDATE,DELETE,TRUNCATE') AS identity_mutation,
   (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships
   FROM pg_roles r LEFT JOIN pg_stat_ssl s ON s.pid=pg_backend_pid() WHERE r.rolname=current_user`)
    ).rows[0];
    const tables = (
      await client.query(
        `SELECT c.relname AS name,c.relrowsecurity AS enabled,c.relforcerowsecurity AS forced,pg_get_userbyid(c.relowner) AS owner,
    (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='adtis' AND c.relname=ANY($1::text[]) ORDER BY c.relname`,
        [protectedTables],
      )
    ).rows;
    const triggers = (
      await client.query(
        "SELECT tgname AS name,tgenabled<>'D' AS enabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='adtis' AND NOT t.tgisinternal",
      )
    ).rows;
    const roles = (
      await client.query(
        "SELECT rolname AS name,rolcanlogin AS login,rolsuper AS superuser,rolbypassrls AS bypass_rls FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname",
        [["app_api", "app_migrator", "app_worker", "app_leitor"]],
      )
    ).rows;
    const migrations = (
      await client.query(
        "SELECT version FROM adtis.schema_migration ORDER BY version",
      )
    ).rows.map((x) => x.version);
    const safeFunction = (
      await client.query(
        "SELECT p.proconfig,pg_get_userbyid(p.proowner) AS owner FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' AND p.proname='actor_role'",
      )
    ).rows[0];
    const checks = [];
    const add = (id, label, passed, detail) =>
      checks.push({ id, label, status: passed ? "passed" : "failed", detail });
    add(
      "postgres",
      "PostgreSQL 16 ou superior",
      info.version >= 160000,
      "Versão principal " + Math.floor(info.version / 10000),
    );
    add(
      "tls",
      "Conexão TLS com certificado verificado",
      !!info.ssl &&
        client.connection.stream.authorized === true &&
        ["TLSv1.2", "TLSv1.3"].includes(info.tls_version),
      info.tls_version || "TLS não confirmado",
    );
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
    add(
      "ownership",
      "API separada do proprietário do schema",
      !info.schema_create &&
        !info.public_create &&
        tables.every((t) => t.owner !== info.role),
      "Aplicação sem permissão para criar ou alterar estruturas",
    );
    add(
      "rls",
      "Isolamento por linha obrigatório",
      tables.length === protectedTables.length &&
        tables.every((t) => t.enabled && t.forced && t.policies > 0),
      `${tables.filter((t) => t.enabled && t.forced).length}/${protectedTables.length} tabelas protegidas com RLS forçado`,
    );
    add(
      "audit",
      "Auditoria preservada",
      !info.audit_mutation &&
        triggers.some((t) => t.name === "audit_guard" && t.enabled),
      "API sem UPDATE, DELETE ou TRUNCATE nos eventos",
    );
    add(
      "identity",
      "Papéis de usuários protegidos",
      !info.identity_mutation,
      "API sem permissão para promover ou excluir usuários",
    );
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
      ].every((name) => triggers.some((t) => t.name === name && t.enabled)),
      "Regras de avaliação, retenção e reserva de documentos verificadas pelo PostgreSQL",
    );
    add(
      "migration-role",
      "Migração separada da API",
      !!safeFunction &&
        safeFunction.owner === "app_migrator" &&
        (safeFunction.proconfig || []).some((x) =>
          /^search_path=adtis,\s*pg_catalog$/.test(x),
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
    add(
      "timeouts",
      "Limites de consultas e conexões",
      info.statement_timeout === "5s" &&
        info.idle_timeout === "10s" &&
        info.rolconnlimit > 0 &&
        info.rolconnlimit <= 20,
      `Consultas ${info.statement_timeout}; transação ociosa ${info.idle_timeout}; até ${info.rolconnlimit} conexões`,
    );
    return {
      source: "live",
      environment: "development",
      status: checks.every((c) => c.status === "passed")
        ? "healthy"
        : "attention",
      checkedAt,
      latencyMs: Date.now() - started,
      role: info.role,
      postgresMajor: Math.floor(info.version / 10000),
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
      production: { configured: false },
    };
  } finally {
    client?.release();
  }
}
export async function requireIsolatedDatabase(pool) {
  const result = await databaseStatus(pool);
  if (result.status !== "healthy")
    throw new Error(
      "Banco recusado: " +
        result.checks
          .filter((x) => x.status !== "passed")
          .map((x) => x.id)
          .join(", "),
    );
  return result;
}
