import test from 'node:test';
import assert from 'node:assert/strict';
import { routeContract } from '../server/authorization.mjs';
import { portfolioTabs } from '../shared/portfolio-tabs.mjs';

const company = '12345678-1234-4234-8234-123456789abc';
const root = '/api/workflow/startups/' + company;

test('the 17 approved company profile sections remain ordered, with relationship areas permission-gated', () => {
  const onlyProfile = portfolioTabs(new Set(['startup.read']));
  assert.equal(onlyProfile.length, 17);
  for (const id of ['mensagens', 'engajamento', 'projetos'])
    assert.equal(onlyProfile.find(item => item.id === id)?.enabled, false, id + ' must not become public');
  const canManage = portfolioTabs(new Set(['startup.read', 'workflow.read', 'workflow.manage']));
  for (const id of ['mensagens', 'engajamento', 'projetos'])
    assert.equal(canManage.find(item => item.id === id)?.enabled, true, id);
});

test('company messaging routes require a matching company and an explicitly scoped read/write capability', () => {
  assert.deepEqual(routeContract('GET ' + root + '/messages'), {
    action: 'workflow.read', alternatives: ['enterprise.workflow.read'], startupId: company,
  });
  assert.deepEqual(routeContract('POST ' + root + '/messages', { body: 'hello' }), {
    action: 'workflow.manage', alternatives: ['enterprise.workflow.write'], startupId: company,
  });
  assert.equal(routeContract('GET /api/workflow/startups/../../private/messages'), null);
});

test('opportunities and engagement cannot inherit enterprise message writing privileges', () => {
  assert.deepEqual(routeContract('GET ' + root + '/engagement'), {
    action: 'workflow.read', alternatives: [], startupId: company,
  });
  assert.deepEqual(routeContract('GET ' + root + '/opportunities'), {
    action: 'workflow.read', alternatives: [], startupId: company,
  });
  assert.deepEqual(routeContract('POST ' + root + '/opportunities'), {
    action: 'workflow.manage', alternatives: [], startupId: company,
  });
  assert.deepEqual(routeContract('POST ' + root + '/opportunities/' + company + '/state'), {
    action: 'workflow.manage', alternatives: [], startupId: company,
  });
});

test('non-v2 sessions cannot reach the company relationship handler', async () => {
  const { handleCompanyRelationships } = await import('../server/company-relationship-api.mjs');
  const result = await handleCompanyRelationships({ actor: { v2: false }, path: root + '/messages' });
  assert.equal(result, false);
});
