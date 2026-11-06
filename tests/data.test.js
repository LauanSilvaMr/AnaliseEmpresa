/**
 * GUIA DE LEITURA — tests/data.test.js
 * Função: Verificações de regressão: ranking inclui apenas publicadas, em ordem, e exclui reprovadas.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { csvCell } from "../src/csv.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  initialStartups,
  published,
  filterStartups,
  criteria,
} from "../src/data.js";
test("ranking inclui apenas publicadas, em ordem, e exclui reprovadas", () => {
  const rows = published([
    ...initialStartups,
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
      published(initialStartups),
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
    published(initialStartups).map((s) => s.maturity),
    ["Madura", "Estruturada", "Estruturada", "Em desenvolvimento", "Inicial"],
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
