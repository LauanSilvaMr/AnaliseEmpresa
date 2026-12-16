// 5.6 · Prazos do fluxo enxuto: novos padrões, +5 dias úteis com N2b e análises antigas sem mudança de prazo.
import test from "node:test";
import assert from "node:assert/strict";
import { ACRESCIMO_N2B, PRAZOS_ANTERIORES, PRAZOS_PADRAO, contarPrazos, prazosDoFluxo, statusPrazo } from "../shared/prazos.mjs";

test("novos padrões em dias úteis: Dados 3, N1 5, N2 10, publicação 3", () => {
  assert.deepEqual({ ...PRAZOS_PADRAO.dias }, { DADOS: 3, N1: 5, N2: 10, PUBLICACAO: 3 });
  assert.equal(statusPrazo({ etapa: 2, entrada: "2026-12-01" }, "2026-12-01").vence, "2026-12-08");
});

test("com N2b, o prazo da N2 ganha +5 dias úteis com o motivo registrado", () => {
  const sem = statusPrazo({ etapa: 4, entrada: "2026-12-01" }, "2026-12-02");
  const com = statusPrazo({ etapa: 4, entrada: "2026-12-01", n2b: true }, "2026-12-02");
  assert.equal(ACRESCIMO_N2B, 5);
  assert.equal(sem.prazoDias, 10);
  assert.equal(com.prazoDias, 15);
  assert.equal(com.vence, "2026-12-22");
  assert.equal(com.acrescimo, 5);
  assert.match(com.motivo, /N2b marcada: \+5 dias úteis/);
  assert.equal(statusPrazo({ etapa: 2, entrada: "2026-12-01", n2b: true }, "2026-12-02").prazoDias, 5, "só o grupo N2");
});

test("análises antigas não mudam de prazo: sem registro de entrada, usam a configuração anterior", () => {
  const vigente = { ...PRAZOS_PADRAO, anterior: { versao: 1, dias: { ...PRAZOS_ANTERIORES.dias } } };
  assert.deepEqual(prazosDoFluxo(undefined, vigente).dias, PRAZOS_ANTERIORES.dias, "entrou antes: prazo anterior");
  assert.deepEqual(prazosDoFluxo({ versao: 2, dias: { ...PRAZOS_PADRAO.dias } }, vigente).dias, PRAZOS_PADRAO.dias, "entrou depois: prazo gravado");
  const editado = { versao: 3, dias: { DADOS: 4, N1: 6, N2: 12, PUBLICACAO: 4 } };
  assert.deepEqual(prazosDoFluxo(undefined, { ...editado, anterior: null }).dias, editado.dias, "sem anterior: vigente");
  // A contagem do agendador usa o prazo de cada linha: a antiga (sem registro) segue no prazo de 10 dias.
  const log = { 1: "2026-12-01T12:00:00Z" };
  const total = contarPrazos([
    { stage: 2, stage_log: log, created_at: "2026-11-30T10:00:00Z" },
    { stage: 2, stage_log: log, created_at: "2026-11-30T10:00:00Z", prazos: { versao: 2, dias: { ...PRAZOS_PADRAO.dias } } },
  ], "2026-12-10", vigente);
  assert.deepEqual(total, { atrasada: 1, "vence-hoje": 0, "vence-em-breve": 0, "no-prazo": 1 });
});
