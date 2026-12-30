import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectEmailConfiguration, inspectWorkerContract } from '../server/integrations/email-preflight.mjs';

const base = {
  EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_synthetic_test', RESEND_FROM: 'teste@example.invalid',
  APP_ORIGIN: 'https://adtis.example.invalid', ADTIS_DELIVERY_KEY: 'a'.repeat(64),
  DB_HOST: 'db.example.invalid', DB_NAME: 'adtis', DB_WORKER_PASSWORD: 'synthetic-password',
};

test('local origin requires authorized recipients before reporting email configured', () => {
  const local = {...base, APP_ORIGIN: 'http://localhost:3000'};
  const missing = inspectEmailConfiguration(local);
  assert.equal(missing.status, 'CONFIG_INCOMPLETE');
  assert.ok(missing.application.missing.includes('EMAIL_LOCAL_RECIPIENTS'));
  const invalid = inspectEmailConfiguration({...local, EMAIL_LOCAL_RECIPIENTS: 'not-an-email'});
  assert.equal(invalid.status, 'CONFIG_INVALID');
  assert.ok(invalid.application.invalid.includes('EMAIL_LOCAL_RECIPIENTS'));
  assert.equal(inspectEmailConfiguration({...local, EMAIL_LOCAL_RECIPIENTS: 'one@example.org, two@example.org'}).status, 'CONFIGURED');
});

test('absence is distinct from incomplete and invalid configuration', () => {
  assert.equal(inspectEmailConfiguration({}).status, 'NOT_CONFIGURED');
  assert.equal(inspectEmailConfiguration({EMAIL_PROVIDER: 'resend'}).status, 'CONFIG_INCOMPLETE');
  assert.equal(inspectEmailConfiguration({...base, EMAIL_PROVIDER: 'private-unrecognized-value'}).status, 'CONFIG_INVALID');
});

test('explicit local delivery mode does not require a recipient allowlist', () => {
  assert.equal(inspectEmailConfiguration({...base, APP_ORIGIN:'http://localhost:3000', EMAIL_LOCAL_ALLOW_ALL:'1'}).status, 'CONFIGURED');
});

test('valid syntax does not imply connectivity or delivery', () => {
  const r = inspectEmailConfiguration(base);
  assert.equal(r.status, 'CONFIGURED');
  assert.equal(r.transport.status, 'CONFIGURED');
  assert.equal(r.worker.status, 'CONFIGURED');
  assert.equal(r.webhook.status, 'NOT_CONFIGURED');
  assert.equal(r.connectivity, 'NOT_CHECKED');
  assert.equal(r.delivery, 'NOT_CHECKED');
});

test('no environment values, including invalid provider names, are exposed', () => {
  const env = {...base, EMAIL_PROVIDER: 'secret-provider-value', RESEND_API_KEY: 'secret-api-value', DB_WORKER_PASSWORD: 'secret-db-value', APP_ORIGIN: 'https://secret-origin.invalid'};
  const output = JSON.stringify(inspectEmailConfiguration(env));
  for (const value of Object.values(env)) if (value.length > 5) assert.ok(!output.includes(value));
});

test('reports specific invalid fields and separates missing worker settings', () => {
  const r = inspectEmailConfiguration({...base, RESEND_API_KEY: 'bad', APP_ORIGIN: 'http://remote.invalid', ADTIS_DELIVERY_KEY: 'bad', DB_PORT: '65536', DB_WORKER_PASSWORD: ''});
  assert.deepEqual(r.transport.invalid, ['RESEND_API_KEY']);
  assert.deepEqual(r.application.invalid, ['APP_ORIGIN', 'ADTIS_DELIVERY_KEY']);
  assert.deepEqual(r.worker.invalid, ['DB_PORT']);
  assert.deepEqual(r.worker.missing, ['DB_WORKER_PASSWORD']);
});

test('supports Brevo, SMTP with STARTTLS and existing implicit Resend selection', () => {
  assert.equal(inspectEmailConfiguration({...base, EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'synthetic-brevo-key', BREVO_FROM_EMAIL: 'teste@example.invalid'}).status, 'CONFIGURED');
  assert.equal(inspectEmailConfiguration({...base, EMAIL_PROVIDER: '', RESEND_API_KEY: 're_synthetic_test'}).provider, 'resend');
  const smtp = {...base, EMAIL_PROVIDER: 'smtp', SMTP_HOST: 'mail.example.invalid', SMTP_FROM: 'Teste <teste@example.invalid>', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_STARTTLS: 'true', SMTP_USER: 'test', SMTP_PASSWORD: 'test-secret'};
  assert.equal(inspectEmailConfiguration(smtp).status, 'CONFIGURED');
  assert.ok(inspectEmailConfiguration({...smtp, SMTP_STARTTLS: 'false'}).transport.invalid.includes('SMTP_SECURE'));
  assert.ok(inspectEmailConfiguration({...smtp, SMTP_PASSWORD: ''}).transport.missing.includes('SMTP_PASSWORD'));
  assert.ok(inspectEmailConfiguration({...smtp, SMTP_PORT: '0'}).transport.invalid.includes('SMTP_PORT'));
});

test('webhook configuration is separate and validates the signing secret format', () => {
  assert.equal(inspectEmailConfiguration({...base, RESEND_WEBHOOK_SECRET: 'whsec_' + Buffer.alloc(32).toString('base64')}).webhook.status, 'CONFIGURED');
  assert.equal(inspectEmailConfiguration({...base, RESEND_WEBHOOK_SECRET: 'whsec_invalid'}).webhook.status, 'CONFIG_INVALID');
});

test('database probe checks contracts without claiming or settling mail', async () => {
  let calls = 0;
  const report = await inspectWorkerContract(async (sql) => {
    calls++;
    assert.match(sql, /^SELECT /);
    assert.match(sql, /to_regprocedure/);
    assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|CALL)\b/i);
    return {rows: [{role_ok: true, claim_ok: true, settle_ok: true, heartbeat_ok: true, tls_ok: true}]};
  });
  assert.equal(calls, 1);
  assert.equal(report.status, 'CONTRACT_READY');
  assert.equal((await inspectWorkerContract(async () => ({rows: [{role_ok: true}]}))).status, 'CONTRACT_INCOMPLETE');
  const failed = await inspectWorkerContract(async () => { throw Error('secret-database-error'); });
  assert.equal(failed.status, 'DATABASE_UNAVAILABLE');
  assert.ok(!JSON.stringify(failed).includes('secret-database-error'));
});
