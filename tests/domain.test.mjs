/**
 * GUIA DE LEITURA — tests/domain.test.mjs
 * Função: Verificações de regressão: referências sintéticas reproduzem índices 46, 67 e 32 no servidor.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { calculate, assertTransition } from "../server/domain.mjs";
function scores(total) {
  return Array.from({ length: 33 }, (_, i) => ({
    criterion: i + 1,
    value: Math.max(0, Math.min(5, total - i * 5)),
    evidence: "Evidência fictícia p. 1",
  }));
}
test("referências sintéticas reproduzem índices 46, 67 e 32 no servidor", () => {
  assert.deepEqual(
    [76, 110, 53].map((total) => calculate(scores(total)).index),
    [46, 67, 32],
  );
});
test("evidência ausente zera a nota e produz inconsistência rastreável", () => {
  const input = scores(165);
  input[0].evidence = " ";
  const result = calculate(input);
  assert.equal(result.total, 160);
  assert.equal(result.normalized[0].value, 0);
  assert.match(result.warnings[0], /C1/);
});
test("rejeita critérios duplicados, incompletos e notas não inteiras", () => {
  assert.throws(() => calculate(scores(10).slice(1)));
  const duplicate = scores(10);
  duplicate[0].criterion = 2;
  assert.throws(() => calculate(duplicate));
  const invalid = scores(10);
  invalid[0].value = 2.5;
  assert.throws(() => calculate(invalid));
});
test("arredondamento, dimensões e limites usam todos os critérios", () => {
  assert.equal(calculate(scores(0)).index, 0);
  const full = calculate(scores(165));
  assert.equal(full.index, 100);
  assert.equal(full.maturity, "Madura");
  assert.deepEqual(
    full.dimensions.map((d) => d.count),
    [8, 8, 9, 8],
  );
  assert.equal(full.total, 165);
});
test("nenhuma recomendação é inventada enquanto faltam regras aprovadas", () => {
  const r = calculate(scores(165), [{ severity: "CRITICO", resolved: false }]);
  assert.equal(r.recommendation, null);
  assert.equal(r.criticalOpen, true);
  assert.equal(r.rules.approved, false);
});
test("somente transições permitidas são aceitas", () => {
  assert.doesNotThrow(() => assertTransition("EM_REVISAO", "EM_AUDITORIA"));
  assert.throws(() => assertTransition("EM_TRIAGEM", "PUBLICADA"));
  assert.throws(() => assertTransition("CONCLUIDA", "EM_AUDITORIA"));
  assert.throws(() => assertTransition("REPROVADA_TRIAGEM", "EM_AUDITORIA"));
});
