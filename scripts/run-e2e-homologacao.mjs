#!/usr/bin/env node
/**
 * Executor da homologação E2E em navegador Chromium:
 * 1) Valida segurança, PostgreSQL 16 TLS, traceparent e redirecionamento na instância live (http://localhost:3000).
 * 2) Sobe servidor HTTP efêmero autenticado conectado ao PostgreSQL 16 TLS real e valida
 *    SSE, WebSocket (/api/analytics/ws), PG LISTEN/NOTIFY, rollups e as 4 abas horizontais React.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import pg from "pg";
import { connection } from "../server/config.mjs";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";

const LIVE_URL = process.env.ADTIS_LIVE_URL || "http://localhost:3000";
const DIST_ROOT = path.resolve("dist");
const DIST_WA = path.resolve("dist/web-analytics");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const pool = new pg.Pool(connection(false));
const analytics = createAnalyticsHandler({ pool });
await analytics.ready;

const e2eActor = {
  id: "e2e-superadmin",
  name: "Superadmin E2E",
  login: "superadmin@adtis.org.br",
  email: "superadmin@adtis.org.br",
  role: "ADMIN",
  v2: true,
  mfaAuthenticated: true,
  activeContext: { type: "INTERNAL" },
  capabilities: [
    { context: "INTERNAL", action: "superadmin.manage", scope: { type: "GLOBAL" } },
    { context: "INTERNAL", action: "captacao.read", scope: { type: "GLOBAL" } },
    { context: "INTERNAL", action: "account.read", scope: { type: "GLOBAL" } },
    { context: "INTERNAL", action: "methodology.read", scope: { type: "GLOBAL" } },
  ],
};

function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const p = url.pathname;

  if (p === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (p === "/api/session" || p === "/api/identity/me") {
    return json(res, 200, {
      actor: e2eActor,
      login: e2eActor.login,
      activeContext: e2eActor.activeContext,
      capabilities: e2eActor.capabilities,
    });
  }
  if (p === "/api/events/stream") {
    analytics.handleDomainEventsStream(req, res, e2eActor);
    return;
  }
  if (p === "/api/analytics/events" && req.method === "POST") {
    await analytics.handlePublicEventIngestion(req, res);
    return;
  }
  if (p.startsWith("/api/analytics/")) {
    const handled = await analytics.handleProtectedAnalytics({
      path: p,
      req,
      res,
      actor: e2eActor,
    });
    if (handled) return;
  }
  if (p === "/api/filho/analitica") {
    return json(res, 200, {
      metricas: { online: 0, sessoes: 0, iniciados: 0, concluidos: 0, taxa_conclusao: 0, taxa_desistencia: 0 },
      funil: [],
      perguntas: [],
      diagnosticos: { items: [], nextCursor: null },
      ao_vivo: [],
    });
  }
  if (p === "/api/disec/methods") {
    return json(res, 200, { items: [], initial: { weights: { maturity: 40, alignment: 40, readiness: 20 }, blocks: [] } });
  }
  if (p === "/api/startups" || p.startsWith("/api/identity/") || p.startsWith("/api/disec/") || p.startsWith("/api/environment/") || p.startsWith("/api/audit-events") || p.startsWith("/api/v2/")) {
    return json(res, 200, { items: [], status: "ok" });
  }

  let baseDir = DIST_ROOT;
  let rel = p.replace(/^\/+/, "");
  if (p === "/web-analytics" || p.startsWith("/web-analytics/")) {
    baseDir = DIST_WA;
    rel = p.replace(/^\/web-analytics\/?/, "");
  }
  if (!rel) rel = "index.html";
  const filePath = path.resolve(baseDir, rel);
  if (!filePath.startsWith(baseDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname !== "/api/analytics/ws") {
    socket.destroy();
    return;
  }
  analytics.handleWebSocketUpgrade(req, socket, head, e2eActor);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const authUrl = `http://127.0.0.1:${server.address().port}`;

try {
  const code = await new Promise((resolveExit, rejectExit) => {
    const child = spawn(
      "python3",
      ["scripts/e2e-homologacao-browser.py", LIVE_URL, authUrl],
      { stdio: "inherit" },
    );
    child.on("error", rejectExit);
    child.on("exit", resolveExit);
  });
  if (code !== 0) process.exitCode = code ?? 1;
} finally {
  await analytics.close();
  server.close();
  await pool.end();
}
