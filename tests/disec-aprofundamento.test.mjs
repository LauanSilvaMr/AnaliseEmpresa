import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMethod, phaseCriteria } from '../shared/disec-method.mjs';
import { perguntasAprofundamento } from '../shared/disec-aprofundamento.mjs';

test('N1 amplia a pesquisa dos oito critérios de mesa, com fonte e sem entrevista', () => {
  const questions = phaseCriteria(defaultMethod, 'desk').flatMap(c => {
    const items = perguntasAprofundamento(c.id, 'desk');
    assert.equal(items.length, 3, c.code);
    for (const text of items) {
      assert.match(text, /^(Verifique|Procure|Compare|Identifique|Confira) /);
      assert.match(text, /\([^()]+\)\.?$/);
      assert.doesNotMatch(text, /pergunte|na entrevista|vocês/i);
    }
    return items;
  });
  assert.equal(questions.length, 24);
  assert.equal(new Set(questions).size, questions.length);
});

test('N2 amplia os treze critérios, inclusive a confirmação da N1', () => {
  const snapshot = structuredClone(defaultMethod);
  const questions = defaultMethod.criteria.flatMap(c => {
    const items = perguntasAprofundamento(c.id, 'interview');
    assert.equal(items.length, 3, c.code);
    for (const text of items) assert.match(text, /\?$/);
    return items;
  });
  assert.equal(questions.length, 39);
  assert.equal(new Set(questions).size, questions.length);
  assert.deepEqual(defaultMethod, snapshot, 'o roteiro complementar não altera a metodologia');
});

test('fase ou critério desconhecido não recebe perguntas de outra etapa', () => {
  assert.deepEqual(perguntasAprofundamento('anchor', 'desk'), []);
  assert.deepEqual(perguntasAprofundamento('unknown', 'interview'), []);
  assert.deepEqual(perguntasAprofundamento('technology', 'unknown'), []);
});
