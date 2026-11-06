/**
 * GUIA DE LEITURA — tests/database-status.test.mjs
 * Função: Verificações de regressão: falhas do diagnóstico não expõem credenciais e impedem
 *   inicialização.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  databaseStatus,
  requireIsolatedDatabase,
} from "../server/database-status.mjs";
test("falhas do diagnóstico não expõem credenciais e impedem inicialização", async () => {
  const pool = {
    async connect() {
      throw Error(
        "postgres://secret-user:private-password@internal-host/customer-db",
      );
    },
  };
  const report = await databaseStatus(pool);
  assert.equal(report.status, "unavailable");
  assert.ok(!JSON.stringify(report).includes("private-password"));
  assert.ok(!JSON.stringify(report).includes("internal-host"));
  await assert.rejects(() => requireIsolatedDatabase(pool), /Banco recusado/);
});
