/**
 * GUIA DE LEITURA — scripts/migrate.mjs
 * Função: Aplicação ordenada e transacional das migrações, com papéis separados.
 * Efeitos: Altera estruturas e permissões usando credenciais de migração; registra versões aplicadas.
 * Manutenção: Acrescentar novas migrações ao final. Nunca editar uma migração publicada para modificar
 *   uma instalação existente.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import pg from "pg";
import {migrationNames,latestMigration} from "./migration-catalog.mjs";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Caller supplies a connected client: disposable validation can pin its transport.
export async function migrate(
  client,
  { appPassword, authPassword, through = latestMigration },
) {
  if (!Number.isInteger(through)||through<13||through>latestMigration) throw Error("Unsupported migration target.");
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('adtis:migrate'))",
    );
    const technicalRoles=await client.query("SELECT r.rolname,r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication AS elevated,EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS memberships,r.rolcanlogin FROM pg_roles r WHERE r.rolname=ANY($1)",[["app_api","app_auth","app_migrator","app_worker","app_leitor"]]);
    if(technicalRoles.rows.some(r=>r.elevated||r.memberships||(["app_migrator","app_leitor"].includes(r.rolname)&&r.rolcanlogin)))throw Error("UNSAFE_TECHNICAL_ROLE: flags or memberships outside the installation contract.");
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
    // Existing passwords are never rotated by a migration reapplication.

    await client.query(
      "ALTER ROLE app_api NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT",
    );
    if (!/^[a-f0-9]{64}$/.test(authPassword || ""))
      throw Error(
        "DB_AUTH_PASSWORD deve ser um segredo hexadecimal de 32 bytes.",
      );
    const authExists = (
      await client.query("SELECT 1 FROM pg_roles WHERE rolname='app_auth'")
    ).rowCount;
    if (!authExists)
      await client.query(
        `CREATE ROLE app_auth LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${authPassword}'`,
      );
    await client.query(
      `ALTER ROLE app_auth WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`,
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
    for (const version of migrationNames.slice(13)) {
      if (
        Number(version.slice(0, 3)) <= through &&
        !(
          await client.query(
            "SELECT 1 FROM adtis.schema_migration WHERE version=$1",
            [version],
          )
        ).rowCount
      )
        await client.query(
          readFileSync(
            new URL("../db/" + version + ".sql", import.meta.url),
            "utf8",
          ),
        );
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
      `GRANT USAGE ON SCHEMA adtis TO app_api; GRANT SELECT ON adtis.app_user,adtis.schema_migration TO app_api; GRANT SELECT,INSERT ON adtis.startup TO app_api; GRANT SELECT,INSERT,UPDATE ON adtis.analysis,adtis.score,adtis.red_flag TO app_api; GRANT SELECT,INSERT ON adtis.analysis_comment,adtis.audit_event TO app_api; GRANT INSERT ON adtis.outbox_event TO app_api; GRANT SELECT,INSERT ON adtis.idempotency_record TO app_api; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA adtis TO app_api; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA adtis TO app_api; ALTER ROLE app_api SET search_path=adtis,pg_catalog,pg_temp; ALTER ROLE app_api SET statement_timeout='5s'; ALTER ROLE app_api SET idle_in_transaction_session_timeout='10s'; ALTER ROLE app_api CONNECTION LIMIT 20;`,
    );
    await client.query(`
    REVOKE ALL ON FUNCTION adtis.auth_credential(text), adtis.auth_create_session(text,text,text), adtis.auth_session(text), adtis.auth_revoke_session(text), adtis.cleanup_admin_sessions()
    FROM PUBLIC, app_api
  `);
    // Final allowlist repairs the historical broad function grant above.
    if (through >= 17)
      await client.query(
        readFileSync(
          new URL("../db/runtime-grants.sql", import.meta.url),
          "utf8",
        ),
      );
    await client.query("COMMIT");
    console.log(
      `Migrações 001 a ${through} verificadas. DDL executado como app_migrator; API isolada como app_api.`,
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
  const through = process.argv.includes("--through-013") ? 13 : latestMigration;
  const { connection } = await import("../server/config.mjs");
  const client = new pg.Client(connection(true));
  await client.connect();
  try {
    await migrate(client, {
      appPassword: process.env.DB_APP_PASSWORD,
      authPassword: process.env.DB_AUTH_PASSWORD,
      through,
    });
  } finally {
    await client.end();
  }
}
