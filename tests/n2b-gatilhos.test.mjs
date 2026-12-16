// 5.4 · N2b condicional, por gatilho escrito: um teste por gatilho e, sem gatilho, a etapa 4 conclui sozinha.
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { metodoVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";
import { decidirN2b, dispensarGatilho, gatilhosN2b, n2bResolvida, pedirN2b, roteiroN2b } from "../shared/n2b-gatilhos.mjs";
import { applyFlowAction } from "../server/analysis-flow-api.mjs";
import { COLETA } from "../shared/analysis-flow.mjs";
import { perguntasAprofundamento } from "../shared/disec-aprofundamento.mjs";

const metodo = metodoVersao2026122(defaultMethod);
const limpo = { notes: { maturity: 80, alignment: 82, readiness: 70 }, incompletePillars: [], status: "Conectar" };
const codigos = (g) => g.map((x) => x.code);

test("sem nada fora do lugar, nenhum gatilho", () => {
  assert.deepEqual(gatilhosN2b({ resultado: limpo, method: metodo, alertas: [{ code: "COH-A4-EVID", level: "aviso" }], decisor: true }), []);
});
test("N2B-BORDA: Maturidade ou Alinhamento na zona de revisão (padrão 55–65)", () => {
  const g = gatilhosN2b({ resultado: { ...limpo, notes: { maturity: 58, alignment: 82 } }, method: metodo, decisor: true });
  assert.deepEqual(codigos(g), ["N2B-BORDA"]);
  assert.match(g[0].motivo, /Maturidade 58 na zona de revisão \(55 a 65\)/);
  assert.deepEqual(codigos(gatilhosN2b({ resultado: { ...limpo, notes: { maturity: 66, alignment: 54 } }, method: metodo, decisor: true })), []);
  assert.deepEqual(codigos(gatilhosN2b({ resultado: { ...limpo, notes: { maturity: 60, alignment: 90 } }, method: defaultMethod, decisor: true })), ["N2B-BORDA"], "sem reviewBand vale 55–65");
});
test("N2B-INCOMPLETO: pilar abaixo da cobertura mínima depois da N2a", () => {
  assert.deepEqual(codigos(gatilhosN2b({ resultado: { ...limpo, incompletePillars: ["readiness"] }, method: metodo, decisor: true })), ["N2B-INCOMPLETO"]);
});
test("N2B-COERENCIA: bloqueio ou COH-A4-FONTE não resolvido", () => {
  assert.deepEqual(codigos(gatilhosN2b({ resultado: limpo, method: metodo, alertas: [{ code: "COH-B1-VERT", level: "bloqueio", criterion: "B1" }], decisor: true })), ["N2B-COERENCIA"]);
  assert.deepEqual(codigos(gatilhosN2b({ resultado: limpo, method: metodo, alertas: [{ code: "COH-A4-FONTE", level: "aviso", criterion: "A4" }], decisor: true })), ["N2B-COERENCIA"]);
});
test("N2B-DECISOR: decisor ausente na N2a", () => {
  assert.deepEqual(codigos(gatilhosN2b({ resultado: limpo, method: metodo, decisor: false })), ["N2B-DECISOR"]);
  assert.deepEqual(codigos(gatilhosN2b({ resultado: limpo, method: metodo })), [], "não informado não dispara");
});
test("N2B-CONVERTER: trilha provável Converter", () => {
  assert.deepEqual(codigos(gatilhosN2b({ resultado: { ...limpo, status: "Converter" }, method: metodo, decisor: true })), ["N2B-CONVERTER"]);
});

test("decisão: roteiro de 30 min só com os motivos; dispensa e pedido exigem justificativa", () => {
  const g = gatilhosN2b({ resultado: { ...limpo, status: "Converter" }, method: metodo, decisor: false });
  const d = decidirN2b(g, {}, { method: metodo, agora: "2026-12-13T12:00:00.000Z" });
  assert.equal(d.necessaria, true);
  assert.equal(d.roteiro.minutos, 30);
  assert.deepEqual(d.roteiro.pontos.map((p) => p.code), ["N2B-DECISOR", "N2B-CONVERTER"]);
  assert.equal(roteiroN2b(g, { n2bMinutes: 45 }).minutos, 45);
  assert.throws(() => dispensarGatilho(d, "N2B-DECISOR", "curta", "a1"), /20 caracteres/);
  let x = dispensarGatilho(d, "N2B-DECISOR", "Sócio-fundador assina e confirmou por escrito.", "a1");
  x = dispensarGatilho(x, "N2B-CONVERTER", "Especialista da âncora já participou da N2a.", "a1");
  const r = decidirN2b(g, x, { method: metodo });
  assert.equal(r.necessaria, false);
  assert.equal(r.registro, "N2b dispensada com justificativa");
  assert.ok(n2bResolvida(r));
  const p = decidirN2b([], pedirN2b(null, "Quero ouvir o time técnico antes de fechar a nota.", "a1"), { method: metodo });
  assert.equal(p.necessaria, true);
  assert.deepEqual(p.roteiro.pontos.map((x) => x.code), ["N2B-PEDIDA"]);
  assert.ok(!n2bResolvida(p));
  assert.ok(n2bResolvida({ ...p, realizada: { resumo: "x".repeat(20), por: "a1", em: "2026-12-13" } }));
});

// Fluxo (função pura do servidor): N1 com pontos → N2a → gatilhos.
const pessoas = [{ id: "a1", role: "ANALISTA" }, { id: "a2", role: "ANALISTA" }];
const AGORA = Date.parse("2026-12-08T13:00:00Z");
const respostas = (fase) => Object.fromEntries(metodo.criteria.flatMap((c) => { const q = perguntasAprofundamento(c.id, fase); return q.length ? [[c.id, q.map(() => "Conclusão sintética com fonte ou limitação.")]] : []; }));
function estadoN2(valores, decisor) {
  const scores = metodo.criteria.map((c) => ({ id: c.id, value: valores[c.code] ?? null, filledBy: valores[c.code] ? "analyst" : null, justification: "", evidence: valores[c.code] > 3 ? "https://exemplo.invalid/evidencia" : "" }));
  const payload = { scores, primaryVertical: "ADJ", secondaryVerticals: [], verticalFit: "adjacent", verticalReason: "Gestão de clínica", interviewDate: "2026-12-08", participants: "Ana", strengths: "", limitations: "", phase: "interview" };
  const ev = { id: "ev", completed_at: null, method: metodo, payload };
  const coleta = Object.fromEntries(COLETA.map(([k]) => [k, { st: "ok", tags: [], obs: "" }]));
  const n2 = { passo: 3, convidados: ["a1"], time: "Ana", inicio: "09:00", termino: "10:00", coleta, notas: { a1: 8 }, justificativa: "Justificativa final sintética da N2.", enquadramento: "V2", vertical: "", pontos: {}, decisor, perguntas: respostas("interview") };
  const f = { stage: 4, analysts: ["a1"], data: { n1: { pontos: [] }, n2 }, stageLog: {} };
  return { f, ev };
}
const ctx = (evaluation) => ({ people: pessoas, analysis: { state: "EM_AUDITORIA" }, evaluation, actorId: "a1", now: AGORA });

test("sem gatilho, a etapa 4 conclui sozinha (N2b não necessária)", () => {
  const todos = { A1: 4, A2: 4, A3: 4, A4: 4, A5: 4, B1: 5, B2: 4, B3: 4, B4: 4, B5: 4, C1: 4, C2: 4, C3: 5 };
  // Notas altas → trilha Converter dispara; para o caso "sem gatilho", Alinhamento abaixo do corte e fora da borda.
  const baixo = { ...todos, B1: 2, B2: 2, B3: 2, B4: 2, B5: 2 };
  const { f, ev } = estadoN2(baixo, true);
  const n2body = { action: "n2", revision: 1, n2: f.data.n2, concluir: true };
  assert.throws(() => applyFlowAction(f, ctx({ ...ev, completed_at: "2026-12-08T13:00:00Z", result: {} }), n2body), (e) => e.code === "N2B_PENDING", "sem calcular a N2b, não conclui");
  const g = applyFlowAction(f, ctx(ev), { action: "n2a", revision: 1 });
  assert.equal(g.stage, 4);
  assert.deepEqual(g.data.n2b.gatilhos, [], JSON.stringify(g.data.n2b));
  assert.equal(g.data.n2b.registro, "N2b não necessária");
  const fim = applyFlowAction(g, ctx({ ...ev, completed_at: "2026-12-08T13:00:00Z", result: { final: 50, status: "Desenvolver" } }), n2body);
  assert.equal(fim.stage, 5, "etapa 4 concluída sem N2b");
});

test("com gatilho, a N2b é marcada e a N2 só conclui depois de registrada", () => {
  const { f, ev } = estadoN2({ A1: 4, A2: 4, A3: 4, A4: 4, A5: 4, B1: 2, B2: 2, B3: 2, B4: 2, B5: 2, C1: 4, C2: 4, C3: 5 }, false);
  let g = applyFlowAction(f, ctx(ev), { action: "n2a", revision: 1 });
  assert.deepEqual(codigos(g.data.n2b.pendentes), ["N2B-DECISOR"]);
  const concluido = { ...ev, completed_at: "2026-12-08T13:00:00Z", result: { final: 50, status: "Desenvolver" } };
  const n2body = { action: "n2", revision: 2, n2: g.data.n2, concluir: true };
  assert.throws(() => applyFlowAction(g, ctx(concluido), n2body), (e) => e.code === "N2B_PENDING");
  assert.throws(() => applyFlowAction(g, ctx(ev), { action: "n2b", revision: 2, realizada: { resumo: "curto" } }), (e) => e.code === "INVALID_N2B");
  g = applyFlowAction(g, ctx(ev), { action: "n2b", revision: 2, realizada: { resumo: "Reunião com o sócio que decide; confirmou intenção e datas." } });
  assert.equal(applyFlowAction(g, ctx(concluido), n2body).stage, 5);
});
