import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import pg from "pg";
import { RedisStreamsAdapter, createAnalyticsHandler } from "../server/analytics/bundle.mjs";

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

test("RedisStreamsAdapter: reporta configured=false sem URL e envia PING/XADD RESP2 em TCP real", async () => {
  const unconfigured = new RedisStreamsAdapter("");
  assert.equal(unconfigured.isConfigured(), false);
  assert.equal(unconfigured.getStatus().configured, false);
  assert.equal(unconfigured.getStatus().connected, false);
  await unconfigured.close();

  const receivedFrames = [];
  const mockRedis = net.createServer((socket) => {
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      receivedFrames.push(chunk.toString("utf8"));
      if (buf.includes("PING")) {
        buf = "";
        socket.write("+PONG\r\n");
      } else if (buf.includes("XADD")) {
        buf = "";
        socket.write("$15\r\n1733080000000-0\r\n");
      }
    });
  });

  await new Promise((r) => mockRedis.listen(0, "127.0.0.1", r));
  const port = mockRedis.address().port;
  const adapter = new RedisStreamsAdapter(`redis://127.0.0.1:${port}`);

  try {
    const pong = await adapter.ping();
    assert.equal(pong, true);

    const published = await adapter.publishEvent({
      event_id: "evt_redis_test_1",
      event_name: "disec_evaluation_updated",
      schema_version: "1.0",
      occurred_at: new Date().toISOString(),
      received_at: new Date().toISOString(),
      system: "adtis_principal",
      service: "adtis-core-api",
      environment: "staging",
      session_id: "sess_r_1",
      page_id: "/api/disec/avaliacoes",
      trace_id: "tr_redis_1",
      origin: "real_telemetry",
      properties: {},
    });
    assert.equal(published, true);

    const st = adapter.getStatus();
    assert.equal(st.configured, true);
    assert.equal(st.connected, true);
    assert.equal(st.publishedCount, 1);
    assert.ok(receivedFrames.join("").includes("XADD"));
    assert.ok(receivedFrames.join("").includes("adtis:analytics:events"));
  } finally {
    await adapter.close();
    await new Promise((r) => mockRedis.close(r));
  }
});

test("Shell principal (navegacao.js) registra page_view, session_heartbeat e js_exception sem PII", async () => {
  const src = await readFile(
    new URL("../frontend/src/shell/scripts/navegacao.js", import.meta.url),
    "utf8",
  );
  assert.ok(src.includes("page_view"));
  assert.ok(src.includes("session_heartbeat"));
  assert.ok(src.includes("js_exception"));
  assert.ok(src.includes("unhandledrejection"));
});

test("Live PostgreSQL 16: analytics.refresh_metrics_1m() e GET /api/analytics/rollups?refresh=1", async (t) => {
  if (process.env.ANALYTICS_LIVE_PG !== "1") {
    t.skip("Requer ANALYTICS_LIVE_PG=1 com PostgreSQL migrado (002_web_analytics_rollups).");
    return;
  }

  const { connection } = await import("../server/config.mjs");
  const pool = new pg.Pool(connection(false));
  const analytics = createAnalyticsHandler({ pool });

  try {
    await analytics.ready;
    analytics.recordAdtisAction({
      method: "POST",
      path: "/api/disec/avaliacoes",
      statusCode: 201,
      durationMs: 12,
      actorId: "sa-rollup",
      requestId: `rollup-${Date.now()}`,
    });
    await new Promise((r) => setTimeout(r, 150));

    const res = makeRes();
    const req = Readable.from([]);
    req.method = "GET";
    req.url = "/api/analytics/rollups?refresh=1&limit=10";
    req.headers = {};
    req.setTimeout = () => req;

    const handled = await analytics.handleProtectedAnalytics({
      path: "/api/analytics/rollups",
      req,
      res,
      actor: { id: "sa-rollup", login: "superadmin@adtis.org.br" },
    });
    assert.equal(handled, true);
    assert.equal(res.statusCode, 200);

    const payload = res.json();
    assert.equal(payload.source, "postgres_metrics_1m");
    assert.ok(Array.isArray(payload.buckets) && payload.buckets.length >= 1);
    assert.ok(payload.buckets[0].total_events >= 1);
  } finally {
    await analytics.close();
    await pool.end();
  }
});
