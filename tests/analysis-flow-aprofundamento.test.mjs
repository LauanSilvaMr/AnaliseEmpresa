import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFlowAction } from '../server/analysis-flow-api.mjs';
import { defaultMethod } from '../shared/disec-method.mjs';
import { COLETA } from '../shared/analysis-flow.mjs';
import { perguntasAprofundamento } from '../shared/disec-aprofundamento.mjs';

const respostas = fase => Object.fromEntries(defaultMethod.criteria.flatMap(c => {
  const questions = perguntasAprofundamento(c.id, fase);
  return questions.length ? [[c.id, questions.map(() => 'Verificação registrada com fonte ou limitação.')]] : [];
}));
const flow = stage => ({ stage, analysts: ['analista'], data: {}, stageLog: {} });
const evaluation = {
  id: 'avaliacao', completed_at: null, method: defaultMethod,
  payload: { phase: 'desk', primaryVertical: 'V2', secondaryVerticals: [], verticalFit: 'direct', verticalReason: 'Solução de diagnóstico', interviewDate: '', participants: '', strengths: '', limitations: '',
    scores: defaultMethod.criteria.map(c => ({ id: c.id, value: ({ B1: 5, B3: 4, B5: 3 })[c.code] ?? null, filledBy: 'analyst', evidence: 'Fonte conferida', justification: '' })) },
};
const context = { actorId: 'analista', people: [{ id: 'analista', role: 'ANALISTA' }], analysis: { state: 'EM_AUDITORIA' }, evaluation };

test('N1 salva respostas incompletas como rascunho, mas exige todas para avançar', () => {
  const draft = applyFlowAction(flow(2), context, { action: 'n1', revision: 1, concluir: false, perguntas: { technology: ['Resposta parcial'] } });
  assert.equal(draft.stage, 2);
  assert.deepEqual(draft.data.perguntasN1, { technology: ['Resposta parcial'] });
  assert.throws(() => applyFlowAction(draft, context, { action: 'n1', revision: 2 }), e => e.code === 'N1_QUESTIONS_INCOMPLETE');
  const done = applyFlowAction(draft, context, { action: 'n1', revision: 2, perguntas: respostas('desk') });
  assert.equal(done.stage, 3);
  assert.deepEqual(done.data.perguntasN1, respostas('desk'));
  assert.deepEqual(flow(2).data, {}, 'ação não altera o estado de entrada');
});

test('N2 salva e recupera o roteiro e rejeita conclusão com respostas ausentes ou em branco', () => {
  const n2 = { passo: 3, convidados: ['analista'], time: 'Equipe', inicio: '09:00', termino: '10:00',
    coleta: Object.fromEntries(COLETA.map(([id]) => [id, { st: 'ok', tags: [], obs: '' }])),
    notas: { analista: 8 }, justificativa: 'Reunião concluída com as evidências registradas.', enquadramento: 'V2', vertical: 'V2' };
  const ctx = { ...context, evaluation: { ...evaluation, completed_at: '2026-12-12T12:00:00Z', result: { final: 70, status: 'Converter' } } };
  const draft = applyFlowAction(flow(4), ctx, { action: 'n2', revision: 1, n2: { ...n2, perguntas: { technology: ['Resposta parcial'] } }, concluir: false });
  assert.deepEqual(draft.data.n2.perguntas, { technology: ['Resposta parcial'] });
  assert.throws(() => applyFlowAction(draft, ctx, { action: 'n2', revision: 2, n2, concluir: true }), e => e.code === 'N2_QUESTIONS_INCOMPLETE');
  const full = respostas('interview'); full.technology[1] = '   ';
  assert.throws(() => applyFlowAction(draft, ctx, { action: 'n2', revision: 2, n2: { ...n2, perguntas: full }, concluir: true }), e => e.code === 'N2_QUESTIONS_INCOMPLETE');
  const done = applyFlowAction(draft, ctx, { action: 'n2', revision: 2, n2: { ...n2, perguntas: respostas('interview') }, concluir: true });
  assert.equal(done.stage, 5);
  assert.deepEqual(done.data.n2.perguntas, respostas('interview'));
});

test('servidor rejeita perguntas desconhecidas e respostas com formato ou tamanho inválido', () => {
  for (const perguntas of [{ unknown: ['x'] }, { technology: [42] }, { technology: ['x'.repeat(1001)] }, { technology: ['a', 'b', 'c', 'd'] }, []]) {
    assert.throws(() => applyFlowAction(flow(2), context, { action: 'n1', revision: 1, concluir: false, perguntas }), e => e.code === 'INVALID_QUESTIONS');
  }
});
