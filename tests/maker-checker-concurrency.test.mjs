import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// Compila o serviço TypeScript real (sem duplicar a regra no teste).
const work = resolve(import.meta.dirname, '../work');
await mkdir(work, { recursive: true });
const dir = await mkdtemp(resolve(work, 'maker-checker-'));
test.after(() => rm(dir, { recursive: true, force: true }));
const outfile = resolve(dir, 'enterpriseOpsService.mjs');
await build({
  entryPoints: [resolve(import.meta.dirname, '../server/analytics/enterpriseOpsService.ts')],
  outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'silent',
});
const { MakerCheckerService } = await import(pathToFileURL(outfile).href);

const ID = '11111111-2222-4333-8444-555555555555';
const pendente = {
  request_id: ID, action_type: 'EXPORT', resource_ref: 'ranking', reason: 'motivo', payload: {},
  status: 'PENDING', requested_by: 'maker@adtis.test', decided_by: null, decision_note: '',
  created_at: '2026-12-01T10:00:00Z', decided_at: null,
};

// Pool falso: a leitura devolve o estado observado; o UPDATE devolve o que o banco de fato aplicaria.
function pool({ lido, atualizado }) {
  const chamadas = [];
  return {
    chamadas,
    async query(sql, params) {
      chamadas.push({ sql, params });
      if (/^\s*SELECT/i.test(sql)) return { rows: lido ? [lido] : [] };
      if (/^\s*UPDATE/i.test(sql)) return { rows: atualizado ? [atualizado] : [] };
      throw new Error('consulta inesperada: ' + sql);
    },
  };
}

test('decisão concorrente: UPDATE sem linha vira 409 ALREADY_DECIDED, não aprovação silenciosa', async () => {
  // Outro checker decidiu entre o SELECT (ainda PENDING) e o UPDATE.
  const p = pool({ lido: pendente, atualizado: null });
  const servico = new MakerCheckerService(p);
  await assert.rejects(
    servico.decide(ID, { status: 'APPROVED', decidedBy: 'checker@adtis.test', note: 'ok' }),
    (erro) => erro.status === 409 && erro.code === 'ALREADY_DECIDED',
  );
  const update = p.chamadas.find((c) => /^\s*UPDATE/i.test(c.sql));
  assert.match(update.sql, /AND status = 'PENDING'/, 'o UPDATE precisa testar o estado atual');
  assert.match(update.sql, /RETURNING/);
});

test('decisão sem concorrência aplica a decisão e devolve o registro atualizado', async () => {
  const decidido = { ...pendente, status: 'APPROVED', decided_by: 'checker@adtis.test', decision_note: 'ok', decided_at: '2026-12-01T11:00:00Z' };
  const servico = new MakerCheckerService(pool({ lido: pendente, atualizado: decidido }));
  const r = await servico.decide(ID, { status: 'APPROVED', decidedBy: 'checker@adtis.test', note: 'ok' });
  assert.equal(r.status, 'APPROVED');
  assert.equal(r.decided_by, 'checker@adtis.test');
});

test('já decidida antes da leitura continua 409 e não tenta atualizar', async () => {
  const p = pool({ lido: { ...pendente, status: 'REJECTED' }, atualizado: null });
  await assert.rejects(
    new MakerCheckerService(p).decide(ID, { status: 'APPROVED', decidedBy: 'checker@adtis.test' }),
    (erro) => erro.code === 'ALREADY_DECIDED',
  );
  assert.equal(p.chamadas.some((c) => /^\s*UPDATE/i.test(c.sql)), false);
});

test('o solicitante não aprova o próprio pedido (Maker-Checker preservado)', async () => {
  const p = pool({ lido: pendente, atualizado: null });
  await assert.rejects(
    new MakerCheckerService(p).decide(ID, { status: 'APPROVED', decidedBy: 'MAKER@adtis.test' }),
    (erro) => erro.status === 403 && erro.code === 'SELF_APPROVAL_FORBIDDEN',
  );
});
