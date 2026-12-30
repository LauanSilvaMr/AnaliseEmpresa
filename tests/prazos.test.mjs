// Item 4.2: dias úteis com feriados nacionais fixos, status do prazo e ordem da "Minha fila".
import { test } from "node:test";
import assert from "node:assert/strict";
import { diaUtil, diasUteisEntre, ordenarFila, PRAZOS_ANTERIORES, PRAZOS_PADRAO, resumoFila, somarDiasUteis, statusPrazo as statusPadrao, validarPrazos } from "../shared/prazos.mjs";
// Estes casos foram escritos com os prazos anteriores à 2026.12.2 (Dados 5, N1 10, N2 15, publicação 5);
// os padrões do fluxo enxuto (5.6) estão em tests/prazos-fluxo-enxuto.test.mjs.
const statusPrazo = (item, hoje, prazos = PRAZOS_ANTERIORES) => statusPadrao(item, hoje, prazos);

test("dias úteis pulam fim de semana e feriados nacionais fixos", () => {
  assert.equal(diaUtil("2026-12-11"), true, "sexta");
  assert.equal(diaUtil("2026-12-12"), false, "sábado");
  assert.equal(diaUtil("2026-12-25"), false, "Natal");
  assert.equal(diaUtil("2026-11-20"), false, "Consciência Negra");
  assert.equal(diaUtil("2026-04-21"), false, "Tiradentes");
  // Quinta 24/12 + 1 dia útil: 25 (Natal, sexta), 26-27 fim de semana → segunda 28.
  assert.equal(somarDiasUteis("2026-12-24", 1), "2026-12-28");
  // Sexta 11/12 + 5 dias úteis → sexta 18/12.
  assert.equal(somarDiasUteis("2026-12-11", 5), "2026-12-18");
  // Virada do ano: 31/12 (quinta) + 2 → 01/01 feriado, 02-03 fim de semana → 04 e 05.
  assert.equal(somarDiasUteis("2026-12-31", 2), "2027-01-05");
  assert.equal(diasUteisEntre("2026-12-11", "2026-12-18"), 5);
  assert.equal(diasUteisEntre("2026-12-18", "2026-12-11"), -5);
  assert.equal(diasUteisEntre("2026-12-11", "2026-12-11"), 0);
  assert.equal(diasUteisEntre("2026-12-24", "2026-12-28"), 1);
});

test("status do prazo: no prazo, vence em breve, vence hoje e atrasada", () => {
  const n1 = { etapa: 2, entrada: "2026-12-01" }; // N1: 10 dias úteis → 15/12
  assert.equal(statusPrazo(n1, "2026-12-03").vence, "2026-12-15");
  assert.equal(statusPrazo(n1, "2026-12-03").status, "no-prazo");
  assert.equal(statusPrazo(n1, "2026-12-11").status, "vence-em-breve", "2 dias úteis antes");
  assert.equal(statusPrazo(n1, "2026-12-11").diasRestantes, 2);
  assert.equal(statusPrazo(n1, "2026-12-15").status, "vence-hoje");
  assert.equal(statusPrazo(n1, "2026-12-16").status, "atrasada");
  assert.equal(statusPrazo(n1, "2026-12-16").diasRestantes, -1);
  assert.equal(statusPrazo({ etapa: 1, entrada: "2026-12-01" }, "2026-12-01").prazoDias, 5);
  assert.equal(statusPrazo({ etapa: 4, entrada: "2026-12-01" }, "2026-12-01").grupo, "N2");
  assert.equal(statusPrazo({ etapa: 6, entrada: "2026-12-01" }, "2026-12-01").grupo, "PUBLICACAO");
  assert.equal(statusPrazo({ etapa: 8, entrada: "2026-12-01" }, "2026-12-01"), null, "publicado não tem prazo");
  const curto = validarPrazos({ versao: 2, dias: { ...PRAZOS_ANTERIORES.dias, N1: 3 } });
  assert.equal(statusPrazo(n1, "2026-12-07", curto).status, "atrasada", "prazo editado vale");
});

test("fila ordena por vencimento, trilha provável e prioridade", () => {
  const hoje = "2026-12-11";
  const fila = ordenarFila([
    { id: "sem-prazo", etapa: 8, entrada: "2026-12-01" },
    { id: "nutrir", etapa: 2, entrada: "2026-12-01", trilhaProvavel: "Nutrir", prioridade: "alta" },
    { id: "converter-baixa", etapa: 2, entrada: "2026-12-01", trilhaProvavel: "Converter", prioridade: "baixa" },
    { id: "converter-alta", etapa: 2, entrada: "2026-12-01", trilhaProvavel: "Converter", prioridade: "Alta" },
    { id: "atrasada", etapa: 1, entrada: "2026-11-25", prioridade: "baixa", evidenciasAConferir: 2 },
  ], hoje, PRAZOS_ANTERIORES);
  assert.deepEqual(fila.map((i) => i.id), ["atrasada", "converter-alta", "converter-baixa", "nutrir", "sem-prazo"]);
  const r = resumoFila(fila);
  assert.deepEqual(r.atrasadas.map((i) => i.id), ["atrasada"]);
  assert.deepEqual(r.venceEmBreve.map((i) => i.id), ["converter-alta", "converter-baixa", "nutrir"]);
  assert.deepEqual(r.evidenciasAConferir.map((i) => i.id), ["atrasada"]);
  assert.throws(() => validarPrazos({ versao: 1, dias: { DADOS: 5, N1: 0, N2: 15, PUBLICACAO: 5 } }));
  assert.throws(() => validarPrazos({ versao: 1, dias: { DADOS: 5 } }));
});

test("entrada na etapa vem do registro do fluxo e a contagem usa os prazos por etapa", async () => {
  const { entradaNaEtapa, contarPrazos } = await import("../shared/prazos.mjs");
  const log = { 1: "2026-12-01T12:00:00Z", 2: "2026-12-03T12:00:00Z", 3: "2026-12-04T12:00:00Z" };
  assert.equal(entradaNaEtapa(1, log, "2026-11-30T10:00:00Z"), "2026-11-30T10:00:00Z", "Dados: criação do fluxo");
  assert.equal(entradaNaEtapa(2, log, "2026-11-30T10:00:00Z"), log[1], "N1: conclusão de Dados");
  assert.equal(entradaNaEtapa(4, log, "2026-11-30T10:00:00Z"), log[2], "N2 conta desde a Agenda");
  assert.equal(entradaNaEtapa(5, {}, "2026-11-30T10:00:00Z"), "2026-11-30T10:00:00Z", "sem registro: criação");
  assert.equal(entradaNaEtapa(8, log, "2026-11-30T10:00:00Z"), null);
  const total = contarPrazos([
    { stage: 1, stage_log: {}, created_at: "2026-11-20T10:00:00Z" }, // Dados desde 20/11 → venceu 27/11
    { stage: 2, stage_log: log, created_at: "2026-11-30T10:00:00Z" }, // N1 desde 01/12 → vence 15/12
    { stage: 4, stage_log: log, created_at: "2026-11-30T10:00:00Z" }, // N2 desde 03/12 → vence 24/12
    { stage: 8, stage_log: log, created_at: "2026-11-30T10:00:00Z" },
  ], "2026-12-11", PRAZOS_ANTERIORES);
  assert.deepEqual(total, { atrasada: 1, "vence-hoje": 0, "vence-em-breve": 1, "no-prazo": 1 });
});
