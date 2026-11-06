/**
 * GUIA DE LEITURA — tests/triage.test.mjs
 * Função: Verificações de regressão: triagem calcula completude sem aprovar e detecta divergências e
 *   impedimentos.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateTriage, freshRegistry } from "../shared/triage.mjs";
const now = Date.parse("2026-11-04T12:00:00Z");
const profile = {
  legalName: "Empresa SA",
  contactName: "Contato",
  email: "a@example.com",
  summary: "Descrição detalhada da solução de saúde para avaliação.",
  stage: "Operação",
  state: "CE",
  foundationDate: "2020-01-01",
  evidence: [
    { type: "CONSTITUICAO", status: "VALIDADO" },
    { type: "VINCULO", status: "VALIDADO" },
  ],
};
const registry = {
  legalName: "Empresa S.A.",
  status: "ATIVA",
  queriedAt: new Date(now).toISOString(),
  cnae: "6201501",
  state: "CE",
  foundationDate: "2020-01-01",
};
test("triagem calcula completude sem aprovar e detecta divergências e impedimentos", () => {
  const t = evaluateTriage("CNPJ", profile, registry, now);
  assert.equal(t.completion, 100);
  assert.equal(t.status, "PRONTA_PARA_REVISAO");
  assert.equal(t.approved, false);
  assert.equal(t.manualTasks.length, 3);
  const different = evaluateTriage(
    "CNPJ",
    { ...profile, legalName: "Outra empresa", state: "SP" },
    registry,
    now,
  );
  assert.equal(different.pendingCount, 2);
  assert.equal(different.status, "PENDENCIAS");
  const blocked = evaluateTriage(
    "CNPJ",
    profile,
    { ...registry, status: "BAIXADA" },
    now,
  );
  assert.equal(blocked.priority, "ALTA");
  assert.equal(blocked.status, "IMPEDIMENTO_CADASTRAL");
  const unknown = evaluateTriage(
    "CNPJ",
    profile,
    { ...registry, status: "NAO_IDENTIFICADA" },
    now,
  );
  assert.equal(unknown.status, "PENDENCIAS");
});
test("consultas vencidas, futuras ou ausentes não passam por verificadas", () => {
  for (const r of [
    null,
    { ...registry, queriedAt: "2026-10-01T00:00:00Z" },
    { ...registry, queriedAt: "2026-12-01T00:00:00Z" },
  ]) {
    assert.equal(freshRegistry(r, now), false);
    assert.equal(
      evaluateTriage("CNPJ", profile, r, now).checks.find(
        (c) => c.code === "FRESHNESS",
      ).ok,
      false,
    );
  }
  assert.equal(evaluateTriage("CPF", profile, null, now).approved, false);
});
