/**
 * GUIA DE LEITURA — tests/criteria.test.mjs
 * Função: Verificações de regressão: catálogo variável valida adição, remoção, duplicação e dimensões.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultCriteria, validateCriteria } from "../shared/criteria.mjs";
import { calculate } from "../server/domain.mjs";
test("catálogo variável valida adição, remoção, duplicação e dimensões", () => {
  const custom = [
    ...defaultCriteria.filter((c) => c.criterion !== 1),
    {
      criterion: 34,
      dimension: 0,
      name: "Ensaios clínicos",
      description: "Estudos disponíveis.",
    },
    {
      criterion: 35,
      dimension: 0,
      name: "Monitoramento do produto",
      description: "",
    },
  ];
  assert.equal(validateCriteria(custom).length, 34);
  assert.throws(() =>
    validateCriteria(custom.filter((c) => c.dimension !== 0)),
  );
  assert.throws(() => validateCriteria([...custom, custom[0]]));
  assert.throws(() =>
    validateCriteria(custom.map((c) => ({ ...c, name: "Mesmo nome" }))),
  );
  const scores = custom.map((c) => ({
    criterion: c.criterion,
    value: 3,
    evidence: "Documento válido",
  }));
  const result = calculate(scores, [], custom, "catalog-2");
  assert.equal(result.index, 60);
  assert.equal(result.denominator, 34);
  assert.equal(result.rules.criteriaVersion, "catalog-2");
  assert.equal(result.dimensions[0].count, 9);
  assert.throws(() => calculate(scores, [], defaultCriteria));
  assert.equal(defaultCriteria.length, 33);
});
