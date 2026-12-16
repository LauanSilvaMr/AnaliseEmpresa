// Item 5.3: "Por que este resultado?" a partir do que a avaliação gravou (sem recalcular com regra de hoje).
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { explicarResultado, EXPLICACAO_VERSAO } from "../shared/disec-explanation.mjs";
import { SUGESTAO_FORMULARIO, registroSugestao } from "../shared/disec-suggestion.mjs";
import { sugestaoB5PorMunicipio } from "../shared/cnae-saude.mjs";

const at = "2026-12-01T12:00:00.000Z";
const b5 = sugestaoB5PorMunicipio("2312908", at);
const avaliacao = {
  method: defaultMethod,
  method_version: 7,
  completed_at: "2026-12-10T15:00:00.000Z",
  result: { status: "Desenvolver", notes: { maturity: 50, alignment: 70, readiness: 60 }, final: 62 },
  payload: {
    primaryVertical: "V4",
    verticalFit: "direct",
    verticalReason: "Plataforma de telessaúde para a atenção primária.",
    scores: [
      { id: "technology", value: 3, filledBy: "analyst", justification: "Sugerida pelo formulário: ...", suggested: registroSugestao(3, SUGESTAO_FORMULARIO, at) },
      { id: "traction", value: 1, filledBy: "analyst", justification: "Sem clientes pagantes, visto na entrevista.", suggested: registroSugestao(3, SUGESTAO_FORMULARIO, at) },
      { id: "territory", value: b5.value, filledBy: "analyst", justification: b5.justification, suggested: b5.suggested },
      { id: "vertical", value: 4, filledBy: "analyst", justification: "Encaixe parcial.", evidence: "" },
      { id: "team", value: 2, filledBy: "analyst", justification: "", evidence: "" },
    ],
    evidenceValidations: [
      { criterionId: "technology", sourceRef: "child:inst:11111111-1111-1111-1111-111111111111:3:4", state: "CONFIRMED", notes: "" },
      { criterionId: "traction", sourceRef: "interview:22222222-2222-2222-2222-222222222222", state: "CONTESTED", notes: "Divergente." },
    ],
  },
};

test("explicação lista sugestões confirmadas e alteradas com regra, versão e fonte", () => {
  const e = explicarResultado(avaliacao, { verticalCaptacao: { codigo: "V2", regra: "vertical-sugerida-captacao", versao: "2026.12.1", data: at } });
  assert.equal(e.versao, EXPLICACAO_VERSAO);
  assert.deepEqual(e.metodo, { versao: 7, nome: defaultMethod.name ?? null });
  assert.deepEqual(e.resultado, { trilha: "Desenvolver", notas: { maturity: 50, alignment: 70, readiness: 60 }, final: 62 });
  const por = Object.fromEntries(e.sugestoes.map((s) => [s.tipo + ":" + s.codigo, s]));
  const a1 = por["NOTA:A1"];
  assert.equal(a1.situacao, "confirmada");
  assert.equal(a1.justificativaPropria, false, "texto automático não conta");
  assert.deepEqual(a1.origem, { regra: "formulario-diagnostico", versao: "2026.12.1", fonte: SUGESTAO_FORMULARIO.source, dataFonte: at });
  const a2 = por["NOTA:A2"];
  assert.equal(a2.situacao, "alterada");
  assert.equal(a2.sugerida, 3);
  assert.equal(a2.final, 1);
  assert.equal(a2.justificativaPropria, true);
  const terr = e.sugestoes.find((s) => s.tipo === "B5");
  assert.equal(terr.sugerida, 3);
  assert.equal(terr.situacao, "confirmada");
  assert.equal(terr.origem.regra, "b5-municipio-ibge");
  const b1 = e.sugestoes.find((s) => s.tipo === "B1");
  assert.equal(b1.final, 4);
  assert.equal(b1.situacao, b1.sugerida === 4 ? "confirmada" : "alterada");
  assert.match(b1.origem.versao, /método v7/);
  const v = e.sugestoes.find((s) => s.tipo === "VERTICAL");
  assert.deepEqual([v.sugerida, v.final, v.situacao], ["V2", "V4", "alterada"]);
  assert.deepEqual(e.evidencias, [
    { codigo: "A1", nome: defaultMethod.criteria.find((c) => c.id === "technology").name, tipo: "Formulário do Diagnóstico (captação)", estado: "confirmada" },
    { codigo: "A2", nome: defaultMethod.criteria.find((c) => c.id === "traction").name, tipo: "Entrevista", estado: "contestada" },
  ]);
  assert.equal(e.resumo.pendentes, 0);
  assert.match(e.nota, /Nenhuma regra automática decide sozinha/);
});

test("explicação não leva ids de pessoas nem referências de origem; sem vertical da captação, não inventa", () => {
  const e = explicarResultado(avaliacao);
  const texto = JSON.stringify(e);
  assert.equal(texto.includes("11111111-1111"), false);
  assert.equal(texto.includes("22222222-2222"), false);
  assert.equal(e.sugestoes.some((s) => s.tipo === "VERTICAL"), false);
});

test("avaliação em andamento mostra sugestão pendente", () => {
  const rascunho = { ...avaliacao, completed_at: null, result: null, payload: { ...avaliacao.payload, scores: [{ ...avaliacao.payload.scores[0], filledBy: "startup" }] } };
  const e = explicarResultado(rascunho);
  assert.equal(e.sugestoes.find((s) => s.tipo === "NOTA").situacao, "pendente");
  assert.equal(e.resumo.pendentes, 1);
  assert.match(e.nota, /em andamento/);
});
