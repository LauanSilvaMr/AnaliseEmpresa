// BLOCO 5 · Fluxo enxuto: regras puras (5.1 coleta em paralelo).
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { metodoVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";
import { DOCUMENTOS_PADRAO, PREFIXO_DOCUMENTO, documentosDoMetodo, documentosValidos, pedidosACriar, situacaoDocumentos } from "../shared/fluxo-enxuto.mjs";

test("5.1 · lista curta de documentos opcionais, configurável no método e pedida uma vez só", () => {
  assert.deepEqual(DOCUMENTOS_PADRAO.map((d) => d.id), ["apresentacao", "clientes", "registro", "fomento"]);
  const metodo = metodoVersao2026122(defaultMethod);
  assert.ok(documentosValidos(metodo.documentList, metodo));
  assert.equal(documentosDoMetodo(defaultMethod), DOCUMENTOS_PADRAO, "sem lista no método, vale a padrão");
  const outra = [{ id: "deck", titulo: "Deck", motivo: "Apresentação curta.", criterios: ["A1"] }];
  assert.deepEqual(documentosDoMetodo({ ...metodo, documentList: outra }), outra);
  assert.ok(!documentosValidos([{ id: "x", titulo: "X", motivo: "curto", criterios: [] }]), "motivo curto");
  assert.ok(!documentosValidos([{ id: "x", titulo: "X", motivo: "Motivo suficiente.", criterios: ["Z9"] }], metodo));
  const novos = pedidosACriar(DOCUMENTOS_PADRAO);
  assert.equal(novos.length, 4);
  assert.ok(novos.every((p) => p.title.startsWith(PREFIXO_DOCUMENTO) && /opcional/.test(p.reason)));
  assert.deepEqual(pedidosACriar(DOCUMENTOS_PADRAO, novos.map((p) => ({ title: p.title }))), [], "não repete");
});

test("5.1 · N1 com formulário recebido e documentos pendentes: 'documentos a receber'", () => {
  const t = (nome) => PREFIXO_DOCUMENTO + nome;
  const s = situacaoDocumentos([
    { title: t("Apresentação da empresa"), state: "APPROVED" },
    { title: t("Prova de clientes ou pilotos"), state: "REQUESTED" },
    { title: t("Comprovante de fomento"), state: "SENT" },
    { title: t("Comprovante de protocolo ou registro"), state: "UNLINKED" },
    { title: "Outro pedido", state: "REQUESTED" },
  ]);
  assert.deepEqual(s, { recebidos: ["Apresentação da empresa", "Comprovante de fomento"], aReceber: ["Prova de clientes ou pilotos"] });
});

import { ALERTA_N1_DIAS, alertaReuniaoN1, prazoN1ComReuniao, sugestaoDataN2 } from "../shared/fluxo-enxuto.mjs";
import { statusPrazo } from "../shared/prazos.mjs";
import { applyFlowAction } from "../server/analysis-flow-api.mjs";

test("5.2 · data da N2 sugerida: 10 dias corridos, em dia útil, configurável no método", () => {
  assert.equal(sugestaoDataN2("2026-12-07"), "2026-12-17"); // segunda + 10 = quinta
  assert.equal(sugestaoDataN2("2026-12-09"), "2026-12-21"); // cairia num sábado → segunda
  assert.equal(sugestaoDataN2("2026-12-07", { meetingLeadDays: 7 }), "2026-12-14");
});

test("5.2 · alerta com relógio fixo: N1 não concluída a 2 dias da reunião", () => {
  const reuniao = { data: "2026-12-17", hora: "10:00" };
  assert.equal(ALERTA_N1_DIAS, 2);
  assert.equal(alertaReuniaoN1({ etapa: 2, reuniao }, "2026-12-14"), null, "3 dias antes: sem alerta");
  assert.deepEqual(alertaReuniaoN1({ etapa: 2, reuniao }, "2026-12-15"), { code: "N1_PERTO_DA_REUNIAO", dias: 2, texto: "N1 não concluída e a reunião é em 2 dia(s)." });
  assert.match(alertaReuniaoN1({ etapa: 2, reuniao }, "2026-12-17").texto, /é hoje/);
  assert.match(alertaReuniaoN1({ etapa: 2, reuniao }, "2026-12-18").texto, /era há 1 dia/);
  assert.equal(alertaReuniaoN1({ etapa: 3, reuniao }, "2026-12-16"), null, "N1 concluída: sem alerta");
  assert.equal(alertaReuniaoN1({ etapa: 2 }, "2026-12-16"), null, "sem reunião marcada");
});

test("5.2 · a reunião entra no prazo da N1: vence até 2 dias antes", () => {
  const base = statusPrazo({ etapa: 2, entrada: "2026-12-07" }, "2026-12-09");
  const ajustado = prazoN1ComReuniao(base, { data: "2026-12-14", hora: "10:00" }, "2026-12-09");
  assert.equal(ajustado.vence, "2026-12-12");
  assert.match(ajustado.motivo, /2 dias antes/);
  assert.equal(prazoN1ComReuniao(base, { data: "2027-03-01", hora: "10:00" }, "2026-12-09"), base, "reunião distante não muda o prazo");
  const n2 = statusPrazo({ etapa: 3, entrada: "2026-12-07" }, "2026-12-09");
  assert.equal(prazoN1ComReuniao(n2, { data: "2026-12-10" }, "2026-12-09"), n2, "só a N1");
});

test("5.2 · fluxo: a N2 é marcada na etapa da N1 e continua marcada depois de concluir a N1", () => {
  const ctx = { people: [{ id: "a1", role: "ANALISTA" }], analysis: { state: "EM_AUDITORIA" }, evaluation: null, actorId: "a1", now: Date.parse("2026-12-07T12:00:00Z") };
  const f = applyFlowAction({ stage: 2, analysts: ["a1"], data: {}, stageLog: {} }, ctx, { action: "agenda", revision: 1, data: "2026-12-17", hora: "10:00" });
  assert.equal(f.stage, 2);
  assert.deepEqual(f.data.reuniao, { data: "2026-12-17", hora: "10:00" });
});

import { segundoOlharObrigatorio } from "../shared/fluxo-enxuto.mjs";
import { BLOCOS_REVISAO } from "../shared/analysis-flow.mjs";

test("5.5 · segundo olhar obrigatório só para Converter, zona de revisão e N2b dispensada", () => {
  assert.deepEqual(segundoOlharObrigatorio({ result: { status: "Desenvolver", reviewBandPillars: [] }, n2b: { dispensas: [] } }), { obrigatorio: false, motivos: [] });
  assert.deepEqual(segundoOlharObrigatorio({ result: { status: "Converter" } }).motivos, ["Trilha Converter"]);
  assert.deepEqual(segundoOlharObrigatorio({ result: { status: "Conectar", reviewBandPillars: ["maturity"] } }).motivos, ["Nota na zona de revisão do corte"]);
  assert.match(segundoOlharObrigatorio({ result: { status: "Nutrir" }, n2b: { dispensas: [{ code: "N2B-DECISOR" }] } }).motivos[0], /N2b dispensada \(N2B-DECISOR\)/);
});

const blocosOk = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { st: "ok", obs: "" }]));
const revisar = (result, n2b, extra = {}) => applyFlowAction(
  { stage: 5, analysts: ["a1"], data: { n1: { pontos: [] }, n2b }, stageLog: {} },
  { people: [{ id: "a1", role: "ANALISTA" }], analysis: { state: "EM_AUDITORIA" }, evaluation: { id: "ev", completed_at: "2026-12-08", result, evaluator: "a1" }, actorId: "a1", now: Date.parse("2026-12-09T12:00:00Z") },
  { action: "revisao", revision: 1, passo: 7, blocos: blocosOk(BLOCOS_REVISAO), parecer: "", concluir: true, ...extra },
);

test("5.5 · sem revisão obrigatória: publicação segue sem segunda revisão (Revisão → Confirmação)", () => {
  const f = revisar({ status: "Desenvolver", reviewBandPillars: [] }, { necessaria: false, dispensas: [] });
  assert.equal(f.stage, 7);
  assert.equal(f.data.validacao.dispensada, true);
  assert.match(f.data.validacao.motivo, /Revisão seletiva/);
  assert.equal(revisar({ status: "Desenvolver", reviewBandPillars: [] }, { necessaria: false, dispensas: [] }, { segundoOlhar: true }).stage, 6, "quem quiser pede o segundo olhar");
});

test("5.5 · com revisão obrigatória: Converter, zona de revisão ou N2b dispensada vão para a Validação", () => {
  assert.equal(revisar({ status: "Converter", reviewBandPillars: [] }, { dispensas: [] }).stage, 6);
  assert.equal(revisar({ status: "Conectar", reviewBandPillars: ["alignment"] }, { dispensas: [] }).stage, 6);
  const f = revisar({ status: "Nutrir", reviewBandPillars: [] }, { necessaria: false, dispensas: [{ code: "N2B-DECISOR", justificativa: "x", por: "a1", em: "2026-12-08" }] });
  assert.equal(f.stage, 6);
  assert.deepEqual(f.data.revisao.segundoOlhar.motivos, ["N2b dispensada (N2B-DECISOR)"]);
});

test("5.5 · Confirmação: Converter sem validação de outro analista não publica", () => {
  const conf = (result, validacao) => applyFlowAction(
    { stage: 7, analysts: ["adm"], data: { n1: { pontos: [] }, n2b: { dispensas: [] }, validacao }, stageLog: {} },
    { people: [{ id: "adm", role: "ADMIN" }], analysis: { state: "EM_AUDITORIA" }, evaluation: { id: "ev", completed_at: "x", approved_at: "x", published: true, evaluator: "a1", result }, actorId: "adm", now: Date.parse("2026-12-09T12:00:00Z") },
    { action: "confirmar", revision: 1, ciente: true },
  );
  assert.throws(() => conf({ status: "Converter" }, { dispensada: true }), (e) => e.code === "SECOND_REVIEW_REQUIRED");
  assert.equal(conf({ status: "Converter" }, { concluidaEm: "x", analistas: ["a2"] }).stage, 8);
  assert.equal(conf({ status: "Desenvolver" }, { dispensada: true }).stage, 8, "sem caso obrigatório, publica sem segunda revisão");
});
