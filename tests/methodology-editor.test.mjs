import assert from 'node:assert/strict';
import test from 'node:test';
import { calculatePillars, defaultMethod, validateMethod } from '../shared/disec-method.mjs';
import { diffMethod, prepareMethod } from '../frontend/src/admin/methodology-model.js';

test('manual proposal validates against the official model without mutating the reference', () => {
  const proposal = structuredClone(defaultMethod);
  proposal.thresholds.maturity = 70;
  proposal.evidenceAboveScore = 4;
  proposal.criteria[0].required = !defaultMethod.criteria[0].required;
  const config = prepareMethod(proposal);
  assert.deepEqual(validateMethod(config), config);
  assert.equal(defaultMethod.thresholds.maturity, 60);
  assert.equal(defaultMethod.evidenceAboveScore, 3);
  assert.deepEqual(diffMethod(defaultMethod, config).map(change => change.after),
    ['70', '4', defaultMethod.criteria[0].required ? 'Opcional' : 'Obrigatório']);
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

test('cutoff boundaries and editable pillar weights (sum 100) are enforced on edit', () => {
  const proposal = structuredClone(defaultMethod);
  for (const cutoff of [NaN, -1, 101]) {
    proposal.thresholds.maturity = cutoff;
    assert.throws(() => prepareMethod(proposal), /cortes/);
  }
  proposal.thresholds.maturity = 0;
  proposal.thresholds.alignment = 100;
  assert.deepEqual(prepareMethod(proposal).thresholds, { maturity: 0, alignment: 100 });
  proposal.weights = { maturity: 30, alignment: 40, readiness: 30 };
  assert.deepEqual(prepareMethod(proposal).weights, proposal.weights);
  proposal.weights = { maturity: 30, alignment: 40, readiness: 40 };
  assert.throws(() => prepareMethod(proposal), /somar 100/);
});

test('the diff tracks additions and removals even when the criterion weight is unchanged', () => {
  const proposal = structuredClone(defaultMethod);
  const before = proposal.criteria[0];
  proposal.criteria[0] = { ...before, id: 'validation', name: 'Validação técnica' };
  // A fase do critério acompanha a troca de identificador (como faz o editor).
  for (const phase of Object.keys(proposal.phases)) proposal.phases[phase] = proposal.phases[phase].map(id => id === before.id ? 'validation' : id);
  const changes = diffMethod(defaultMethod, prepareMethod(proposal)).filter(change => !/^Triagem de mesa/.test(change.field));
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
