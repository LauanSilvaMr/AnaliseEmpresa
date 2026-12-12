import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import pg from "pg";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";
import { routeContract } from "../server/authorization.mjs";

function makeReq({ method = "GET", url = "/", body = null } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = { "content-type": "application/json" };
  req.socket = { remoteAddress: "127.0.0.1" };
  req.adtisParsedBody = body;
  return req;
}

function makeRes() {
  let statusCode = 200;
  let body = "";
  return {
    writeHead(code) {
      statusCode = code;
    },
    end(chunk = "") {
      body += chunk;
    },
    get statusCode() {
      return statusCode;
    },
    json() {
      return body ? JSON.parse(body) : null;
    },
  };
}

test("Contratos de autorização cobrem painel público de cliente, /api/portal/client-panel e gestão Superadmin", () => {
  assert.equal(routeContract("GET /api/public/client-portal/padrao-adtis"), null);
  assert.deepEqual(routeContract("GET /api/portal/client-panel"), { self: true });
  assert.deepEqual(routeContract("GET /api/analytics/client-portals"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("POST /api/analytics/client-portals"), { action: "superadmin.manage" });
});

test("ClientPortalService cria painéis customizados, protege modelo padrao-adtis e oculta módulos desabilitados", async () => {
  const analytics = createAnalyticsHandler({});
  const actor = { id: "lsnADMIN", login: "superadmin@adtis.gov.br", role: "ADMIN" };
  try {
    const listRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/client-portals",
      req: makeReq({ method: "GET", url: "/api/analytics/client-portals" }),
      res: listRes,
      actor,
    });
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.json().module_catalog.length, 9);
    assert.ok(listRes.json().items.some((p) => p.slug === "padrao-adtis"));

    const slug = `cliente-${crypto.randomUUID().slice(0, 8)}`;
    const createRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/client-portals",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/client-portals",
        body: {
          slug,
          client_name: "Startup Cliente Teste",
          title: "Painel Executivo Customizado",
          modules: {
            journey: true,
            disec_score: false,
            sector_benchmark: false,
            documents: true,
          },
          custom_kpis: [{ label: "SLA", value: "98%", target: "95%", status: "ok" }],
        },
      }),
      res: createRes,
      actor,
    });
    assert.equal(createRes.statusCode, 201);
    const created = createRes.json().portal;
    assert.equal(created.slug, slug);

    const filteredPayload = analytics.clientPortals.buildClientSafePayload(created, {
      company: { name: "Startup Cliente Teste", sector: "Tecnologia", city: "Fortaleza", stage: "IN_EVALUATION" },
      disec_score: { overall: 4.5, score_100: 90, track: "CONVERTER", pillars: null, published_at: null, recommendation: null },
      sector_benchmark: { sector: "Tecnologia", sector_avg_score: 70, ecosystem_avg_score: 68, sample_size: 10 },
      documents: { pending_count: 1, approved_count: 2, items: [] },
    });
    assert.equal(filteredPayload.disec_score, null);
    assert.equal(filteredPayload.sector_benchmark, null);
    assert.ok(filteredPayload.journey);
    assert.ok(filteredPayload.documents);

    const defPortal = await analytics.clientPortals.getBySlug("padrao-adtis");
    const delProtected = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/client-portals/${defPortal.portal_id}`,
      req: makeReq({ method: "DELETE", url: `/api/analytics/client-portals/${defPortal.portal_id}` }),
      res: delProtected,
      actor,
    });
    assert.equal(delProtected.statusCode, 409);
  } finally {
    await analytics.close();
  }
});

const LIVE_PG = process.env.ANALYTICS_LIVE_PG === "1";

test(
  "Live PostgreSQL 16: analytics.client_portals cria, atualiza e remove painel customizado com RLS",
  { skip: !LIVE_PG },
  async () => {
    const { connection } = await import("../server/config.mjs");
    const pool = new pg.Pool(connection(false));
    const analytics = createAnalyticsHandler({ pool });
    const slug = `pgcli-${crypto.randomUUID().slice(0, 8)}`;
    try {
      const def = await analytics.clientPortals.getBySlug("padrao-adtis");
      assert.ok(def);

      const created = await analytics.clientPortals.createPortal(
        {
          slug,
          client_name: "Cliente Live PG",
          title: "Painel Live PG",
          modules: { journey: true, disec_score: true, sector_benchmark: false },
        },
        "lsnADMIN",
      );
      assert.equal(created.slug, slug);

      const updated = await analytics.clientPortals.updatePortal(
        created.portal_id,
        { title: "Painel Live PG Atualizado", published: false },
        "lsnADMIN",
      );
      assert.equal(updated.published, false);

      const removed = await analytics.clientPortals.deletePortal(created.portal_id);
      assert.equal(removed, true);
    } finally {
      await analytics.close();
      await pool.end();
    }
  },
);
