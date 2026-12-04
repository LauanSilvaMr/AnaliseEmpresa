import assert from 'node:assert/strict';
import test from 'node:test';
import { calculatePillars, defaultMethod, validateMethod } from '../shared/disec-method.mjs';
import { diffMethod, prepareMethod } from '../frontend/src/admin/methodology-model.js';

test('manual proposal validates against the official model without mutating the reference', () => {
  const proposal = structuredClone(defaultMethod);
  proposal.thresholds.maturity = 70;
  proposal.aggregation.readiness = 'simple';
  proposal.criteria[0].required = false;
  const config = prepareMethod(proposal);
  assert.deepEqual(validateMethod(config), config);
  assert.equal(defaultMethod.thresholds.maturity, 60);
  assert.equal(defaultMethod.criteria[0].required, true);
  assert.deepEqual(diffMethod(defaultMethod, config).map(change => change.after), ['70', 'Média simples', 'Opcional']);
});

test('changing the cutoff affects the route while preserving the weighted score for the same pillars', () => {
  const notes = { maturity: 65, alignment: 80, readiness: 70 };
  const proposal = structuredClone(defaultMethod);
  proposal.thresholds.maturity = 70;
  const baseline = calculatePillars(notes, defaultMethod);
  const scenario = calculatePillars(notes, prepareMethod(proposal));
  assert.equal(baseline.status, 'Converter');
  assert.equal(scenario.status, 'Desenvolver');
  assert.equal(baseline.final, scenario.final);
});

test('cutoff boundaries and institutional weighting are enforced on edit', () => {
  const proposal = structuredClone(defaultMethod);
  for (const cutoff of [NaN, -1, 101]) {
    proposal.thresholds.maturity = cutoff;
    assert.throws(() => prepareMethod(proposal), /cortes/);
  }
  proposal.thresholds.maturity = 0;
  proposal.thresholds.alignment = 100;
  assert.deepEqual(prepareMethod(proposal).thresholds, { maturity: 0, alignment: 100 });
  proposal.weights = { maturity: 30, alignment: 40, readiness: 30 };
  assert.throws(() => prepareMethod(proposal), /Pesos institucionais/);
});

test('the diff tracks additions and removals even when the criterion weight is unchanged', () => {
  const proposal = structuredClone(defaultMethod);
  const before = proposal.criteria[0];
  proposal.criteria[0] = { ...before, id: 'validation', name: 'Validação técnica' };
  const changes = diffMethod(defaultMethod, prepareMethod(proposal));
  assert.equal(changes.length, 2);
  assert.deepEqual(changes[0], { field: 'Remoção de critério', before: before.name, after: 'Removido' });
  assert.match(changes[1].after, /Validação técnica/);
  assert.deepEqual(diffMethod(defaultMethod, defaultMethod), []);
});


test('versioned manual questions are validated and changes are reviewed',()=>{
 const proposal=structuredClone(defaultMethod);
 proposal.criteria[0].questions=[{id:'q1',text:'Existe protótipo?',required:true}];
 assert.deepEqual(validateMethod(prepareMethod(proposal)),proposal);
 assert.match(diffMethod(defaultMethod,proposal)[0].field,/Perguntas/);
 proposal.criteria[0].questions.push({...proposal.criteria[0].questions[0]});
 assert.throws(()=>validateMethod(proposal),/Pergunta/);
});
