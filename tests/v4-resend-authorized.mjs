// Explicit, one-shot operator probe. Never included in npm test or automatic CI.
import assert from 'node:assert/strict';
import { readFileSync, openSync, closeSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { testRuntime } from './v2-test-runtime.mjs';
import { persistentDeliveryWorker } from '../server/delivery-worker.mjs';
import { createResendTransport } from '../server/integrations/resend.mjs';
import { artifactPath } from './artifacts.mjs';

assert.equal(process.argv[3], '--authorize-one-delivered-resend-dev', 'explicit authorization flag required');
const recipient = 'delivered@resend.dev';
const credentials = parseEnv(readFileSync(new URL('../.env.local', import.meta.url), 'utf8'));
assert.match(credentials.RESEND_API_KEY || '', /^re_[A-Za-z0-9_-]{8,}$/);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let worker;
const evidence = { kind: 'PROVIDER_TEST_SIMULATION', recipient, from: 'ADTIS <token@adtis.app.br>', linkValidation: 'PENDING_PUBLIC_HOSTING', apiHttp: null, providerHttp: null, providerMessageId: null, databaseState: null, outboundRequests: 0 };
try {
  const usersBefore = Number((await ctx.root.query('SELECT count(*) FROM adtis.app_user')).rows[0].count);
  const response = await ctx.request('/identity/register', {
    method: 'POST', expected: 202,
    body: { email: recipient, name: 'Homologação controlada Resend', phone: '85999990000', organization: 'Teste descartável do provedor', purpose: 'Validação técnica autorizada sem ativação de conta' },
  });
  evidence.apiHttp = response.response.status;
  assert.deepEqual(response.json, { queued: true });
  const queue = (await ctx.root.query('SELECT a.digest,s.delivery_dedupe FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1', [recipient])).rows;
  assert.equal(queue.length, 1);
  evidence.correlationId = createHash('sha256').update('adtis-delivery:' + queue[0].delivery_dedupe).digest('hex').slice(0, 32);
  worker = await ctx.target.client('app_worker');
  const role = (await worker.query('SELECT current_user AS role')).rows[0].role;
  assert.equal(role, 'app_worker');
  const send = createResendTransport({
    apiKey: credentials.RESEND_API_KEY,
    from: evidence.from,
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.resend.com/emails');
      const payload = JSON.parse(options.body);
      assert.deepEqual(payload.to, [recipient]);
      assert.equal(evidence.outboundRequests, 0, 'one outbound send only');
      // O_EXCL survives process crashes and prevents accidental reuse of this authorization.
      closeSync(openSync(new URL('../.local/homologation-2026-12-02/resend-send-once.lock', import.meta.url), 'wx', 0o600));
      evidence.outboundRequests++;
      const result = await fetch(url, options);
      evidence.providerHttp = result.status;
      return result;
    },
  });
  const deliver = persistentDeliveryWorker({
    query: (...args) => worker.query(...args), key: process.env.ADTIS_DELIVERY_KEY,
    origin: 'https://adtis.app.br', provider: 'resend', transport: send,
  });
  await worker.query("SELECT identity.record_delivery_worker('resend','idle')");
  assert.equal(await deliver(), true);
  await worker.query("SELECT identity.record_delivery_worker('resend','accepted')");
  const receipt = (await ctx.root.query('SELECT r.message_id,r.state FROM identity.resend_delivery_receipt r WHERE r.access_digest=$1', [queue[0].digest])).rows[0];
  assert.ok(receipt?.message_id);
  assert.equal(receipt.state, 'ACCEPTED');
  evidence.providerMessageId = receipt.message_id;
  evidence.databaseState = receipt.state;
  evidence.worker = { role, provider: 'resend', outcome: 'accepted', mode: 'production-worker-single-iteration', heartbeatPersisted: true };
  assert.equal(Number((await ctx.root.query('SELECT count(*) FROM adtis.app_user')).rows[0].count), usersBefore);
  assert.equal(evidence.outboundRequests, 1);
  // Read-only provider verification; never retries POST /emails.
  for (let i = 0; i < 5; i++) {
    const result = await fetch('https://api.resend.com/emails/' + receipt.message_id, { headers: { Authorization: 'Bearer ' + credentials.RESEND_API_KEY }, signal: AbortSignal.timeout(10000) });
    if (result.ok) {
      const status = await result.json();
      evidence.providerReadHttp = result.status;
      evidence.providerFinalEvent = status.last_event || null;
      if (status.last_event === 'delivered') break;
    } else evidence.providerReadHttp = result.status;
    await delay(1000);
  }
  evidence.webhook = 'NOT_REGISTERED_DATABASE_REMAINS_ACCEPTED';
  console.log(JSON.stringify(evidence));
} finally {
  writeFileSync(artifactPath('resend-authorized.json'), JSON.stringify(evidence, null, 2) + '\n');
  await worker?.end();
  await ctx.close();
}
