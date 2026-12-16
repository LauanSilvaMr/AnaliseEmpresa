import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DASHBOARDS } from "../frontend/src/shell/dashboard-registry.js";
// Os módulos administrativos (inclusive SLA e Benchmarking) foram removidos do painel; ver
// docs/funcionalidades-removidas/PROMPT-RECONSTRUCAO.md. O App só carrega os destinos independentes que sobraram.
test("every independent dashboard in the registry has exactly one page in the App, and no page lacks a destination", () => {
  const app = readFileSync("web-analytics/src/App.tsx", "utf8");
  const block = app.slice(app.indexOf("const PAGE_LOADERS = {"), app.indexOf("};", app.indexOf("const PAGE_LOADERS = {")));
  const loaders = [...block.matchAll(/^\s{2}(\w+): \(\) => import\(/gm)].map((m) => m[1]).sort();
  const independent = DASHBOARDS.filter((d) => !d.protected).map((d) => d.id).sort();
  assert.deepEqual(loaders, independent);
  assert.deepEqual(independent, ["acompanhamento", "analytics", "comunicados", "diagnostico", "empresas", "ranking", "usuarios"]);
});
