/**
 * Runner transacional das migrações do módulo Web Analytics Global (PostgreSQL LISTEN/NOTIFY + histórico durável).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";

export const analyticsMigrations = [
  "001_web_analytics_realtime",
  "002_web_analytics_rollups",
  "003_child_alerts",
  "004_child_questions",
  "005_child_question_versions_and_conditions",
  "006_webhooks_and_rate_limits",
  "007_maker_checker_approvals",
  "008_email_outbox_and_templates",
  "009_hourly_scheduler",
  "010_client_portals",
  "011_client_portal_projection_and_pin",
];

export async function migrateAnalytics(client) {
  await client.query("BEGIN");
  try {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('adtis:analytics:migrate'))",
    );
    const hasTable = await client.query(
      "SELECT to_regclass('analytics.schema_migrations') AS name",
    );
    const applied = new Set();
    if (hasTable.rows[0]?.name) {
      const existing = await client.query(
        "SELECT version FROM analytics.schema_migrations",
      );
      for (const row of existing.rows) applied.add(row.version);
    }

    const newlyApplied = [];
    for (const version of analyticsMigrations) {
      if (applied.has(version)) continue;
      const sql = readFileSync(
        new URL(`../db/analytics/${version}.sql`, import.meta.url),
        "utf8",
      );
      const checksum = createHash("sha256").update(sql).digest("hex");
      await client.query(sql);
      await client.query(
        `INSERT INTO analytics.schema_migrations(version, checksum)
         VALUES ($1, $2)
         ON CONFLICT (version) DO UPDATE SET checksum = EXCLUDED.checksum`,
        [version, checksum],
      );
      newlyApplied.push(version);
    }

    await client.query("COMMIT");
    return { total: analyticsMigrations.length, newlyApplied };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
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
    const result = await migrateAnalytics(client);
    console.log(
      `Migrações do Web Analytics concluídas (${result.total} totais, ${result.newlyApplied.length} aplicadas nesta execução).`,
    );
  } finally {
    await client.end();
  }
}
