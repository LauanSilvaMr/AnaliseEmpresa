import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import pg from "pg";
import {
  DomainRealtimeStream,
  createAnalyticsHandler,
  domainsForEventName,
} from "../server/analytics/bundle.mjs";

function makeStreamCapture() {
  const req = new EventEmitter();
  req.method = "GET";
  req.url = "/api/events/stream";
  req.headers = {};
  req.setTimeout = () => req;

  const chunks = [];
  const res = {
    setTimeout() { return this; },
    writeHead() {},
    write(chunk) { chunks.push(String(chunk)); },
    end(chunk) { if (chunk !== undefined) chunks.push(String(chunk)); },
    get text() { return chunks.join(""); },
  };
  return { req, res, chunks };
}

test("DomainRealtimeStream: mapeia domínios, deduplica eventId e não envia dados empresariais", async () => {
  assert.deepEqual(domainsForEventName("disec_evaluation_updated"), [
    "analyses",
    "ranking",
    "portfolio",
    "overview",
  ]);
  assert.deepEqual(domainsForEventName("people_access_updated"), ["people", "overview"]);
  assert.deepEqual(domainsForEventName("child_opportunity_updated"), ["child", "overview", "analyses"]);
  assert.deepEqual(domainsForEventName("workflow_updated"), ["portfolio", "overview"]);
  assert.deepEqual(domainsForEventName("methodology_updated"), [
    "methodology",
    "analyses",
    "ranking",
    "overview",
  ]);
  assert.deepEqual(domainsForEventName("child_questions_updated"), ["child"]);

  const invAnalytics = createAnalyticsHandler();
  try {
    invAnalytics.recordAdtisAction({
      method: "POST",
      path: "/api/identity/invitations",
      statusCode: 202,
      durationMs: 12,
      actorId: "sa-inv",
      requestId: "req-inv-test",
    });
    assert.ok(invAnalytics.store.events.some((e) => e.event_name === "people_access_updated"));
  } finally {
    await invAnalytics.close();
  }

  const stream = new DomainRealtimeStream();
  const cap = makeStreamCapture();
  stream.handleStream(cap.req, cap.res, { id: "usr-internal" });

  try {
    assert.ok(cap.res.text.includes("event: connected"));

    const emitted = stream.publishInvalidation({
      eventId: "ev-dom-1",
      eventName: "disec_evaluation_updated",
    });
    assert.equal(emitted, true);

    // Mesmo eventId deve ser deduplicado
    const dup = stream.publishInvalidation({
      eventId: "ev-dom-1",
      eventName: "disec_evaluation_updated",
    });
    assert.equal(dup, false);
    assert.equal(stream.getStatus().publishedCount, 1);

    assert.ok(cap.res.text.includes("event: domain_invalidation"));
    assert.ok(cap.res.text.includes('"domains":["analyses","ranking","portfolio","overview"]'));
  } finally {
    cap.req.emit("close");
    stream.close();
  }
});

test("Shell (sincronizar-paineis.js) conecta em /api/events/stream para domain_invalidation", async () => {
  const src = await readFile(
    new URL("../frontend/src/shell/scripts/sincronizar-paineis.js", import.meta.url),
    "utf8",
  );
  assert.ok(src.includes("/api/events/stream"));
  assert.ok(src.includes("domain_invalidation"));
  assert.ok(src.includes("adtis:domain-invalidated"));
  assert.ok(src.includes("adtis-module-frame"));
  assert.ok(src.includes("'methodology'"));
});

test("Alteração confirmada de entrevista invalida os painéis da jornada", async () => {
  const analytics = createAnalyticsHandler();
  const cap = makeStreamCapture();
  analytics.handleDomainEventsStream(cap.req, cap.res, { id: "usr-internal" });
  const path = "/api/journey/submissions/12345678-1234-4123-8123-123456789012/interviews";
  try {
    analytics.recordAdtisAction({ method: "POST", path, requestId: "journey-conflict", statusCode: 409 });
    assert.ok(!cap.res.text.includes("journey-conflict"));
    analytics.recordAdtisAction({ method: "POST", path, requestId: "journey-success", statusCode: 200 });
    assert.match(cap.res.text, /capture_journey_updated/);
    assert.match(cap.res.text, /"domains":\["analyses","overview","portfolio"\]/);
    assert.ok(!cap.res.text.includes(path));
    analytics.recordAdtisAction({
      method: "POST", path: "/api/filho/convert-to-startup", requestId: "child-converted", statusCode: 201,
    });
    assert.match(cap.res.text, /"eventId":"act_child-converted","eventName":"child_opportunity_updated"/);
    analytics.recordAdtisAction({
      method: "POST",
      path: "/api/workflow/startups/12345678-1234-4123-8123-123456789012/plans",
      requestId: "wf-plan-created",
      statusCode: 201,
    });
    assert.match(cap.res.text, /"eventId":"act_wf-plan-created","eventName":"workflow_updated"/);
    assert.match(cap.res.text, /"domains":\["portfolio","overview"\]/);
    analytics.recordAdtisAction({
      method: "POST",
      path: "/api/disec/methods",
      requestId: "method-published",
      statusCode: 200,
    });
    assert.match(cap.res.text, /"eventId":"act_method-published","eventName":"methodology_updated"/);
    assert.match(cap.res.text, /"domains":\["methodology","analyses","ranking","overview"\]/);
  } finally {
    cap.req.emit("close");
    await analytics.close();
  }
});

test("PostgreSQL: evento da jornada em instância B entrega domain_invalidation via NOTIFY à instância A", async (t) => {
  const isolatedId = process.argv[2] === "--disposable" ? process.argv[3] : null;
  if (!isolatedId && process.env.ANALYTICS_LIVE_PG !== "1") {
    t.skip("Requer --domain-realtime-only no runner isolado ou ANALYTICS_LIVE_PG=1 com PostgreSQL migrado.");
    return;
  }

  const pool = isolatedId
    ? (await import("./disposable-target.mjs")).disposableTarget(isolatedId).pool("app_api")
    : new pg.Pool((await import("../server/config.mjs")).connection(false));
  const analyticsA = createAnalyticsHandler({ pool });
  const analyticsB = createAnalyticsHandler({ pool });
  const cap = makeStreamCapture();

  try {
    await analyticsA.ready;
    await analyticsB.ready;

    analyticsA.handleDomainEventsStream(cap.req, cap.res, { id: "usr-sync-live" });
    const reqId = `sync-${crypto.randomUUID().slice(0, 8)}`;

    analyticsB.recordAdtisAction({
      method: "POST",
      path: "/api/journey/submissions/12345678-1234-4123-8123-123456789012/interviews",
      statusCode: 200,
      durationMs: 19,
      actorId: "usr-sync-live",
      requestId: reqId,
    });

    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      if (cap.res.text.includes(`act_${reqId}`)) break;
      await new Promise((r) => setTimeout(r, 60));
    }

    assert.ok(cap.res.text.includes(`act_${reqId}`), "Instância A deveria receber invalidação via PostgreSQL NOTIFY");
    assert.ok(cap.res.text.includes('"analyses"'));
    assert.ok(cap.res.text.includes('capture_journey_updated'));
    assert.ok(cap.res.text.includes('"portfolio"'));
    assert.ok(cap.res.text.includes('"overview"'));
  } finally {
    cap.req.emit("close");
    await analyticsA.close();
    await analyticsB.close();
    await pool.end();
  }
});
