// 5.7 · Saúde do fluxo: cálculo com um histórico fixo (só contagens; grupos com menos de 5 como "menos de 5").
import test from "node:test";
import assert from "node:assert/strict";
import { MENOS_DE_5, exibirContagem, mudouDepoisDaN2b, saudeDoFluxo } from "../shared/saude-fluxo.mjs";
import { PRAZOS_PADRAO } from "../shared/prazos.mjs";

const prazos = { versao: 2, dias: { ...PRAZOS_PADRAO.dias } };
// Publicada: entrou em 01/12, dados 03/12, N1 05/12, N2 10/12, publicada 12/12 (11 dias).
const publicada = (i, n2b = null, n2 = { nota: 70, rota: "Conectar" }) => ({
  stage: 8, created_at: `2026-12-0${1}T12:00:00.000Z`,
  stage_log: { 1: "2026-12-03T12:00:00.000Z", 2: "2026-12-05T12:00:00.000Z", 4: "2026-12-10T12:00:00.000Z", 7: "2026-12-12T12:00:00.000Z" },
  data: { prazos, ...(n2b ? { n2b } : { n2b: { necessaria: false, gatilhos: [] } }), n2 }, id: i,
});
const comN2b = (mudou) => ({ necessaria: true, gatilhos: [{ code: "N2B-BORDA" }], realizada: { em: "x" }, n2a: { final: 70, status: "Conectar" } });

test("histórico fixo: tempos, N2b por gatilho, mudanças depois da N2b, desistências e atrasos", () => {
  const linhas = [
    publicada(1), publicada(2), publicada(3), publicada(4), publicada(5), publicada(6),
    publicada(7, comN2b(), { nota: 72, rota: "Conectar" }), // mudou 2 pontos
    publicada(8, comN2b(), { nota: 70.4, rota: "Conectar" }), // não mudou
    publicada(9, { ...comN2b(), gatilhos: [{ code: "N2B-DECISOR" }] }, { nota: 70, rota: "Converter" }), // trilha mudou
    publicada(10, { necessaria: true, gatilhos: [], pedido: { justificativa: "x" }, realizada: { em: "x" }, n2a: { final: 70, status: "Conectar" } }, { nota: 70, rota: "Conectar" }),
    publicada(11, comN2b(), { nota: 70, rota: "Conectar" }), // não mudou
    // Em andamento: N1 desde 01/12 (prazo 5 d úteis → 08/12): atrasada em 15/12. N2 arquivada = desistência.
    { stage: 2, created_at: "2026-11-30T12:00:00.000Z", stage_log: { 1: "2026-12-01T12:00:00.000Z" }, data: { prazos } },
    { stage: 4, created_at: "2026-11-30T12:00:00.000Z", stage_log: { 1: "2026-12-01T12:00:00.000Z" }, data: { prazos }, arquivada: true },
  ];
  const s = saudeDoFluxo(linhas, { hoje: "2026-12-15", prazos });
  assert.deepEqual(s.tempos.entradaAtePublicacao, { n: 11, media: 11 });
  assert.deepEqual(s.tempos.porGrupo.DADOS, { n: 13, media: 1.8 }, "as 2 em andamento também passaram por Dados (1 dia)");
  assert.deepEqual(s.tempos.porGrupo.N2, { n: 11, media: 5 });
  assert.deepEqual({ n: s.n2b.n, de: s.n2b.de, pct: s.n2b.pct }, { n: 5, de: 11, pct: 45.5 });
  assert.deepEqual(s.n2b.porGatilho["N2B-BORDA"], { n: MENOS_DE_5, pct: null }, "3 casos: menos de 5");
  assert.deepEqual(s.mudaramDepoisDaN2b, { n: MENOS_DE_5, pct: null }, "2 de 5 mudaram: menos de 5");
  assert.equal(s.desistenciasN2, MENOS_DE_5);
  assert.equal(s.atrasadasPorGrupo.N1, MENOS_DE_5);
  assert.equal(s.atrasadasPorGrupo.DADOS, 0);
  assert.equal(s.dica.tipo, "acima", "45,5% está acima de 30%");
  assert.match(s.dica.texto, /melhore a N1 ou a N2a/);
});

test("mudança depois da N2b: trilha diferente ou 1 ponto ou mais", () => {
  const n2b = { necessaria: true, realizada: {}, n2a: { final: 70, status: "Conectar" } };
  assert.equal(mudouDepoisDaN2b(n2b, { nota: 71, rota: "Conectar" }), true);
  assert.equal(mudouDepoisDaN2b(n2b, { nota: 70.9, rota: "Conectar" }), false);
  assert.equal(mudouDepoisDaN2b(n2b, { nota: 70, rota: "Converter" }), true);
  assert.equal(mudouDepoisDaN2b({ ...n2b, realizada: undefined }, { nota: 80 }), null, "N2b não realizada não conta");
});

test("faixa de referência: abaixo dela e com notas quase nunca mudando, dica de gatilhos sensíveis", () => {
  const semN2b = Array.from({ length: 20 }, (_, i) => publicada(i));
  const n2bSemMudar = Array.from({ length: 5 }, () => publicada(0, comN2b(), { nota: 70, rota: "Conectar" }));
  // 5 de 25 = 20% (na faixa): sem dica.
  assert.equal(saudeDoFluxo([...semN2b, ...n2bSemMudar], { hoje: "2026-12-15", prazos }).dica, null);
  // 5 de 60 ≈ 8,3% (abaixo de 10%) e nenhuma mudou: dica "abaixo".
  const muitas = Array.from({ length: 55 }, (_, i) => publicada(i));
  const s = saudeDoFluxo([...muitas, ...n2bSemMudar], { hoje: "2026-12-15", prazos, faixaN2b: [10, 30] });
  assert.equal(s.dica.tipo, "abaixo");
  assert.match(s.dica.texto, /gatilhos podem estar sensíveis demais/);
  assert.equal(saudeDoFluxo([...muitas, ...n2bSemMudar], { hoje: "2026-12-15", prazos, faixaN2b: [5, 30] }).dica, null, "faixa configurável");
  assert.equal(exibirContagem(0), 0);
  assert.equal(exibirContagem(4), MENOS_DE_5);
  assert.equal(exibirContagem(5), 5);
});
