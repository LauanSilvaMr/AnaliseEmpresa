import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCycleActivity, cyclePrefix } from '../frontend/src/innovation/cycle.js';

const example = {
  experiment: {
    title: 'Teste de repetibilidade', stage: '3',
    hypothesis: 'A medição pode ser repetida nas mesmas condições.',
    procedure: 'Repetir o teste com os mesmos parâmetros.',
    metric: 'Percentual de resultados consistentes', unit: '%', baseline: null,
    target: 95, observed: null, direction: 'at-least', reference: '',
    learning: '', checks: [],
  },
  gap: 'A avaliação identificou falta de evidência de repetibilidade.',
  origin: 'DISEC v3 · Tecnologia e produto',
  planId: 'plan-A', assignedTo: 'analista-A', due: '2026-12-01',
};

test('liga lacuna e versão do DISEC a uma atividade interna que exige evidência', () => {
  const result = buildCycleActivity(example);
  assert.equal(result.planId, 'plan-A');
  assert.equal(result.body.assignedTo, 'analista-A');
  assert.equal(result.body.requiresEvidence, true);
  assert.equal(result.body.visibility, 'INTERNAL');
  assert.equal(result.body.dueAt, '2026-12-02T02:59:59.000Z');
  assert.ok(result.body.title.startsWith(cyclePrefix));
  assert.match(result.body.description, /Lacuna investigada: A avaliação/);
  assert.match(result.body.description, /Prazo local: 2026-12-01/);
  assert.match(result.body.description, /DISEC v3 · Tecnologia e produto/);
  assert.match(result.body.description, /Executar o teste/);
});

test('rejeita vínculo incompleto, data impossível e descrição maior que o contrato', () => {
  assert.throws(() => buildCycleActivity({ ...example, gap: '  ' }), /lacuna/);
  assert.throws(() => buildCycleActivity({ ...example, assignedTo: '' }), /responsável/);
  assert.throws(() => buildCycleActivity({ ...example, due: '2026-02-30' }), /data/);
  assert.throws(() => buildCycleActivity({ ...example, experiment: { ...example.experiment, procedure: 'x'.repeat(2000) } }), /2.000/);
});
