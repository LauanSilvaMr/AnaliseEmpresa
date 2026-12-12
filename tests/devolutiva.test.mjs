// Item 5.1: montador da devolutiva com modelos fixos, comparado com o texto esperado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { metodoComAncorasCompletas } from "../shared/disec-anchors.mjs";
import { montarDevolutiva } from "../shared/devolutiva.mjs";

const metodo = metodoComAncorasCompletas(defaultMethod);
const s = (id, value) => ({ id, value, filledBy: "analyst", justification: "", evidence: "" });
const entrada = {
  empresa: "Empresa Sintética",
  metodo,
  versaoMetodo: 8,
  payload: { scores: [s("technology", 4), s("traction", 2), s("team", 3), s("regulatory", 1), s("capital", 5), s("vertical", 5), s("sus", 4)] },
  resultado: { status: "Desenvolver" },
  plano: {
    next_track: "CONVERTER",
    gap_to_next_track: 7.5,
    strongest_lever: "maturity",
    action_plan_30_60_90: [
      { horizon: "30 dias", focus: "Diagnóstico de lacunas em Maturidade", deliverable: "Plano tático para elevar Maturidade até o corte de 60." },
      { horizon: "60 dias", focus: "Alinhamento técnico à vertical V2", deliverable: "Sessão de mentoria DISEC dedicada." },
      { horizon: "90 dias", focus: "Transição para trilha CONVERTER", deliverable: "Nova avaliação oficial publicada." },
    ],
  },
};
const A = (id, n) => metodo.criteria.find((c) => c.id === id).anchors[n];

test("devolutiva montada por modelos fixos bate com o texto esperado", () => {
  const d = montarDevolutiva(entrada);
  const esperado = [
    "Devolutiva DISEC — Empresa Sintética",
    "",
    "Resultado",
    "- Trilha Desenvolver (metodologia DISEC, versão 8).",
    "",
    "Pontos fortes",
    `- A1 Tecnologia e produto: nota 4 de 5. O que vimos: ${A("technology", 4)}.`,
    `- A5 Capital e sustentabilidade: nota 5 de 5. O que vimos: ${A("capital", 5)}.`,
    `- B1 Aderência às verticais: nota 5 de 5. O que vimos: ${A("vertical", 5)}.`,
    `- B3 Impacto no SUS: nota 4 de 5. O que vimos: ${A("sus", 4)}.`,
    "",
    "O que falta para a próxima trilha",
    "- Para chegar à trilha Converter, faltam 7,5 ponto(s) em Maturidade.",
    `- A4 Regulatório e PI: nota 1 de 5. Hoje: ${A("regulatory", 1)}. Próximo passo: ${A("regulatory", 2)}.`,
    `- A2 Tração e mercado: nota 2 de 5. Hoje: ${A("traction", 2)}. Próximo passo: ${A("traction", 3)}.`,
    `- A3 Equipe e execução: nota 3 de 5. Hoje: ${A("team", 3)}. Para subir: ${A("team", 4)}.`,
    "",
    "Plano de 30, 60 e 90 dias",
    "- 30 dias: Diagnóstico de lacunas em Maturidade. Entrega: Plano tático para elevar Maturidade até o corte de 60.",
    "- 60 dias: Alinhamento técnico à vertical V2. Entrega: Sessão de mentoria DISEC dedicada.",
    "- 90 dias: Transição para trilha CONVERTER. Entrega: Nova avaliação oficial publicada.",
    "",
    "Como contestar a avaliação",
    "- Se discordar de alguma nota, responda a esta devolutiva indicando o critério e anexando a evidência. A equipe registra a evidência como contestada e revê a nota antes de uma nova publicação.",
  ].join("\n");
  assert.equal(d.texto, esperado);
  assert.deepEqual(d.secoes.map((x) => x.id), ["resultado", "fortes", "falta", "plano", "contestar"]);
});

test("na trilha Converter não há lacuna; mesma entrada, mesmo texto", () => {
  const d = montarDevolutiva({ ...entrada, resultado: { status: "Converter" }, plano: { ...entrada.plano, next_track: null, gap_to_next_track: 0 } });
  assert.deepEqual(d.secoes.find((x) => x.id === "falta").itens, ["A empresa já está na trilha Converter: o próximo passo é a negociação direta (MOU, LOI ou pré-contrato)."]);
  assert.equal(montarDevolutiva(entrada).texto, montarDevolutiva(structuredClone(entrada)).texto, "determinístico");
});
