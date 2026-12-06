import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";
const company = "00000000-0000-4000-8000-000000000001";
const session = {
  activeContext: { type: "INTERNAL" },
  capabilities: [
    "superadmin.manage",
    "environment.read",
    "account.read",
    "account.review",
    "registry.lookup",
  ].map((action) => ({
    action,
    context: "INTERNAL",
    scope: { type: "GLOBAL" },
  })),
};
const portal = {
  portal_id: "portal-1",
  slug: "fixture",
  client_name: "Cliente de teste",
  title: "Portal de teste",
  published: true,
  access_mode: "PIN",
  modules: { journey: true },
  custom_kpis: [],
  pinned_notices: [],
};
const fixtures = {
  "/api/audit-events": {
    items: [
      {
        id: "SECURITY:1",
        source: "SECURITY",
        action: "ACCOUNT_EDITED",
        actor_name: "Maria",
        actor_id: "maria",
        created_at: "2026-12-04T03:30:00Z",
        target: "conta",
        details: { apiKey: "NEVER_RENDER_FIXTURE_SECRET", safe: "Preservado" },
      },
      {
        id: "OPERATIONAL:2",
        source: "OPERATIONAL",
        action: "RESULT_PUBLISHED",
        actor_name: "João",
        created_at: "2026-12-03T10:30:00Z",
        target: "resultado",
      },
    ],
  },
  "/api/health": { status: "ok", database: "fixture" },
  "/api/environment/operations": { requests: 5 },
  "/api/environment/database": { tlsVerified: true },
  "/api/communication/operations": { items: [] },
  "/api/analytics/go-runtime": { available: false },
  "/api/v2/institution": {
    revision: 4,
    name: "Instituição de teste",
    supportEmail: "support@example.invalid",
  },
  "/api/analytics/approvals": {
    items: [
      {
        request_id: "approval-1",
        action_type: "MASS_LGPD_EXPORT",
        requested_by: "other",
        status: "PENDING",
      },
    ],
  },
  "/api/v2/reports": { items: [], mode: "current" },
  "/api/identity/mailbox-requests": {
    items: [{ id: company, protocol: "TEST-1", state: "RECEIVED" }],
  },
  ["/api/identity/mailbox-requests/" + company]: {
    id: company,
    protocol: "TEST-1",
    state: "RECEIVED",
    revision: 7,
    events: [],
    responsibles: [],
  },
  "/api/analytics/client-portals": {
    items: [portal],
    module_catalog: [
      { key: "journey", label: "Jornada", description: "Jornada de teste" },
    ],
  },
  "/api/analytics/evaluation/workbench": { startups: [] },
  "/api/analytics/email/overview": {
    settings: {
      brand_name: "Marca",
      support_email: "support@example.invalid",
      reply_to_email: "reply@example.invalid",
      default_footer: "Rodapé",
      provider_mode: "sandbox_log",
    },
    templates: [
      {
        template_key: "INVITE",
        name: "Convite",
        subject: "Assunto",
        heading: "Título",
        body_intro: "Texto",
        cta_label: "Abrir",
      },
    ],
    logs: [],
  },
  "/api/environment/integrations": {
    items: [{ id: "cnpj", name: "CNPJ", status: "UNVERIFIED" }],
    management: {
      revision: 3,
      enabled: { cnpj: true },
      delivery: { pending: 1 },
    },
  },
  "/api/identity/registration-metrics": { periodDays: 30, requests: 2 },
  "/api/analytics/jobs": {
    jobs: [
      {
        job_key: "fixture",
        name: "Rotina de teste",
        enabled: true,
        interval_minutes: 60,
      },
    ],
    runs: [],
    summary: { total: 1 },
  },
  "/api/analytics/sla-summary": {
    over_sla_count: 0,
    bottlenecks: [],
    sector_benchmark: [],
    child_sector_benchmark: [],
  },
  "/api/analytics/webhooks": {
    items: [
      {
        webhook_id: "wh-1",
        name: "Webhook de teste",
        active: true,
        target_url: "https://example.invalid/hook",
        signing_secret_preview: "masked",
      },
    ],
  },
  "/api/analytics/webhooks/deliveries": { items: [] },
  "/api/disec/methods": { items: [] },
};
const expected = {
  audit: ["/api/audit-events"],
  health: [
    "/api/health",
    "/api/environment/operations",
    "/api/environment/database",
    "/api/analytics/go-runtime",
    "/api/communication/operations",
  ],
  institution: ["/api/v2/institution"],
  approvals: ["/api/analytics/approvals"],
  reports: ["/api/v2/reports"],
  mailboxes: ["/api/identity/mailbox-requests"],
  client_portals: [
    "/api/analytics/client-portals",
    "/api/analytics/evaluation/workbench",
  ],
  email_center: ["/api/analytics/email/overview"],
  bulk_import: [],
  integrations: [
    "/api/environment/integrations",
    "/api/identity/registration-metrics",
  ],
  scheduler: ["/api/analytics/jobs", "/api/analytics/go-runtime"],
  sla_benchmark: ["/api/analytics/sla-summary"],
  webhooks: ["/api/analytics/webhooks", "/api/analytics/webhooks/deliveries"],
  inspect: [
    "/api/disec/methods",
    "/api/environment/database",
    "/api/environment/operations",
    "/api/environment/integrations",
    "/api/identity/registration-metrics",
  ],
};

test("fourteen administrative pages load only their resources; preserved actions use mocked APIs", async () => {
  const bundled = await build({
    stdin: {
      contents: `import React from 'react';import{createRoot}from'react-dom/client';import{ADMIN_PAGE_LOADERS}from'./web-analytics/src/modules/admin/index.ts';const root=createRoot(document.getElementById('root'));window.renderAdmin=async(id,props)=>{root.render(null);if(!id)return;const{default:Page}=await ADMIN_PAGE_LOADERS[id]();root.render(React.createElement(Page,{...props,key:id+':'+Math.random()}));};`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    format: "iife",
    logLevel: "silent",
  });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const requests = [],
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<div id="root"></div><script src="/bundle.js"></script>',
      });
    if (url.pathname === "/bundle.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: bundled.outputFiles[0].text,
      });
    if (!url.pathname.startsWith("/api/"))
      throw Error("Unexpected browser request: " + url.pathname);
    const method = request.method(),
      body = request.postDataJSON();
    requests.push({
      path: url.pathname,
      query: url.searchParams.toString(),
      method,
      body,
      headers: request.headers(),
    });
    let data = fixtures[url.pathname] || {};
    if (method !== "GET")
      data = url.pathname.endsWith("test-send")
        ? {
            preview: {
              subject: "Prévia de teste",
              html: "<p>Prévia</p>",
              text: "Prévia",
            },
          }
        : url.pathname.endsWith("client-portals/portal-1") ||
            url.pathname.endsWith("client-portals")
          ? { portal }
          : { retried: 0 };
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  try {
    await page.goto("http://localhost/");
    async function render(id, props = {}) {
      requests.length = 0;
      await page.evaluate(
        ({ id, props, session }) =>
          window.renderAdmin(id, { session, ...props }),
        { id, props, session },
      );
      await page.locator("h2").waitFor();
      if (expected[id].length)
        await page.waitForFunction(
          (count) =>
            performance
              .getEntriesByType("resource")
              .filter((x) => x.name.includes("/api/")).length >= count,
          0,
        );
      await page.waitForTimeout(70);
    }
    for (const [id, paths] of Object.entries(expected)) {
      await render(id);
      assert.deepEqual(
        [...new Set(requests.map((r) => r.path))].sort(),
        [...paths].sort(),
        id + " loads exactly its resources",
      );
    }
    await render("audit");
    assert.equal(
      await page
        .locator("tbody strong")
        .filter({ hasText: "Conta atualizada" })
        .count(),
      1,
    );
    await page.getByLabel("Usuário ou identificador").fill("maria");
    assert.equal(await page.locator("tbody tr").count(), 1);
    await page.getByText("Examinar evento", { exact: true }).click();
    assert.equal(
      await page.getByText("Preservado", { exact: true }).count(),
      1,
    );
    assert.ok(
      !(await page.locator("body").innerText()).includes(
        "NEVER_RENDER_FIXTURE_SECRET",
      ),
    );
    await page.getByLabel("Desde", { exact: true }).fill("2026-12-05");
    assert.equal(await page.locator("tbody tr").count(), 0);
    await render("reports", { reportCompanyId: company });
    assert.ok(
      requests.some(
        (r) =>
          r.path === "/api/v2/reports" &&
          new URLSearchParams(r.query).get("ids") === company,
      ),
    );
    await page.getByLabel("Exibição").selectOption("history");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await page.waitForTimeout(40);
    assert.ok(
      (
        await page
          .getByRole("link", { name: "Exportar CSV" })
          .getAttribute("href")
      ).includes("ids=" + company),
    );
    await render("client_portals");
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await page.getByLabel("Título Exibido no Painel").fill("Título atualizado");
    await page
      .getByRole("button", { name: "Atualizar Painel do Cliente" })
      .click();
    await page.waitForTimeout(40);
    const update = requests.find((r) => r.method === "PUT");
    assert.equal(update.body.title, "Título atualizado");
    assert.equal(update.body.access_mode, "PIN");
    assert.ok(!("access_pin" in update.body));
    await page.getByRole("button", { name: "Pausar", exact: true }).click();
    await page.waitForTimeout(40);
    assert.ok(
      requests.some((r) => r.method === "PUT" && r.body.published === false),
    );
    await page.getByRole("button", { name: "Excluir", exact: true }).click();
    await page.waitForTimeout(40);
    assert.ok(requests.some((r) => r.method === "DELETE"));
    await render("email_center");
    await page.getByRole("button", { name: "Pré-visualizar HTML" }).click();
    await page.getByTitle("Pré-visualização de e-mail transacional").waitFor();
    assert.ok(
      requests.some(
        (r) => r.path.endsWith("test-send") && r.body.previewOnly === true,
      ),
    );
    await page
      .getByRole("button", { name: "Salvar Política de E-mail" })
      .click();
    await page.waitForTimeout(40);
    assert.ok(
      requests.some(
        (r) => r.method === "PUT" && r.body.provider_mode === "sandbox_log",
      ),
    );
    await page
      .getByRole("button", { name: "Salvar Template", exact: true })
      .click();
    await page.waitForTimeout(40);
    assert.ok(
      requests.some(
        (r) =>
          r.path.endsWith("templates/INVITE") && r.body.subject === "Assunto",
      ),
    );
    await page.getByRole("button", { name: /Reprocessar Falhas/ }).click();
    await page.waitForTimeout(40);
    assert.ok(requests.some((r) => r.path.endsWith("retry-failed")));
    await render("mailboxes", { mailboxRequestId: company });
    await page.getByText("Iniciar análise", { exact: true }).first().click();
    const action = page
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: "Iniciar análise" }) });
    await action
      .getByLabel("Confirme sua senha para esta ação")
      .fill("fixture-only");
    await action.getByRole("button", { name: "Iniciar análise" }).click();
    await page.waitForTimeout(50);
    const mailbox = requests.find((r) => r.path.endsWith("/action"));
    assert.equal(mailbox.body.action, "START_REVIEW");
    assert.equal(mailbox.body.revision, 7);
    assert.ok(mailbox.headers["idempotency-key"]);
    assert.ok(!("password" in mailbox.body));
    await render("integrations");
    await page.getByLabel("Período das solicitações").selectOption("7");
    await page.waitForTimeout(40);
    assert.ok(requests.some((r) => r.query === "days=7"));
    await render("approvals");
    await page.getByRole("button", { name: "Aprovar", exact: true }).click();
    await page.waitForTimeout(40);
    assert.ok(requests.some((r) => r.body?.status === "APPROVED"));
    await render("scheduler");
    await page
      .getByRole("button", { name: "Executar Agora", exact: true })
      .click();
    await page.waitForTimeout(40);
    assert.ok(requests.some((r) => r.path.endsWith("/fixture/run")));
    await render("webhooks");
    await page.getByRole("button", { name: "Testar disparo" }).click();
    await page.waitForTimeout(40);
    assert.ok(requests.some((r) => r.path.endsWith("/wh-1/test")));
    await render("bulk_import");
    await page
      .getByLabel("Conteúdo CSV para validar ou importar")
      .fill("Nome;Setor;Cidade\nEmpresa real a validar;Tecnologia;Fortaleza");
    await page.getByRole("button", { name: "Pré-validar linhas" }).click();
    await page.waitForTimeout(40);
    assert.ok(
      requests.some(
        (r) =>
          r.path === "/api/startups/bulk-validate" && r.body.rows.length === 1,
      ),
    );
    assert.deepEqual(
      errors,
      [],
      "no runtime errors while mounting pages and using actions",
    );
  } finally {
    await browser.close();
  }
});
