/**
 * GUIA DE LEITURA — tests/workspace.test.mjs
 * Função: Verificações de regressão: filtros combinam dimensão, pontuação, data e favoritos sem mutar
 *   índices.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { initialStartups } from "../src/data.js";
import {
  defaultFilters,
  validFilters,
  refineRanking,
  validFavorites,
  readPreference,
  pendingStartups,
} from "../src/workspace.js";
test("filtros combinam dimensão, pontuação, data e favoritos sem mutar índices", () => {
  const before = JSON.stringify(initialStartups);
  const rows = refineRanking(
    initialStartups,
    {
      ...defaultFilters,
      dimension: "0",
      minimum: 80,
      since: "2026-10-26",
      favoritesOnly: true,
    },
    ["s2", "s3", "s6"],
  );
  assert.deepEqual(
    rows.map((s) => s.id),
    ["s2"],
  );
  assert.equal(JSON.stringify(initialStartups), before);
});
test("filtro de risco usa indicadores publicados e jamais inclui análise em andamento", () => {
  assert.deepEqual(
    refineRanking(initialStartups, { ...defaultFilters, risk: "clear" }).map(
      (s) => s.id,
    ),
    ["s1"],
  );
  assert.equal(
    refineRanking(initialStartups, { ...defaultFilters, risk: "flagged" })
      .length,
    4,
  );
});
test("ordenação visual mantém valores recebidos e não altera fonte", () => {
  const rows = refineRanking(initialStartups, {
    ...defaultFilters,
    order: "name",
  });
  assert.equal(rows[0].name, "BioLink");
  assert.equal(rows.find((s) => s.id === "s1").index, 86);
  assert.equal(initialStartups[0].id, "s1");
});
test("preferências inválidas ou armazenamento bloqueado não derrubam a interface", () => {
  assert.deepEqual(
    readPreference("x", [], validFavorites, {
      getItem() {
        throw Error("blocked");
      },
    }),
    [],
  );
  assert.deepEqual(validFavorites(["s1", "s1", null, 12]), ["s1"]);
  assert.deepEqual(
    validFilters({ minimum: 999, dimension: "sql", risk: "bad" }),
    { ...defaultFilters, minimum: 100 },
  );
  assert.deepEqual(validFilters(null), defaultFilters);
});
test("pendências priorizam revisão e excluem publicadas e reprovadas", () => {
  assert.deepEqual(
    pendingStartups(initialStartups).map((s) => s.state),
    ["EM_REVISAO", "EM_AUDITORIA", "EM_TRIAGEM"],
  );
  assert.equal(pendingStartups([{ state: "REPROVADA_TRIAGEM" }]).length, 0);
});
test("ranking aprovado usa nota e data DISEC mesmo com análise legada em andamento", () => {
  const items = [
    {
      id: "a",
      name: "A",
      state: "EM_AUDITORIA",
      index: 99,
      flags: 0,
      date: "2026-01-01",
      disecApproved: {
        evaluationId: "ea",
        approvedAt: "2026-11-14T12:00:00Z",
        result: {
          final: 60,
          notes: { maturity: 70, alignment: 50, readiness: 60 },
        },
      },
    },
    {
      id: "b",
      name: "B",
      state: "EM_REVISAO",
      index: 10,
      flags: 0,
      date: "2026-01-01",
      disecApproved: {
        evaluationId: "eb",
        approvedAt: "2026-11-13T12:00:00Z",
        result: {
          final: 90,
          notes: { maturity: 90, alignment: 95, readiness: 80 },
        },
      },
    },
  ];
  assert.deepEqual(
    refineRanking(items, { minimum: 80, since: "2026-11-01" }).map((s) => s.id),
    ["b"],
  );
  assert.deepEqual(
    refineRanking(items, { dimension: "maturity", minimum: 80 }).map(
      (s) => s.id,
    ),
    ["b"],
  );
  assert.deepEqual(
    refineRanking(items, { dimension: "alignment", minimum: 90 }).map(
      (s) => s.id,
    ),
    ["b"],
  );
  assert.deepEqual(
    refineRanking(items, { dimension: "readiness", minimum: 70 }).map(
      (s) => s.id,
    ),
    ["b"],
  );
  assert.deepEqual(refineRanking(items, { dimension: "0", minimum: 80 }), []);
  assert.deepEqual(
    refineRanking(items, {}).map((s) => s.id),
    ["b", "a"],
  );
  assert.equal(items[0].index, 99);
});
