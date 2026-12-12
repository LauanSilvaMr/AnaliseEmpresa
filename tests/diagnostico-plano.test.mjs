import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {
  ACOES_DIAGNOSTICO,
  DIMENSOES_DIAGNOSTICO,
  planoDeAcao,
  sugestaoN1,
  trilhaProvavel,
} from "../shared/diagnostico-plano.mjs";

const catalogoDoFormulario = (arquivo) => {
  const html = readFileSync(new URL(arquivo, import.meta.url), "utf8");
  const fonte = html.match(/let Q=(\[[\s\S]*?\n\]);/)?.[1];
  assert.ok(fonte, "catálogo Q encontrado em " + arquivo);
  return JSON.parse(JSON.stringify(vm.runInNewContext("(" + fonte + ")")));
};

test("o catálogo de ações é o mesmo do formulário público", () => {
  const Q = catalogoDoFormulario("../frontend/pages/sistema-filho.html");
  assert.equal(Q.length, ACOES_DIAGNOSTICO.length);
  Q.forEach((q, i) => {
    const a = ACOES_DIAGNOSTICO[i];
    assert.equal(a.d, q.d, `dimensão da pergunta ${i}`);
    assert.equal(a.tipo, q.k, `tipo da pergunta ${i}`);
    if (q.k === "sn") assert.equal(a.acao, q.a, `ação da pergunta ${i}`);
    else assert.deepEqual(a.opcoes, q.o.map((o) => o[1]), `ações das opções da pergunta ${i}`);
  });
});

test("plano de ação: mesma conta e ordem do resultado do formulário", () => {
  // Respostas do caso real da tela: 14 de 31 práticas, 17 ações, Processos e operação a 17%.
  const sim = (i) => ({ indice: i, valores: ["1"] }), nao = (i) => ({ indice: i, valores: ["0"] });
  const respostas = [
    sim(0), { indice: 1, valores: ["0", "1"] }, sim(2),
    sim(3), { indice: 4, valores: ["0"] }, nao(5),
    nao(6), { indice: 7, valores: ["0", "3"] }, nao(8), nao(9),
    sim(10), sim(11), { indice: 12, valores: ["0", "3"] },
    nao(13), { indice: 14, valores: ["0"] }, sim(15),
  ];
  const p = planoDeAcao(respostas);
  assert.deepEqual(p.dimensoes.map((d) => d.percentual), [83, 31, 17, 83, 42]);
  assert.deepEqual(p.praticas, { feitas: 14, total: 31 });
  assert.equal(p.acoes.length, 17);
  assert.equal(p.primeiras[0].texto, "Escreva os 3 processos mais importantes, com passos e responsáveis.");
  assert.equal(p.primeiras[0].quando, "Esta semana");
  assert.equal(p.primeiras[0].prioridade, "Alta");
  assert.deepEqual(p.primeiras.map((a) => a.dimensao), Array(4).fill("Processos e operação"));
  assert.equal(p.acoes.at(-1).dimensao, "Público e relacionamento");
  assert.equal(DIMENSOES_DIAGNOSTICO.length, 5);
});

test("trilha provável usa só a Maturidade e devolve as duas trilhas possíveis", () => {
  assert.deepEqual(trilhaProvavel(50), ["Desenvolver", "Nutrir"]);
  assert.deepEqual(trilhaProvavel(60), ["Converter", "Conectar"]);
  // Percentual vindo como texto da origem do diagnóstico.
  assert.deepEqual(trilhaProvavel("55"), ["Desenvolver", "Nutrir"]);
  assert.equal(trilhaProvavel(""), null);
  assert.equal(trilhaProvavel(null), null);
});

test("sugestão da N1: notas de 1 a 3 só para os critérios com respostas", () => {
  const ligacoes = { vertical: [16], technology: [2, 3, 4, 9], traction: [1, 10, 12], team: [0, 5, 6], regulatory: [7, 8], capital: [13, 14, 15], persona: [10, 11] };
  const tudoSim = ACOES_DIAGNOSTICO.map((q, i) => ({ indice: i, valores: q.tipo === "sn" ? ["1"] : ["0", "1", "2", "3"] }));
  const alto = sugestaoN1(tudoSim, ligacoes);
  assert.deepEqual(alto.map((s) => s.id), ["technology", "traction", "team", "regulatory", "capital"]);
  assert.ok(alto.every((s) => s.value === 3), "nunca passa de 3: autodeclarado");
  const tudoNao = ACOES_DIAGNOSTICO.map((q, i) => ({ indice: i, valores: q.tipo === "sn" ? ["0"] : [] }));
  assert.ok(sugestaoN1(tudoNao, ligacoes).every((s) => s.value === 1));
  assert.deepEqual(sugestaoN1([], ligacoes), []);
  assert.match(alto[0].justification, /autodeclarado/);
});
