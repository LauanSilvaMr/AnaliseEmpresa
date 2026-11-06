/**
 * GUIA DE LEITURA — tests/evaluation-metrics.test.mjs
 * Função: Verificações de regressão: evaluation-metrics.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import assert from "node:assert/strict";
import { summarizeEvaluations } from "../server/evaluation-metrics.mjs";
const empty = summarizeEvaluations([]);
assert.equal(empty.average, null);
assert.equal(empty.count, 0);
assert.ok(empty.dimensions.every((d) => d.index === null));
const row = (id, index, maturity, count = 33) => ({
  id,
  startup_id: id,
  name: id,
  state: "EM_AUDITORIA",
  updated_at: "2026-11-04T00:00:00Z",
  score_count: count,
  open_flags: 1,
  result: {
    index,
    maturity,
    dimensions: [0, 20, 40, 60].map((index) => ({ index })),
  },
});
const result = summarizeEvaluations([
  row("a", 0, "Inicial"),
  row("b", 80, "Madura"),
  row("incomplete", 100, "Madura", 32),
]);
assert.equal(result.count, 2);
assert.equal(result.average, 40);
assert.equal(result.points[0].index, 0);
assert.equal(result.bands.find((b) => b.name === "Inicial").percent, 50);
assert.equal(result.dimensions[0].index, 0);
assert.equal(result.openFlags, 2);
assert.equal(summarizeEvaluations([row("a", 60, "Estruturada")]).average, 60);
console.log(
  "OK · gráficos derivados das avaliações: vazios, zero, notas, dimensões e critérios completos",
);
