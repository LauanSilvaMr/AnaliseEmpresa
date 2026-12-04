/**
 * Migrações de primeiro deploy e upgrades.
 * Executa os runners oficiais na ordem; cada um gerencia sua transação
 * e registra as versões já aplicadas, sem limpar nem popular o banco.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

for (const script of ["migrate.mjs", "migrate-analytics.mjs"]) {
  const result = spawnSync(
    process.execPath,
    [resolve(import.meta.dirname, script)],
    { stdio: "inherit", env: process.env, timeout: 600_000 },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw Error("MIGRATION_FAILED: " + script + " (" + (result.status ?? result.signal) + ")");
  }
}
console.log("Migrações de núcleo e Analytics verificadas.");
