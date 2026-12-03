import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDeliverySettings } from '../server/delivery-secrets.mjs';
import { EmailCenterService } from '../server/analytics/bundle.mjs';

const key = 'a'.repeat(64);
test('hosted delivery refuses loopback and non-institutional origins', () => {
  const hosted = { NODE_ENV: 'production' };
  for (const origin of ['http://localhost:3000', 'https://localhost', 'https://evil.example']) {
    assert.throws(() => validateDeliverySettings(key, origin, hosted), /INVALID_MAIL_ORIGIN/);
  }
  assert.doesNotThrow(() => validateDeliverySettings(key, 'https://adtis.app.br', hosted));
  assert.doesNotThrow(() => validateDeliverySettings(key, 'http://localhost:3000', { NODE_ENV: 'development' }));
  assert.throws(() => validateDeliverySettings(key, 'http://192.168.1.8:3000', hosted), /INVALID_MAIL_ORIGIN/);
});

test('failed administrative security logs cannot regenerate access messages', async () => {
  const center = new EmailCenterService();
  await center.updateSettings({ provider_mode: 'resend' }, 'admin');
  for (const templateKey of ['INVITE', 'EMAIL_VERIFICATION', 'PASSWORD_RECOVERY']) {
    await center.recordTestLog({ recipientEmail: 'test@example.invalid', templateKey, subject: 'Segurança', provider: 'resend', status: 'FAILED', actorId: 'admin' });
  }
  const result = await center.retryFailedLogs('admin', async () => assert.fail('security email regenerated from analytics log'));
  assert.equal(result.retried, 0);
  assert.equal(result.skipped, 3);
  assert.equal((await center.listTestLogs()).length, 3);
});

test('provider rejection cannot be reported as accepted by administrative retry', async () => {
  const center = new EmailCenterService();
  await center.updateSettings({ provider_mode: 'resend' }, 'admin');
  await center.recordTestLog({ recipientEmail: 'test@example.invalid', templateKey: 'WELCOME', subject: 'Teste', provider: 'resend', status: 'FAILED', actorId: 'admin' });
  const result = await center.retryFailedLogs('admin', async () => ({ accepted: false }));
  assert.equal(result.succeeded, 0);
  assert.equal(result.failed, 1);
});

test('administrative test rendering never contains a valid-looking security code', async () => {
  const center = new EmailCenterService();
  const settings = await center.getSettings();
  const template = (await center.listTemplates()).find(t => t.template_key === 'INVITE');
  const rendered = center.renderTestMessage(template, settings, { actionUrl: 'https://adtis.app.br/pages/acesso.html' });
  assert.match(rendered.subject, /TESTE ADMINISTRATIVO/);
  assert.match(rendered.text, /não ativa contas/i);
  assert.doesNotMatch(rendered.text + rendered.html, /\b\d{8}\b/);
});
