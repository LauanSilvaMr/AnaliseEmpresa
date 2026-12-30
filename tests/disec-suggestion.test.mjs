import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMethod } from '../shared/disec-method.mjs';
import { SUGESTAO_FORMULARIO, bloqueioSugestoes, divergenciasSemJustificativa, registroSugestao, sugestaoValida, sugestoesNaoConfirmadas } from '../shared/disec-suggestion.mjs';

const sug = (value) => registroSugestao(value, SUGESTAO_FORMULARIO, '2026-12-11T12:00:00.000Z');
const nota = (id, p) => ({ id, value: null, filledBy: null, justification: '', evidence: '', ...p });

test('sugestão guarda regra, versão, fonte e data, e é validada', () => {
  const s = sug(2);
  assert.deepEqual(Object.keys(s), ['value', 'rule', 'version', 'source', 'at']);
  assert.equal(sugestaoValida(s, defaultMethod), true);
  for (const ruim of [null, [], { ...s, value: 9 }, { ...s, rule: '' }, { ...s, at: 'ontem' }, { ...s, extra: 1 }]) assert.equal(sugestaoValida(ruim, defaultMethod), false);
});

test('nota sugerida não confirmada bloqueia a conclusão; confirmar libera', () => {
  const pendente = [nota('technology', { value: 2, filledBy: 'startup', suggested: sug(2), justification: 'Sugerida pelo formulário do Diagnóstico (autodeclarado): 50%.' })];
  assert.deepEqual(sugestoesNaoConfirmadas(pendente, defaultMethod), ['A1']);
  assert.equal(bloqueioSugestoes(pendente, defaultMethod).code, 'UNCONFIRMED_SUGGESTION');
  const confirmada = [{ ...pendente[0], filledBy: 'analyst' }];
  assert.equal(bloqueioSugestoes(confirmada, defaultMethod), null);
});

test('mudar mais de 1 ponto exige justificativa própria (o texto automático não vale)', () => {
  const auto = 'Sugerida pelo formulário do Diagnóstico (autodeclarado): 50%.';
  const mudou = (justification, value = 4) => [nota('technology', { value, filledBy: 'analyst', suggested: sug(2), justification })];
  assert.deepEqual(divergenciasSemJustificativa(mudou(auto), defaultMethod), ['A1']);
  assert.equal(bloqueioSugestoes(mudou(''), defaultMethod).code, 'SUGGESTION_DIVERGENCE');
  assert.equal(bloqueioSugestoes(mudou('Piloto em operação visto na entrevista.'), defaultMethod), null);
  assert.equal(bloqueioSugestoes(mudou(auto, 3), defaultMethod), null, 'diferença de 1 ponto não exige');
  assert.equal(bloqueioSugestoes(mudou(auto, null), defaultMethod), null, 'em branco fica fora');
});

test('avaliações antigas sem suggested continuam válidas', () => {
  assert.equal(bloqueioSugestoes([nota('technology', { value: 2, filledBy: 'startup' })], defaultMethod), null);
  assert.equal(bloqueioSugestoes(undefined, defaultMethod), null);
});
