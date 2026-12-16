// Regras do fluxo da Central de Análises (8 etapas) sobre a função pura do servidor.
// Não substitui a homologação com banco: aqui o contexto (estado oficial, avaliação DISEC) é simulado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFlowAction } from '../server/analysis-flow-api.mjs';
import { defaultMethod } from '../shared/disec-method.mjs';
import { perguntasAprofundamento } from '../shared/disec-aprofundamento.mjs';
const respostasRoteiro = fase => Object.fromEntries(defaultMethod.criteria.flatMap(c => {
  const perguntas = perguntasAprofundamento(c.id, fase);
  return perguntas.length ? [[c.id, perguntas.map(() => 'Conclusão sintética com fonte ou limitação.')]] : [];
}));
import {
  SITUACOES, VERTICAIS, COLETA, BLOCOS_REVISAO, BLOCOS_VALIDACAO, progressoDados, campoValido,
  liberacaoN2, etapaInicial, FLOW_ACTIONS, coletaCompleta, blocosCompletos, totalColeta,
} from '../shared/analysis-flow.mjs';

const pessoas = [
  { id: 'adm', role: 'ADMIN' },
  { id: 'a1', role: 'ANALISTA' },
  { id: 'a2', role: 'ANALISTA' },
  { id: 'a3', role: 'ANALISTA' },
];
// 07/12/2026 (segunda) 09:00 em Fortaleza.
const AGORA = Date.parse('2026-12-07T12:00:00Z');
const ctx = (extra = {}) => ({ people: pessoas, analysis: { state: 'EM_TRIAGEM' }, evaluation: null, actorId: 'a1', now: AGORA, ...extra });
const vazio = (stage = 1, analysts = []) => ({ stage, analysts, data: {}, stageLog: {} });
const falha = (fn, code) => assert.throws(fn, (e) => e.code === code, code);

const camposValidos = {
  cnpj: '12.345.678/0001-90', nome: 'Startup Teste', responsavel: 'Pessoa', data_dados: '01/12/2026', razao: 'Startup Teste Ltda',
  contato: 'contato@exemplo.test', doc: 'Contrato social', data_abertura: '10/03/2020', situacao: SITUACOES[0], score: '72',
  just: 'Cadastro conferido com a origem.', setor: 'Saúde', segmento: 'Telessaúde e telemedicina', vert1: VERTICAIS[0], cep: '60000-000',
  endereco: 'Rua Exemplo, 100', porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim',
};
const coletaOk = Object.fromEntries(COLETA.map(([k]) => [k, { st: 'ok', tags: [], obs: '' }]));
const blocos = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { st: 'ok', obs: '' }]));
const n2 = (extra = {}) => ({
  perguntas: respostasRoteiro('interview'),
  passo: 3, convidados: ['a1', 'a2'], time: 'Ana, Bruno', inicio: '09:00', termino: '10:10', coleta: coletaOk,
  notas: { a1: 8, a2: 7.5 }, justificativa: 'Justificativa final da N2 com detalhes.', enquadramento: 'Enquadrada na vertical.', vertical: '', ...extra,
});

test('regras puras compartilhadas: dados, coleta, blocos, liberação e etapa inicial', () => {
  const hoje = new Date(AGORA);
  for (const [k, v] of Object.entries(camposValidos)) assert.ok(campoValido(k, v, camposValidos, hoje), k);
  assert.equal(campoValido('cnpj', '123'), false);
  // Dados Meta 4: porte e UF da lista, LGPD só confirmada com 'sim'.
  assert.equal(campoValido('uf', 'XX'), false);
  assert.equal(campoValido('porte', 'Gigante'), false);
  assert.equal(campoValido('lgpd', 'nao'), false);
  assert.equal(campoValido('lgpd', ''), false);
  assert.equal(campoValido('contato_obs', ''), true, 'opcional vazio é válido');
  assert.equal(campoValido('vert2', VERTICAIS[0], { vert1: VERTICAIS[0] }), false, 'vertical secundária ≠ primária');
  const p = progressoDados(camposValidos, ['cnpj', 'nome'], ['cnpj'], hoje);
  assert.equal(p.concluivel, false, 'recebido sem conferência bloqueia');
  assert.equal(progressoDados(camposValidos, ['cnpj', 'nome'], ['cnpj', 'nome'], hoje).concluivel, true);
  assert.equal(COLETA.reduce((s, c) => s + c[2], 0), 100);
  assert.equal(coletaCompleta(coletaOk), true);
  assert.equal(totalColeta(coletaOk), 100);
  assert.equal(blocosCompletos({ ...blocos(7), 3: { st: 'aj', obs: '' } }, 7), false, 'ajuste exige comentário');
  assert.equal(blocosCompletos({ ...blocos(7), 3: { st: 'aj', obs: 'corrigir' } }, 7), true);
  assert.equal(liberacaoN2({ data: '2026-12-08', hora: '10:00' }), Date.parse('2026-12-08T12:00:00Z'), '1 h antes, em Fortaleza');
  assert.deepEqual(['EM_TRIAGEM', 'REPROVADA_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO', 'CONCLUIDA', 'PUBLICADA'].map((s) => etapaInicial(s)), [1, 2, 4, 5, 7, 8]);
  assert.equal(etapaInicial('EM_AUDITORIA', true), 8);
  assert.equal(FLOW_ACTIONS.confirmar, 'evaluation.approve');
  assert.equal(FLOW_ACTIONS['nao-publicar'], 'evaluation.approve');
});

test('analista obrigatório: nenhuma etapa avança sem analista atribuído', () => {
  const dados = { action: 'dados', revision: null, campos: camposValidos, recebidos: [], conferidos: [], concluir: true };
  falha(() => applyFlowAction(vazio(1), ctx(), dados), 'ANALYST_REQUIRED');
  falha(() => applyFlowAction(vazio(2), ctx({ analysis: { state: 'EM_AUDITORIA' } }), { action: 'n1', revision: 1 }), 'ANALYST_REQUIRED');
  falha(() => applyFlowAction(vazio(3), ctx(), { action: 'agenda', revision: 1, data: '2026-12-08', hora: '10:00' }), 'ANALYST_REQUIRED');
  falha(() => applyFlowAction(vazio(7), ctx(), { action: 'nao-publicar', revision: 1, motivo: 'motivo suficiente' }), 'ANALYST_REQUIRED');
  // Rascunho (sem concluir) é permitido sem analista.
  const r = applyFlowAction(vazio(1), ctx(), { ...dados, concluir: false });
  assert.equal(r.stage, 1);
  assert.deepEqual(r.data.dados.campos.cnpj, camposValidos.cnpj);
  // Analistas só da lista de pessoas.
  falha(() => applyFlowAction(vazio(1), ctx(), { action: 'analistas', revision: null, analysts: ['intruso'] }), 'INVALID_ANALYSTS');
  assert.deepEqual(applyFlowAction(vazio(1), ctx(), { action: 'analistas', revision: null, analysts: ['a1', 'a1', 'a2'] }).analysts, ['a1', 'a2']);
});

test('fluxo completo: Dados → N1 → Agenda → N2 → Revisão → Validação (outro analista) → Confirmação → Publicação', () => {
  let f = vazio(1, ['a1']);
  const passo = (c, body) => { f = applyFlowAction(f, ctx(c), body); return f; };

  // 1 Dados
  falha(() => applyFlowAction(f, ctx(), { action: 'dados', revision: 0, campos: { ...camposValidos, cnpj: '1' }, recebidos: [], conferidos: [], concluir: true }), 'DATA_INCOMPLETE');
  passo({}, { action: 'dados', revision: 0, campos: camposValidos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  assert.equal(f.stage, 2);
  assert.ok(f.stageLog[1]);

  // 2 N1: a triagem oficial precisa estar aprovada
  falha(() => applyFlowAction(f, ctx(), { action: 'n1', revision: 1 }), 'TRIAGE_REQUIRED');
  // N1 = triagem de mesa Meta 4: exige rascunho DISEC com B1, B3, B5 e o enquadramento na vertical.
  falha(() => applyFlowAction(f, ctx({ analysis: { state: 'EM_AUDITORIA' } }), { action: 'n1', revision: 1 }), 'DESK_TRIAGE_REQUIRED');
  const mesa = (valores) => ({
    id: 'ev-n1', completed_at: null, method: defaultMethod,
    payload: {
      scores: defaultMethod.criteria.map((c) => ({ id: c.id, value: valores[c.code] ?? null, filledBy: valores[c.code] ? 'analyst' : null, justification: '', evidence: valores[c.code] > 3 ? 'Site e deck' : '' })),
      primaryVertical: 'V2', secondaryVerticals: [], verticalFit: 'direct', verticalReason: 'Telessaúde na APS', interviewDate: '', participants: '', phase: 'desk',
    },
  });
  falha(() => applyFlowAction(f, ctx({ analysis: { state: 'EM_AUDITORIA' }, evaluation: mesa({ B1: 5, B3: 4 }) }), { action: 'n1', revision: 1 }), 'DESK_TRIAGE_INCOMPLETE');
  passo({ analysis: { state: 'EM_AUDITORIA' }, evaluation: mesa({ B1: 5, B3: 4, B5: 3 }) }, { action: 'n1', revision: 1, perguntas: respostasRoteiro('desk') });
  assert.equal(f.stage, 3);
  assert.equal(f.data.n1.avaliacao, 'ev-n1');
  assert.equal(f.data.n1.preliminar.maturidade, null, 'sem A1–A5 a maturidade preliminar fica em branco');
  assert.ok(f.data.n1.preliminar.alinhamento > 0);
  // 3.4 · Lista "Confirmar na reunião" fixada na conclusão da N1: A1 a A5 ficaram em branco na mesa.
  assert.deepEqual(f.data.n1.pontos.map((p) => p.id), ['branco:A1', 'branco:A2', 'branco:A3', 'branco:A4', 'branco:A5']);

  // 3 Agenda: sem fim de semana, sem passado; N2 só 1 h antes
  falha(() => applyFlowAction(f, ctx(), { action: 'agenda', revision: 2, data: '2026-12-12', hora: '10:00' }), 'INVALID_SCHEDULE');
  falha(() => applyFlowAction(f, ctx(), { action: 'agenda', revision: 2, data: '2026-12-07', hora: '08:30' }), 'INVALID_SCHEDULE');
  falha(() => applyFlowAction(f, ctx(), { action: 'iniciar-n2', revision: 2 }), 'SCHEDULE_REQUIRED');
  passo({}, { action: 'agenda', revision: 2, data: '2026-12-08', hora: '10:00' });
  assert.deepEqual(f.data.reuniao, { data: '2026-12-08', hora: '10:00' });
  falha(() => applyFlowAction(f, ctx(), { action: 'iniciar-n2', revision: 3 }), 'N2_LOCKED');
  passo({ now: Date.parse('2026-12-08T12:00:00Z') }, { action: 'iniciar-n2', revision: 3 });
  assert.equal(f.stage, 4);

  // 4 N2: convidados entram como analistas; concluir exige a avaliação DISEC oficial concluída
  passo({}, { action: 'n2', revision: 4, n2: n2({ termino: '' }), concluir: false });
  assert.deepEqual(f.analysts, ['a1', 'a2']);
  falha(() => applyFlowAction(f, ctx(), { action: 'n2', revision: 5, n2: n2({ termino: '' }), concluir: true }), 'N2_INCOMPLETE');
  falha(() => applyFlowAction(f, ctx(), { action: 'n2', revision: 5, n2: n2({ notas: { a1: 8 } }), concluir: true }), 'N2_INCOMPLETE');
  falha(() => applyFlowAction(f, ctx(), { action: 'n2', revision: 5, n2: n2({ notas: { a1: 11, a2: 7 } }), concluir: false }), 'INVALID_N2');
  const marcas = Object.fromEntries(f.data.n1.pontos.map((p, i) => [p.id, i ? 'confirmado' : 'ajustado']));
  // 5.4 · Fluxo da versão nova: a N2 só conclui com a N2b decidida (gatilhos em tests/n2b-gatilhos.test.mjs).
  falha(() => applyFlowAction(f, ctx({ analysis: { state: 'EM_AUDITORIA' }, evaluation: { id: 'ev0', completed_at: null } }), { action: 'n2', revision: 5, n2: n2({ pontos: marcas, decisor: false }), concluir: true }), 'N2B_PENDING');
  f = { ...f, data: { ...f.data, n2b: { necessaria: false, gatilhos: [], pendentes: [], dispensas: [], pedido: null, registro: 'N2b não necessária' } } };
  falha(() => applyFlowAction(f, ctx({ analysis: { state: 'EM_AUDITORIA' }, evaluation: { id: 'ev0', completed_at: null } }), { action: 'n2', revision: 5, n2: n2({ pontos: marcas, decisor: true }), concluir: true }), 'DISEC_REQUIRED');
  const avaliacao = { id: 'ev1', completed_at: '2026-12-08T13:20:00Z', result: { final: 64.2, status: 'Desenvolver' }, approved_at: null, published: false };
  // A análise segue em EM_AUDITORIA: EM_REVISAO/CONCLUIDA são da nota por critérios legada.
  // 3.4/5.3 · Concluir exige cada ponto marcado (confirmado ou ajustado) e o decisor informado.
  const comAvaliacao = ctx({ analysis: { state: 'EM_AUDITORIA' }, evaluation: avaliacao });
  falha(() => applyFlowAction(f, comAvaliacao, { action: 'n2', revision: 5, n2: n2({ decisor: true }), concluir: true }), 'N2_INCOMPLETE');
  falha(() => applyFlowAction(f, comAvaliacao, { action: 'n2', revision: 5, n2: n2({ pontos: marcas }), concluir: true }), 'N2_INCOMPLETE');
  falha(() => applyFlowAction(f, comAvaliacao, { action: 'n2', revision: 5, n2: n2({ pontos: { 'branco:Z9': 'confirmado' } }), concluir: false }), 'INVALID_N2');
  passo({ analysis: { state: 'EM_AUDITORIA' }, evaluation: avaliacao }, { action: 'n2', revision: 5, n2: n2({ pontos: marcas, decisor: false }), concluir: true });
  assert.equal(f.data.n2.decisor, false);
  assert.equal(f.data.n2.pontos['branco:A1'], 'ajustado');
  assert.equal(f.stage, 5);
  assert.equal(f.data.n2.nota, 64.2, 'a nota é a oficial do DISEC');
  assert.equal(f.data.n2.rota, 'Desenvolver');

  // 5 Revisão: 7 blocos; ao concluir, os revisores saem da lista
  falha(() => applyFlowAction(f, ctx(), { action: 'revisao', revision: 6, passo: 7, blocos: blocos(6), parecer: '', concluir: true }), 'REVIEW_INCOMPLETE');
  // 5.5 · Sem caso obrigatório, o segundo olhar é opcional: aqui ele é pedido (fluxo de validação continua disponível).
  passo({}, { action: 'revisao', revision: 6, passo: 7, blocos: blocos(BLOCOS_REVISAO), parecer: '', concluir: true, segundoOlhar: true });
  assert.equal(f.stage, 6);
  assert.deepEqual(f.data.revisao.analistas, ['a1', 'a2']);
  assert.deepEqual(f.analysts, []);

  // 6 Validação: quem revisou não valida
  falha(() => applyFlowAction(f, ctx(), { action: 'analistas', revision: 7, analysts: ['a2'] }), 'REVIEWER_CANNOT_VALIDATE');
  passo({}, { action: 'analistas', revision: 7, analysts: ['a3'] });
  const validar = { action: 'validacao', revision: 8, passo: 9, blocos: blocos(BLOCOS_VALIDACAO), parecer: 'Validação independente ok.', ciente: true, concluir: true };
  const cv = (x) => ctx({ analysis: { state: 'EM_AUDITORIA' }, evaluation: avaliacao, ...x });
  falha(() => applyFlowAction(f, cv({ actorId: 'a1' }), validar), 'REVIEWER_CANNOT_VALIDATE');
  falha(() => applyFlowAction(f, cv({ actorId: 'a3' }), { ...validar, ciente: false }), 'VALIDATION_INCOMPLETE');
  falha(() => applyFlowAction(f, cv({ actorId: 'a3', evaluation: { ...avaliacao, id: 'ev2' } }), validar), 'DISEC_REQUIRED');
  passo({ actorId: 'a3', evaluation: avaliacao }, validar);
  assert.equal(f.stage, 7);
  assert.deepEqual(f.data.validacao.analistas, ['a3']);

  // 7 Confirmação: só admin; exige aprovação e publicação oficiais
  falha(() => applyFlowAction(f, ctx(), { action: 'analistas', revision: 9, analysts: ['a3'] }), 'ADMIN_REQUIRED');
  passo({}, { action: 'analistas', revision: 9, analysts: ['adm'] });
  const ctxAdm = (ev) => ctx({ actorId: 'adm', analysis: { state: 'CONCLUIDA' }, evaluation: ev });
  falha(() => applyFlowAction(f, ctxAdm(avaliacao), { action: 'confirmar', revision: 10, ciente: true }), 'PUBLICATION_REQUIRED');
  falha(() => applyFlowAction(f, ctxAdm(avaliacao), { action: 'confirmar', revision: 10, ciente: false }), 'AWARENESS_REQUIRED');
  passo({ actorId: 'adm', evaluation: { ...avaliacao, approved_at: '2026-12-09T10:00:00Z', published: true } }, { action: 'confirmar', revision: 10, ciente: true });
  assert.equal(f.stage, 8);
  assert.equal(f.data.confirmacao.ok, true);
  assert.deepEqual(Object.keys(f.stageLog).sort(), ['1', '2', '3', '4', '5', '6', '7']);

  // 8 Publicação é final
  falha(() => applyFlowAction(f, ctx(), { action: 'analistas', revision: 11, analysts: ['a1'] }), 'INVALID_STAGE');
});

test('Não publicar: volta para a Validação, guarda o motivo e limpa a validação anterior', () => {
  const f7 = {
    stage: 7, analysts: ['adm'], stageLog: { 6: '2026-12-06T10:00:00Z' },
    data: { revisao: { analistas: ['a1'] }, validacao: { analistas: ['a3'], blocos: blocos(9), parecer: 'ok ok ok ok', ciente: true } },
  };
  falha(() => applyFlowAction({ ...f7, analysts: ['a3'] }, ctx(), { action: 'nao-publicar', revision: 1, motivo: 'motivo suficiente' }), 'ADMIN_REQUIRED');
  falha(() => applyFlowAction(f7, ctx({ actorId: 'adm' }), { action: 'nao-publicar', revision: 1, motivo: 'curto' }), 'INVALID_FIELD');
  const f = applyFlowAction(f7, ctx({ actorId: 'adm' }), { action: 'nao-publicar', revision: 1, motivo: 'Faltam evidências financeiras.' });
  assert.equal(f.stage, 6);
  assert.deepEqual(f.analysts, []);
  assert.equal(f.data.validacao, undefined);
  assert.equal(f.data.recusas.length, 1);
  assert.equal(f.data.recusas[0].motivo, 'Faltam evidências financeiras.');
  assert.equal(f.data.confirmacao.ok, false);
  assert.ok(f.stageLog[7]);
  // A revisão continua registrada: o revisor segue impedido de validar.
  falha(() => applyFlowAction(f, ctx(), { action: 'analistas', revision: 2, analysts: ['a1'] }), 'REVIEWER_CANNOT_VALIDATE');
  // Nova validação por outro analista volta à Confirmação.
  let g = applyFlowAction(f, ctx(), { action: 'analistas', revision: 2, analysts: ['a2'] });
  g = applyFlowAction(g, ctx({ actorId: 'a2', evaluation: { id: 'ev1', completed_at: '2026-12-08T13:20:00Z' } }), { action: 'validacao', revision: 3, passo: 9, blocos: blocos(9), parecer: 'Revalidada após ajuste.', ciente: true, concluir: true });
  assert.equal(g.stage, 7);
  assert.equal(g.data.recusas.length, 1, 'histórico de recusas preservado');
});

test('ações fora da etapa e campos desconhecidos são recusados', () => {
  falha(() => applyFlowAction(vazio(4, ['a1']), ctx(), { action: 'n1', revision: 1 }), 'INVALID_STAGE');
  falha(() => applyFlowAction(vazio(1, ['a1']), ctx(), { action: 'xpto', revision: 1 }), 'INVALID_ACTION');
  assert.throws(() => applyFlowAction(vazio(1, ['a1']), ctx(), { action: 'n1', revision: 1, extra: true }));
  falha(() => applyFlowAction(vazio(1, ['a1']), ctx(), { action: 'dados', revision: 1, campos: { senha: 'x' }, recebidos: [], conferidos: [], concluir: false }), 'INVALID_FIELDS');
});
