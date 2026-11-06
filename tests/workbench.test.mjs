/**
 * GUIA DE LEITURA — tests/workbench.test.mjs
 * Função: Verificações de regressão: busca e filtros da análise preservam códigos e distinguem nota zero
 *   de evidência ausente.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  criterionRows,
  criterionProgress,
  triageRows,
} from "../shared/workbench.mjs";
const catalog = [
  {
    criterion: 1,
    dimension: 0,
    name: "Validação técnica",
    description: "Relatório",
  },
  { criterion: 2, dimension: 0, name: "Integração", description: "" },
  { criterion: 3, dimension: 1, name: "Infraestrutura", description: "" },
];
const scores = [
  { criterion: 1, value: 4, evidence: "" },
  { criterion: 2, value: 0, evidence: "Justificativa para nota zero." },
  { criterion: 3, value: 5, evidence: "Documento" },
];
test("busca e filtros da análise preservam códigos e distinguem nota zero de evidência ausente", () => {
  assert.deepEqual(
    criterionRows(catalog, scores, 0, "validacao").map((c) => c.criterion),
    [1],
  );
  assert.deepEqual(
    criterionRows(catalog, scores, 0, "", "missing-evidence").map(
      (c) => c.criterion,
    ),
    [1],
  );
  assert.deepEqual(
    criterionRows(catalog, scores, 0, "", "zero").map((c) => c.criterion),
    [2],
  );
  const p = criterionProgress(catalog, scores);
  assert.equal(p[0].count, 2);
  assert.equal(p[0].withEvidence, 1);
  assert.equal(p[0].missingEvidence, 1);
  assert.equal(scores[1].value, 0);
});
test("fila de triagem combina pesquisa sem acentos e filtros sem mudar a coleção original", () => {
  const items = [
    {
      id: "normal",
      name: "Ação",
      city: "São Paulo",
      sector: "Saúde",
      state: "EM_TRIAGEM",
      triageSummary: { priority: "MEDIA", status: "PENDENCIAS" },
    },
    {
      id: "outside",
      name: "Outra",
      city: "São Paulo",
      sector: "Saúde",
      state: "EM_AUDITORIA",
    },
    {
      id: "blocked",
      name: "Zeta",
      city: "São Paulo",
      sector: "Saúde",
      state: "EM_TRIAGEM",
      triageSummary: { priority: "ALTA", status: "IMPEDIMENTO_CADASTRAL" },
    },
    {
      id: "legacy",
      name: "Legado",
      city: "Fortaleza",
      sector: "Energia",
      state: "EM_TRIAGEM",
    },
  ];
  assert.deepEqual(
    triageRows(items, "sao paulo").map((s) => s.id),
    ["blocked", "normal"],
  );
  assert.deepEqual(
    triageRows(items, "acao", "PENDENCIAS", "MEDIA").map((s) => s.id),
    ["normal"],
  );
  assert.deepEqual(
    triageRows(items, "energia", "PENDENCIAS", "MEDIA").map((s) => s.id),
    ["legacy"],
  );
  assert.equal(items[0].id, "normal");
});
