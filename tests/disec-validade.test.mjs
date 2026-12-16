// 2.5 · Validade da avaliação com relógio fixo: 13 meses → "a reavaliar"; evidência oficial nova sugere reavaliar.
import test from "node:test";
import assert from "node:assert/strict";
import { somarMeses, validadeDaAvaliacao } from "../shared/disec-validade.mjs";

const AGORA = Date.parse("2026-12-12T12:00:00Z");

test("avaliação de 13 meses aparece como a reavaliar; de 11 meses segue vigente", () => {
  const velha = validadeDaAvaliacao({ publicadaEm: "2025-11-12T12:00:00Z", validityMonths: 12, agora: AGORA });
  assert.equal(velha.estado, "A_REAVALIAR");
  assert.equal(velha.venceEm, "2026-11-12T12:00:00.000Z");
  const nova = validadeDaAvaliacao({ publicadaEm: "2026-01-12T12:00:00Z", validityMonths: 12, agora: AGORA });
  assert.equal(nova.estado, "VIGENTE");
  assert.equal(nova.motivo, null);
  assert.equal(validadeDaAvaliacao({ publicadaEm: "2025-12-12T12:00:00Z", validityMonths: 12, agora: AGORA }).estado, "A_REAVALIAR", "vence no dia exato");
});

test("evidência oficial nova depois da publicação sugere reavaliação antes do prazo", () => {
  const r = validadeDaAvaliacao({
    publicadaEm: "2026-06-01T00:00:00Z", validityMonths: 12, agora: AGORA,
    evidenciasOficiais: [{ fonte: "PNCP", em: "2026-09-01T00:00:00Z" }, { fonte: "ANVISA", em: "2026-05-01T00:00:00Z" }],
  });
  assert.equal(r.estado, "REAVALIACAO_SUGERIDA");
  assert.match(r.motivo, /contrato/);
  assert.doesNotMatch(r.motivo, /registro/, "evidência anterior à publicação não conta");
  assert.equal(validadeDaAvaliacao({ publicadaEm: "2026-06-01T00:00:00Z", validityMonths: 12, agora: AGORA, evidenciasOficiais: [{ fonte: "OUTRA", em: "2026-09-01T00:00:00Z" }] }).estado, "VIGENTE");
});

test("versão sem validityMonths não tem prazo; meses somados no calendário", () => {
  assert.equal(validadeDaAvaliacao({ publicadaEm: "2020-01-01T00:00:00Z", agora: AGORA }), null);
  assert.equal(validadeDaAvaliacao({ publicadaEm: null, validityMonths: 12, agora: AGORA }), null);
  assert.equal(somarMeses("2026-01-31T10:00:00Z", 1), "2026-02-28T10:00:00.000Z");
  assert.equal(somarMeses("2027-02-28T00:00:00Z", 12), "2028-02-28T00:00:00.000Z");
});

test("ranking publicado marca a trilha vencida como a reavaliar e a nova evidência como sugestão", async () => {
  const { publishedCompanyRanking } = await import("../shared/ranking.mjs");
  const linha = (id, publicada, meses) => ({
    startup_id: id, evaluation_id: "e-" + id, method_version: 5, name: id, created_at: publicada, approved_at: publicada, published_at: publicada,
    result: { complete: true, final: 70, status: "Converter", notes: { maturity: 70, alignment: 70, readiness: 70 }, ...(meses ? { validityMonths: meses } : {}) },
  });
  const rows = publishedCompanyRanking(
    [linha("velha", "2025-11-12T12:00:00Z", 12), linha("nova", "2026-06-01T12:00:00Z", 12), linha("antiga", "2024-01-01T12:00:00Z")],
    { now: AGORA, officialEvidence: new Map([["nova", [{ fonte: "ANVISA", em: "2026-10-01T00:00:00Z" }]]]) },
  );
  const por = Object.fromEntries(rows.map((r) => [r.startupId, r]));
  assert.equal(por.velha.validity.estado, "A_REAVALIAR");
  assert.equal(por.velha.route, "Converter", "a trilha publicada continua a mesma");
  assert.equal(por.nova.validity.estado, "REAVALIACAO_SUGERIDA");
  assert.equal(por.antiga.validity, null, "versão sem validade");
});

test("método 2026.12.2 grava a validade de 12 meses no resultado", async () => {
  const { calculateAssessment, defaultMethod, validateMethod } = await import("../shared/disec-method.mjs");
  const { metodoVersao2026122 } = await import("../shared/disec-metodo-2026-12-2.mjs");
  const m = validateMethod(metodoVersao2026122(defaultMethod));
  assert.equal(m.validityMonths, 12);
  assert.throws(() => validateMethod({ ...m, validityMonths: 0 }), /validityMonths/);
  const payload = { scores: m.criteria.map((c) => ({ id: c.id, value: 3, filledBy: "analyst", justification: "", evidence: "" })), primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct", verticalReason: "x", interviewDate: "2026-12-08", participants: "Equipe" };
  assert.equal(calculateAssessment(payload, m).validityMonths, 12);
  assert.equal("validityMonths" in calculateAssessment(payload, defaultMethod), false);
});
