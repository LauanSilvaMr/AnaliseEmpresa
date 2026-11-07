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
    justification: "Avaliação confirmada",
    evidence: "Documento, página 1",
  })),
  primaryVertical: "V4",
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
test("pendência não vira zero; zero confirmado e mudanças da escala respeitam evidências", () => {
  const p = payload();
  p.scores[0].value = null;
  const r = calculateAssessment(p, fresh());
  assert.equal(r.complete, false);
  assert.equal(r.notes.maturity, null);
  assert.equal(r.final, null);
  assert.equal(r.status, "Em avaliação");
  p.scores[0].value = 0;
  assert.equal(calculateAssessment(p, fresh()).complete, true);
  p.scores[0].evidence = "";
  assert.equal(calculateAssessment(p, fresh()).complete, false);
  p.scores[0].value = 99;
  assert.throws(() => calculateAssessment(p, fresh()));
});
test("admin regula pesos e médias; versões e entradas não são mutadas", () => {
  const p = payload();
  p.scores.find((s) => s.id === "technology").value = 5;
  const m = fresh();
  const weighted = calculateAssessment(p, m).notes.maturity;
  m.aggregation.maturity = "simple";
  const simple = calculateAssessment(p, m).notes.maturity;
  assert.notEqual(weighted, simple);
  assert.equal(defaultMethod.aggregation.maturity, "weighted");
  m.weights = { maturity: 60, alignment: 30, readiness: 10 };
  m.thresholds.maturity = 80;
  const r = calculatePillars(
    { maturity: 75, alignment: 80, readiness: 90 },
    validateMethod(m),
  );
  assert.equal(r.final, 78);
  assert.equal(r.status, "Desenvolver");
  m.criteria[0].weight = 31;
  assert.throws(() => validateMethod(m), /100%/);
  const bad = fresh();
  bad.weights.maturity = 41;
  assert.throws(() => validateMethod(bad), /100%/);
  bad.weights.maturity = 40;
  bad.scale[1].value = 0;
  assert.throws(() => validateMethod(bad), /Escala/);
});
test("opcional ausente é excluído explicitamente e entrevista e verticais são exigidas", () => {
  const m = fresh(),
    p = payload();
  m.criteria[0].required = false;
  p.scores[0].value = null;
  const r = calculateAssessment(p, m);
  assert.equal(r.complete, true);
  assert.equal(r.notes.maturity, 60);
  p.interviewDate = "2026-02-30";
  assert.throws(() => calculateAssessment(p, m), /Data/);
  p.interviewDate = "";
  assert.equal(calculateAssessment(p, m).complete, false);
  p.secondaryVerticals = ["V4"];
  assert.throws(() => calculateAssessment(p, m), /Verticais/);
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
