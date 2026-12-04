import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { Script, createContext } from "node:vm";
import { canOpenPage, pagePermissions } from "../frontend/src/access/session-ui.js";
import { routeContract } from "../server/authorization.mjs";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";

function makeReq({ method = "GET", url = "/", body, headers = {} } = {}) {
  const payload = body === undefined ? [] : [Buffer.from(typeof body === "string" ? body : JSON.stringify(body))];
  const req = Readable.from(payload);
  req.method = method;
  req.url = url;
  req.headers = { ...headers };
  req.setTimeout = () => req;
  return req;
}

function makeRes() {
  let statusCode = 200;
  let headers = {};
  const chunks = [];
  return {
    setTimeout() { return this; },
    writeHead(status, hdrs = {}) {
      statusCode = status;
      headers = { ...hdrs };
    },
    write(chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    },
    end(chunk) {
      if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    },
    get statusCode() { return statusCode; },
    get headers() { return headers; },
    get text() { return Buffer.concat(chunks).toString("utf8"); },
    json() { return JSON.parse(this.text); },
  };
}

test("frontend/index.html contém exclusivamente as 8 rotas aprovadas na sidebar única", async () => {
  const html = await readFile(new URL("../frontend/index.html", import.meta.url), "utf8");
  const navMatch = html.match(/<nav class="adtis-navigation" id="adtis-menu"[\s\S]*?<\/nav>/);
  assert.ok(navMatch, "barra de navegação principal deve existir");
  const navHtml = navMatch[0];
  const views = [...navHtml.matchAll(/data-adtis-view="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(views, [
    "visao",
    "analises",
    "pessoas",
    "ranking",
    "acompanhamento",
    "diagnostico",
    "analytics",
    "administracao",
  ]);

  for (const forbidden of ["metodologia", "laboratorio", "adtis-admin-menu"]) {
    assert.equal(navHtml.includes(forbidden), false, `módulo não autorizado na navegação: ${forbidden}`);
  }
  assert.equal(html.includes('id="administracao"'), false);
  assert.equal(html.includes('id="metodologia"'), false);
  assert.equal(html.includes('id="laboratorio-inovacao"'), false);
  assert.ok(html.includes('id="acompanhamento-empresarial"'));
  assert.ok(html.includes('id="web-analytics"'));
});

test("navegacao.js mapeia exclusivamente as 8 visões da sidebar única", async () => {
  const src = await readFile(new URL("../frontend/src/shell/scripts/navegacao.js", import.meta.url), "utf8");
  for (const forbidden of ["metodologia", "laboratorio"]) {
    assert.equal(src.includes(forbidden), false, `roteamento legado inesperado: ${forbidden}`);
  }
  assert.ok(src.includes("acompanhamento-empresarial"));
  assert.ok(src.includes("diagnostico-empresarial"));
  assert.ok(src.includes("administracao-disec"));
  const MockCustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  const win = {
    location: { hash: "#web-analytics" },
    scrollTo() {},
    addEventListener() {},
    dispatchEvent() {},
    CustomEvent: MockCustomEvent,
  };
  const state = {
    window: win,
    CustomEvent: MockCustomEvent,
    document: {
      readyState: "complete",
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    history: { replaceState() {} },
  };
  createContext(state);
  new Script(src, { filename: "frontend/src/shell/scripts/navegacao.js" }).runInContext(state);
  assert.equal(typeof win.adtisMostrarPainel, "function");
  assert.equal(typeof win.adtisRevalidateNavigation, "function");
});

test("session-ui.js restringe Web Analytics ao contexto INTERNAL com superadmin.manage", () => {
  const superadminSession = {
    activeContext: { type: "INTERNAL" },
    capabilities: [{ context: "INTERNAL", action: "superadmin.manage" }],
  };
  const analystSession = {
    activeContext: { type: "INTERNAL" },
    capabilities: [{ context: "INTERNAL", action: "evaluation.read" }],
  };
  const enterpriseSession = {
    activeContext: { type: "ENTERPRISE" },
    capabilities: [{ context: "INTERNAL", action: "superadmin.manage" }],
  };

  assert.equal(canOpenPage(superadminSession, "analytics"), true);
  // Administrative management is not an implicit grant to read business data.
  for (const [page, actions] of Object.entries(pagePermissions)) {
    assert.equal(canOpenPage(superadminSession, page), actions.includes("superadmin.manage"),
      `Acesso a ${page} deve seguir ações explicitamente concedidas`);
  }
  const allExplicitActions = [...new Set(Object.values(pagePermissions).flat())];
  const allModulesSession = {
    ...superadminSession,
    capabilities: allExplicitActions.map(action => ({ context: "INTERNAL", action })),
  };
  for (const page of Object.keys(pagePermissions)) {
    assert.equal(canOpenPage(allModulesSession, page), true,
      `O módulo ${page} deve aceitar a ação explicitamente concedida`);
  }
  assert.equal(canOpenPage(superadminSession, "inexistente"), false);
  assert.equal(canOpenPage(analystSession, "analytics"), false);
  assert.equal(canOpenPage(enterpriseSession, "analytics"), false);
  assert.equal(canOpenPage(enterpriseSession, "overview"), false);
});

test("authorization.mjs exige superadmin.manage em /api/analytics/* protegidas e mantém ingestão pública", () => {
  assert.equal(routeContract("POST /api/analytics/events"), null);
  assert.deepEqual(routeContract("GET /api/analytics/overview"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("GET /api/analytics/stream"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("POST /api/analytics/prototype/seed"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("DELETE /api/analytics/prototype"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("POST /api/analytics/reports"), { action: "superadmin.manage" });
});

test("analyticsHandler ingere eventos, gera protótipo, salva visões, valida operações e exporta CSV", async () => {
  const analytics = createAnalyticsHandler();
  const actor = { id: "sa-1", login: "superadmin@adtis.org.br", role: "ADMIN", mfaAuthenticated: true };

  // 1. Public event ingestion
  const ingestRes = makeRes();
  await analytics.handlePublicEventIngestion(
    makeReq({
      method: "POST",
      url: "/api/analytics/events",
      body: {
        event_id: "evt_test_01",
        event_name: "page_view",
        schema_version: "1.0",
        occurred_at: new Date().toISOString(),
        system: "adtis_principal",
        service: "adtis-shell-web",
        environment: "production",
        session_id: "sess_test_01",
        page_id: "/visao",
        trace_id: "tr_test_01",
        origin: "real_telemetry",
        properties: { device_type: "desktop" },
      },
    }),
    ingestRes,
  );
  assert.equal(ingestRes.statusCode, 202);
  assert.equal(ingestRes.json().accepted, 1);

  // 2. Seed prototype data
  const seedRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/prototype/seed",
    req: makeReq({ method: "POST", url: "/api/analytics/prototype/seed" }),
    res: seedRes,
    actor,
  });
  assert.equal(seedRes.statusCode, 200);
  assert.ok(seedRes.json().eventsCreated > 0);

  // 3. Overview snapshot
  const overviewRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/overview",
    req: makeReq({ method: "GET", url: "/api/analytics/overview?system=all&period=24h" }),
    res: overviewRes,
    actor,
  });
  assert.equal(overviewRes.statusCode, 200);
  const overview = overviewRes.json();
  assert.equal(overview.counts.real_events, 1);
  assert.ok(overview.counts.prototype_events > 0);
  assert.equal(overview.kpis.pageviews, 1, 'prototype events must never inflate the default operational KPI');
  assert.ok(overview.recent_events.every(event => event.origin === 'real_telemetry'));
  assert.equal(overview.infra.postgres_connections_used, null, 'unknown database usage must not be fabricated');
  assert.equal(overview.services.find(s => s.system === 'sistema_filho').p95_ms, null, 'unobserved latency must not be fabricated');

  assert.ok(overview.funnel_steps.every(step => step.median_seconds === null), 'unmeasured funnel timings must be null');
  assert.ok(overview.top_pages.every(page => page.avg_engagement_sec === null), 'unmeasured engagement must be null');

  // 4. Generate & download CSV report
  const createRepRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/reports",
    req: makeReq({
      method: "POST",
      url: "/api/analytics/reports",
      body: { scope: "visao_global_completa", format: "CSV", filters: { includePrototype: true } },
    }),
    res: createRepRes,
    actor,
  });
  assert.equal(createRepRes.statusCode, 201);
  const reportId = createRepRes.json().report.report_id;

  const dlRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: `/api/analytics/reports/${reportId}/download`,
    req: makeReq({ method: "GET", url: `/api/analytics/reports/${reportId}/download` }),
    res: dlRes,
    actor,
  });
  assert.equal(dlRes.statusCode, 200);
  assert.match(dlRes.headers["Content-Type"], /text\/csv/);
  assert.ok(dlRes.text.includes("event_id,occurred_at"));

  // 5. Save custom view
  const viewRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/views",
    req: makeReq({
      method: "POST",
      url: "/api/analytics/views",
      body: { name: "Visão Teste V4", widgets: [] },
    }),
    res: viewRes,
    actor,
  });
  assert.equal(viewRes.statusCode, 200);
  assert.equal(viewRes.json().view.name, "Visão Teste V4");

  // 6. Validate connectivity test target allowlist
  const badConnRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/operations/connectivity-test",
    req: makeReq({
      method: "POST",
      url: "/api/analytics/operations/connectivity-test",
      body: { target: "invalid_host" },
    }),
    res: badConnRes,
    actor,
  });
  assert.equal(badConnRes.statusCode, 400);

  const okConnRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/operations/connectivity-test",
    req: makeReq({
      method: "POST",
      url: "/api/analytics/operations/connectivity-test",
      body: { target: "postgres_pool" },
    }),
    res: okConnRes,
    actor,
  });
  assert.equal(okConnRes.statusCode, 200);
  assert.equal(okConnRes.json().reachable, true);

  // 7. Clear prototype data
  const clearRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/prototype",
    req: makeReq({ method: "DELETE", url: "/api/analytics/prototype" }),
    res: clearRes,
    actor,
  });
  assert.equal(clearRes.statusCode, 200);
  assert.equal(analytics.store.events.length, 1);
});
