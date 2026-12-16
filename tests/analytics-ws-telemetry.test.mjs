import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { buildSnapshot, createAnalyticsHandler } from "../server/analytics/bundle.mjs";

function encodeMaskedTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const mask = crypto.randomBytes(4);
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i += 1) {
    masked[i] = payload[i] ^ mask[i % 4];
  }
  let header;
  if (payload.length < 126) {
    header = Buffer.from([0x81, 0x80 | payload.length]);
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  }
  return Buffer.concat([header, mask, masked]);
}

function connectRawWs(port, path = "/api/analytics/ws") {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString("base64");
    const expectedAccept = crypto
      .createHash("sha1")
      .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
      .digest("base64");

    const socket = net.connect(port, "127.0.0.1");
    let handshakeDone = false;
    let buf = Buffer.alloc(0);
    const messages = [];
    const waiters = [];

    const flushWaiters = () => {
      while (waiters.length > 0 && messages.length > 0) {
        const w = waiters.shift();
        w(messages.shift());
      }
    };

    const parseFrames = () => {
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) break;
          len = buf.readUInt16BE(2);
          off = 4;
        }
        if (buf.length < off + len) break;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (opcode === 0x1) {
          messages.push(JSON.parse(payload.toString("utf8")));
          flushWaiters();
        }
      }
    };

    socket.on("error", reject);
    socket.on("connect", () => {
      socket.write(
        [
          `GET ${path} HTTP/1.1`,
          `Host: 127.0.0.1:${port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Key: ${key}`,
          "Sec-WebSocket-Version: 13",
          "\r\n",
        ].join("\r\n"),
      );
    });

    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!handshakeDone) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) return;
        const headers = buf.subarray(0, idx).toString("utf8");
        assert.ok(headers.startsWith("HTTP/1.1 101"), `handshake inesperado: ${headers}`);
        assert.ok(headers.includes(expectedAccept), "Sec-WebSocket-Accept inválido");
        handshakeDone = true;
        buf = buf.subarray(idx + 4);
        parseFrames();
        resolve({
          sendJson(obj) {
            socket.write(encodeMaskedTextFrame(JSON.stringify(obj)));
          },
          nextMessage(timeoutMs = 2000) {
            if (messages.length > 0) return Promise.resolve(messages.shift());
            return new Promise((resMsg, rejMsg) => {
              const t = setTimeout(() => rejMsg(new Error("Timeout aguardando mensagem WS")), timeoutMs);
              waiters.push((m) => {
                clearTimeout(t);
                resMsg(m);
              });
            });
          },
          close() {
            socket.destroy();
          },
        });
      } else {
        parseFrames();
      }
    });
  });
}

test("WebSocket RFC 6455: ping/pong, operational_note broadcast para 2 clientes e ack_incident", async () => {
  const analytics = createAnalyticsHandler();
  // Semeia 1 incidente real no store para testar ACK bidirecional via WS
  analytics.store.ingestEvent({
    event_id: "evt_ws_inc_1",
    event_name: "http_error",
    system: "adtis_principal",
    session_id: "sess_ws_1",
    page_id: "/api/disec/avaliacoes",
    origin: "real_telemetry",
    properties: { http_status: 500, endpoint: "/api/disec/avaliacoes" },
  });
  const incidentId = Array.from(analytics.store.incidents.values())[0].incident_id;

  const server = http.createServer();
  server.on("upgrade", (req, socket, head) => {
    analytics.handleWebSocketUpgrade(req, socket, head, {
      id: "sa-ws",
      login: "superadmin@adtis.org.br",
    });
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const c1 = await connectRawWs(port);
  const c2 = await connectRawWs(port);

  try {
    const hello1 = await c1.nextMessage();
    const hello2 = await c2.nextMessage();
    assert.equal(hello1.type, "connected");
    assert.equal(hello2.type, "connected");
    assert.equal(analytics.wsHub.getStatus().activeConnections, 2);

    // 1. Ping -> Pong
    c1.sendJson({ type: "ping" });
    const pong = await c1.nextMessage();
    assert.equal(pong.type, "pong");

    // 2. Nota operacional enviada por C1 chega para C1 e C2 e é registrada no store
    c1.sendJson({ type: "operational_note", message: "Iniciando diagnóstico do endpoint DISEC" });
    const n1 = await c1.nextMessage();
    const n2 = await c2.nextMessage();
    assert.equal(n1.type, "operational_note");
    assert.equal(n2.type, "operational_note");
    assert.equal(n2.message, "Iniciando diagnóstico do endpoint DISEC");
    assert.ok(analytics.store.events.some((e) => e.event_name === "operational_note"));

    // 3. ACK de incidente via WS atualiza AnalyticsStore e notifica C2
    c1.sendJson({ type: "ack_incident", incidentId });
    const ack1 = await c1.nextMessage();
    const ack2 = await c2.nextMessage();
    assert.equal(ack1.type, "incident_updated");
    assert.equal(ack1.incident.status, "reconhecido");
    assert.equal(ack2.incident.incident_id, incidentId);
  } finally {
    c1.close();
    c2.close();
    await analytics.close();
    await new Promise((r) => server.close(r));
  }
});

test("TelemetryTracer (W3C traceparent + spans) e buildSnapshot refletindo estado real do PostgreSQL/Redis", async () => {
  const analytics = createAnalyticsHandler();
  try {
    const incomingTrace = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const ctx = analytics.parseOrCreateTraceContext(incomingTrace);
    assert.equal(ctx.traceId, "4bf92f3577b34da6a3ce929d0e0e4736");
    assert.equal(ctx.parentSpanId, "00f067aa0ba902b7");
    assert.match(ctx.traceparent, /^00-4bf92f3577b34da6a3ce929d0e0e4736-[0-9a-f]{16}-01$/);

    analytics.telemetry.recordSpan({
      name: "POST /api/disec/avaliacoes",
      traceId: ctx.traceId,
      spanId: ctx.spanId,
      parentSpanId: ctx.parentSpanId,
      durationMs: 18.4,
      statusCode: 201,
      attributes: { "http.route": "/api/disec/avaliacoes" },
    });
    const summary = analytics.telemetry.getSummary();
    assert.equal(summary.exporterMode, "local_ring_buffer");
    assert.equal(summary.totalSpans, 1);
    assert.equal(summary.recentSpans[0].traceId, ctx.traceId);

    const snapWithPg = buildSnapshot(analytics.store, {}, {
      mode: "postgres_listen_notify",
      listening: true,
      channel: "adtis_analytics_events",
      persistedCount: 5,
      notificationsReceived: 2,
      hydratedEventsCount: 1,
      lastError: null,
    });
    assert.match(snapWithPg.infra.postgres_status, /PostgreSQL LISTEN\/NOTIFY ativo/);
    assert.ok(!snapWithPg.infra.postgres_status.includes("emulado"));
    assert.match(snapWithPg.infra.redis_status, /pronto para Redis Streams|REDIS_URL/);
  } finally {
    await analytics.close();
  }
});
