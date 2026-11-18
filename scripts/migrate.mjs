/**
 * GUIA DE LEITURA — scripts/migrate.mjs
 * Função: Aplicação ordenada e transacional das migrações, com papéis separados.
 * Efeitos: Altera estruturas e permissões usando credenciais de migração; registra versões aplicadas.
 * Manutenção: Acrescentar novas migrações ao final. Nunca editar uma migração publicada para modificar
 *   uma instalação existente.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Caller supplies a connected client: disposable validation can pin its transport.
export async function migrate(
  client,
  { appPassword, authPassword, through = 15 },
) {
  // Staged validation starts at the complete pre-purge schema (010).
  if (!Number.isInteger(through) || through < 10 || through > 15)
    throw Error("Versão limite de migração inválida.");
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('adtis:migrate'))",
    );
    const exists = await client.query(
      "SELECT 1 FROM pg_roles WHERE rolname='app_api'",
    );
    // A generated hexadecimal password is quoted defensively; never logged.
    const password = appPassword;
    if (!/^[a-f0-9]{64}$/.test(password || ""))
      throw Error("Expected generated local application password.");
    if (!exists.rowCount)
      await client.query(
        `CREATE ROLE app_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${password}'`,
      );
    else await client.query(`ALTER ROLE app_api PASSWORD '${password}'`);

    await client.query(
      "ALTER ROLE app_api NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT",
    );
    if (!/^[a-f0-9]{64}$/.test(authPassword || ""))
      throw Error(
        "DB_AUTH_PASSWORD deve ser um segredo hexadecimal de 32 bytes.",
      );
    if (
      !(await client.query("SELECT 1 FROM pg_roles WHERE rolname='app_auth'"))
        .rowCount
    )
      await client.query(
        "CREATE ROLE app_auth LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT",
      );
    await client.query(
      `ALTER ROLE app_auth WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${authPassword}'`,
    );
    await client.query(
      "ALTER ROLE app_auth SET search_path=pg_catalog; ALTER ROLE app_auth SET statement_timeout='5s'; ALTER ROLE app_auth CONNECTION LIMIT 10",
    );
    for (const role of ["app_migrator", "app_worker", "app_leitor"]) {
      if (
        !(await client.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role]))
          .rowCount
      )
        await client.query(
          `CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`,
        );
    }
    await client.query(
      "ALTER ROLE app_leitor SET default_transaction_read_only=on",
    );
    // A per-schema REVOKE cannot cancel PostgreSQL's global PUBLIC default.
    // Set the owner's global function defaults before any migration creates functions.
    await client.query(
      "ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC",
    );
    await client.query(
      "CREATE SCHEMA IF NOT EXISTS adtis AUTHORIZATION app_migrator",
    );
    await client.query("ALTER SCHEMA adtis OWNER TO app_migrator");
    // Transfer only objects in this application schema; never REASSIGN OWNED cluster-wide.
    await client.query(`DO $$ DECLARE x record; BEGIN
    FOR x IN SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='adtis' AND c.relkind IN ('r','p','S') ORDER BY CASE WHEN c.relkind='S' THEN 1 ELSE 0 END LOOP
      IF x.relkind='S' THEN EXECUTE format('ALTER SEQUENCE adtis.%I OWNER TO app_migrator',x.relname); ELSE EXECUTE format('ALTER TABLE adtis.%I OWNER TO app_migrator',x.relname); END IF;
    END LOOP;
    FOR x IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' LOOP EXECUTE format('ALTER FUNCTION %s OWNER TO app_migrator',x.signature); END LOOP;
  END $$`);
    const database = (await client.query("SELECT current_database() AS name"))
      .rows[0].name;
    await client.query(
      `GRANT CREATE ON DATABASE ${client.escapeIdentifier(database)} TO app_migrator`,
    );
    await client.query("SET LOCAL ROLE app_migrator");
    const found = await client.query(
      "SELECT to_regclass('adtis.schema_migration') AS name",
    );
    if (!found.rows[0].name)
      await client.query(
        readFileSync(new URL("../db/001_core.sql", import.meta.url), "utf8"),
      );
    const applied = await client.query(
      "SELECT 1 FROM adtis.schema_migration WHERE version='002_comment_policy'",
    );
    if (!applied.rowCount)
      await client.query(
        readFileSync(
          new URL("../db/002_comment_policy.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='003_admin_archive'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/003_admin_archive.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='004_database_isolation'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/004_database_isolation.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='005_legal_identity'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/005_legal_identity.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='006_criteria_catalog'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/006_criteria_catalog.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='007_startup_onboarding'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/007_startup_onboarding.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='008_triage_automation'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/008_triage_automation.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='009_disec_evaluation'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/009_disec_evaluation.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='010_startup_retention'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/010_startup_retention.sql", import.meta.url),
          "utf8",
        ),
      );
    if (
      through >= 11 &&
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='011_retention_purge'",
        )
      ).rowCount
    )
      await client.query(
        readFileSync(
          new URL("../db/011_retention_purge.sql", import.meta.url),
          "utf8",
        ),
      );

    // Migração 012 — Aprovação administrativa DISEC.
    if (
      through >= 12 &&
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='012_disec_approval'",
        )
      ).rowCount
    ) {
      await client.query(
        readFileSync(
          new URL("../db/012_disec_approval.sql", import.meta.url),
          "utf8",
        ),
      );
    }
    // Migração 013 — Credenciais e sessões administrativas.
    if (
      through >= 13 &&
      !(
        await client.query(
          "SELECT 1 FROM adtis.schema_migration WHERE version='013_admin_auth'",
        )
      ).rowCount
    ) {
      await client.query(
        readFileSync(
          new URL("../db/013_admin_auth.sql", import.meta.url),
          "utf8",
        ),
      );
    }
    for (const [number, file] of [[14, "014_v2_identity"], [15, "015_v2_questionnaires_portal"]]) {
      if (through < number) continue;
      const applied = await client.query("SELECT 1 FROM adtis.schema_migration WHERE version=$1", [file]);
      if (!applied.rowCount) await client.query(readFileSync(new URL(`../db/${file}.sql`, import.meta.url), "utf8"));
    }
    await client.query("RESET ROLE");

    await client.query(
      `REVOKE CREATE ON DATABASE ${client.escapeIdentifier(database)} FROM app_migrator`,
    );
    await client.query("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
    // Also repair previously created functions, including installations already at 013.
    await client.query(
      "REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis FROM PUBLIC",
    );
    await client.query(
      `GRANT USAGE ON SCHEMA adtis TO app_api; GRANT SELECT ON adtis.app_user,adtis.schema_migration TO app_api; GRANT SELECT,INSERT ON adtis.startup TO app_api; GRANT SELECT,INSERT,UPDATE ON adtis.analysis,adtis.score,adtis.red_flag TO app_api; GRANT SELECT,INSERT ON adtis.analysis_comment,adtis.audit_event TO app_api; GRANT INSERT ON adtis.outbox_event TO app_api; GRANT SELECT,INSERT ON adtis.idempotency_record TO app_api; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA adtis TO app_api; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA adtis TO app_api; ALTER ROLE app_api SET search_path=adtis,pg_catalog; ALTER ROLE app_api SET statement_timeout='5s'; ALTER ROLE app_api SET idle_in_transaction_session_timeout='10s'; ALTER ROLE app_api CONNECTION LIMIT 20;`,
    );
    if (
      (
        await client.query(
          "SELECT to_regprocedure('adtis.auth_credential(text)') AS auth",
        )
      ).rows[0].auth
    )
      await client.query(`
    REVOKE ALL ON FUNCTION adtis.auth_credential(text), adtis.auth_create_session(text,text,text), adtis.auth_session(text), adtis.auth_revoke_session(text), adtis.cleanup_admin_sessions()
    FROM PUBLIC, app_api
  `);
    const protectedAuthFunctions = await client.query("SELECT p.oid::regprocedure::text AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' AND p.proname LIKE 'v2_auth_%'");
    for (const { signature } of protectedAuthFunctions.rows) {
      await client.query(`REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC, app_api; GRANT EXECUTE ON FUNCTION ${signature} TO app_auth`);
    }
    await client.query("COMMIT");
    console.log(
      `Migrações 001 a ${String(through).padStart(3, "0")} verificadas. DDL executado como app_migrator; API isolada como app_api.`,
    );
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { connection } = await import("../server/config.mjs");
  const client = new pg.Client(connection(true));
  await client.connect();
  try {
    await migrate(client, {
      appPassword: process.env.DB_APP_PASSWORD,
      authPassword: process.env.DB_AUTH_PASSWORD,
    });
  } finally {
    await client.end();
  }
}
