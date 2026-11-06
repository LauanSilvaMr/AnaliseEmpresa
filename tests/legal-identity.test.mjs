/**
 * GUIA DE LEITURA — tests/legal-identity.test.mjs
 * Função: Verificações de regressão: valida e normaliza CPF, CNPJ numérico e CNPJ alfanumérico.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLegalDocument } from "../shared/legal-document.mjs";
import {
  validateLegalIdentity,
  legalIdentitySummary,
} from "../server/legal-identity.mjs";
test("valida e normaliza CPF, CNPJ numérico e CNPJ alfanumérico", () => {
  assert.equal(checkLegalDocument("CPF", "529.982.247-25"), "52998224725");
  assert.equal(checkLegalDocument("CPF", "111.444.777-35"), "11144477735");
  assert.equal(
    checkLegalDocument("CNPJ", "11.222.333/0001-81"),
    "11222333000181",
  );
  assert.equal(
    checkLegalDocument("CNPJ", "12.abc.345/01de-35"),
    "12ABC34501DE35",
  );
});
test("rejeita repetidos, dígitos incorretos, formatos misturados e entrada maliciosa", () => {
  for (const [t, v] of [
    ["CPF", "00000000000"],
    ["CPF", "11111111111"],
    ["CPF", "52998224724"],
    ["CPF", "11222333000181"],
    ["CNPJ", "00000000000000"],
    ["CNPJ", "12ABC34501DE36"],
    ["CNPJ", "11.222.333/0001-82"],
    ["CPF", "<52998224725>"],
    ["CPF", 52998224725],
    ["OUTRO", "52998224725"],
    ["CPF", ""],
  ])
    assert.equal(checkLegalDocument(t, v), null);
  assert.throws(
    () => validateLegalIdentity(undefined, undefined),
    (e) => e.code === "DOCUMENT_TYPE_REQUIRED",
  );
  assert.throws(
    () => validateLegalIdentity("CPF", "123"),
    (e) => e.code === "INVALID_DOCUMENT",
  );
});
test("resumo nunca devolve o CPF completo nem considera situação cadastral verificada", () => {
  const s = legalIdentitySummary({
    document_type: "CPF",
    document_value: "52998224725",
  });
  assert.equal(s.masked, "***.***.***-25");
  assert.equal(s.registryStatus, "NAO_CONSULTADO");
  assert.ok(!JSON.stringify(s).includes("52998224725"));
  assert.equal(legalIdentitySummary(null).formatStatus, "PENDENTE_CADASTRO");
});
