import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../shared/triagem-config.mjs';
import { perguntas } from '../shared/triagem-catalogo.mjs';
import { b1, pontos, quadrante, conferir, pendencias } from '../shared/triagem-pontos.mjs';
const soma = (a) => Object.values(a).reduce((x, y) => x + y, 0);
test('32 perguntas, pesos por critério, 65 + 35', () => {
  assert.equal(perguntas.length, 32);
  for (const c of Object.keys(config.pontosPorCriterio))
    assert.equal(
      soma(
        Object.entries(config.pesosPerguntas)
          .filter(([id]) => id.startsWith(c + '.'))
          .map((x) => x[1]),
      ).toFixed(6),
      '1.000000',
    );
  assert.equal(soma(config.pontosPorCriterio), 65);
  assert.equal(soma(config.pontosN2), 35);
});
test('B1 em 1125 cenários, 60 com nota máxima', () => {
  let total = 0,
    cinco = 0;
  for (let v = 0; v < 9; v++)
    for (let a = 0; a < 5; a++)
      for (let s = 1; s <= 5; s++)
        for (let ad = 0; ad < 5; ad++) {
          const sec = ((v + s) % 6) + 1;
          const n = b1(v, a, sec, ad);
          assert.equal(
            n,
            v === 8 || a === 4 ? null : v === 7 || a === 3 ? 1 : v === 6 || a === 2 ? 2 : a === 1 || ad > 1 ? 4 : 5,
          );
          total++;
          if (n === 5) cinco++;
        }
  assert.equal(total, 1125);
  assert.equal(cinco, 60);
  assert.equal(b1(1, 0, 0, 0), 4);
  assert.equal(b1(1, 0, 2, 0), 4);
});
test('contabilidade de 200 pesquisas, exclusão e maior peso', () => {
  let seed = 1;
  const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    const ans = Object.fromEntries(
      perguntas.map((q) => [
        q.id,
        { st: ['verificado', 'nao_aplica', 'nao_encontrado'][rnd(3)], alt: [rnd(q.opcoes.length)], just: 'Pesquisa' },
      ]),
    );
    const p = pontos({ ans });
    assert.ok(Math.abs(p.ganho + p.perda + p.aberto + p.excluido - 65) < 1e-7);
  }
  const r = pontos({
    ans: { 'A5.1': { alt: [0, 1], st: 'verificado', just: 'Edital' }, 'A1.1': { st: 'nao_aplica', just: 'Serviço' } },
  });
  assert.equal(r.criterios.A5.ganho, 1);
  assert.equal(r.excluido, 3.5);
  assert.ok(r.preliminar);
});
test('conferência preserva a original, recalcula e verifica evidência e quadrantes', () => {
  const original = { ans: { 'A1.1': { alt: [0], st: 'comprovado', just: 'Site' } } };
  assert.ok(pendencias(original).includes('A1.1'));
  const n2 = {
    sc: { B2: 5, B4: 5, C1: 5, C2: 5, C3: 5 },
    revisoes: { 'A1.1': { estado: 'Alterada', resposta: 'Piloto', alt: [8] } },
  };
  const nova = conferir(original, n2);
  assert.equal(original.ans['A1.1'].alt[0], 0);
  assert.equal(pontos(nova, n2).ganho, 3.5);
  assert.equal(pontos(nova, n2).entrevista, 35);
  assert.deepEqual(
    [
      [90, 90],
      [50, 90],
      [90, 50],
      [20, 30],
    ].map((x) => quadrante(...x)),
    ['Converter', 'Desenvolver', 'Conectar', 'Nutrir'],
  );
});

import { applyFlowAction } from '../server/analysis-flow-api.mjs';
import { N2AB, N2ENC } from '../shared/triagem-config.mjs';
const acao = (stage, data, action, ficha, concluir = true) =>
  applyFlowAction(
    { stage, data, analysts: ['teste'] },
    { people: [{ id: 'teste' }], actorId: 'teste', analysis: {} },
    { action, ficha, concluir },
  );
const pesquisa = {
  versao: config.versao,
  ans: Object.fromEntries(perguntas.map((q) => [q.id, { st: 'nao_encontrado' }])),
  evs: [],
};
test('servidor recusa dados pessoais, respostas inválidas, pontos forjados e etapa incorreta', () => {
  for (const ficha of [
    { ...pesquisa, resultado: { ganho: 65 } },
    { ...pesquisa, evs: ['nome@example.invalid'] },
    { ...pesquisa, evs: ['Fonte'], fontes: [{ titulo: 'nome@example.invalid' }] },
    { ...pesquisa, evs: ['Fonte'], fontes: [{ invalido: 'x' }] },
    { ...pesquisa, ans: { 'A1.1': { obs: 'nome@example.invalid' } } },
    { ...pesquisa, ans: { 'A1.1': { alt: [-1] } } },
    {
      ...pesquisa,
      ans: { 'B1.1': { st: 'verificado', alt: [0], just: 'Site' }, 'B1.2': { st: 'verificado', alt: [1], just: 'Teste' } },
    },
  ])
    assert.throws(() => acao(2, {}, 'pesquisa', ficha), { code: 'INVALID_SCREENING' });
  assert.throws(() => acao(4, {}, 'pesquisa', pesquisa), { code: 'INVALID_STAGE' });
  const { data } = acao(2, {}, 'pesquisa', pesquisa, false);
  assert.equal(data.triagem.n1.resultado, undefined);
  assert.throws(() => acao(4, data, 'entrevista', { versao: config.versao }), { code: 'SCREENING_REQUIRED' });
});
test('N2 exige aceite, preserva a N1 e recalcula sem avançar ou assinar pelo analista', () => {
  const { data } = acao(2, {}, 'pesquisa', pesquisa);
  const n = {
    versao: config.versao,
    ab: Object.fromEntries(N2AB.map(([k]) => [k, true])),
    concorda: 'nao',
    sc: { B2: 5, B4: 5, C1: 5, C2: 5, C3: 5 },
    notas: {},
    enc: N2ENC[0],
    corte: 60,
    revisoes: { 'A1.1': { estado: 'Alterada', resposta: 'Prova confirmada', alt: [8] } },
  };
  assert.throws(() => acao(4, data, 'entrevista', n), { code: 'INVALID_SCREENING' });
  const f = acao(4, data, 'entrevista', { ...n, concorda: 'sim' });
  assert.equal(f.stage, 4);
  assert.equal(f.data.triagem.n1.resultado.ganho, 0);
  assert.equal(f.data.triagem.n2.resultado.total, 38.5);
  assert.equal(f.data.triagem.n2.resultado.quadrante, null);
  assert.throws(() => acao(4, data, 'vincular-pesquisa', pesquisa), { code: 'SCREENING_CONFLICT' });
  assert.equal(acao(4, {}, 'vincular-pesquisa', pesquisa).data.triagem.n1.importada, true);
});

test('pesquisa mantém observação, data e dados da evidência sem alterar a pontuação', () => {
  const ficha = {
    ...pesquisa,
    evs: ['Relatório público'],
    fontes: [{ titulo: 'Relatório público', tipo: 'Relatório', valid: 'Pendente' }],
    ans: { ...pesquisa.ans, 'A1.1': { st: 'nao_encontrado', obs: 'Revisar', data: '2026-05-04', ev: [0] } },
  };
  const { data } = acao(2, {}, 'pesquisa', ficha);
  assert.deepEqual(data.triagem.n1.ficha, ficha);
  assert.deepEqual(data.triagem.n1.resultado, pontos(pesquisa));
});
