// Regra de entrada na Central de Análises (banco descartável, API real):
//  - toda empresa começa só no Dash Empresas; a Central (GET /api/startups?escopo=central, GET /api/analysis-flow)
//    só recebe as liberadas para a triagem (protocolo TRIAGEM);
//  - antes da liberação, o fluxo da Central e as transições da análise recusam com TRIAGE_NOT_RELEASED;
//  - sem CNPJ não há liberação (CNPJ_REQUIRED);
//  - duas liberações simultâneas geram um único protocolo; um pedido recusado não grava nada.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';

const ctx = await testRuntime(process.argv[2]);
try {
  const admin = await ctx.session('lsnADMIN');
  const cookie = admin.cookie;
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  ctx.tick();

  // 1. Cadastro manual (como "Adicionar startup"): aparece no Dash, não na Central.
  const manual = (await ctx.request('/startups', { cookie, method: 'POST', expected: 201, body: {
    name: 'Manual sintética da regra de triagem', sector: 'Tecnologia', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'gate@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Empresa sintética para a regra de entrada na Central.' },
  } })).json;
  const dash = (await ctx.request('/startups', { cookie, expected: 200 })).json.items;
  const linha = dash.find((x) => x.id === manual.id);
  assert.ok(linha, 'aparece no Dash Empresas');
  assert.deepEqual(linha.stageEntries, [], 'sem protocolo');
  const central = async () => (await ctx.request('/startups?escopo=central', { cookie, expected: 200 })).json.items.map((x) => x.id);
  assert.equal((await central()).includes(manual.id), false, 'não aparece na Central antes da triagem');
  await ctx.request('/startups?escopo=outro', { cookie, expected: 422 });
  console.log('PASS MANUAL_SO_NO_DASH');

  // 2. Antes da liberação, a Central não opera a empresa.
  const analysisId = linha.analysisId;
  assert.ok(analysisId);
  const fluxo = await ctx.request('/analysis-flow/' + analysisId, { cookie, method: 'POST', body: { action: 'dados', revision: null } });
  assert.equal(fluxo.response.status, 409); assert.equal(fluxo.json.code, 'TRIAGE_NOT_RELEASED');
  const trans = await ctx.request(`/analyses/${analysisId}/transition`, { cookie, method: 'POST', body: { state: 'EM_AUDITORIA', reason: 'Tentativa sintética antes da triagem.' } });
  assert.equal(trans.response.status, 409); assert.equal(trans.json.code, 'TRIAGE_NOT_RELEASED');
  const lista = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items;
  assert.equal(lista.some((f) => f.startupId === manual.id), false);
  console.log('PASS CENTRAL_RECUSA_ANTES_DA_TRIAGEM');

  // 3. Pedido inválido não grava nada (justificativa curta).
  const curto = await ctx.request(`/startups/${manual.id}/stage-entries`, { cookie, method: 'POST', body: { stage: 'TRIAGEM', reason: 'curta' } });
  assert.ok(curto.response.status >= 400 && curto.response.status < 500);
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM adtis.startup_stage_entry WHERE startup_id=$1", [manual.id])).rows[0].n, 0);
  assert.equal((await central()).includes(manual.id), false);
  console.log('PASS FALHA_NAO_DEIXA_ESTADO_INTERMEDIARIO');

  // 4. Duas liberações ao mesmo tempo (chaves diferentes): um protocolo só.
  const corpo = { stage: 'TRIAGEM', reason: 'Liberação sintética para a triagem da Central.', filters:{health:{status:'pass',reason:''},cnpj:{status:'pass',reason:''},decisionMaker:{status:'pass',reason:''},integrity:{status:'pass',reason:''}} };
  const [a, b] = await Promise.all([0, 1].map(() => ctx.request(`/startups/${manual.id}/stage-entries`, { cookie, method: 'POST', key: randomUUID(), body: corpo })));
  const st = [a.response.status, b.response.status].sort();
  assert.deepEqual(st, [201, 409], 'uma vence, a outra é recusada: ' + JSON.stringify([a.json, b.json]));
  const ganhou = a.response.status === 201 ? a.json : b.json;
  assert.match(ganhou.protocol, /^ADTIS-TRI-\d{4}-\d{6}$/);
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM adtis.startup_stage_entry WHERE startup_id=$1 AND stage='TRIAGEM'", [manual.id])).rows[0].n, 1);
  console.log('PASS LIBERACAO_CONCORRENTE_UM_PROTOCOLO', ganhou.protocol);

  // 5. Liberada: aparece na Central e o fluxo deixa de recusar pela triagem.
  assert.equal((await central()).includes(manual.id), true, 'aparece na Central depois da triagem');
  // Na mesma transação, a empresa entra no fluxo da Central na etapa Dados, com o responsável como analista.
  const registro = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.filter((f) => f.startupId === manual.id);
  assert.equal(registro.length, 1, 'um único registro no fluxo');
  assert.equal(registro[0].stage, 1);
  assert.deepEqual(registro[0].analysts, [linha.assignedTo ?? 'lsnADMIN']);
  console.log('PASS FLUXO_CRIADO_NA_LIBERACAO', JSON.stringify({ etapa: registro[0].stage, analistas: registro[0].analysts }));
  const depois = await ctx.request('/analysis-flow/' + analysisId, { cookie, method: 'POST', body: { action: 'dados', revision: 999 } });
  assert.notEqual(depois.json.code, 'TRIAGE_NOT_RELEASED');
  console.log('PASS CENTRAL_DEPOIS_DA_TRIAGEM');

  // 6. Sem CNPJ não há liberação (empresa sem documento, como as do formulário).
  const semDoc = (await ctx.root.query(
    `SELECT s.id FROM adtis.startup s JOIN adtis.analysis a ON a.startup_id=s.id
     LEFT JOIN adtis.startup_legal_identity li ON li.startup_id=s.id
     WHERE (li.document_type IS NULL) AND s.archived_at IS NULL LIMIT 1`)).rows[0];
  if (semDoc) {
    const r = await ctx.request(`/startups/${semDoc.id}/stage-entries`, { cookie, method: 'POST', body: corpo });
    assert.equal(r.response.status, 409); assert.equal(r.json.code, 'CNPJ_REQUIRED');
    console.log('PASS SEM_CNPJ_NAO_VAI_PARA_TRIAGEM');
  } else console.log('SKIP SEM_CNPJ_NAO_VAI_PARA_TRIAGEM (nenhuma empresa sem documento no banco descartável; coberto em tests/dash-geral.test.mjs)');
} finally {
  await ctx.close?.();
}
