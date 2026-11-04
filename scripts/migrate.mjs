import pg from "pg";
import { readFileSync } from "node:fs";
import { connection } from "../server/config.mjs";
const client = new pg.Client(connection(true));
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(hashtext('adtis:migrate'))");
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
  const exists = await client.query(
    "SELECT 1 FROM pg_roles WHERE rolname='app_api'",
  );
  // A generated hexadecimal password is quoted defensively; never logged.
  const password = process.env.DB_APP_PASSWORD;
  if (!/^[a-f0-9]{64}$/.test(password || ""))
    throw Error("Expected generated local application password.");
  if (!exists.rowCount)
    await client.query(
      `CREATE ROLE app_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${password}'`,
    );
  else await client.query(`ALTER ROLE app_api PASSWORD '${password}'`);
  await client.query(
    `GRANT USAGE ON SCHEMA adtis TO app_api; GRANT SELECT ON adtis.app_user TO app_api; GRANT SELECT,INSERT ON adtis.startup TO app_api; GRANT SELECT,INSERT,UPDATE ON adtis.analysis,adtis.score,adtis.red_flag TO app_api; GRANT SELECT,INSERT ON adtis.analysis_comment,adtis.audit_event TO app_api; GRANT INSERT ON adtis.outbox_event TO app_api; GRANT SELECT,INSERT ON adtis.idempotency_record TO app_api; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA adtis TO app_api; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA adtis TO app_api; ALTER ROLE app_api SET search_path=adtis,pg_catalog; ALTER ROLE app_api SET statement_timeout='5s'; ALTER ROLE app_api SET idle_in_transaction_session_timeout='10s'; ALTER ROLE app_api CONNECTION LIMIT 20;`,
  );
  await client.query("COMMIT");
  console.log(
    "Migrações 001 a 003 aplicadas/verificadas. Papel app_api sem privilégios de superusuário.",
  );
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  await client.end();
}
