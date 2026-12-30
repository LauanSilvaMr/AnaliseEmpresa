import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createAnalyticsHandler } from '../server/analytics/bundle.mjs';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test('SSE compartilha cálculo por filtros somente na mesma rodada e isola falhas de sockets', async () => {
  const analytics = createAnalyticsHandler();
  const streams = [];
  try {
    await analytics.ready;
    for (const timezone of ['UTC', 'UTC', 'America/Fortaleza', 'UTC']) {
      const req = new EventEmitter();
      req.method = 'GET'; req.url = `/api/analytics/stream?timezone=${timezone}`; req.headers = {};
      req.setTimeout = () => {};
      const stream = { req, frames: [], fail: false };
      const res = {
        setTimeout() {}, writeHead() {},
        write(chunk) { if (stream.fail) throw Error('closed socket'); stream.frames.push(String(chunk)); },
      };
      await analytics.handleProtectedAnalytics({path:'/api/analytics/stream', req, res, actor:{id:'test-superadmin'}});
      streams.push(stream);
    }
    streams[3].fail = true;
    let calculations = 0;
    const refresh = analytics.store.refreshSessionHeartbeats.bind(analytics.store);
    analytics.store.refreshSessionHeartbeats = () => { calculations++; return refresh(); };
    const lastSnapshot = stream => {
      const frame = stream.frames.filter(frame => frame.startsWith('data: ') && frame.includes('recent_events')).at(-1);
      return JSON.parse(frame.slice(6));
    };
    for (let round = 1; round <= 2; round++) {
      const marker = `sharing-round-${round}`;
      analytics.recordAdtisAction({method:'GET',path:'/api/startups',statusCode:200,durationMs:1,requestId:marker});
      const cursor = analytics.store.cursorCounter;
      const deadline = Date.now() + 4000;
      while (streams.slice(0,3).some(stream => lastSnapshot(stream).cursor !== cursor) && Date.now() < deadline) await pause(20);
      assert.equal(calculations, round * 2, 'um cálculo por conjunto de filtros a cada rodada');
      for (const stream of streams.slice(0,3)) {
        const snapshot = lastSnapshot(stream);
        assert.equal(snapshot.cursor, cursor, 'clientes saudáveis recebem a rodada nova');
        assert.ok(JSON.stringify(snapshot).includes(marker), 'snapshot não reaproveita evento antigo');
      }
      assert.deepEqual(lastSnapshot(streams[0]), lastSnapshot(streams[1]), 'clientes equivalentes recebem o mesmo resultado');
    }
  } finally {
    for (const stream of streams) stream.req.emit('close');
    await analytics.close();
  }
});
