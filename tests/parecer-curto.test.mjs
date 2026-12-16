// Proposta revisada · 1ª entrega: finalidade, incerteza, "não se aplica" justificado e parecer curto.
import test from "node:test";
import assert from "node:assert/strict";
import { calculateAssessment, calculatePreliminary, defaultMethod } from "../shared/disec-method.mjs";
import { metodoVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";
import { camposCriterioValidos, finalidadeValida, incertezasFaltando, montarParecer, planoValido } from "../shared/parecer-curto.mjs";

const metodo = metodoVersao2026122(defaultMethod);
const nota = (id, value, extra = {}) => ({ id, value, filledBy: value == null ? null : "analyst", justification: "", evidence: value > 3 ? "https://exemplo.invalid/ev" : "", ...extra });

test("finalidade: desenvolvimento, piloto ou parceria (opcional)", () => {
  for (const f of [undefined, "", "desenvolvimento", "piloto", "parceria"]) assert.ok(finalidadeValida(f), String(f));
  assert.ok(!finalidadeValida("investimento"), "investimento precisa de critérios próprios antes");
});

test("'não se aplica': justificativa, só em critério não obrigatório, sem nota e sem subir a nota", () => {
  const ok = nota("capital", null, { naoAplica: { justificativa: "Projeto financiado integralmente pela instituição âncora." } });
  assert.equal(camposCriterioValidos(ok, metodo), null);
  assert.match(camposCriterioValidos({ ...ok, naoAplica: { justificativa: "curta" } }, metodo), /20 caracteres/);
  assert.match(camposCriterioValidos({ ...ok, value: 4 }, metodo), /sem nota/);
  const obrigatorio = metodo.criteria.find((c) => c.required);
  assert.match(camposCriterioValidos({ ...ok, id: obrigatorio.id }, metodo), /obrigatório/);
  assert.match(camposCriterioValidos({ id: "capital", incerteza: "x".repeat(301) }, metodo), /300/);
  // Mesma nota com o critério em branco ou marcado "não se aplica": a régua não muda.
  const base = { scores: metodo.criteria.map((c) => nota(c.id, ({ technology: 3, traction: 3, team: 3, regulatory: 3 })[c.id] ?? null)), primaryVertical: "", secondaryVerticals: [], verticalReason: "", interviewDate: "", participants: "" };
  const na = { ...base, scores: base.scores.map((s) => (s.id === "capital" ? ok : s)) };
  assert.deepEqual(calculatePreliminary(na, metodo).notes, calculatePreliminary(base, metodo).notes);
});

test("incerteza esperada: nota só declarada, critério em branco ou pilar na zona de revisão", () => {
  const payload = { scores: [
    nota("technology", 5, { forca: "declarada" }),
    nota("traction", null),
    nota("team", 3, { incerteza: "Não foi possível confirmar." }),
    nota("capital", null, { naoAplica: { justificativa: "Projeto financiado integralmente pela âncora." } }),
    nota("regulatory", 3, { incerteza: "Falta o número do protocolo; conferir na consulta da ANVISA." }),
  ] };
  const f = incertezasFaltando(payload, metodo, { notas: { maturity: 58 }, fase: "desk" });
  const por = Object.fromEntries(f.map((x) => [x.code, x.motivo]));
  assert.equal(por.A1, "nota apoiada só em declaração");
  assert.equal(por.A2, "critério em branco");
  assert.equal(por.A3, "pilar na zona de revisão", "'não foi possível confirmar' é lacuna, não incerteza descrita");
  assert.equal(por.A5, undefined, "'não se aplica' justificado não cobra incerteza");
  assert.equal(por.A4, undefined, "incerteza descrita");
});

test("parecer curto: finalidade, trilha, cobertura, até 3 incertezas e plano de até 5 ações verificáveis", () => {
  const acao = { acao: "Protocolar o pedido na ANVISA", entrega: "Número do protocolo", evidencia: "Comprovante do protocolo", responsavel: "Responsável regulatório", prazo: "2027-03-31" };
  assert.ok(planoValido([acao]));
  assert.ok(!planoValido(Array(6).fill(acao)), "no máximo 5");
  assert.ok(!planoValido([{ ...acao, prazo: "março" }]));
  assert.ok(!planoValido([{ ...acao, telefone: "85999999999" }]), "sem dado de contato");
  const scores = metodo.criteria.map((c) => nota(c.id, 4, { incerteza: c.code === "A1" ? "Demonstração só em ambiente de teste." : c.code === "B2" ? "Parceiro na âncora ainda informal." : "" }));
  const payload = { scores, finalidade: "piloto", plano: [acao], primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct", verticalReason: "Kits", interviewDate: "2026-12-10", participants: "Ana", strengths: "", limitations: "" };
  const result = calculateAssessment(payload, metodo);
  const p = montarParecer({ payload, result, method: metodo });
  assert.equal(p.finalidade, "Seleção para piloto");
  assert.equal(p.trilha, result.status);
  assert.deepEqual(p.incertezas.map((i) => i.criterio), ["A1", "B2"]);
  assert.deepEqual(p.plano, [acao]);
  assert.deepEqual(p.requisitos, [], "requisitos críticos só depois da calibração");
});
