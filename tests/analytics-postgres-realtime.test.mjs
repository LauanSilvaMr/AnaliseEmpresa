import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import pg from "pg";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";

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
  let headers = {};
  const chunks = [];
  return {
    setTimeout() {
      return this;
    },
    writeHead(status, hdrs = {}) {
      statusCode = status;
      headers = { ...hdrs };
    },
    write(chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    },
    end(chunk) {
      if (chunk !== undefined) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
    },
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get text() {
      return Buffer.concat(chunks).toString("utf8");
    },
    json() {
      return JSON.parse(this.text);
    },
  };
}

function makeSseCapture() {
  const req = new EventEmitter();
  req.method = "GET";
  req.url = "/api/analytics/stream";
  req.headers = {};
  req.setTimeout = () => req;

  const chunks = [];
  const res = {
    setTimeout() {
      return this;
    },
    writeHead() {},
    write(chunk) {
      chunks.push(String(chunk));
    },
    end(chunk) {
      if (chunk !== undefined) chunks.push(String(chunk));
    },
    get text() {
      return chunks.join("");
    },
  };
  return { req, res, chunks };
}

test("AnalyticsStore & recordAdtisAction: captura login, DISEC, movimentação, cadastro e erro 500 sem PII", async () => {
  const analytics = createAnalyticsHandler();
  try {
    analytics.recordAdtisAction({
      method: "POST",
      path: "/api/auth/login?token=segredo-nao-pode-ir",
      statusCode: 200,
      durationMs: 14,
      actorId: "usr-1",
      requestId: "req-login-ok",
    });
    analytics.recordAdtisAction({
      method: "POST",
      path: "/api/auth/login",
      statusCode: 401,
      durationMs: 9,
      requestId: "req-login-fail",
    });
    analytics.recordAdtisAction({
      method: "POST",
      path: "/api/disec/avaliacoes",
      statusCode: 201,
      durationMs: 32,
      actorId: "usr-2",
      requestId: "req-disec",
    });
    analytics.recordAdtisAction({
      method: "PATCH",
      path: "/api/companies/123/status",
      statusCode: 200,
      durationMs: 21,
      actorId: "usr-2",
      requestId: "req-comp",
    });
    analytics.recordAdtisAction({
      method: "POST",
      path: "/v1/captacao/submit",
      statusCode: 202,
      durationMs: 18,
      requestId: "req-child",
    });
    analytics.recordAdtisAction({
      method: "GET",
      path: "/api/relatorios/exportar",
      statusCode: 500,
      durationMs: 112,
      actorId: "usr-1",
      requestId: "req-err",
    });

    const names = analytics.store.events.map((e) => e.event_name);
    assert.ok(names.includes("auth_login_succeeded"));
    assert.ok(names.includes("auth_login_failed"));
    assert.ok(names.includes("disec_evaluation_updated"));
    assert.ok(names.includes("company_movement_recorded"));
    assert.ok(names.includes("company_registration_submitted"));
    assert.ok(names.includes("api_error"));

    const childEvt = analytics.store.events.find((e) => e.event_name === "company_registration_submitted");
    assert.equal(childEvt?.system, "sistema_filho");

    const serialized = JSON.stringify(analytics.store.events);
    assert.ok(!serialized.includes("segredo-nao-pode-ir"), "query string com segredo não deve ser persistida");

    const statusRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/realtime-status",
      req: makeReq({ url: "/api/analytics/realtime-status" }),
      res: statusRes,
    });
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.json().mode, "memory_fallback");
    assert.equal(statusRes.json().channel, "adtis_analytics_events");

    const ovRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/overview",
      req: makeReq({ url: "/api/analytics/overview" }),
      res: ovRes,
    });
    assert.equal(ovRes.statusCode, 200);
    assert.equal(ovRes.json().realtime_transport.mode, "memory_fallback");
  } finally {
    await analytics.close();
  }
});

test("Live PostgreSQL 16: persistência durável, NOTIFY cross-instance para SSE e sobrevivência após reinício", async (t) => {
  if (process.env.ANALYTICS_LIVE_PG !== "1") {
    t.skip("Requer ANALYTICS_LIVE_PG=1 com PostgreSQL migrado.");
    return;
  }

  const { connection } = await import("../server/config.mjs");
  const pool = new pg.Pool(connection(false));
  const analyticsA = createAnalyticsHandler({ pool });
  const analyticsB = createAnalyticsHandler({ pool });
  let analyticsC = null;
  const sse = makeSseCapture();

  try {
    await analyticsA.ready;
    await analyticsB.ready;

    const statusA = analyticsA.bridge.getStatus();
    assert.equal(statusA.mode, "postgres_listen_notify");
    assert.equal(statusA.listening, true);

    await analyticsA.handleProtectedAnalytics({
      path: "/api/analytics/stream",
      req: sse.req,
      res: sse.res,
      actor: { id: "sa-live", login: "superadmin@adtis.org.br" },
    });
    assert.ok(sse.chunks.length >= 1, "SSE deve enviar snapshot inicial");

    // Instância B registra evento real -> PostgreSQL grava e dispara NOTIFY -> Instância A emite SSE
    const markerTrace = `tr_pg_live_${crypto.randomUUID().slice(0, 8)}`;
    analyticsB.recordAdtisAction({
      method: "POST",
      path: "/api/disec/avaliacoes",
      statusCode: 201,
      durationMs: 25,
      actorId: "sa-live",
      requestId: markerTrace,
    });

    // Aguardar entrega NOTIFY -> debounce SSE (600ms) -> stream
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      if (sse.res.text.includes(markerTrace)) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    assert.ok(sse.res.text.includes(markerTrace), "Instância A deveria receber via PostgreSQL NOTIFY e emitir via SSE");
    assert.ok(analyticsA.bridge.getStatus().notificationsReceived >= 1);

    // Simular reinício: nova instância C hidrata histórico persistido do banco
    analyticsC = createAnalyticsHandler({ pool });
    await analyticsC.ready;
    const hydrated = analyticsC.store.events.find((e) => e.trace_id === markerTrace);
    assert.ok(hydrated, "Nova instância deve hidratar o evento persistido em analytics.events");
    assert.equal(hydrated.event_name, "disec_evaluation_updated");

    // Verificar que app_api não pode apagar nem alterar analytics.events
    await assert.rejects(
      () => pool.query("DELETE FROM analytics.events WHERE trace_id = $1", [markerTrace]),
      (err) => err.code === "42501" || /permission denied|permissão negada/i.test(err.message),
    );
  } finally {
    sse.req.emit("close");
    await analyticsA.close();
    await analyticsB.close();
    if (analyticsC) await analyticsC.close();
    await pool.end();
  }
});

test("AnalyticsStore limita seenEventIds (<= 20000) e sessions (<= 2000) sem vazar memória", async () => {
  const analytics = createAnalyticsHandler();
  try {
    for (let i = 0; i < 20_500; i += 1) {
      analytics.store.ingestEvent({
        event_id: `evt-cap-${i}`,
        event_name: "page_view",
        system: "adtis_principal",
        session_id: `sess-cap-${i % 2_300}`,
        page_id: "/home",
        origin: "real_telemetry",
      });
    }
    assert.ok(analytics.store.seenEventIds.size <= 20_000, `seenEventIds=${analytics.store.seenEventIds.size}`);
    assert.ok(analytics.store.sessions.size <= 2_000, `sessions=${analytics.store.sessions.size}`);

    // Deduplicação recente continua ativa
    const dup = analytics.store.ingestEvent({
      event_id: "evt-cap-20499",
      event_name: "page_view",
      system: "adtis_principal",
      session_id: "sess-cap-check",
      page_id: "/home",
      origin: "real_telemetry",
    });
    assert.equal(dup.deduplicated, true);
  } finally {
    await analytics.close();
  }
});
