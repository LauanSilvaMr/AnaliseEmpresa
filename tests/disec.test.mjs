/**
 * GUIA DE LEITURA — tests/disec.test.mjs
 * Função: Verificações de regressão: cinco exemplos, cortes completos e prontidão independente da
 *   trilha.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultMethod,
  validateMethod,
  calculatePillars,
  calculateAssessment,
  classify,
  displayScore,
  approachOrder,
} from "../shared/disec-method.mjs";
const fresh = () => structuredClone(defaultMethod);
const payload = () => ({
  scores: defaultMethod.criteria.map((c) => ({
    id: c.id,
    value: 3,
    filledBy: "analyst",
    justification: "Avaliação confirmada",
    evidence: "Documento, página 1",
  })),
  primaryVertical: "V4",
  verticalFit: "direct",
  secondaryVerticals: ["V5"],
  verticalReason: "Solução digital para a Atenção Primária",
  interviewDate: "2026-11-05",
  participants: "Avaliador e decisor",
});
test("cinco exemplos, cortes completos e prontidão independente da trilha", () => {
  for (const [maturity, alignment, readiness, final, status] of [
    [75, 80, 90, 80, "Converter"],
    [50, 90, 100, 76, "Desenvolver"],
    [85, 45, 70, 66, "Conectar"],
    [40, 35, 60, 42, "Nutrir"],
    [60, 60, 0, 48, "Converter"],
  ]) {
    const r = calculatePillars({ maturity, alignment, readiness });
    assert.equal(r.final, final);
    assert.equal(r.status, status);
  }
  assert.equal(classify(59.999999, 60), "Desenvolver");
  assert.equal(classify(60, 59.999999), "Conectar");
  assert.equal(displayScore(59.99999, 2), "59,99");
});
test("pendência não vira zero; escala 1 a 5 e evidência só acima do limite", () => {
  const p = payload();
  const required = defaultMethod.criteria.findIndex((c) => c.required);
  p.scores[required].value = null;
  const r = calculateAssessment(p, fresh());
  assert.equal(r.complete, false);
  assert.equal(r.final, null);
  assert.equal(r.status, "Em avaliação");
  p.scores[required].value = 1;
  assert.equal(calculateAssessment(p, fresh()).complete, true);
  p.scores[required].value = 0;
  assert.throws(() => calculateAssessment(p, fresh()), /escala de 1 a 5/);
  p.scores[required].value = 4;
  p.scores[required].evidence = "";
  assert.throws(() => calculateAssessment(p, fresh()), /evidência/);
  p.scores[required].value = 3;
  assert.equal(calculateAssessment(p, fresh()).complete, true);
  p.scores[required].filledBy = null;
  assert.throws(() => calculateAssessment(p, fresh()), /preencheu/);
});
test("admin regula pesos e cortes; versões e entradas não são mutadas", () => {
  const p = payload();
  p.scores.find((s) => s.id === "technology").value = 5;
  const m = fresh();
  const before = calculateAssessment(p, m).notes.maturity;
  assert.ok(before > 50);
  m.weights = { maturity: 60, alignment: 30, readiness: 10 };
  m.thresholds.maturity = 80;
  const r = calculatePillars(
    { maturity: 75, alignment: 80, readiness: 90 },
    validateMethod(m),
  );
  assert.equal(r.final, 78);
  assert.equal(r.status, "Desenvolver");
  assert.deepEqual(defaultMethod.weights, { maturity: 40, alignment: 40, readiness: 20 });
  m.criteria[0].weight += 1;
  assert.throws(() => validateMethod(m), /100/);
  const bad = fresh();
  bad.weights.maturity = 41;
  assert.throws(() => validateMethod(bad), /100/);
  bad.weights.maturity = 40;
  bad.scale[0].value = 0;
  assert.throws(() => validateMethod(bad), /[Ee]scala/);
});
test("opcional em branco fica fora da conta e entrevista e verticais são exigidas", () => {
  const m = fresh(),
    p = payload();
  const optional = m.criteria.findIndex((c) => !c.required);
  assert.ok(optional >= 0);
  p.scores[optional].value = null;
  const r = calculateAssessment(p, m);
  assert.equal(r.complete, true);
  assert.equal(r.notes[m.criteria[optional].pillar], 50);
  p.interviewDate = "2026-02-30";
  assert.throws(() => calculateAssessment(p, m), /Data/);
  p.interviewDate = "";
  assert.equal(calculateAssessment(p, m).complete, false);
  p.interviewDate = "2026-11-05";
  p.secondaryVerticals = ["V4"];
  assert.throws(() => calculateAssessment(p, m), /[Vv]ertica/);
});
test("abordagem aplica três desempates dentro da trilha e aceita nova configuração", () => {
  const row = (id, readiness, final, date) => ({
    id,
    result: { status: "Converter", notes: { readiness }, final },
    completed_at: date,
  });
  const items = [
    row("d", 80, 70, "2026-01-01"),
    row("c", 90, 70, "2026-02-01"),
    row("b", 90, 80, "2026-02-01"),
    row("a", 90, 80, "2026-01-01"),
  ];
  assert.deepEqual(
    approachOrder(items, defaultMethod).map((r) => r.id),
    ["a", "b", "c", "d"],
  );
  const m = fresh();
  m.order[0].direction = "asc";
  assert.equal(approachOrder(items, m)[0].id, "d");
  assert.equal(items[0].id, "d");
});

test("exibição elimina ruído binário sem arredondar notas reais abaixo do corte", () => {
  const result = calculatePillars({
    maturity: 61,
    alignment: 48,
    readiness: 60,
  });
  assert.equal(displayScore(result.final), "55,60");
  assert.equal(displayScore(59.999), "59,99");
  assert.equal(displayScore(59.999, 0), "59");
  assert.equal(displayScore(0.1 + 0.2), "0,30");
  assert.equal(classify(59.999, 80), "Desenvolver");
});
