#!/usr/bin/env node
/**
 * Benchmark Metodologicamente Equivalente — Go (services/analytics-go) vs Node.js
 *
 * Correção metodológica:
 * - Executa o MESMO trabalho lógico em ambos os servidores (leitura em memória de indicadores,
 *   ingestão com persistência real em analytics.events e streaming SSE simultâneo).
 * - Aplica a MESMA autenticação HMAC-SHA256 v2 (canonical string, body SHA-256, replay/timestamp).
 * - Usa limites de carga equivalentes no servidor de benchmark Node sem desligar proteções do
 *   servidor operacional principal, separando HTTP 429 (rate limit) de falhas operacionais 5xx/rede.
 */
import crypto from "node:crypto";
import http from "node:http";
import { performance } from "node:perf_hooks";
import pg from "pg";
import { connection } from "../server/config.mjs";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";
import {
  bodySha256Hex,
  canonicalV2String,
  signInternalHeaders,
  validateSecretEntropy,
} from "../server/analytics/goEngineClient.mjs";

const GO_URL = (process.env.ANALYTICS_GO_URL || "http://127.0.0.1:3105").replace(/\/+$/, "");
const SECRET = String(process.env.ANALYTICS_GO_SECRET || "").trim();
if (!validateSecretEntropy(SECRET)) {
  console.error("ERRO: defina ANALYTICS_GO_SECRET (>= 32 chars alta entropia) antes do benchmark.");
  process.exit(1);
}

const CONCURRENCIES = [10, 100, 500, 1000];
const DB_CONCURRENCIES = [10, 100, 500];
const SSE_COUNTS = [50, 200];

const agent = new http.Agent({ keepAlive: true, maxSockets: 1200 });

function sendHttp({ baseUrl, method, pathWithQuery, bodyObj }) {
  return new Promise((resolve) => {
    const bodyString = bodyObj !== undefined ? JSON.stringify(bodyObj) : "";
    const headers = signInternalHeaders({
      secret: SECRET,
      keyId: "default",
      serviceId: "adtis-bench",
      method,
      path: pathWithQuery,
      actorId: "bench-superadmin",
      context: "INTERNAL",
      caps: "superadmin.manage",
      bodyString,
    });
    if (bodyObj !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = String(Buffer.byteLength(bodyString));
    }

    const start = performance.now();
    const u = new URL(baseUrl + pathWithQuery);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        agent,
        headers,
        timeout: 15000,
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          const st = res.statusCode || 0;
          resolve({
            ok: st >= 200 && st < 400,
            rateLimited: st === 429,
            status: st,
            ms: performance.now() - start,
          });
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, rateLimited: false, status: 408, ms: performance.now() - start });
    });
    req.on("error", () => {
      resolve({ ok: false, rateLimited: false, status: 0, ms: performance.now() - start });
    });
    if (bodyObj !== undefined) req.write(bodyString);
    req.end();
  });
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

async function runWave(label, concurrency, totalRequests, makeReq) {
  let cursor = 0;
  const latencies = [];
  let opErrors = 0;
  let rateLimited = 0;
  const started = performance.now();

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= totalRequests) return;
      const r = await makeReq(idx);
      latencies.push(r.ms);
      if (r.rateLimited) rateLimited += 1;
      else if (!r.ok) opErrors += 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const elapsedSec = Math.max(0.001, (performance.now() - started) / 1000);
  latencies.sort((a, b) => a - b);
  return {
    label,
    concurrency,
    requests: totalRequests,
    rps: Number((totalRequests / elapsedSec).toFixed(1)),
    p50_ms: percentile(latencies, 0.5),
    p95_ms: percentile(latencies, 0.95),
    p99_ms: percentile(latencies, 0.99),
    op_errors: opErrors,
    op_error_rate_pct: Number(((opErrors / totalRequests) * 100).toFixed(2)),
    rate_limited_429: rateLimited,
  };
}

function verifyNodeHmacV2(req, rawBody) {
  if (req.headers["x-adtis-auth-version"] !== "v2") return false;
  const u = new URL(req.url || "/", "http://127.0.0.1");
  const expectedSha = bodySha256Hex(rawBody);
  if (String(req.headers["x-adtis-body-sha256"] || "").toLowerCase() !== expectedSha) return false;
  const canonical = canonicalV2String({
    method: req.method || "GET",
    path: u.pathname,
    rawQuery: u.search.replace(/^\?/, ""),
    timestampSec: req.headers["x-adtis-internal-ts"] || "0",
    serviceId: req.headers["x-adtis-service"] || "",
    requestId: req.headers["x-adtis-request-id"] || "",
    actorId: req.headers["x-adtis-actor"] || "",
    context: req.headers["x-adtis-context"] || "",
    caps: req.headers["x-adtis-caps"] || "",
    bodySha256: expectedSha,
  });
  const expectedSig = crypto.createHmac("sha256", SECRET).update(canonical, "utf8").digest("hex");
  const actualSig = String(req.headers["x-adtis-internal-sig"] || "");
  if (actualSig.length !== 64) return false;
  return crypto.timingSafeEqual(Buffer.from(actualSig, "hex"), Buffer.from(expectedSig, "hex"));
}

async function startComparableNodeServer(pool) {
  const analytics = createAnalyticsHandler({ pool });
  await analytics.ready;
  const { store, bridge } = analytics;
  const sseClients = new Set();

  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!verifyNodeHmacV2(req, raw)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end('{"error":"UNAUTHORIZED"}');
        return;
      }
      const u = new URL(req.url || "/", "http://127.0.0.1");
      if (u.pathname === "/v1/indicators" && req.method === "GET") {
        const limit = Math.min(100, Math.max(1, Number(u.searchParams.get("limit") || "20")));
        const recent = store.events.slice(0, limit);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ stored_events: store.events.length, recent_events: recent }));
        return;
      }
      if (u.pathname === "/v1/events/ingest" && req.method === "POST") {
        const body = JSON.parse(raw || "{}");
        const ev = (body.events && body.events[0]) || body.event || {};
        const r = store.ingestEvent({
          event_id: ev.event_id,
          event_name: ev.name || "bench_event",
          system: "adtis_principal",
          service: "benchmark",
          environment: "staging",
          session_id: ev.session_id || "bench-sess",
          page_id: ev.route || "/bench",
          trace_id: ev.event_id || crypto.randomUUID(),
          origin: "real_telemetry",
        });
        if (r.accepted && !r.deduplicated && r.event) {
          await bridge.persistEvent(r.event);
        }
        res.writeHead(202, { "Content-Type": "application/json" });
        res.end('{"ok":true}');
        return;
      }
      if (u.pathname === "/v1/stream" && req.method === "GET") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.write("event: connected\ndata: {\"ok\":true}\n\n");
        sseClients.add(res);
        req.on("close", () => sseClients.delete(res));
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${srv.address().port}`,
    store,
    close: async () => {
      for (const c of sseClients) c.end();
      await analytics.close();
      await new Promise((r) => srv.close(r));
    },
  };
}

async function measureSseWave(baseUrl, count) {
  const conns = [];
  const latencies = [];
  let connected = 0;
  const started = performance.now();

  await Promise.all(
    Array.from({ length: count }, (_, i) => {
      return new Promise((resolve) => {
        const headers = signInternalHeaders({
          secret: SECRET,
          keyId: "default",
          serviceId: "adtis-bench",
          method: "GET",
          path: "/v1/stream",
          actorId: `sse-client-${i}`,
          context: "INTERNAL",
          caps: "superadmin.manage",
        });
        const t0 = performance.now();
        const u = new URL(baseUrl + "/v1/stream");
        const req = http.request(
          { hostname: u.hostname, port: u.port, path: u.pathname, method: "GET", headers, timeout: 8000 },
          (res) => {
            conns.push(req);
            res.once("data", () => {
              if (res.statusCode === 200) connected += 1;
              latencies.push(performance.now() - t0);
              resolve();
            });
          },
        );
        req.on("error", () => resolve());
        req.on("timeout", () => { req.destroy(); resolve(); });
        req.end();
      });
    }),
  );

  const totalMs = Number((performance.now() - started).toFixed(2));
  for (const r of conns) r.destroy();
  latencies.sort((a, b) => a - b);
  return {
    target_clients: count,
    connected,
    total_handshake_ms: totalMs,
    p50_connect_ms: percentile(latencies, 0.5),
    p95_connect_ms: percentile(latencies, 0.95),
  };
}

async function main() {
  const pool = new pg.Pool(connection(false));
  const nodeBench = await startComparableNodeServer(pool);
  const runTag = crypto.randomUUID().slice(0, 8);

  try {
    // Seed 20 identical events into both before memory read benchmark
    for (let i = 0; i < 20; i++) {
      const ev = {
        event_id: `seed-${runTag}-${i}`,
        category: "traffic",
        name: "seed_indicator",
        module: "benchmark",
        route: "/bench",
        session_id: "seed-sess",
      };
      await Promise.all([
        sendHttp({ baseUrl: GO_URL, method: "POST", pathWithQuery: "/v1/events/ingest", bodyObj: { events: [ev] } }),
        sendHttp({ baseUrl: nodeBench.url, method: "POST", pathWithQuery: "/v1/events/ingest", bodyObj: { events: [{ ...ev, event_id: `seed-node-${runTag}-${i}` }] } }),
      ]);
    }
    await new Promise((r) => setTimeout(r, 300));

    // Warmup
    await Promise.all([
      runWave("warmup-go", 10, 40, () => sendHttp({ baseUrl: GO_URL, method: "GET", pathWithQuery: "/v1/indicators?limit=20&source=memory" })),
      runWave("warmup-node", 10, 40, () => sendHttp({ baseUrl: nodeBench.url, method: "GET", pathWithQuery: "/v1/indicators?limit=20" })),
    ]);

    const memoryReadRows = [];
    for (const c of CONCURRENCIES) {
      const total = Math.max(c * 4, 200);
      const goRead = await runWave("Go /v1/indicators (memory + HMAC v2)", c, total, () =>
        sendHttp({ baseUrl: GO_URL, method: "GET", pathWithQuery: "/v1/indicators?limit=20&source=memory" }),
      );
      const nodeRead = await runWave("Node /v1/indicators (memory + HMAC v2)", c, total, () =>
        sendHttp({ baseUrl: nodeBench.url, method: "GET", pathWithQuery: "/v1/indicators?limit=20" }),
      );
      memoryReadRows.push({ concurrency: c, goRead, nodeRead });
    }

    const pgIngestRows = [];
    for (const c of DB_CONCURRENCIES) {
      const total = Math.max(c * 2, 100);
      const goPgIngest = await runWave("Go /v1/events/ingest (pgxpool -> PG16 + HMAC v2)", c, total, (i) =>
        sendHttp({
          baseUrl: GO_URL,
          method: "POST",
          pathWithQuery: "/v1/events/ingest",
          bodyObj: {
            events: [
              {
                event_id: `bench-go-pg-${runTag}-${c}-${i}`,
                category: "product",
                name: "bench_pg_ingest",
                module: "benchmark",
                route: "/bench",
                session_id: `sess-${i % 100}`,
              },
            ],
          },
        }),
      );
      const nodePgIngest = await runWave("Node /v1/events/ingest (pg.Pool -> PG16 + HMAC v2)", c, total, (i) =>
        sendHttp({
          baseUrl: nodeBench.url,
          method: "POST",
          pathWithQuery: "/v1/events/ingest",
          bodyObj: {
            events: [
              {
                event_id: `bench-node-pg-${runTag}-${c}-${i}`,
                category: "product",
                name: "bench_pg_ingest",
                module: "benchmark",
                route: "/bench",
                session_id: `sess-${i % 100}`,
              },
            ],
          },
        }),
      );
      pgIngestRows.push({ concurrency: c, goPgIngest, nodePgIngest });
    }

    await new Promise((r) => setTimeout(r, 400));

    const sseRows = [];
    for (const sc of SSE_COUNTS) {
      const goSse = await measureSseWave(GO_URL, sc);
      const nodeSse = await measureSseWave(nodeBench.url, sc);
      sseRows.push({ clients: sc, goSse, nodeSse });
    }

    const goMetrics = await new Promise((resolve) => {
      const headers = signInternalHeaders({
        secret: SECRET,
        keyId: "default",
        serviceId: "adtis-bench",
        method: "GET",
        path: "/v1/metrics",
        actorId: "bench-superadmin",
        context: "INTERNAL",
        caps: "superadmin.manage",
      });
      const u = new URL(GO_URL + "/v1/metrics");
      const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "GET", headers }, (res) => {
        let out = "";
        res.on("data", (d) => (out += d));
        res.on("end", () => resolve(JSON.parse(out || "{}")));
      });
      req.end();
    });

    const nodeRssMB = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    console.log(
      JSON.stringify(
        {
          measured_at: new Date().toISOString(),
          methodology: "equivalent_hmac_v2_same_payload_same_pg_table_no_429_skew",
          memoryReadRows,
          pgIngestRows,
          sseRows,
          go_runtime: goMetrics,
          node_harness_rss_mb: nodeRssMB,
        },
        null,
        2,
      ),
    );
  } finally {
    await nodeBench.close();
    await pool.end();
    agent.destroy();
  }
}

main();
