// Metodologia DISEC — Meta 4: exemplos numéricos do documento de especificação (seção 4), régua do B1,
// regra da evidência, critério em branco, nota preliminar e recusa da métrica antiga.
import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultMethod as m,
  validateMethod,
  calculateAssessment,
  calculatePreliminary,
  b1FromVertical,
  criterionPoints,
  classify,
  approachOrder,
  phaseCriteria,
} from "../shared/disec-method.mjs";

const ids = m.criteria.map((c) => c.id);
const byCode = Object.fromEntries(m.criteria.map((c) => [c.code, c.id]));
const score = (id, value, evidence = "https://exemplo.test/evidencia") => ({ id, value, filledBy: "analyst", justification: "", evidence: value == null ? "" : evidence });
const payload = (values, extra = {}) => ({
  scores: ids.map((id) => score(id, values[id] ?? null)),
  primaryVertical: "V2",
  secondaryVerticals: [],
  verticalFit: "direct",
  verticalReason: "Kits de diagnóstico para a rede pública.",
  interviewDate: "2026-12-08",
  participants: "Equipe DISEC e fundadora",
  ...extra,
});
const all = (v) => Object.fromEntries(ids.map((id) => [id, v]));
const codes = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [byCode[k], v]));
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.05, `${a} ≠ ${b}`);

test("configuração Meta 4: pesos em pontos 10/10/7/8/5, 12/10/8/5/5 e 10/5/5 somam 100", () => {
  validateMethod(m);
  const pts = Object.fromEntries(m.criteria.map((c) => [c.code, criterionPoints(m, c)]));
  assert.deepEqual(pts, { A1: 10, A2: 10, A3: 7, A4: 8, A5: 5, B1: 12, B2: 10, B3: 8, B4: 5, B5: 5, C1: 10, C2: 5, C3: 5 });
  assert.equal(Object.values(pts).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(phaseCriteria(m, "desk").map((c) => c.code).sort(), ["A1", "A2", "A3", "A4", "A5", "B1", "B3", "B5"]);
  assert.deepEqual(phaseCriteria(m, "interview").map((c) => c.code).sort(), ["B2", "B4", "C1", "C2", "C3"]);
});

test("todos nota 3: 50/50/50 e trilha Nutrir", () => {
  const r = calculateAssessment(payload(all(3)), m);
  assert.equal(r.complete, true);
  assert.deepEqual(r.notes, { maturity: 50, alignment: 50, readiness: 50 });
  assert.equal(r.final, 50);
  assert.equal(r.status, "Nutrir");
});

test("todos nota 4: 75/75/75", () => {
  const r = calculateAssessment(payload(all(4)), m);
  assert.deepEqual(r.notes, { maturity: 75, alignment: 75, readiness: 75 });
  assert.equal(r.status, "Converter");
});

test("Maturidade mista 46,9; com A5 em branco 50,0; tecnologia alta 62,5", () => {
  const base = { ...all(3), ...codes({ A1: 4, A2: 2, A3: 3, A4: 3, A5: 2 }) };
  close(calculateAssessment(payload(base), m).notes.maturity, 46.875);
  const branco = calculateAssessment(payload({ ...base, capital: null }), m);
  close(branco.notes.maturity, 50);
  assert.equal(branco.complete, true, "A5 é opcional: em branco sai da conta sem bloquear");
  assert.ok(branco.pending.includes("capital"));
  close(calculateAssessment(payload({ ...all(3), ...codes({ A1: 5 }) }), m).notes.maturity, 62.5);
});

test("triagem de mesa: só B1, B3 e B5 dão o Alinhamento preliminar do PDF", () => {
  const casos = [
    ["Só B1=5, B3=4, B5=3", { B1: 5, B3: 4, B5: 3 }, 82],
    ["ZebraFishBiotech (V6)", { B1: 5, B3: 3, B5: 5 }, 84],
    ["Lesioncare (V5/V4)", { B1: 4, B3: 5, B5: 4 }, 83],
    ["Vision Tech (V3)", { B1: 4, B3: 3, B5: 4 }, 67],
    ["Cirurgia Autorizada (V4)", { B1: 3, B3: 4, B5: 4 }, 63],
  ];
  for (const [nome, v, esperado] of casos) {
    const r = calculatePreliminary(payload(codes(v), { interviewDate: "", participants: "" }), m);
    assert.equal(Math.round(r.notes.alignment), esperado, nome);
    assert.equal(r.preliminary, true);
    assert.equal(r.notes.maturity, null);
    assert.equal(r.route, null, "sem Maturidade não há trilha preliminar");
  }
});

test("a avaliação em andamento traz só nota preliminar, nunca final", () => {
  const r = calculateAssessment(payload(codes({ B1: 5, B3: 4, B5: 3, A1: 4, A2: 4 }), { interviewDate: "", participants: "" }), m);
  assert.equal(r.complete, false);
  assert.equal(r.final, null);
  assert.equal(r.status, "Em avaliação");
  assert.equal(r.preliminary.preliminary, true);
  assert.equal(Math.round(r.preliminary.notes.alignment), 82);
  assert.equal(r.preliminary.notes.maturity, 75);
  assert.equal(r.preliminary.route, "Converter");
  assert.deepEqual(r.requiredPending.sort(), ["anchor", "availability", "decision", "intention", "persona"]);
});

test("evidência: nota 4 sem evidência é erro; nota 3 sem evidência é aceita", () => {
  const sem = (v) => ({ ...payload(all(3)), scores: ids.map((id) => (id === "technology" ? { ...score(id, v), evidence: "" } : score(id, 3))) });
  assert.throws(() => calculateAssessment(sem(4), m), /exige evidência/);
  assert.doesNotThrow(() => calculateAssessment(sem(3), m));
});

test("origem da resposta é obrigatória quando há nota", () => {
  const p = payload(all(3));
  p.scores[0] = { ...p.scores[0], filledBy: undefined };
  assert.throws(() => calculateAssessment(p, m), /quem preencheu/);
  p.scores[0] = { ...p.scores[0], filledBy: "startup" };
  assert.doesNotThrow(() => calculateAssessment(p, m));
});

test("régua do B1", () => {
  assert.equal(b1FromVertical("V2", "direct", m).score, 5);
  assert.equal(b1FromVertical("V6", "direct", m).score, 5);
  assert.equal(b1FromVertical("OUT", "", m).score, 1);
  assert.equal(b1FromVertical("ADJ", "", m).score, 2);
  assert.equal(b1FromVertical("V3", "direct", m).score, 4);
  assert.equal(b1FromVertical("V4", "direct", m).score, 4);
  assert.equal(b1FromVertical("V4", "complementary", m).score, 3);
  assert.equal(b1FromVertical("V5", "complementary", m).score, 3);
  assert.equal(b1FromVertical("V1", "direct", m), null, "V1 sem regra: o analista dá a nota");
  assert.equal(b1FromVertical("V2", "", m), null);
});

test("escala 1 a 5: zero é recusado e a métrica antiga não é aceita", () => {
  assert.throws(() => calculateAssessment(payload({ ...all(3), technology: 0 }), m), /fora da escala/);
  const antiga = { ...structuredClone(m), model: undefined };
  assert.throws(() => validateMethod(antiga), /anterior à Meta 4/);
  const zero = structuredClone(m);
  zero.scaleMin = 0;
  zero.scale = [{ value: 0, label: "Zero" }, ...zero.scale];
  assert.throws(() => validateMethod(zero), /mínimo a partir de 1/);
});

test("pesos dos pilares e corte são configuráveis, com soma validada", () => {
  const c = structuredClone(m);
  c.weights = { maturity: 45, alignment: 35, readiness: 20 };
  c.thresholds = { maturity: 55, alignment: 65 };
  validateMethod(c);
  c.weights.readiness = 25;
  assert.throws(() => validateMethod(c), /somar 100/);
  const d = structuredClone(m);
  d.criteria[0].weight = 30;
  assert.throws(() => validateMethod(d), /devem somar 100/);
});

test("trilha pelo quadrante; Prontidão só ordena dentro da trilha", () => {
  assert.equal(classify(60, 60), "Converter");
  assert.equal(classify(59.99, 60), "Desenvolver");
  assert.equal(classify(60, 59.99), "Conectar");
  assert.equal(classify(10, 10), "Nutrir");
  const item = (id, status, readiness, alignment) => ({ id, completed_at: "2026-12-01", result: { status, final: 0, notes: { readiness, alignment } } });
  const ordem = approachOrder([item("a", "Nutrir", 90, 10), item("b", "Converter", 20, 70), item("c", "Converter", 80, 61), item("d", "Converter", 80, 90)], m);
  assert.deepEqual(ordem.map((x) => x.id), ["d", "c", "b", "a"]);
});

import { QUESTION_BANK, defaultMethod, phaseCriteria as fasesDe } from "../shared/disec-method.mjs";
test("perguntas de apoio: N1 com 24 (mesa) e N2 com 20 (entrevista), respostas gravadas e validadas", () => {
  const mq = structuredClone(defaultMethod);
  const conta = (fase) => fasesDe(mq, fase).reduce((n, c) => n + c.questions.length, 0);
  assert.equal(conta("desk"), 24);
  assert.equal(conta("interview"), 20);
  assert.ok(mq.criteria.every((c) => c.questions.length >= 3), "todo critério tem perguntas");
  assert.deepEqual(Object.keys(QUESTION_BANK).sort(), mq.criteria.map((c) => c.id).sort());
  const ids = mq.criteria.flatMap((c) => c.questions.map((q) => q.id));
  assert.equal(new Set(ids).size, ids.length, "ids únicos");
  assert.deepEqual(validateMethod(mq), mq);
  // Resposta conhecida é aceita e não muda a nota; desconhecida ou repetida é recusada.
  const b1 = mq.criteria.find((c) => c.id === "vertical");
  const base = {
    scores: mq.criteria.map((c) => ({ id: c.id, value: null, filledBy: null, justification: "", evidence: "" })),
    primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct", verticalReason: "Kits IVD", interviewDate: "", participants: "",
  };
  const com = structuredClone(base);
  Object.assign(com.scores.find((s) => s.id === "vertical"), { value: 5, filledBy: "analyst", evidence: "site", answers: [{ id: b1.questions[0].id, text: "Kits de diagnóstico para a APS" }] });
  const sem = structuredClone(com);
  delete sem.scores.find((s) => s.id === "vertical").answers;
  assert.equal(calculatePreliminary(com, mq).notes.alignment, calculatePreliminary(sem, mq).notes.alignment);
  const errada = structuredClone(com);
  errada.scores.find((s) => s.id === "vertical").answers = [{ id: "nao-existe", text: "x" }];
  assert.throws(() => calculatePreliminary(errada, mq), /Resposta manual/);
  const repetida = structuredClone(com);
  repetida.scores.find((s) => s.id === "vertical").answers.push({ id: b1.questions[0].id, text: "y" });
  assert.throws(() => calculatePreliminary(repetida, mq), /Resposta manual/);
});
