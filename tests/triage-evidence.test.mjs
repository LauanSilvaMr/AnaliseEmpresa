/**
 * GUIA DE LEITURA — tests/triage-evidence.test.mjs
 * Função: Verificações de regressão: referências validam campos, datas e endereços sem buscar URLs.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEvidence, evidenceStats } from "../shared/triage-evidence.mjs";
const example = {
  type: "VINCULO",
  title: "Vínculo legal",
  reference: "Pasta de documentos",
  status: "VALIDADO",
  validUntil: "",
  note: "",
};
test("referências validam campos, datas e endereços sem buscar URLs", () => {
  assert.equal(validateEvidence(example).title, "Vínculo legal");
  for (const reference of [
    "javascript:alert(1)",
    "https://usuario:senha@example.com/a",
  ])
    assert.throws(() => validateEvidence({ ...example, reference }));
  assert.throws(() =>
    validateEvidence({ ...example, validUntil: "2026-02-30" }),
  );
  assert.throws(() =>
    validateEvidence({ ...example, status: "APROVADO_AUTOMATICAMENTE" }),
  );
});
test("documentos vencidos e arquivados não satisfazem a lista de conferências", () => {
  const now = Date.parse("2026-11-05T12:00:00Z");
  const stats = evidenceStats(
    [
      { ...example, validUntil: "2026-11-04" },
      { ...example, archivedAt: "2026-11-01" },
    ],
    "CPF",
    now,
  );
  assert.equal(stats.expired, 1);
  assert.equal(stats.archived, 1);
  assert.deepEqual(stats.missing, ["VINCULO"]);
  assert.equal(
    evidenceStats([{ ...example, validUntil: "2026-11-05" }], "CPF", now)
      .missing.length,
    0,
  );
});
