import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChildOrigin, cleanEligibility, stageFromTempo, trackLabel } from '../server/child-origin.mjs';

// Diagnóstico de origem congelado no encaminhamento do Sistema Filho para a Central de Análise.
const detail = {
  id: '11111111-1111-4111-8111-111111111111', instancia: 'adtis-filho-web', etapa: 5, versao: 5, form_versao: '2026.11.1',
  atualizado_em: '2026-12-08T01:10:00.000Z',
  consentimento: { versao: '2026.11.1', em: '2026-12-08T01:00:00.000Z' },
  catalogo: [{ indice: 0, etapa: 2, dimensao: 'Estratégia e gestão', texto: 'Tem missão escrita?', tipo: 'sn' }, { indice: 1, etapa: 2, dimensao: 'Estratégia e gestão', texto: 'Marque:', tipo: 'ck' }],
  etapas: {
    1: { concluida_em: '2026-12-08T01:01:00.000Z', dados: { organizacao: 'Org', responsavel: 'Ana', tipo: 'Empresa privada', setor: 'Saúde', tempo: '1 a 3 anos', aceite_termo: true, declaracao_veracidade: true } },
    2: { concluida_em: '2026-12-08T01:03:30.000Z', dados: [{ indice: 0, valores: ['1'] }, { indice: 1, valores: ['0', '2'] }] },
  },
  resultado: { percentual: 52, nivel: 'Em desenvolvimento', dimensoes: [{ nome: 'Estratégia e gestão', percentual: 60 }] },
  sessoes: [{ etapa: 2, segundos_ativos: 120 }], contatos: [{ em: '2026-12-08T01:09:00.000Z', tipo: 'contato_whatsapp' }],
};
const opportunity = { priority: 'NORMAL', priorityReason: 'Resultado externo entre 35% e 59%.', interested: true, ownerName: null,
  history: [{ occurredAt: '2026-12-08T01:10:00.000Z', beforeState: null, afterState: 'IDENTIFIED', reason: 'Diagnóstico externo concluído.' }] };
const scored = { lead_score: 71, score_breakdown: { completude: 100, maturidade: 52, engajamento: 40, contato: 100 }, priority: 'MEDIA', suggested_vertical: 'V4', projected_track: 'CONECTAR', recommended_next_step: 'Aproximar das verticais.' };
const verticals = [{ code: 'V4', name: 'Soluções Digitais', tier: 'Média-alta' }];

test('estágio sai do tempo de atuação e a trilha ganha rótulo', () => {
  assert.equal(stageFromTempo('Ainda não iniciou'), 'Ideação');
  assert.equal(stageFromTempo('1 a 3 anos'), 'Operação');
  assert.equal(stageFromTempo('Mais de 10 anos'), 'Escala');
  assert.equal(stageFromTempo(undefined), 'Ideação');
  assert.equal(trackLabel('CONECTAR'), 'Conectar');
  assert.equal(trackLabel('X'), null);
});

test('a cópia leva resultado, respostas, pontuação, trilha, vertical, histórico, tempos e consentimento', () => {
  const o = buildChildOrigin({ detail, opportunity, scored, verticals, eligibility: cleanEligibility({ regras_versao: 'r1', elegibilidade: 'Fora', excecao: true, filtros: [{ filtro: 'F1', nome: 'Saúde', situacao: 'Aprovado', justificativa: 'ok' }], pendencias: ['F3 reprovado.'] }), reason: 'Justificativa sintética', actor: { id: 'u1', name: 'Admin' }, now: Date.parse('2026-12-08T02:00:00.000Z') });
  assert.equal(o.capturadoEm, '2026-12-08T02:00:00.000Z');
  assert.equal(o.resultado.percentual, 52);
  assert.deepEqual(o.perfil, { organizacao: 'Org', responsavel: 'Ana', tipo: 'Empresa privada', setor: 'Saúde', tempo: '1 a 3 anos' }, 'sem as caixas de aceite');
  assert.deepEqual(o.respostas.map((r) => [r.pergunta, r.valores]), [['Tem missão escrita?', ['1']], ['Marque:', ['0', '2']]]);
  assert.equal(o.pontuacao.trilha, 'Conectar');
  assert.deepEqual(o.pontuacao.vertical, { codigo: 'V4', nome: 'Soluções Digitais', nivel: 'Média-alta' });
  assert.equal(o.elegibilidade.excecao, true);
  assert.equal(o.encaminhamento.excecao, true);
  assert.deepEqual(o.telemetria.etapas.map((e) => [e.etapa, e.segundos]), [[1, 60], [2, 150]]);
  assert.equal(o.oportunidade.historico[0].para, 'IDENTIFIED');
  assert.equal(o.consentimento.versao, '2026.11.1');
});

test('elegibilidade enviada pelo painel é validada e limitada', () => {
  assert.equal(cleanEligibility(undefined), null);
  assert.throws(() => cleanEligibility('x'), /Resumo de elegibilidade inválido/);
  assert.throws(() => cleanEligibility({ filtros: ['a'.repeat(9000)] }), /Resumo de elegibilidade inválido/);
  assert.equal(cleanEligibility({ filtros: Array(30).fill({ filtro: 'F1' }) }).filtros.length, 10);
});

test('2026.12.1: o bloco DISEC da etapa 1 entra no diagnóstico de origem só com códigos', () => {
  const detail = { instancia: 'i1', id: 'p1', form_versao: '2026.12.1', versao: 1, atualizado_em: '2026-12-08T00:00:00.000Z',
    etapas: { 1: { dados: { organizacao: 'Org' }, disec: [{ id: 'A1', valores: ['4'] }, { id: 'B1_vertical', valores: ['V2'] }, { id: 'x; drop', valores: ['1'] }] } }, catalogo: [] };
  const o = buildChildOrigin({ detail, opportunity: null, scored: null, verticals: [], eligibility: null, reason: 'Justificativa sintética', actor: { id: 'u1', name: 'Admin' }, now: Date.parse('2026-12-08T02:00:00.000Z') });
  assert.deepEqual(o.disec, [{ id: 'A1', valores: ['4'] }, { id: 'B1_vertical', valores: ['V2'] }]);
  const antigo = buildChildOrigin({ detail: { ...detail, form_versao: '2026.11.2', etapas: { 1: { dados: {} } } }, opportunity: null, scored: null, verticals: [], eligibility: null, reason: 'Justificativa sintética', actor: { id: 'u1', name: 'Admin' }, now: Date.parse('2026-12-08T02:00:00.000Z') });
  assert.equal(antigo.disec, undefined);
});
