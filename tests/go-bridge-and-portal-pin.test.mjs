import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ClientPortalService,
  HourlySchedulerService,
  EmailCenterService,
} from '../server/analytics/bundle.mjs';
import {
  createGoEngineClient,
  signInternalHeaders,
  validateSecretEntropy,
  normalizeQuery,
  canonicalV2String,
} from '../server/analytics/goEngineClient.mjs';

test('ClientPortalService protege modo PIN sem vazar hash e valida via verifyPin', async () => {
  const portals = new ClientPortalService();

  await assert.rejects(
    () =>
      portals.createPortal(
        {
          slug: 'pin-invalido',
          client_name: 'BioNova Ltda',
          title: 'Portal BioNova',
          access_mode: 'PIN',
        },
        'superadmin',
      ),
    (err) => err?.code === 'INVALID_PIN' && err?.status === 422,
  );

  const created = await portals.createPortal(
    {
      slug: 'bionova-pin',
      client_name: 'BioNova Saúde Digital',
      title: 'Portal BioNova PIN',
      access_mode: 'PIN',
      access_pin: '849201',
    },
    'superadmin',
  );

  assert.equal(created.access_mode, 'PIN');
  assert.equal(created.has_pin, true);
  assert.equal('access_pin_hash' in created, false);

  assert.equal(await portals.verifyPin('bionova-pin', '849201'), true);
  assert.equal(await portals.verifyPin('bionova-pin', '000000'), false);

  const authPortal = await portals.createPortal(
    {
      slug: 'empresa-auth',
      client_name: 'AuthTech SA',
      title: 'Portal Restrito',
      access_mode: 'AUTHENTICATED',
    },
    'superadmin',
  );
  assert.equal(authPortal.access_mode, 'AUTHENTICATED');
  assert.equal(authPortal.has_pin, false);
});

test('ClientPortalService.fetchLiveStartupSnapshot consulta analytics.public_client_portal_snapshot', async () => {
  const startupId = '11111111-2222-4333-8444-555555555555';
  const expectedSnap = {
    company: { name: 'Farma Norte', sector: 'Biotecnologia', city: 'Fortaleza', stage: 'PUBLICADA' },
    disec_score: { overall: 4.2, score_100: 84, track: 'Converter' },
  };
  const mockPool = {
    async query(sql, params) {
      assert.match(sql, /analytics\.public_client_portal_snapshot/);
      assert.equal(params[0], startupId);
      return { rows: [{ snap: expectedSnap }] };
    },
  };
  const portals = new ClientPortalService(mockPool);
  const snap = await portals.fetchLiveStartupSnapshot(startupId);
  assert.deepEqual(snap, expectedSnap);
  assert.equal(await portals.fetchLiveStartupSnapshot('invalid-uuid'), null);
});

test('HourlySchedulerService executa jobs IDLE no bootstrap e suporta runAllEnabled', async () => {
  const scheduler = new HourlySchedulerService();
  const initialRuns = await scheduler.tickDueJobs({ runNeverExecuted: true });
  assert.equal(initialRuns.length, 5);
  assert.ok(initialRuns.every((r) => r.status === 'SUCCESS'));

  const batch = await scheduler.runAllEnabled('superadmin@adtis.org.br');
  assert.equal(batch.executed, 5);
  assert.equal(batch.failed, 0);
});

test('EmailCenterService registra eventos automaticos e reprocessa logs FAILED', async () => {
  const emailCenter = new EmailCenterService();
  await emailCenter.recordSystemEmailEvent({
    template_key: 'DIAGNOSTIC_RECEIPT',
    recipient_email: 'contato@empresa.com.br',
    status: 'FAILED',
    error_message: 'Timeout SMTP transitório',
    actor_id: 'sistema-filho',
  });

  const before = await emailCenter.listTestLogs(10);
  assert.equal(before.length, 1);
  assert.equal(before[0].status, 'FAILED');

  const retry = await emailCenter.retryFailedLogs('superadmin@adtis.org.br');
  assert.equal(retry.retried, 1);
  assert.equal(retry.succeeded, 1);

  const after = await emailCenter.listTestLogs(10);
  assert.equal(after.length, 2);
  assert.equal(after[0].status, 'SANDBOX_CAPTURED');
  assert.match(after[0].subject, /\[Reenvio\]/);
});

test('goEngineClient assina v2 com query normalizada, body digest e rejeita segredo fraco/default', async () => {
  assert.equal(validateSecretEntropy('adtis-go-internal-dev-secret'), false);
  assert.equal(validateSecretEntropy('short'), false);
  assert.equal(validateSecretEntropy('a'.repeat(40)), false);

  const strongSecret = '9b2f7e4c1d8a5063f9e2b1c4d7a8e0f19b2f7e4c1d8a5063f9e2b1c4d7a8e0f1';
  assert.equal(validateSecretEntropy(strongSecret), true);

  assert.throws(
    () =>
      signInternalHeaders({
        secret: 'adtis-go-internal-dev-secret',
        method: 'GET',
        path: '/v1/metrics',
      }),
    /STRONG_HMAC_SECRET_REQUIRED/,
  );

  assert.equal(normalizeQuery('z=2&limit=12&a=1'), 'a=1&limit=12&z=2');

  const headers = signInternalHeaders({
    secret: strongSecret,
    keyId: 'rot-1',
    serviceId: 'adtis-node-core',
    method: 'POST',
    path: '/v1/events/ingest?b=2&a=1',
    actorId: 'lsnADMIN',
    context: 'INTERNAL',
    caps: 'superadmin.manage,startup.read',
    bodyString: '{"events":[{"name":"ok"}]}',
    requestId: 'req-fixed-1234',
    timestampSec: 1700000000,
  });
  assert.equal(headers['X-ADTIS-Auth-Version'], 'v2');
  assert.equal(headers['X-ADTIS-Key-Id'], 'rot-1');
  assert.equal(headers['X-ADTIS-Service'], 'adtis-node-core');
  assert.equal(headers['X-ADTIS-Internal-Ts'], '1700000000');
  assert.equal(headers['X-ADTIS-Actor'], 'lsnADMIN');
  assert.match(headers['X-ADTIS-Body-Sha256'], /^[a-f0-9]{64}$/);
  assert.match(headers['X-ADTIS-Internal-Sig'], /^[a-f0-9]{64}$/);
  assert.match(
    canonicalV2String({
      method: 'GET',
      path: '/v1/indicators',
      rawQuery: 'limit=12&a=1',
      timestampSec: 1700000000,
      serviceId: 'adtis-node-core',
      requestId: 'req-1',
      actorId: 'lsnADMIN',
      context: 'INTERNAL',
      caps: 'b,a',
    }),
    /^v2\nGET\n\/v1\/indicators\na=1&limit=12\n1700000000\nadtis-node-core\nreq-1\nlsnADMIN\nINTERNAL\na,b\n/,
  );

  const missingSecretClient = createGoEngineClient({
    baseUrl: 'http://127.0.0.1:3105',
    secret: '',
  });
  const blockedSnap = await missingSecretClient.getRuntimeSnapshot('lsnADMIN');
  assert.equal(blockedSnap.available, false);
  assert.equal(blockedSnap.reason, 'STRONG_HMAC_SECRET_REQUIRED');

  const offlineClient = createGoEngineClient({
    baseUrl: 'http://127.0.0.1:59999',
    secret: strongSecret,
    timeoutMs: 250,
  });
  const snap = await offlineClient.getRuntimeSnapshot('lsnADMIN');
  assert.equal(snap.available, false);
  assert.equal(snap.mode, 'node-fallback');
});
