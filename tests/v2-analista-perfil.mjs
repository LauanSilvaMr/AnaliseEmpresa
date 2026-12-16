// Perfil Analista (banco descartável, API real):
//  - o Superadmin concede ANALISTA a uma conta somente leitura pela rota de Gestão de Pessoas; o servidor impõe
//    o conjunto fixo do perfil mesmo que o navegador mande permissões a mais;
//  - o Analista aparece na lista de analistas da Central;
//  - o Analista cadastra empresa, libera para a triagem (protocolo TRIAGEM) e avança a etapa Dados da Central;
//  - o Analista não acessa Gestão de Pessoas nem concede perfis.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
import { hashPassword } from '../server/password.mjs';
import { roleActions } from '../shared/permissions.mjs';

const ctx = await testRuntime(process.argv[2]);
const senha = 'Synthetic-only-password-12345';
try {
  const admin = await ctx.session('lsnADMIN');
  await ctx.request('/auth/reauthenticate', { cookie: admin.cookie, method: 'POST', body: { password: senha }, expected: 200 });
  ctx.tick();
  const raiz = (await ctx.root.query("SELECT id,actions FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL AND role='SUPERADMIN' AND revoked_at IS NULL")).rows[0];

  // Conta interna somente leitura, como os funcionários antes da mudança.
  const id = 'u_' + randomUUID(), login = 'analista.' + randomUUID().slice(0, 8) + '@adtis.org.br';
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Analista Sintético','USUARIO',true)", [id]);
  await ctx.root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)', [id, login]);
  await ctx.root.query('INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)', [id, await hashPassword(senha)]);
  const leitura = ['startup.read', 'document.read', 'workflow.read', 'evaluation.read', 'ranking.read', 'reports.read', 'methodology.read', 'criteria.read', 'captacao.read', 'questionnaire.read'];
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ADMIN_DELEGADO',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')", [id, leitura, raiz.id]);
  const antes = (await ctx.request('/analysis-flow', { cookie: admin.cookie, expected: 200 })).json.analysts.map((p) => p.id);
  assert.equal(antes.includes(id), false, 'somente leitura não aparece como analista');

  // 1. Concessão pela rota real; permissões a mais enviadas pelo navegador são ignoradas.
  const concedido = await ctx.request('/identity/grants', { cookie: admin.cookie, method: 'POST', expected: 201, body: {
    userId: id, role: 'ANALISTA', actions: ['superadmin.manage', 'role.grant', 'evaluation.publish'], context: 'INTERNAL',
    parentId: raiz.id, expiresAt: new Date(Date.now() + 365 * 864e5).toISOString(),
  } });
  const g = (await ctx.root.query('SELECT role,actions,context,scope_type FROM identity.assignment WHERE id=$1', [concedido.json.id])).rows[0];
  assert.equal(g.role, 'ANALISTA');
  assert.deepEqual([...g.actions].sort(), [...roleActions.ANALISTA].sort(), 'servidor impõe o conjunto do perfil');
  assert.equal(g.context, 'INTERNAL'); assert.equal(g.scope_type, 'GLOBAL');
  assert.equal((await ctx.root.query('SELECT role FROM adtis.app_user WHERE id=$1', [id])).rows[0].role, 'ANALISTA');
  console.log('PASS CONCESSAO_ANALISTA_COM_CONJUNTO_FIXO');

  // Perfis antigos continuam bloqueados.
  const antigo = await ctx.request('/identity/grants', { cookie: admin.cookie, method: 'POST', body: {
    userId: id, role: 'ADMIN_DELEGADO', actions: ['startup.read'], context: 'INTERNAL', parentId: raiz.id, expiresAt: new Date(Date.now() + 864e5).toISOString(),
  } });
  assert.equal(antigo.response.status, 422); assert.equal(antigo.json.code, 'INVALID_ROLE');
  console.log('PASS PERFIS_ANTIGOS_BLOQUEADOS');

  // 2. Aparece na lista de analistas da Central.
  const depois = (await ctx.request('/analysis-flow', { cookie: admin.cookie, expected: 200 })).json.analysts;
  assert.ok(depois.some((p) => p.id === id && p.role === 'ANALISTA'), 'Analista aparece no popover de analistas');
  console.log('PASS ANALISTA_NA_LISTA_DA_CENTRAL');

  // 3. O Analista opera: cadastra, libera para a triagem e avança a etapa Dados.
  const an = await ctx.session(id);
  await ctx.request('/auth/reauthenticate', { cookie: an.cookie, method: 'POST', body: { password: senha }, expected: 200 });
  ctx.tick();
  const sessao = (await ctx.request('/session', { cookie: an.cookie, expected: 200 })).json;
  const acoes = new Set((sessao.capabilities || []).map((c) => c.action));
  for (const a of ['startup.create', 'evaluation.triage', 'workflow.manage', 'evaluation.disec.edit']) assert.ok(acoes.has(a), 'tem ' + a);
  for (const a of ['superadmin.manage', 'role.grant', 'evaluation.publish', 'account.read']) assert.equal(acoes.has(a), false, 'não tem ' + a);

  const empresa = (await ctx.request('/startups', { cookie: an.cookie, method: 'POST', expected: 201, body: {
    name: 'Empresa sintética do Analista', sector: 'Tecnologia', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'analista@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Cadastro sintético feito pelo perfil Analista.' },
  } })).json;
  console.log('PASS ANALISTA_CADASTRA_EMPRESA');

  const triagem = (await ctx.request(`/startups/${empresa.id}/stage-entries`, { cookie: an.cookie, method: 'POST', expected: 201, body: {
    stage: 'TRIAGEM', reason: 'Liberação sintética feita pelo perfil Analista.',
    filters: { health: { status: 'pass', reason: '' }, cnpj: { status: 'pass', reason: '' }, decisionMaker: { status: 'pass', reason: '' }, integrity: { status: 'pass', reason: '' } },
  } })).json;
  assert.match(triagem.protocol, /^ADTIS-TRI-\d{4}-\d{6}$/);
  console.log('PASS ANALISTA_LIBERA_PARA_TRIAGEM', triagem.protocol);

  const fluxo = (await ctx.request('/analysis-flow', { cookie: an.cookie, expected: 200 })).json.items.find((f) => f.startupId === empresa.id);
  assert.ok(fluxo, 'empresa no fluxo da Central');
  // Escolher analistas é do Superadmin (exige role.grant); o Analista não redistribui o trabalho.
  const tentativa = await ctx.request('/analysis-flow/' + fluxo.analysisId, { cookie: an.cookie, method: 'POST', body: { action: 'analistas', revision: fluxo.revision, analysts: [id] } });
  assert.equal(tentativa.response.status, 403);
  const atrib = await ctx.request('/analysis-flow/' + fluxo.analysisId, { cookie: admin.cookie, method: 'POST', expected: 200, body: { action: 'analistas', revision: fluxo.revision, analysts: [id] } });
  assert.deepEqual(atrib.json.analysts, [id]);
  console.log('PASS SUPERADMIN_ATRIBUI_O_ANALISTA');
  // O Analista trabalha a etapa Dados (grava o rascunho da conferência).
  const dados = await ctx.request('/analysis-flow/' + fluxo.analysisId, { cookie: an.cookie, method: 'POST', expected: 200, body: { action: 'dados', revision: atrib.json.revision, campos: {}, recebidos: [], conferidos: [] } });
  assert.equal(dados.json.stage, 1);
  assert.equal((await ctx.root.query('SELECT updated_by FROM adtis.analysis_flow WHERE analysis_id=$1', [fluxo.analysisId])).rows[0].updated_by, id);
  console.log('PASS ANALISTA_OPERA_A_ETAPA_DADOS');
  // O Analista atribuído vira o responsável oficial da análise (pode criar a avaliação DISEC na N1).
  assert.equal((await ctx.root.query('SELECT assigned_to FROM adtis.analysis WHERE id=$1', [fluxo.analysisId])).rows[0].assigned_to, id);
  console.log('PASS ANALISTA_ATRIBUIDO_VIRA_RESPONSAVEL_DA_ANALISE');

  // Outro Analista, não atribuído a esta startup, não mexe nela; o Superadmin continua podendo operar.
  const outro = 'u_' + randomUUID();
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Outro Analista','ANALISTA',true)", [outro]);
  await ctx.root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)', [outro, 'outro.' + randomUUID().slice(0, 8) + '@adtis.org.br']);
  await ctx.root.query('INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)', [outro, await hashPassword(senha)]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')", [outro, roleActions.ANALISTA, raiz.id]);
  // Como em produção: o perfil de leitura continua junto do Analista.
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ADMIN_DELEGADO',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')", [outro, leitura, raiz.id]);
  const ou = await ctx.session(outro);
  await ctx.request('/auth/reauthenticate', { cookie: ou.cookie, method: 'POST', body: { password: senha }, expected: 200 });
  ctx.tick();
  const recusa = await ctx.request('/analysis-flow/' + fluxo.analysisId, { cookie: ou.cookie, method: 'POST', body: { action: 'dados', revision: dados.json.revision, campos: {}, recebidos: [], conferidos: [] } });
  // O banco já limita o perfil ANALISTA às análises de que ele é responsável (identity.can_startup); a rota da
  // Central recusa também pela lista de analistas do fluxo.
  assert.equal(recusa.response.status, 403);
  assert.ok(['FORBIDDEN', 'NOT_ASSIGNED_ANALYST'].includes(recusa.json.code), recusa.json.code);
  const lista = (await ctx.request('/analysis-flow', { cookie: ou.cookie, expected: 200 })).json.items;
  assert.ok(lista.some((f) => f.analysisId === fluxo.analysisId), 'com o perfil de leitura, ele continua vendo a startup');
  const sa = await ctx.request('/analysis-flow/' + fluxo.analysisId, { cookie: admin.cookie, method: 'POST', expected: 200, body: { action: 'dados', revision: dados.json.revision, campos: {}, recebidos: [], conferidos: [] } });
  assert.equal(sa.json.stage, 1);
  console.log('PASS SO_ATRIBUIDOS_E_SUPERADMIN_OPERAM');

  // Caso do dia a dia: o Superadmin cadastra e libera, depois escolhe "Superadmin + Analista" no popover.
  const daCasa = (await ctx.request('/startups', { cookie: admin.cookie, method: 'POST', expected: 201, body: {
    name: 'Empresa sintética do Superadmin', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11444777000161',
    profile: { contactName: 'Responsável sintético', email: 'sa@example.invalid', phone: '85988886666', stage: 'Validação', summary: 'Cadastro sintético feito pelo Superadmin.' },
  } })).json;
  await ctx.request(`/startups/${daCasa.id}/stage-entries`, { cookie: admin.cookie, method: 'POST', expected: 201, body: {
    stage: 'TRIAGEM', reason: 'Liberação sintética feita pelo Superadmin.',
    filters: { health: { status: 'pass', reason: '' }, cnpj: { status: 'pass', reason: '' }, decisionMaker: { status: 'pass', reason: '' }, integrity: { status: 'pass', reason: '' } },
  } });
  const f2 = (await ctx.request('/analysis-flow', { cookie: admin.cookie, expected: 200 })).json.items.find((f) => f.startupId === daCasa.id);
  assert.notEqual((await ctx.root.query('SELECT assigned_to FROM adtis.analysis WHERE id=$1', [f2.analysisId])).rows[0].assigned_to, id);
  const antesDaEscolha = await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: an.cookie, method: 'POST', body: { action: 'dados', revision: f2.revision, campos: {}, recebidos: [], conferidos: [] } });
  assert.equal(antesDaEscolha.response.status, 403, 'antes de ser escolhido, o Analista não mexe');
  // Como em produção: o Superadmin já salvou os dados antes de escolher os analistas (o fluxo já existe).
  const rascunho = await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: admin.cookie, method: 'POST', expected: 200, body: { action: 'dados', revision: f2.revision, campos: {}, recebidos: [], conferidos: [] } });
  // Como em produção: o login do Superadmin tem mais de 5 minutos. Escolher analistas dá acesso à startup, e o
  // banco pede a senha de novo (REAUTH_REQUIRED); a Central mostra o campo de senha e repete a escolha.
  await ctx.root.query("UPDATE identity.session_security ss SET recent_auth_at=now()-interval '10 minutes' FROM adtis.admin_session s WHERE s.token_hash=ss.token_hash AND s.user_id='lsnADMIN'");
  const semSenha = await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: admin.cookie, method: 'POST', body: { action: 'analistas', revision: rascunho.json.revision, analysts: ['lsnADMIN', id] } });
  assert.equal(semSenha.json.code, 'REAUTH_REQUIRED', 'login antigo: o banco pede a senha; ' + JSON.stringify(semSenha.json));
  await ctx.request('/auth/reauthenticate', { cookie: admin.cookie, method: 'POST', body: { password: senha }, expected: 200 });
  console.log('PASS ESCOLHER_ANALISTAS_PEDE_SENHA_RECENTE');
  const escolhaResp = await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: admin.cookie, method: 'POST', body: { action: 'analistas', revision: rascunho.json.revision, analysts: ['lsnADMIN', id] } });
  assert.equal(escolhaResp.response.status, 200, 'escolher analistas: ' + JSON.stringify(escolhaResp.json));
  const escolha = escolhaResp;
  assert.equal((await ctx.root.query('SELECT assigned_to FROM adtis.analysis WHERE id=$1', [f2.analysisId])).rows[0].assigned_to, id, 'o Analista escolhido vira o responsável');
  const depoisDaEscolha = await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: an.cookie, method: 'POST', expected: 200, body: { action: 'dados', revision: escolha.json.revision, campos: {}, recebidos: [], conferidos: [] } });
  await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: admin.cookie, method: 'POST', expected: 200, body: { action: 'dados', revision: depoisDaEscolha.json.revision, campos: {}, recebidos: [], conferidos: [] } });
  const outroAqui = await ctx.request('/analysis-flow/' + f2.analysisId, { cookie: ou.cookie, method: 'POST', body: { action: 'dados', revision: depoisDaEscolha.json.revision + 1, campos: {}, recebidos: [], conferidos: [] } });
  assert.equal(outroAqui.response.status, 403);
  console.log('PASS ESCOLHA_SUPERADMIN_MAIS_ANALISTA_LIBERA_SO_ELES');

  // 4. Sem administração de pessoas.
  const contas = await ctx.request('/identity/accounts?limit=5', { cookie: an.cookie });
  assert.equal(contas.response.status, 403, 'Analista não lista contas');
  const conceder = await ctx.request('/identity/grants', { cookie: an.cookie, method: 'POST', body: {
    userId: id, role: 'SUPERADMIN', actions: ['startup.read'], context: 'INTERNAL', parentId: raiz.id, expiresAt: new Date(Date.now() + 864e5).toISOString(),
  } });
  assert.equal(conceder.response.status, 403, 'Analista não concede perfis');
  console.log('PASS ANALISTA_SEM_GESTAO_DE_PESSOAS');
} finally {
  await ctx.close?.();
}
