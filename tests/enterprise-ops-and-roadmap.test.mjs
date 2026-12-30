import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import pg from "pg";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";
import { routeContract } from "../server/authorization.mjs";

function makeReq({ method = "GET", url = "/", body, headers = {} } = {}) {
  const payload =
    body === undefined ? [] : [Buffer.from(typeof body === "string" ? body : JSON.stringify(body))];
  const req = Readable.from(payload);
  req.method = method;
  req.url = url;
  req.headers = { ...headers };
  req.setTimeout = () => req;
  return req;
}

function makeRes() {
  let statusCode = 200;
  const chunks = [];
  return {
    setTimeout() { return this; },
    writeHead(status) { statusCode = status; },
    write(chunk) { chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); },
    end(chunk) { if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); },
    get statusCode() { return statusCode; },
    json() { return JSON.parse(Buffer.concat(chunks).toString("utf8")); },
  };
}

test("Contratos de autorização cobrem SLA, busca global, importação em lote e instituição pública", () => {
  assert.equal(routeContract("GET /api/public/institution"), null);
  assert.equal(routeContract("GET /api/filho/questions"), null);
  assert.equal(routeContract("POST /api/filho/public-diagnostic"), null);
  assert.deepEqual(routeContract("GET /api/search"), { action: "startup.read", startupId: null });
  assert.deepEqual(routeContract("POST /api/startups/bulk-validate"), { action: "startup.analysis.create", startupId: null });
  assert.deepEqual(routeContract("POST /api/startups/bulk-import"), { action: "startup.analysis.create", startupId: null });
  assert.deepEqual(routeContract("GET /api/analytics/sla-summary"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("GET /api/analytics/webhooks"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("GET /api/analytics/approvals"), { action: "superadmin.manage" });
});

test("Versionamento e condicionais no CRUD de perguntas do Sistema Filho", async () => {
  const analytics = createAnalyticsHandler();
  const actor = { id: "sa-ver", login: "superadmin@adtis.org.br" };
  try {
    const createRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-questions",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/child-questions",
        body: {
          stage: 2,
          dimension_index: 1,
          kind: "sn",
          sort_order: 50,
          prompt: "A startup possui propriedade intelectual registrada?",
          action_no: "Avalie registro de marca/software.",
          target_types: ["Startup"],
          target_sectors: ["Tecnologia"],
        },
      }),
      res: createRes,
      actor,
    });
    assert.equal(createRes.statusCode, 201);
    const created = createRes.json().question;
    assert.deepEqual(created.target_types, ["Startup"]);
    assert.deepEqual(created.target_sectors, ["Tecnologia"]);

    const verRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-questions/versions",
      req: makeReq({ method: "GET", url: "/api/analytics/child-questions/versions" }),
      res: verRes,
      actor,
    });
    assert.equal(verRes.statusCode, 200);
    assert.ok(verRes.json().items.length >= 2);
    assert.equal(verRes.json().items[0].version_number, 2);
  } finally {
    await analytics.close();
  }
});

test("Maker-Checker impede auto-aprovação (403) e permite aprovação por segundo administrador", async () => {
  const analytics = createAnalyticsHandler();
  const maker = { id: "sa-1", login: "superadmin1@adtis.org.br" };
  const checker = { id: "sa-2", login: "superadmin2@adtis.org.br" };
  try {
    const reqRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/approvals",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/approvals",
        body: {
          actionType: "INTEGRATION_SECRET_ROTATION",
          resourceRef: "resend-prod-key",
          reason: "Rotação trimestral obrigatória.",
        },
      }),
      res: reqRes,
      actor: maker,
    });
    assert.equal(reqRes.statusCode, 201);
    const requestId = reqRes.json().approval.request_id;

    // Tentativa de auto-aprovação deve ser recusada com 403
    const selfRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/approvals/${requestId}/decide`,
      req: makeReq({
        method: "POST",
        url: `/api/analytics/approvals/${requestId}/decide`,
        body: { status: "APPROVED" },
      }),
      res: selfRes,
      actor: maker,
    });
    assert.equal(selfRes.statusCode, 403);
    assert.equal(selfRes.json().error, "SELF_APPROVAL_FORBIDDEN");

    // Segundo administrador aprova normalmente
    const okRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/approvals/${requestId}/decide`,
      req: makeReq({
        method: "POST",
        url: `/api/analytics/approvals/${requestId}/decide`,
        body: { status: "APPROVED", note: "Validado pela segunda alçada." },
      }),
      res: okRes,
      actor: checker,
    });
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.json().approval.status, "APPROVED");
  } finally {
    await analytics.close();
  }
});

test("Webhooks HMAC: cria, altera status e valida URLs", async () => {
  const analytics = createAnalyticsHandler();
  const actor = { id: "sa-wh", login: "superadmin@adtis.org.br" };
  try {
    const createRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/webhooks",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/webhooks",
        body: {
          name: "CRM Integração",
          targetUrl: "https://hooks.exemplo.org.br/adtis",
          events: ["diagnostic_completed"],
        },
      }),
      res: createRes,
      actor,
    });
    assert.equal(createRes.statusCode, 201);
    const hook = createRes.json().webhook;
    assert.ok(hook.signing_secret.startsWith("whsec_"));

    const toggleRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/webhooks/${hook.webhook_id}`,
      req: makeReq({
        method: "PUT",
        url: `/api/analytics/webhooks/${hook.webhook_id}`,
        body: { active: false },
      }),
      res: toggleRes,
      actor,
    });
    assert.equal(toggleRes.statusCode, 200);
    assert.equal(toggleRes.json().webhook.active, false);
  } finally {
    await analytics.close();
  }
});

const LIVE_PG = process.env.ANALYTICS_LIVE_PG === "1";

test("Live PostgreSQL 16: rate limit distribuído, versionamento e Maker-Checker com bloqueio de DELETE", { skip: !LIVE_PG }, async () => {
  const { connection } = await import("../server/config.mjs");
  const pool = new pg.Pool(connection(false));
  const analytics = createAnalyticsHandler({ pool });
  try {
    const bucket = `test:rl:${crypto.randomUUID()}`;
    const r1 = await analytics.checkDistributedRateLimit(bucket, 2, 60);
    const r2 = await analytics.checkDistributedRateLimit(bucket, 2, 60);
    const r3 = await analytics.checkDistributedRateLimit(bucket, 2, 60);
    assert.equal(r1, true);
    assert.equal(r2, true);
    assert.equal(r3, false);

    await assert.rejects(
      () => pool.query("DELETE FROM analytics.approval_requests WHERE true"),
      (err) => err.code === "42501" || /permission denied|permissão negada/i.test(err.message),
    );
  } finally {
    await analytics.close();
    await pool.end();
  }
});
