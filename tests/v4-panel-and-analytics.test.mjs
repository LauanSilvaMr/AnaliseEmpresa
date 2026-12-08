import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { Script, createContext } from "node:vm";
import { build } from "esbuild";
import { DASHBOARDS, GROUPS } from "../frontend/src/shell/dashboard-registry.js";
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

test("sidebar única contém os 23 módulos em cinco categorias e preserva os seis painéis", async () => {
  const html = await readFile(new URL("../frontend/index.html", import.meta.url), "utf8");
  const nav = html.match(/<nav class="adtis-navigation" id="adtis-menu"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(nav);
  assert.deepEqual([...nav.matchAll(/data-adtis-view="([^"]+)"/g)].map(m=>m[1]), DASHBOARDS.map(d=>d.id));
  assert.deepEqual([...nav.matchAll(/data-nav-group="([^"]+)"/g)].map(m=>m[1]), GROUPS.map(g=>g.id));
  for(const d of DASHBOARDS.filter(d=>d.protected)) assert.ok(html.includes('id="'+d.hash.slice(1)+'"'));
  assert.ok(html.includes('id="institutional-module-view"'));
  assert.equal(nav.includes('data-adtis-view="administracao"'),false);
  assert.equal(html.includes('id="web-analytics-frame"'),false);
});

test("navegação ESM publica o contrato do shell sem iniciar módulo antes da sessão", async () => {
  const bundle=await build({entryPoints:['frontend/src/shell/scripts/navegacao.js'],bundle:true,write:false,format:'iife',platform:'browser'});
  const MockCustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  const win = { location: { hash:'#web-analytics',pathname:'/',search:'' },scrollTo(){},addEventListener(){},dispatchEvent(){},CustomEvent:MockCustomEvent };
  const state = {window:win,location:win.location,CustomEvent:MockCustomEvent,
    document:{getElementById:()=>null,querySelectorAll:()=>[],addEventListener(){}},
    history:{replaceState(){}},setInterval(){return 1;},clearInterval(){},setTimeout,clearTimeout,URLSearchParams,URL};
  createContext(state);
  new Script(bundle.outputFiles[0].text).runInContext(state);
  assert.equal(typeof win.adtisMostrarPainel,'function');
  assert.equal(typeof win.adtisRevalidateNavigation,'function');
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

test("authorization.mjs separa acesso ao analytics de operações de superadmin e mantém ingestão pública", () => {
  assert.equal(routeContract("POST /api/analytics/events"), null);
  assert.deepEqual(routeContract("GET /api/analytics/overview"), { action: "analytics.access", global: true });
  assert.deepEqual(routeContract("GET /api/analytics/stream"), { action: "analytics.access", global: true });
  assert.deepEqual(routeContract("POST /api/analytics/prototype/seed"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("DELETE /api/analytics/prototype"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("POST /api/analytics/reports"), { action: "analytics.access", global: true });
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

test("analytics usa horário real por hora no fuso escolhido, ISO timeseries e não fabrica geo/dispositivo/duração", async () => {
  const analytics = createAnalyticsHandler();
  const actor = { id: "sa-real", login: "superadmin@adtis.org.br", role: "ADMIN", mfaAuthenticated: true };
  const targetAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const partsFortaleza = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Fortaleza",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(targetAt);
  const partsUtc = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(targetAt);
  const wdMap = { Sun: "Dom", Mon: "Seg", Tue: "Ter", Wed: "Qua", Thu: "Qui", Fri: "Sex", Sat: "Sáb" };
  const hrOf = (parts) => {
    const h = Number.parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10);
    return h === 24 ? 0 : h;
  };
  const expDayBrt = wdMap[partsFortaleza.find((p) => p.type === "weekday")?.value || ""];
  const expHrBrt = hrOf(partsFortaleza);
  const expDayUtc = wdMap[partsUtc.find((p) => p.type === "weekday")?.value || ""];
  const expHrUtc = hrOf(partsUtc);

  await analytics.handlePublicEventIngestion(
    makeReq({
      method: "POST",
      url: "/api/analytics/events",
      body: {
        event_id: "evt_real_only_1",
        event_name: "page_view",
        schema_version: "1.0",
        occurred_at: targetAt.toISOString(),
        system: "adtis_principal",
        service: "adtis-shell-web",
        environment: "production",
        session_id: "sess_real_minimal",
        page_id: "/visao",
        trace_id: "tr_real_1",
        origin: "real_telemetry",
        properties: {},
      },
    }),
    makeRes(),
  );

  // Server-side healthcheck & 401 session probe must be ignored, while server action does not create fake browser session
  analytics.recordAdtisAction({ method: "GET", path: "/api/health", statusCode: 429, durationMs: 4, requestId: "req_h" });
  analytics.recordAdtisAction({ method: "GET", path: "/api/session", statusCode: 401, durationMs: 3, requestId: "req_s" });
  analytics.recordAdtisAction({
    method: "POST",
    path: "/api/disec/avaliacoes",
    statusCode: 502,
    durationMs: 25,
    actorId: "usr-real",
    requestId: "req_502_1",
  });
  analytics.recordAdtisAction({
    method: "POST",
    path: "/api/disec/avaliacoes",
    statusCode: 502,
    durationMs: 30,
    actorId: "usr-real",
    requestId: "req_502_2",
  });

  const brtRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/overview",
    req: makeReq({ method: "GET", url: "/api/analytics/overview?system=all&period=24h&timezone=America/Fortaleza" }),
    res: brtRes,
    actor,
  });
  assert.equal(brtRes.statusCode, 200);
  const brt = brtRes.json();

  assert.equal(brt.counts.real_events, 3);
  assert.deepEqual(brt.geo_regions, []);
  assert.deepEqual(brt.devices, []);
  assert.equal(brt.sessions.length, 1);
  assert.equal(brt.sessions[0].session_id, "sess_real_minimal");
  assert.equal(brt.sessions[0].duration_seconds, 0);
  assert.equal(brt.sessions[0].engagement_seconds, 0);
  assert.equal(brt.ux_vitals.scroll_avg_percent, null);
  assert.ok(brt.timeseries.every((b) => Number.isFinite(Date.parse(b.bucket))), "timeseries buckets must be valid ISO timestamps");
  const inc502 = brt.incidents.find((i) => i.signature.includes("/api/disec/avaliacoes"));
  assert.ok(inc502);
  assert.equal(inc502.occurrences, 2);
  assert.equal(inc502.affected_sessions, 1, "two errors in one actor session affect 1 distinct session");

  const pvOnlyRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/overview",
    req: makeReq({ method: "GET", url: "/api/analytics/overview?system=adtis_principal&period=24h&environment=production&timezone=America/Fortaleza" }),
    res: pvOnlyRes,
    actor,
  });
  const pvBrt = pvOnlyRes.json();
  assert.deepEqual(pvBrt.traffic_breakdown.peak_hours_heatmap, [{ day: expDayBrt, hour: expHrBrt, events: 1 }]);

  const pvUtcRes = makeRes();
  await analytics.handleProtectedAnalytics({
    path: "/api/analytics/overview",
    req: makeReq({ method: "GET", url: "/api/analytics/overview?system=adtis_principal&period=24h&environment=production&timezone=UTC" }),
    res: pvUtcRes,
    actor,
  });
  const pvUtc = pvUtcRes.json();
  assert.deepEqual(pvUtc.traffic_breakdown.peak_hours_heatmap, [{ day: expDayUtc, hour: expHrUtc, events: 1 }]);

  // Also test exact fixed timestamp UTC -> America/Fortaleza (UTC-3): 2026-12-07T20:30:00Z = Seg 17:30 BRT / Seg 20:30 UTC
  const fixedRes = createAnalyticsHandler();
  await fixedRes.handlePublicEventIngestion(
    makeReq({
      method: "POST",
      url: "/api/analytics/events",
      body: {
        event_id: "evt_fixed_2030",
        event_name: "page_view",
        schema_version: "1.0",
        occurred_at: "2026-12-07T20:30:00.000Z",
        system: "adtis_principal",
        service: "adtis-shell-web",
        environment: "production",
        session_id: "sess_fixed",
        page_id: "/visao",
        origin: "real_telemetry",
        properties: {},
      },
    }),
    makeRes(),
  );
  // Query 30d window so 2026-12-07 is included regardless of test clock
  if (Date.now() - Date.parse("2026-12-07T20:30:00.000Z") < 29 * 24 * 3600 * 1000) {
    const fBrt = makeRes();
    await fixedRes.handleProtectedAnalytics({
      path: "/api/analytics/overview",
      req: makeReq({ method: "GET", url: "/api/analytics/overview?period=30d&timezone=America/Fortaleza" }),
      res: fBrt,
      actor,
    });
    assert.deepEqual(fBrt.json().traffic_breakdown.peak_hours_heatmap, [{ day: "Seg", hour: 17, events: 1 }]);

    const fUtc = makeRes();
    await fixedRes.handleProtectedAnalytics({
      path: "/api/analytics/overview",
      req: makeReq({ method: "GET", url: "/api/analytics/overview?period=30d&timezone=UTC" }),
      res: fUtc,
      actor,
    });
    assert.deepEqual(fUtc.json().traffic_breakdown.peak_hours_heatmap, [{ day: "Seg", hour: 20, events: 1 }]);
  }
  await fixedRes.close();
  await analytics.close();
});
