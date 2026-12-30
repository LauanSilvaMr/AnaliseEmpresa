// 3.4 · Pontos a confirmar na N2 (gerador com uma avaliação fixa) e 3.5/5.3 · roteiro da reunião.
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { alertasCoerencia } from "../shared/disec-coherence.mjs";
import { metodoVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";
import { ROTEIRO_PADRAO, marcasValidas, pontosAConfirmar, pontosPendentes, roteiroDaReuniao, roteiroValido } from "../shared/n2-roteiro.mjs";

const metodo = metodoVersao2026122(defaultMethod);
const nota = (id, value, extra = {}) => ({ id, value, filledBy: value == null ? null : "analyst", justification: "", evidence: "", ...extra });
// Avaliação fixa ao fim da N1: B1 5 pela régua (V2 direto), B3 4 com site, B5 3, A1 5 só declarada,
// A4 4 sem ANVISA/INPI na evidência (aviso de coerência), A2 3, A3, A5 em branco.
const payload = {
  primaryVertical: "V2", verticalFit: "direct", secondaryVerticals: [], verticalReason: "Diagnóstico in vitro.",
  scores: [
    nota("vertical", 5, { evidence: "Site do produto" }),
    nota("sus", 4, { evidence: "https://empresa.example/sus" }),
    nota("territory", 3),
    nota("technology", 5, { evidence: "Startup informou no formulário", forca: "declarada" }),
    nota("traction", 3),
    nota("team", null),
    nota("regulatory", 4, { evidence: "Contrato com laboratório", forca: "documento" }),
    nota("capital", null),
  ],
};

test("gerador: brancos, só declarada, alertas de coerência e zona de revisão", () => {
  const alertas = alertasCoerencia(payload, metodo, { concluindoN1: true });
  const pontos = pontosAConfirmar({ payload, method: metodo, alertas, notas: { maturity: 62, alignment: 81 } });
  assert.deepEqual(pontos.map((p) => p.id), [
    "declarada:A1",
    "branco:A3",
    "branco:A5",
    "coerencia:COH-A4-EVID:A4",
    "coerencia:COH-FORCA-DECL:A1",
    "revisao:maturity",
  ]);
  assert.match(pontos.find((p) => p.id === "revisao:maturity").texto, /Maturidade preliminar 62 na zona de revisão \(55 a 65\)/);
  assert.ok(pontos.every((p) => p.texto.length > 10));
  // Critérios da entrevista (B2, B4, C1 a C3) nunca entram como "em branco": são da N2.
  assert.ok(!pontos.some((p) => /^branco:(B2|B4|C\d)$/.test(p.id)));
  // Sem reviewBand (versão anterior), a zona de revisão não aparece.
  assert.ok(!pontosAConfirmar({ payload, method: defaultMethod, alertas, notas: { maturity: 62 } }).some((p) => p.tipo === "revisao"));
});

test("marcas: confirmado ou ajustado, só para pontos da lista", () => {
  const pontos = pontosAConfirmar({ payload, method: metodo, notas: {} });
  assert.equal(pontosPendentes(pontos, {}).length, pontos.length);
  const marcas = Object.fromEntries(pontos.map((p, i) => [p.id, i % 2 ? "ajustado" : "confirmado"]));
  assert.ok(marcasValidas(marcas, pontos));
  assert.deepEqual(pontosPendentes(pontos, marcas), []);
  assert.ok(!marcasValidas({ "branco:A9": "confirmado" }, pontos));
  assert.ok(!marcasValidas({ [pontos[0].id]: "talvez" }, pontos));
});

test("roteiro da N2a: 60 minutos, parte interna antes da contribuição ao DISEC, cada critério uma vez", () => {
  const r = roteiroDaReuniao(metodo);
  assert.equal(r.minutos, 60);
  assert.deepEqual(r.partes.map((p) => [p.titulo, p.minutos]), [["Pontos a confirmar", 10], ["Por dentro da empresa", 20], ["Contribuição ao DISEC", 25], ["Fechamento", 5]]);
  assert.deepEqual(r.partes.map((p) => p.criterios.map((c) => c.code).join(",")), ["B1,B3,B5", "A1,A2,A3,A4,A5", "B2,B4,C1,C2", "C3"]);
  const codigos = r.partes.flatMap((p) => p.criterios.map((c) => c.code));
  assert.equal(new Set(codigos).size, metodo.criteria.length, "todo critério aparece em uma parte");
  assert.ok(r.partes.flatMap((p) => p.criterios).every((c) => c.keyQuestion && c.questions.length), "cada bloco traz a pergunta-chave e as de apoio");
  assert.ok(roteiroValido(metodo.meetingScript, metodo));
  assert.equal(roteiroDaReuniao(defaultMethod).minutos, 60, "versões sem roteiro usam o padrão");
  // Configurável no método: tempos e partes mudam pela configuração.
  const outro = { ...metodo, meetingScript: [{ id: "tudo", titulo: "Reunião", minutos: 45, criterios: ["B2", "C3"] }] };
  assert.equal(roteiroDaReuniao(outro).minutos, 45);
  assert.ok(!roteiroValido([{ id: "x", titulo: "X", minutos: 10, criterios: ["B2", "B2"] }], metodo), "critério repetido");
  assert.ok(!roteiroValido([{ id: "x", titulo: "X", minutos: 0, criterios: [] }], metodo));
  assert.ok(!roteiroValido([{ id: "x", titulo: "X", minutos: 5, criterios: ["Z9"] }], metodo));
  assert.equal(ROTEIRO_PADRAO.length, 4);
});
