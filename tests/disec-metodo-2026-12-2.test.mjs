// BLOCO 2 · versão 2026.12.2 do método DISEC. Pesos, escala 1–5 e corte 60 não mudam; os campos novos só
// valem nesta versão (as anteriores calculam como antes).
import test from "node:test";
import assert from "node:assert/strict";
import { calculateAssessment, calculatePreliminary, defaultMethod, pillarCoverage, validateMethod } from "../shared/disec-method.mjs";
import { metodoComAncorasCompletas } from "../shared/disec-anchors.mjs";
import { METODO_VERSAO, metodoVersao2026122, temVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";

const nova = validateMethod(metodoVersao2026122(metodoComAncorasCompletas(defaultMethod)));
const ids = nova.criteria.map((c) => c.id);
const byCode = Object.fromEntries(nova.criteria.map((c) => [c.code, c.id]));
const score = (id, value) => ({ id, value, filledBy: "analyst", justification: "", evidence: value == null ? "" : "https://exemplo.test/evidencia" });
const payload = (values, extra = {}) => ({
  scores: ids.map((id) => score(id, values[id] ?? null)),
  primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct",
  verticalReason: "Kits de diagnóstico para a rede pública.", interviewDate: "2026-12-08", participants: "Equipe DISEC e fundadora",
  ...extra,
});
const codes = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [byCode[k], v]));
const all = (v) => Object.fromEntries(ids.map((id) => [id, v]));

test("versão 2026.12.2: mesmos pesos, escala e cortes; marca de versão e cobertura 0,7", () => {
  assert.equal(nova.release, METODO_VERSAO);
  assert.equal(nova.minCoverage, 0.7);
  assert.equal(temVersao2026122(nova), true);
  assert.equal(temVersao2026122(defaultMethod), false);
  assert.deepEqual(nova.weights, defaultMethod.weights);
  assert.deepEqual(nova.thresholds, defaultMethod.thresholds);
  assert.deepEqual(nova.criteria.map((c) => [c.id, c.weight]), defaultMethod.criteria.map((c) => [c.id, c.weight]));
  assert.throws(() => validateMethod({ ...nova, minCoverage: 0 }), /minCoverage/);
  assert.throws(() => validateMethod({ ...nova, minCoverage: 1.5 }), /minCoverage/);
});

test("2.1 · pilar com 1 critério de 5 fica incompleto e não gera trilha; a tela recebe o que falta", () => {
  const v = codes({ A1: 5, B1: 5, B3: 4, B5: 3 });
  const pre = calculatePreliminary(payload(v, { interviewDate: "", participants: "" }), nova);
  assert.deepEqual(pre.incompletePillars, ["maturity"]);
  assert.equal(pre.route, null);
  assert.equal(pre.complete, false);
  assert.ok(pre.missingContext.some((t) => /^Maturidade incompleta: responda A2, A3, A4, A5 \(respondido 25% do peso; mínimo 70%\)$/.test(t)), pre.missingContext.join(" | "));
  const fim = calculateAssessment(payload({ ...all(4), ...codes({ A2: null, A3: null, A4: null, A5: null }) }), nova);
  assert.equal(fim.complete, false);
  assert.equal(fim.route, null);
  assert.equal(fim.final, null);
  assert.deepEqual(fim.incompletePillars, ["maturity"]);
  // Versão anterior (sem minCoverage) continua calculando como antes.
  const antiga = calculatePreliminary(payload(v, { interviewDate: "", participants: "" }), defaultMethod);
  assert.equal(antiga.route, "Converter");
  assert.deepEqual(antiga.incompletePillars, []);
});

test("2.1 · pilar com 70% do peso respondido calcula normalmente", () => {
  // A1 25 + A2 25 + A4 20 = 70% do peso da Maturidade.
  const v = { ...all(4), ...codes({ A3: null, A5: null }) };
  const cov = pillarCoverage(payload(v).scores, nova);
  assert.ok(Math.abs(cov.maturity.ratio - 0.7) < 1e-9);
  const r = calculateAssessment(payload(v), nova);
  assert.equal(r.complete, true);
  assert.deepEqual(r.incompletePillars, []);
  assert.equal(r.status, "Converter");
  assert.equal(r.notes.maturity, 75);
  // Evidência contestada não conta como respondida.
  const contestada = calculateAssessment(payload(v, { evidenceValidations: [{ criterionId: byCode.A4, state: "CONTESTED" }] }), nova);
  assert.deepEqual(contestada.incompletePillars, ["maturity"]);
});

test("2.1 · paridade das notas do PDF mantida na nova versão", () => {
  const casos = [
    [{ B1: 5, B3: 3, B5: 5 }, 84], [{ B1: 4, B3: 5, B5: 4 }, 83], [{ B1: 4, B3: 3, B5: 4 }, 67], [{ B1: 3, B3: 4, B5: 4 }, 63],
  ];
  for (const [v, esperado] of casos) {
    const a = calculatePreliminary(payload(codes(v), { interviewDate: "", participants: "" }), nova);
    const b = calculatePreliminary(payload(codes(v), { interviewDate: "", participants: "" }), defaultMethod);
    assert.equal(Math.round(a.notes.alignment), esperado);
    assert.equal(a.notes.alignment, b.notes.alignment);
  }
  for (const n of [1, 2, 3, 4, 5]) {
    const a = calculateAssessment(payload(all(n)), nova), b = calculateAssessment(payload(all(n)), defaultMethod);
    assert.equal(a.final, b.final);
    assert.equal(a.status, b.status);
  }
});

test("script de ativação: cria a versão pela rota oficial com justificativa e não repete", async () => {
  const { ativarMetodo2026122 } = await import("../scripts/ativar-metodo-2026-12-2.mjs");
  const base = validateMethod(metodoComAncorasCompletas(defaultMethod));
  const itens = [{ version: 3, config: base }];
  const posts = [];
  const api = async (path, body) => {
    if (!body) return { status: 200, json: { items: itens } };
    posts.push(body);
    itens.push({ version: 4, config: body.config });
    return { status: 201, json: { version: 4 } };
  };
  assert.deepEqual(await ativarMetodo2026122(api), { ativada: true, versao: 4 });
  assert.equal(posts[0].baseVersion, 3);
  assert.match(posts[0].reason, /2026\.12\.2/);
  assert.equal(temVersao2026122(posts[0].config), true);
  assert.deepEqual(await ativarMetodo2026122(api), { ativada: false, versao: 4 });
  const semAncoras = async (path, body) => (body ? assert.fail("não pode gravar") : { status: 200, json: { items: [{ version: 1, config: defaultMethod }] } });
  await assert.rejects(ativarMetodo2026122(semAncoras), /âncoras de 1 a 5/);
});

test("2.2 · régua do B1: toda combinação vertical × encaixe tem regra (exceto 'o analista decide')", async () => {
  const { b1FromVertical, verticalChoices, verticalFits } = await import("../shared/disec-method.mjs");
  const { B1_ANALISTA_DECIDE } = await import("../shared/disec-metodo-2026-12-2.mjs");
  const semRegra = [];
  for (const [v] of verticalChoices)
    for (const [f] of verticalFits) {
      if (B1_ANALISTA_DECIDE.some((x) => x.vertical === v && x.fit === f)) continue;
      if (!b1FromVertical(v, f, nova)) semRegra.push(`${v}/${f}`);
    }
  assert.deepEqual(semRegra, []);
  // Tabela confirmada pelo responsável.
  assert.equal(b1FromVertical("V1", "direct", nova).score, 5);
  assert.equal(b1FromVertical("V1", "complementary", nova).score, 4);
  assert.equal(b1FromVertical("V2", "complementary", nova).score, 4);
  assert.equal(b1FromVertical("V6", "complementary", nova).score, 4);
  // Regras antigas não mudam.
  for (const [v, f, n] of [["V2", "direct", 5], ["V3", "direct", 4], ["V4", "complementary", 3], ["V5", "direct", 3], ["OUT", "direct", 1], ["ADJ", "adjacent", 2], ["V1", "adjacent", 2]])
    assert.equal(b1FromVertical(v, f, nova).score, n, `${v}/${f}`);
  // A versão anterior continua com os buracos (avaliações concluídas ficam com a versão delas).
  assert.equal(b1FromVertical("V1", "direct", defaultMethod), null);
  assert.match(nova.criteria.find((c) => c.id === "vertical").anchors[5], /V1, V2 ou V6/);
});

test("2.3 · zona de revisão 55–65: nota 58 exige segunda revisão, nota 70 não", async () => {
  const { reviewBandHits } = await import("../shared/disec-method.mjs");
  assert.deepEqual(nova.reviewBand, [55, 65]);
  assert.deepEqual(reviewBandHits({ maturity: 58, alignment: 70 }, nova), ["maturity"]);
  assert.deepEqual(reviewBandHits({ maturity: 70, alignment: 70 }, nova), []);
  assert.deepEqual(reviewBandHits({ maturity: 55, alignment: 65 }, nova), ["maturity", "alignment"], "limites incluídos");
  assert.deepEqual(reviewBandHits({ maturity: 58 }, defaultMethod), [], "versão anterior não tem zona");
  assert.throws(() => validateMethod({ ...nova, reviewBand: [65, 55] }), /reviewBand/);
  // Na avaliação concluída: todos 3,25 dá 56,25 (zona); todos 4 dá 75 (fora).
  const dentro = calculateAssessment(payload({ ...all(3), ...codes({ A1: 4, B1: 4 }) }), nova);
  assert.equal(dentro.complete, true);
  assert.ok(dentro.reviewBandPillars.length > 0, JSON.stringify(dentro.notes));
  assert.deepEqual(calculateAssessment(payload(all(4)), nova).reviewBandPillars, []);
  assert.deepEqual(calculateAssessment(payload(all(3)), nova).reviewBandPillars, [], "50 fica abaixo da zona");
});

test("2.3 · confirmação (etapa 7) recusa publicar nota da zona sem segundo analista", async () => {
  const { applyFlowAction } = await import("../server/analysis-flow-api.mjs");
  const people = [{ id: "adm", role: "ADMIN" }, { id: "a1", role: "ANALISTA" }, { id: "a2", role: "ANALISTA" }];
  const aval = (pilares) => ({ id: "e1", evaluator: "a1", completed_at: "2026-12-09", approved_at: "2026-12-09", published: true, result: { reviewBandPillars: pilares } });
  const estado = (validadores) => ({ stage: 7, analysts: ["adm"], stageLog: {}, data: validadores ? { validacao: { concluidaEm: "2026-12-09", analistas: validadores } } : {} });
  const ctx = (ev) => ({ people, analysis: { state: "EM_AUDITORIA" }, evaluation: ev, actorId: "adm", now: Date.parse("2026-12-10T12:00:00Z") });
  const corpo = { action: "confirmar", revision: 1, ciente: true };
  assert.throws(() => applyFlowAction(estado(null), ctx(aval(["maturity"])), corpo), (e) => e.code === "SECOND_REVIEW_REQUIRED");
  assert.throws(() => applyFlowAction(estado(["a1"]), ctx(aval(["maturity"])), corpo), (e) => e.code === "SECOND_REVIEW_REQUIRED", "o próprio avaliador não conta");
  assert.equal(applyFlowAction(estado(["a2"]), ctx(aval(["maturity"])), corpo).stage, 8);
  assert.equal(applyFlowAction(estado(null), ctx(aval([])), corpo).stage, 8, "fora da zona não exige");
});
