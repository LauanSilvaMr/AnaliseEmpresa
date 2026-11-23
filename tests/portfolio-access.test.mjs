import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenPage } from '../shared/access-experience.mjs';

test('carteira 360 exige startup.read no contexto interno', () => {
  const internal = { activeContext: { type: 'INTERNAL' }, capabilities: [ { action: 'startup.read', context: 'INTERNAL' } ] };
  assert.equal(canOpenPage(internal, 'acompanhamento'), true);
  assert.equal(canOpenPage({ ...internal, capabilities: [] }, 'acompanhamento'), false);
  assert.equal(canOpenPage({ ...internal, activeContext: {type: 'ENTERPRISE'} }, 'acompanhamento'), false);
});
