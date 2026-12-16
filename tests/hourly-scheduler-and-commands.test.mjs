import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("Contratos de autorização cobrem rotinas agendadas sob superadmin.manage", () => {
  assert.deepEqual(routeContract("GET /api/analytics/jobs"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("GET /api/analytics/jobs/runs"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("POST /api/analytics/jobs/hourly_sla_scan/run"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("PATCH /api/analytics/jobs/hourly_sla_scan"), { action: "superadmin.manage" });
});

test("HourlySchedulerService lista 5 rotinas, altera frequência, executa manualmente e grava runs", async () => {
  const analytics = createAnalyticsHandler({});
  const actor = { id: "lsnADMIN", login: "superadmin@adtis.gov.br", role: "ADMIN" };
  try {
    const listRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/jobs",
      req: makeReq({ method: "GET", url: "/api/analytics/jobs" }),
      res: listRes,
      actor,
    });
    assert.equal(listRes.statusCode, 200);
    const listData = listRes.json();
    assert.equal(listData.jobs.length, 5);
    assert.equal(listData.summary.active, 5);

    const patchRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/jobs/hourly_sla_scan",
      req: makeReq({
        method: "PATCH",
        url: "/api/analytics/jobs/hourly_sla_scan",
        body: { interval_minutes: 30, enabled: true },
      }),
      res: patchRes,
      actor,
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().job.interval_minutes, 30);

    const runRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/jobs/hourly_sla_scan/run",
      req: makeReq({ method: "POST", url: "/api/analytics/jobs/hourly_sla_scan/run", body: {} }),
      res: runRes,
      actor,
    });
    assert.equal(runRes.statusCode, 200);
    assert.equal(runRes.json().run.status, "SUCCESS");
    assert.equal(runRes.json().run.trigger_mode, "MANUAL");

    const runsRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/jobs/runs",
      req: makeReq({ method: "GET", url: "/api/analytics/jobs/runs?limit=10" }),
      res: runsRes,
      actor,
    });
    assert.equal(runsRes.statusCode, 200);
    assert.equal(runsRes.json().items.length, 1);
  } finally {
    await analytics.close();
  }
});

test("Shell publica paleta acessível e atalhos de navegação sem executar automações", () => {
  const src = readFileSync(new URL("../frontend/src/shell/scripts/navegacao.js", import.meta.url), "utf8");
  assert.ok(src.includes("adtis-command-palette"));
  assert.ok(src.includes("adtis-shortcuts-modal"));
  assert.equal(src.includes("hourly_sla_scan"),false);
  assert.ok(src.includes("/api/search?q="));
  assert.ok(src.includes("ArrowDown"));
});

const LIVE_PG = process.env.ANALYTICS_LIVE_PG === "1";

test(
  "Live PostgreSQL 16: analytics.scheduled_jobs executa hourly_rollup_refresh e bloqueia DELETE em analytics.job_runs",
  { skip: !LIVE_PG },
  async () => {
    const { connection } = await import("../server/config.mjs");
    const pool = new pg.Pool(connection(false));
    const analytics = createAnalyticsHandler({ pool });
    try {
      const { jobs } = await analytics.scheduler.listJobs();
      assert.equal(jobs.length >= 5, true);

      const run = await analytics.scheduler.runJob("hourly_rollup_refresh", {
        triggerMode: "MANUAL",
        triggeredBy: "test-live-pg",
      });
      assert.equal(run.status, "SUCCESS");

      const runs = await analytics.scheduler.listRuns(5, "hourly_rollup_refresh");
      assert.ok(runs.some((r) => r.run_id === run.run_id));

      await assert.rejects(
        () => pool.query("DELETE FROM analytics.job_runs WHERE run_id = $1", [run.run_id]),
        (err) => err.code === "42501" || /permission denied|permissão negada/i.test(err.message),
      );
    } finally {
      await analytics.close();
      await pool.end();
    }
  },
);
