import assert from 'node:assert/strict';
import test from 'node:test';
import { listarPreCadastros } from '../server/startup-intake.mjs';

const origem = JSON.stringify([
  { nome: 'Solução A', solucao: 'Pesquisa em saúde', fase: 4 },
  { nome: 'Solucao-A', solucao: 'Duplicado', fase: 1 },
  { nome: 'Outra', solucao: 'Gestão', obs: 'Conferir', fase: 2 },
  { nome: 'Erro', solucao: 'Fase inválida', fase: 9 },
]);

test('pré-cadastros são restritos ao superadmin e ignoram dados inválidos', async () => {
  const c = {
    query: async (sql) => {
      assert.match(sql, /superadmin.manage/);
      return { rows: [{ ok: false }] };
    },
  };
  assert.deepEqual(await listarPreCadastros(c, origem), []);
  assert.deepEqual(await listarPreCadastros(c, ''), []);
});
test('pré-cadastros não gravam fases e identificam possíveis duplicatas', async () => {
  const c = {
    query: async (sql) => {
      assert.match(sql, /^SELECT /);
      return { rows: sql.includes('identity.can') ? [{ ok: true }] : [{ name: 'SOLUÇÃO A' }] };
    },
  };
  assert.deepEqual(await listarPreCadastros(c, origem), [
    { nome: 'Outra', solucao: 'Gestão', obs: 'Conferir', fase: 2, encontrado: false },
    { nome: 'Solução A', solucao: 'Pesquisa em saúde', fase: 4, encontrado: true },
  ]);
  assert.deepEqual(await listarPreCadastros(c, 'erro'), []);
});
