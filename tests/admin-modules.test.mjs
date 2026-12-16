import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { createRequire } from "node:module";
// Todos os módulos administrativos foram removidos do painel, inclusive SLA e Benchmarking
// (ver docs/funcionalidades-removidas/PROMPT-RECONSTRUCAO.md). Só o utilitário shared.tsx continua.
const REMOVED_PAGES = ["ApiInspectionPage","WebhooksPage","AutomationPage","IntegrationsPage","InstitutionalMailboxPage","ClientPortalsPage","EmailDeliveryPage","BulkImportPage","AuditSecurityPage","OperationalHealthPage","InstitutionPage","ApprovalsPage","OfficialReportsPage","SlaBenchmarkPage"];
test("no administrative page or page loader remains in the panel", () => {
  assert.equal(existsSync("web-analytics/src/modules/admin/index.ts"), false, "admin page loader registry was removed");
  for (const name of REMOVED_PAGES)
    assert.equal(existsSync(`web-analytics/src/modules/admin/${name}.tsx`), false, `${name} foi removida`);
  assert.equal(existsSync("web-analytics/src/components/PeopleGovernanceHub.tsx"), false);
  assert.doesNotMatch(readFileSync("web-analytics/src/App.tsx", "utf8"), /ADMIN_PAGE_LOADERS|modules\/admin'|PeopleInvitationsPage/);
});

async function loadTypescript(path) {
  const result = await build({
    entryPoints: [path],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    logLevel: "silent",
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", result.outputFiles[0].text)(
    createRequire(import.meta.url),
    module,
    module.exports,
  );
  return module.exports;
}
test("technical diagnostics omit nested secrets while retaining facts and enforce global action scopes", async () => {
  const { diagnosticJson, canAdminAction } = await loadTypescript(
    "web-analytics/src/modules/admin/shared.tsx",
  );
  assert.deepEqual(
    JSON.parse(
      diagnosticJson({
        safe: 5,
        nested: {
          apiKey: "private",
          accessToken: "private",
          password: "private",
          count: 0,
        },
      }),
    ),
    { safe: 5, nested: { count: 0 } },
  );
  const capability = {
    action: "account.review",
    context: "INTERNAL",
    scope: { type: "GLOBAL" },
  };
  assert.equal(
    canAdminAction(
      { activeContext: { type: "INTERNAL" }, capabilities: [capability] },
      "account.review",
    ),
    true,
  );
  assert.equal(
    canAdminAction(
      { activeContext: { type: "ENTERPRISE" }, capabilities: [capability] },
      "account.review",
    ),
    false,
  );
  assert.equal(
    canAdminAction(
      {
        activeContext: { type: "INTERNAL" },
        capabilities: [{ ...capability, scope: { type: "STARTUP" } }],
      },
      "account.review",
    ),
    false,
  );
});
test("retired standalone administration redirects to canonical routes and preserves only pure helper compatibility", async () => {
  const { legacyAdminDestination } =
    await import("../frontend/src/admin/admin-redirect.js");
  // Relatórios Oficiais foi removido: o link antigo volta ao início.
  assert.equal(
    legacyAdminDestination(
      "?area=reports&empresa=00000000-0000-4000-8000-000000000001",
    ),
    "/",
  );
  assert.equal(
    legacyAdminDestination("?area=filho"),
    "/#diagnostico-empresarial",
  );
  assert.equal(legacyAdminDestination("?area=methods"), "/#metodologia-disec");
  assert.doesNotMatch(
    readFileSync("frontend/pages/administracao-avancada.html", "utf8"),
    /data-tab|id="content"|admin\/admin.js/,
  );
  assert.doesNotMatch(
    readFileSync("frontend/src/admin/admin.js", "utf8"),
    /render|fetch\(|document\./,
  );
  for (const path of [
    "web-analytics/src/components/AdminGovernanceHub.tsx",
    "web-analytics/src/components/NativeAdminAreas.tsx",
  ])
    assert.equal(existsSync(path), false);
});
