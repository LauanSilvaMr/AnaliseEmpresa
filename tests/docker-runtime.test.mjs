import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
const runtime = dockerfile.split(/^FROM\s+/m).at(-1);

test('imagem operacional instala o Python antes de executar como usuário sem privilégios', () => {
  const beforeUser = runtime.split(/^USER node\s*$/m)[0];
  assert.match(beforeUser, /apt-get install[^\n]*\bpython3\b/);
  assert.match(runtime, /^USER node\s*$/m);
});

test('build testa o executor real DISEC como usuário node e sem rede', () => {
  assert.match(runtime, /^USER node\s*\n(?:\s*\n|#[^\n]*\n)*RUN --network=none[^\n]*\\\n\s*node --test tests\/disec-portfolio-impact\.test\.mjs/m);
});
