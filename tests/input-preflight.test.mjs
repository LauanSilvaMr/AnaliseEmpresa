/**
 * GUIA DE LEITURA — tests/input-preflight.test.mjs
 * Função: Verificações de regressão: máscaras formatam CPF, CNPJ, CNAE e telefone sem mudar o valor
 *   canônico.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto, createHash } from "node:crypto";
import {
  formatLegalDocument,
  formatCnae,
  formatPhone,
  normalizePhone,
} from "../shared/input-masks.mjs";
import {
  verifyLocalFile,
  validateFileMetadata,
  MAX_FILE_BYTES,
} from "../shared/file-preflight.mjs";
import { lookupCompany, cleanProfile } from "../server/startup-onboarding.mjs";
test("máscaras formatam CPF, CNPJ, CNAE e telefone sem mudar o valor canônico", () => {
  assert.equal(formatLegalDocument("CPF", "52998224725"), "529.982.247-25");
  assert.equal(
    formatLegalDocument("CNPJ", "11222333000181"),
    "11.222.333/0001-81",
  );
  assert.equal(
    formatLegalDocument("CNPJ", "12ABC34501DE35"),
    "12.ABC.345/01DE-35",
  );
  assert.equal(formatCnae("0111301"), "0111-3/01");
  assert.equal(formatPhone("+5585999991234"), "(85) 99999-1234");
  assert.equal(normalizePhone("(85) 99999-1234"), "+5585999991234");
  assert.equal(normalizePhone("123"), null);
  assert.throws(() => cleanProfile({ phone: "123" }));
});
test("CPF/CNPJ inválidos interrompem a operação antes de consultar qualquer serviço", async () => {
  let called = false;
  await assert.rejects(
    lookupCompany("11111111111111", "preflight", async () => {
      called = true;
    }),
  );
  assert.equal(called, false);
});
test("arquivo tem assinatura conferida e SHA-256 calculado; conteúdo não é enviado", async () => {
  const bytes = Buffer.from("%PDF-1.7\nDocumento de teste\n%%EOF");
  const file = {
    name: "teste.pdf",
    size: bytes.length,
    type: "application/pdf",
    arrayBuffer: async () => Uint8Array.from(bytes).buffer,
  };
  const result = await verifyLocalFile(file, webcrypto);
  assert.equal(result.sha256, createHash("sha256").update(bytes).digest("hex"));
  const metadata = validateFileMetadata([result])[0];
  assert.equal(metadata.verification, "CLIENT_METADATA_NOT_SERVER_VERIFIED");
  assert.equal("content" in metadata, false);
  await assert.rejects(
    verifyLocalFile({ ...file, name: "teste.exe" }, webcrypto),
  );
  await assert.rejects(
    verifyLocalFile({ ...file, type: "image/png" }, webcrypto),
  );
  await assert.rejects(
    verifyLocalFile(
      { ...file, arrayBuffer: async () => new Uint8Array(bytes.length).buffer },
      webcrypto,
    ),
  );
  let read = false;
  await assert.rejects(
    verifyLocalFile(
      {
        ...file,
        size: MAX_FILE_BYTES + 1,
        arrayBuffer: async () => {
          read = true;
        },
      },
      webcrypto,
    ),
  );
  assert.equal(read, false);
  assert.throws(() =>
    validateFileMetadata([{ ...result, sha256: "inválido" }]),
  );
  assert.throws(() =>
    validateFileMetadata([{ ...result, name: "arquivo.exe" }]),
  );
  assert.throws(() => validateFileMetadata([{ ...result, type: "image/png" }]));
});
