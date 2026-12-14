// Metodologia completa · opinião da startup, provas de alinhamento, indicadores e texto da devolutiva.
import test from "node:test";
import assert from "node:assert/strict";
import { applyFlowAction } from "../server/analysis-flow-api.mjs";
import { saudeDoFluxo } from "../shared/saude-fluxo.mjs";
import { montarDevolutiva } from "../shared/devolutiva.mjs";

const ctx = () => ({ people: [{ id: "a1", role: "ANALISTA" }], analysis: { state: "EM_AUDITORIA" }, evaluation: null, actorId: "a1", now: Date.parse("2026-12-14T12:00:00Z") });
const fluxo = (stage, workflow = "2026.12.4") => ({ stage, analysts: ["a1"], data: workflow ? { workflow } : {}, stageLog: {} });

test("opinião da startup: só na versão completa, de publicada em diante, com duas respostas válidas", () => {
  const ok = applyFlowAction(fluxo(5), ctx(), { action: "opiniao", revision: 1, claro: "sim", mostrou: "em parte", comentario: "" });
  assert.deepEqual({ c: ok.data.opiniao.claro, m: ok.data.opiniao.mostrou }, { c: "sim", m: "em parte" });
  assert.equal(ok.stage, 5, "não muda de etapa");
  assert.throws(() => applyFlowAction(fluxo(5), ctx(), { action: "opiniao", revision: 1, claro: "talvez", mostrou: "sim", comentario: "" }), (e) => e.code === "INVALID_OPINION");
  assert.throws(() => applyFlowAction(fluxo(5, null), ctx(), { action: "opiniao", revision: 1, claro: "sim", mostrou: "sim", comentario: "" }), (e) => e.code === "METHOD_NOT_COMPLETE");
  assert.throws(() => applyFlowAction(fluxo(3), ctx(), { action: "opiniao", revision: 1, claro: "sim", mostrou: "sim", comentario: "" }), (e) => e.code === "INVALID_STAGE");
});

test("provas de alinhamento: até três, descrição obrigatória, link HTTP(S)", () => {
  const item = { tipo: "estudo_de_impacto", descricao: "Estudo de impacto publicado em 2025.", url: "https://exemplo.invalid/estudo" };
  const f = applyFlowAction(fluxo(3), ctx(), { action: "provas", revision: 1, itens: [item] });
  assert.equal(f.data.provas.length, 1);
  assert.throws(() => applyFlowAction(fluxo(3), ctx(), { action: "provas", revision: 1, itens: [item, item, item, item] }), (e) => e.code === "INVALID_PROOFS");
  assert.throws(() => applyFlowAction(fluxo(3), ctx(), { action: "provas", revision: 1, itens: [{ ...item, descricao: "curta" }] }), (e) => e.code === "INVALID_PROOFS");
  assert.throws(() => applyFlowAction(fluxo(3), ctx(), { action: "provas", revision: 1, itens: [{ ...item, url: "javascript:alert(1)" }] }), (e) => e.code === "INVALID_PROOFS");
  assert.throws(() => applyFlowAction(fluxo(3), ctx(), { action: "provas", revision: 1, itens: [{ ...item, tipo: "outro" }] }), (e) => e.code === "INVALID_PROOFS");
});

test("indicadores: diferença preliminar × oficial, Prontidão 4 e 5 com registro e opinião; grupos < 5 ocultos", () => {
  const linha = (i, dif) => ({ stage: 8, stage_log: {}, created_at: "2026-12-01T00:00:00Z", arquivada: false,
    data: { workflow: "2026.12.4", n1: { preliminar: { alinhamento: 50 } }, n2: { pilares: { alinhamento: 50 + dif }, prontidaoAlta: { total: 1, comRegistro: 1 } }, opiniao: { claro: "sim", mostrou: i % 2 ? "sim" : "nao" } } });
  const poucas = saudeDoFluxo([linha(0, 10), linha(1, 20)]);
  assert.equal(poucas.completa.diferencaAlinhamento.n, "menos de 5");
  assert.equal(poucas.completa.diferencaAlinhamento.media, null);
  const seis = saudeDoFluxo([10, 20, 30, 0, 10, 20, 10, 20, 10, 20].map((d, i) => linha(i, d)));
  assert.equal(seis.completa.diferencaAlinhamento.media, 15);
  assert.equal(seis.completa.prontidaoAltaComRegistro.pct, 100);
  assert.equal(seis.completa.opiniaoStartup.claro.pct, 100);
  assert.equal(seis.completa.opiniaoStartup.mostrou.pct, 50);
  assert.equal(saudeDoFluxo([{ stage: 8, stage_log: {}, created_at: "2026-12-01T00:00:00Z", arquivada: false, data: {} }]).completa, undefined, "sem fluxos da versão completa, nada novo aparece");
});

test("devolutiva da versão completa: contestação em 15 dias por outro analista; anteriores não mudam", () => {
  const metodo = { criteria: [], validityMonths: 12, workflowPolicy: { contestDays: 15 } };
  const d = montarDevolutiva({ empresa: "X", metodo, versaoMetodo: 4, payload: { scores: [] }, resultado: {}, plano: {} });
  const s = d.secoes.find((x) => x.id === "contestar").itens[0];
  assert.match(s, /15 dias/);
  assert.match(s, /outro analista/);
  const antigo = montarDevolutiva({ empresa: "X", metodo: { criteria: [] }, versaoMetodo: 3, payload: { scores: [] }, resultado: {}, plano: {} });
  assert.doesNotMatch(antigo.secoes.find((x) => x.id === "contestar").itens[0], /15 dias/);
});
