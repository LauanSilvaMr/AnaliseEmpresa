// N1 · questionário de pesquisa de mesa (TRL NASA + nossa metodologia + prontidão 1 a 3), sem reunião.
import test from "node:test";
import assert from "node:assert/strict";
import { NAO_ENCONTREI, PERGUNTAS_N1, calcularN1, notaGeral, pendentesN1, pontosDaN1, problemaNoTexto, validarRespostasN1 } from "../shared/n1-questionario.mjs";

const completo = () => Object.fromEntries(PERGUNTAS_N1.map((p) => [p.id,
  p.tipo === "texto" ? "Conclusão sintética com a fonte pública consultada (site oficial)." :
  p.tipo === "marcar" ? p.opcoes.map(([c]) => c).filter((c) => c !== "nenhum") : p.tipo === "sn" ? "sim" : p.tipo === "nivel3" ? "3" : p.id === "M1" ? "9" : p.opcoes[0][0]]));

test("20 a 25 perguntas, nos 3 pilares, com pergunta separada do texto de apoio", () => {
  assert.ok(PERGUNTAS_N1.length >= 20 && PERGUNTAS_N1.length <= 25, String(PERGUNTAS_N1.length));
  assert.deepEqual([...new Set(PERGUNTAS_N1.map((p) => p.pilar))], ["maturidade", "alinhamento", "prontidao"]);
  for (const p of PERGUNTAS_N1) {
    assert.ok(p.texto.endsWith("?"), p.id);
    assert.ok(p.info && p.info !== p.texto, p.id);
    assert.ok(!/vertical|\bSUS\b|faturamento|receita/i.test(p.texto), `${p.id}: verticais, SUS e rendimento ficam fora da N1`);
  }
  assert.ok(PERGUNTAS_N1.filter((p) => p.pilar === "prontidao" && p.tipo === "nivel3").every((p) => p.opcoes.length === 3), "prontidão de 1 a 3");
  assert.match(PERGUNTAS_N1.find((p) => p.id === "M1").opcoes.map(([, t]) => t).join(), /TRL 1.*TRL 9/);
});

test("LGPD: caixas escritas recusam e-mail, telefone, CPF e valores", () => {
  assert.match(problemaNoTexto("falar com fulano@empresa.com"), /e-mail/);
  assert.match(problemaNoTexto("ligar (85) 98888-7777"), /telefone/);
  assert.match(problemaNoTexto("CPF 123.456.789-00"), /CPF/);
  assert.match(problemaNoTexto("faturamento de R$ 2 milhões"), /rendimento/);
  assert.equal(problemaNoTexto("Site oficial e CNPJ 11.222.333/0001-81 conferidos."), null, "CNPJ da empresa pode");
  assert.equal(validarRespostasN1({ M12: "contato joao@x.com" }).ok, false);
  assert.equal(validarRespostasN1({ M8: ["nenhum", "marca"] }).ok, false);
  assert.equal(validarRespostasN1({ X1: "sim" }).ok, false);
  assert.ok(validarRespostasN1({ M1: "7", M2: "sim" }).ok, "rascunho parcial vale");
});

test("nota: TRL + sinais na maturidade, pesos 40/40/20, geral = 40% N1 + 60% N2", () => {
  const tudo = completo();
  assert.deepEqual(pendentesN1(tudo), []);
  const r = calcularN1(tudo);
  assert.equal(r.trl, 9);
  assert.equal(r.pilares.maturidade, 100);
  assert.equal(r.pilares.alinhamento, 100);
  assert.equal(r.pilares.prontidao, 100);
  assert.equal(r.nota, 100);
  const baixo = { ...tudo, M1: "1", P1: "1", P2: "1", P3: "1", P4: "1" };
  const b = calcularN1(baixo);
  assert.equal(b.pilares.prontidao, 0);
  assert.ok(b.pilares.maturidade < 100);
  assert.equal(notaGeral(80, 60), 68);
  assert.equal(notaGeral(null, 60), null);
  assert.equal(pendentesN1({}).length, PERGUNTAS_N1.length);
});

test("o que a pesquisa não encontrou vira ponto a confirmar na N2", () => {
  const p = pontosDaN1({ M3: NAO_ENCONTREI, M8: ["nenhum"], L1: NAO_ENCONTREI });
  assert.deepEqual(p.map((x) => x.id), ["n1:M3", "n1:M8"]);
  assert.match(p[0].texto, /Pergunte na reunião/);
});

import { applyFlowAction } from "../server/analysis-flow-api.mjs";
test("fluxo: rascunho e conclusão da N1 por questionário; LGPD barra o salvamento", () => {
  const pessoas = [{ id: "a1", role: "ANALISTA" }];
  const ctx = (state) => ({ people: pessoas, analysis: { state }, evaluation: null, actorId: "a1", now: Date.parse("2026-12-14T12:00:00Z") });
  let f = { stage: 2, analysts: ["a1"], data: {}, stageLog: {} };
  f = applyFlowAction(f, ctx("EM_TRIAGEM"), { action: "n1q", revision: 1, respostas: { M1: "6", M2: "sim" } });
  assert.equal(f.stage, 2);
  assert.deepEqual(f.data.n1q.respostas, { M1: "6", M2: "sim" });
  assert.throws(() => applyFlowAction(f, ctx("EM_TRIAGEM"), { action: "n1q", revision: 2, respostas: { M12: "ligar 85 98888-7777" } }), (e) => e.code === "INVALID_N1");
  assert.throws(() => applyFlowAction(f, ctx("EM_AUDITORIA"), { action: "n1q", revision: 2, respostas: { M1: "6" }, concluir: true }), (e) => e.code === "N1_INCOMPLETE");
  assert.throws(() => applyFlowAction(f, ctx("EM_TRIAGEM"), { action: "n1q", revision: 2, respostas: completo(), concluir: true }), (e) => e.code === "TRIAGE_REQUIRED");
  const fim = applyFlowAction(f, ctx("EM_AUDITORIA"), { action: "n1q", revision: 2, respostas: { ...completo(), M3: NAO_ENCONTREI }, concluir: true });
  assert.equal(fim.stage, 3);
  assert.equal(fim.data.n1.questionario, true);
  assert.equal(typeof fim.data.n1.nota, "number");
  assert.deepEqual(fim.data.n1.pontos.map((p) => p.id), ["n1:M3"], "o que não foi encontrado vira ponto da N2");
});
