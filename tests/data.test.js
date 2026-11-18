/**
 * GUIA DE LEITURA — tests/data.test.js
 * Função: Verificações de regressão: ranking inclui apenas publicadas, em ordem, e exclui reprovadas.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { csvCell, rankingCsv, rankingExport } from "../src/csv.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  initialStartups,
  published,
  filterStartups,
  criteria,
} from "../src/data.js";
// Aprovações sintéticas: o estado legado PUBLICADA sozinho não publica DISEC.
const approvedStartups = initialStartups.map((s) =>
  s.state === "PUBLICADA"
    ? {
        ...s,
        disecApproved: {
          evaluationId: `test-${s.id}`,
          result: { final: s.index },
        },
      }
    : s,
);
test("ranking inclui apenas aprovações DISEC, em ordem de nota aprovada", () => {
  const rows = published([
    ...approvedStartups.toReversed(),
    { id: "invalid", state: "REPROVADA_TRIAGEM", index: 100 },
  ]);
  assert.deepEqual(
    rows.map((s) => s.index),
    [86, 78, 67, 46, 32],
  );
});
test("filtros combinam busca, setor e faixa sem incluir não publicadas", () => {
  assert.deepEqual(
    filterStartups(
      published(approvedStartups),
      "bio",
      "Biotecnologia",
      "Estruturada",
    ).map((s) => s.name),
    ["BioLink"],
  );
  assert.equal(filterStartups(initialStartups, "inexistente").length, 0);
  assert.equal(
    filterStartups(initialStartups, "FORTALEZA")[0].name,
    "Nexo Medical",
  );
});
test("faixas são recebidas como fixtures sem cálculo pelo frontend", () => {
  assert.deepEqual(
    published(approvedStartups).map((s) => s.maturity),
    ["Madura", "Estruturada", "Estruturada", "Em desenvolvimento", "Inicial"],
  );
});
test("ranking não promove notas legadas, aprovações ausentes ou resultados inválidos", () => {
  assert.deepEqual(published(initialStartups), []);
  for (const final of [null, "80", NaN, Infinity, -1, 101]) {
    assert.deepEqual(
      published([
        { disecApproved: { evaluationId: "test", result: { final } } },
      ]),
      [],
    );
  }
  const zero = {
    id: "zero",
    state: "EM_AUDITORIA",
    disecApproved: { evaluationId: "approved-zero", result: { final: 0 } },
  };
  assert.deepEqual(published([zero]), [zero]);
});
test("filtro de trilha usa resultado DISEC aprovado sem depender de nota ou faixa legada", () => {
  const items = [
    {
      id: "a",
      name: "A",
      sector: "Medtech",
      city: "Fortaleza",
      index: null,
      disecApproved: {
        evaluationId: "ea",
        result: { final: 80, status: "Converter" },
      },
    },
    {
      id: "b",
      name: "B",
      sector: "Medtech",
      city: "Fortaleza",
      index: 99,
      maturity: "Madura",
      disecApproved: {
        evaluationId: "eb",
        result: { final: 40, status: "Nutrir" },
      },
    },
  ];
  assert.deepEqual(
    filterStartups(items, "", "Todos os setores", "Converter").map((s) => s.id),
    ["a"],
  );
  assert.deepEqual(
    filterStartups(items, "", "Todos os setores", "Nutrir").map((s) => s.id),
    ["b"],
  );
  assert.deepEqual(
    filterStartups(
      [{ ...items[1], disecApproved: null }],
      "",
      "Todos os setores",
      "Nutrir",
    ),
    [],
  );
});
test("catálogo ilustrativo apresenta 33 critérios em quatro dimensões", () => {
  assert.deepEqual(
    criteria.map((g) => g.length - 1),
    [8, 8, 9, 8],
  );
});

test("CSV escapa aspas e impede fórmulas de planilha em campos não confiáveis", () => {
  assert.equal(csvCell('Empresa "A"'), '"Empresa ""A"""');
  for (const value of ["=1+1", "+1", "-1", "@SUM(A1)", "  =1+1", "\tformula"])
    assert.ok(csvCell(value).startsWith("\"'"));
  assert.equal(csvCell(86), '"86"');
});
test("CSV preserva nota aprovada DISEC e identifica separadamente o resultado legado", () => {
  const csv = rankingCsv([
    {
      name: "=Empresa",
      sector: "Medtech",
      index: 99,
      maturity: "Madura",
      date: "2026-01-01",
      disecApproved: {
        evaluationId: "evaluation-test",
        methodVersion: 2,
        approvedAt: "2026-11-14T12:00:00Z",
        result: { final: 60, status: "Nutrir" },
      },
    },
  ]);
  assert.ok(
    csv.includes(
      '"Nota DISEC";"Trilha DISEC";"Aprovação DISEC";"Versão DISEC"',
    ),
  );
  assert.ok(
    csv.includes(
      '"\'=Empresa";"Medtech";"60";"Nutrir";"2026-11-14T12:00:00Z";"2";"99";"Madura";"2026-01-01"',
    ),
  );
  assert.ok(
    rankingCsv([{ name: "Legada", index: 80 }]).includes(
      '"Legada";"";"";"";"";"";"80"',
    ),
  );
});
test("CSV detalhado mantém posição, dimensões DISEC e legadas em colunas distintas", () => {
  const { rows } = rankingExport(
    [
      {
        id: "a",
        name: "A",
        sector: "Medtech",
        index: 99,
        maturity: "Madura",
        dimensions: [11, 22, 33, 44],
        flags: 1,
        date: "2026-01-01",
        disecApproved: {
          evaluationId: "ea",
          methodVersion: 2,
          approvedAt: "2026-11-14T12:00:00Z",
          result: {
            final: 60,
            status: "Nutrir",
            notes: { maturity: 70, alignment: 55, readiness: 80 },
          },
        },
      },
    ],
    { detailed: true, positions: { a: 2 } },
  );
  assert.deepEqual(rows, [
    [
      2,
      "A",
      "Medtech",
      60,
      "Nutrir",
      "2026-11-14T12:00:00Z",
      2,
      99,
      "Madura",
      "2026-01-01",
      70,
      55,
      80,
      11,
      22,
      33,
      44,
      1,
    ],
  ]);
});
