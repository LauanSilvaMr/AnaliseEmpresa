import assert from "node:assert/strict";
import { testRuntime } from "./v2-test-runtime.mjs";
import { databaseStatus } from "../server/database-status.mjs";
import { migrationNames } from "../scripts/migration-catalog.mjs";
const ctx = await testRuntime(process.argv[2]);
const latest = migrationNames.at(-1),
  old = process.env.ADTIS_V2_ENABLED;
try {
  process.env.ADTIS_V2_ENABLED = "false";
  await ctx.root.query("DELETE FROM adtis.schema_migration WHERE version=$1", [
    latest,
  ]);
  const report = await databaseStatus(ctx.runtime, { integrated: true });
  assert.equal(
    report.checks.find((c) => c.id === "migrations")?.status,
    "failed",
    "catálogo completo deve ser exigido mesmo quando o processo CLI não habilitou V2",
  );
  assert.ok(
    report.checks.find((c) => c.id === "migrations").detail.includes(latest),
  );
  console.log(
    "PASS DATABASE_CATALOG: diagnóstico identifica a migração pendente pelo nome",
  );
} finally {
  await ctx.root.query(
    "INSERT INTO adtis.schema_migration(version) VALUES($1) ON CONFLICT DO NOTHING",
    [latest],
  );
  process.env.ADTIS_V2_ENABLED = old;
  await ctx.close();
}
