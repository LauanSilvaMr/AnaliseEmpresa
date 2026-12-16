// 2.4 · Força da evidência: um teste por nível, o aviso de nota 5 só declarada e a regra "acima de 3".
import test from "node:test";
import assert from "node:assert/strict";
import { calculateAssessment, defaultMethod } from "../shared/disec-method.mjs";
import { alertasCoerencia } from "../shared/disec-coherence.mjs";
import { forcaDaNota, forcaDerivada } from "../shared/disec-evidence-strength.mjs";

const nota = (extra) => ({ id: "traction", value: 5, filledBy: "analyst", justification: "", evidence: "Contrato com hospital", ...extra });
const payload = (scores, extra = {}) => ({
  scores, primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct", verticalReason: "Kits.", interviewDate: "2026-12-08", participants: "Equipe", ...extra,
});

test("nível declarada: resposta da startup ou escolha do analista", () => {
  assert.equal(forcaDerivada(nota({ filledBy: "startup" })), "declarada");
  assert.equal(forcaDaNota(nota({ forca: "declarada" })), "declarada");
});

test("nível documento: anexo confirmado para o critério ou escolha do analista", () => {
  const p = { evidenceValidations: [{ criterionId: "traction", sourceRef: "attachment:abc", state: "CONFIRMED", notes: "" }] };
  assert.equal(forcaDerivada(nota({ filledBy: "startup" }), p), "documento", "documento vale mais que a declaração");
  assert.equal(forcaDerivada(nota(), { evidenceValidations: [{ ...p.evidenceValidations[0], state: "CONTESTED" }] }), null, "anexo contestado não conta");
  assert.equal(forcaDaNota(nota({ forca: "documento" })), "documento");
});

test("nível fonte oficial: link de domínio oficial ou escolha do analista", () => {
  for (const url of ["https://consultas.anvisa.gov.br/#/saude/123", "https://busca.inpi.gov.br/pePI/", "https://pncp.gov.br/app/contratos/1", "https://www.gov.br/receitafederal"])
    assert.equal(forcaDerivada(nota({ filledBy: "startup", evidence: `Ver ${url}` })), "fonte_oficial", url);
  assert.equal(forcaDerivada(nota({ evidence: "https://falso-gov.br.exemplo.com/x" })), null, "domínio parecido não conta");
  assert.equal(forcaDaNota(nota({ forca: "fonte_oficial", filledBy: "startup" })), "fonte_oficial", "escolha do analista prevalece");
  assert.equal(forcaDaNota(nota({ value: null })), null);
});

test("aviso COH-FORCA-DECL: nota 5 só com evidência declarada", () => {
  const avisos = (s) => alertasCoerencia(payload([s]), defaultMethod).filter((a) => a.code === "COH-FORCA-DECL");
  const a = avisos(nota({ forca: "declarada" }));
  assert.equal(a.length, 1);
  assert.equal(a[0].level, "aviso", "aviso, não bloqueio");
  assert.equal(a[0].criterion, "A2");
  assert.equal(avisos(nota({ filledBy: "startup" })).length, 1, "derivada da proveniência");
  assert.equal(avisos(nota({ forca: "documento" })).length, 0);
  assert.equal(avisos(nota({ forca: "declarada", value: 4 })).length, 0, "só nota 5");
});

test("regra atual mantida: evidência obrigatória acima de 3; força inválida é recusada", () => {
  const ids = defaultMethod.criteria.map((c) => c.id);
  const todos = (extra) => ids.map((id) => ({ id, value: 3, filledBy: "analyst", justification: "", evidence: "", ...(id === "traction" ? extra : {}) }));
  assert.throws(() => calculateAssessment(payload(todos({ value: 4, forca: "fonte_oficial" })), defaultMethod), /exige evidência/);
  assert.throws(() => calculateAssessment(payload(todos({ forca: "boato" })), defaultMethod), /Força da evidência inválida/);
  assert.equal(calculateAssessment(payload(todos({ forca: "documento" })), defaultMethod).complete, true);
});
