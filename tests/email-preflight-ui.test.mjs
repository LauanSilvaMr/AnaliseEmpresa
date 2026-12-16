import test from 'node:test';
import assert from 'node:assert/strict';
import { createIntegrationMonitor } from '../server/integrations/status.mjs';
import { renderEmailPreflight } from '../frontend/src/admin/email-preflight.js';

const find = env => createIntegrationMonitor({environment: env}).snapshot().items.find(i => i.id === 'email');
const createNode = (tag, value, className) => ({tag, value, className, children: [], append(...children) {this.children.push(...children);}});
const allText = n => [n.value, ...n.children.map(allText)].filter(Boolean).join(' ');

test('HTTP diagnostic returns sanitised settings without requiring worker secrets', () => {
  const report = find({EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_private_synthetic', RESEND_FROM: 'private@example.invalid', APP_ORIGIN: 'https://app.example.invalid', ADTIS_DELIVERY_KEY: 'f'.repeat(64), DB_WORKER_PASSWORD: 'sensitive-worker-value'}).preflight;
  assert.equal(report.transport.status, 'CONFIGURED');
  assert.equal(report.application.status, 'CONFIGURED');
  assert.ok(!Object.hasOwn(report, 'worker'));
  assert.ok(!JSON.stringify(report).includes('private'));
});

test('a separately configured HTTP webhook is detected even with implicit SMTP', () => {
  const report = find({RESEND_WEBHOOK_SECRET: 'whsec_' + Buffer.alloc(32).toString('base64')}).preflight;
  assert.equal(report.webhook.status, 'CONFIGURED');
});

test('panel uses diagnostic states and limits field names to superadmin', () => {
  const report = find({EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'invalid'}).preflight;
  for (const privileged of [false, true]) {
    const root = createNode('section');
    renderEmailPreflight({root, node: createNode, report, privileged});
    const text = allText(root);
    assert.match(text, /Configuração visível ao HTTP/);
    assert.match(text, /Configuração inválida/);
    assert.match(text, /não confirma/);
    assert.equal(text.includes('RESEND_API_KEY'), privileged);
    assert.ok(!text.includes('invalid'));
  }
});

test('missing diagnostic is compatible with older API deployments', () => {
  const root = createNode('section');
  renderEmailPreflight({root, node: createNode, report: undefined, privileged: true});
  assert.deepEqual(root.children, []);
});
