import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRow, importStartups } from '../scripts/import-startups.mjs';

const row = {
  name: 'Exemplo',
  city: 'Não informada',
  sector: 'Biotecnologia',
  profile: { summary: 'Solução para o cuidado na atenção básica.' },
};
test('importação mantém documento ausente e origem administrativa sem fabricar contato', () => {
  const result = normalizeRow(row);
  assert.equal(result.doc, null);
  assert.equal(result.profile.contactName, '');
  assert.equal(result.profile.intakeOrigin, 'Importação em Lote');
  assert.equal(result.profile.registry, null);
});
test('documento inválido impede iniciar o lote inteiro', async () => {
  let queries = 0;
  await assert.rejects(importStartups({ query: () => queries++ }, 'test', [row, { ...row, document: 'Sim' }], 'test'), /CNPJ/);
  assert.equal(queries, 0);
});
