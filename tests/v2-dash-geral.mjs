// Dash Geral de Empresas contra o backend real no runtime descartável (Postgres novo, sem rede).
// Nenhum worker de entrega é iniciado: os códigos de e-mail ficam só na fila do banco descartável.
import assert from 'node:assert/strict';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';
import { revealVerificationCode } from '../server/delivery-secrets.mjs';

const ctx = await testRuntime(process.argv[2]);
const digest = (t) => createHash('sha256').update(t).digest('hex');
const post = (path, body, expected = 200, cookie = '') => { ctx.tick(); return ctx.request(path, { method: 'POST', body, expected, cookie }); };
const password = 'Synthetic-dash-geral-password-12345';
async function pedido(nome) {
  const email = 'dash.' + randomBytes(8).toString('hex') + '@adtis.org.br';
  const profile = { name: nome, phone: '85999990000', organization: 'Instituição ' + nome, purpose: 'Participar da chamada institucional' };
  const token = (await post('/identity/registration/start', { ...profile, email }, 202)).json.continuationToken;
  const row = (await ctx.root.query('SELECT * FROM identity.delivery_secret WHERE digest=$1', [digest(token)])).rows[0];
  const code = revealVerificationCode({ digest: row.digest, verificationCiphertext: row.verification_ciphertext }, process.env.ADTIS_DELIVERY_KEY);
  await post('/identity/verify-email', { token, email, code });
  const accepted = (await post('/identity/accept', { token, name: nome, password, passwordConfirmation: password, termsAccepted: true, privacyAcknowledged: true }, 201)).json;
  return (await ctx.root.query('SELECT * FROM identity.registration WHERE user_id=$1', [accepted.id])).rows[0];
}
const estado = async (id) => (await ctx.root.query('SELECT state FROM identity.registration WHERE id=$1', [id])).rows[0].state;
const evidence = {};
let browser;
try {
  const admin = await ctx.session('lsnADMIN');
  const [aprovar, complementar, recusar] = [await pedido('Ana Liberação'), await pedido('Bruno Complemento'), await pedido('Carla Recusa')];
  const empresa = randomUUID();
  await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) VALUES($1,$2,'Empresa sintética do Dash Geral','Tecnologia','Fortaleza')", [empresa, 'dash-geral-' + empresa]);
  const totalEmpresas = (await ctx.root.query('SELECT count(*)::int n FROM adtis.startup WHERE archived_at IS NULL AND deleted_at IS NULL')).rows[0].n;
  const pendentes = (await ctx.root.query("SELECT count(*)::int n FROM identity.registration WHERE state IN ('PENDING_REVIEW','COMPLEMENT_REQUIRED')")).rows[0].n;

  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'adtis_session', value: admin.cookie.split('=')[1], url: ctx.origin, httpOnly: true, sameSite: 'Strict' }]);
  await context.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await context.route('https://fonts.gstatic.com/**', (r) => r.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. O menu do shell mostra o Dash Geral e abre o módulo independente.
  await page.goto(ctx.origin + '/#dash-geral', { waitUntil: 'domcontentloaded' });
  const link = page.locator('#adtis-menu [data-adtis-view="empresas"]');
  await link.waitFor({ state: 'visible' });
  const frame = page.frameLocator('iframe[src*="module=empresas"]');
  await frame.getByRole('heading', { name: 'Dash Geral de Empresas' }).waitFor();
  evidence.shell = true;

  // 2. Números vindos do banco real.
  await page.goto(ctx.origin + '/web-analytics/index.html?module=empresas');
  await page.getByText('Dados reais ·').waitFor();
  await page.getByRole('tab', { name: 'Jornada' }).click();
  const kpi = async (r) => (await page.locator('.ck', { hasText: r }).first().locator('strong').textContent()).trim();
  // Pedidos aguardando liberação: o número fica no selo da aba Liberações.
  const selo = async () => (await page.getByRole('tab', { name: /Liberações/ }).locator('.badge').textContent()).trim();
  evidence.kpis = { empresas: await kpi('Empresas no sistema'), pendentes: await selo() };
  // Jornada em gráficos de linha (dados reais do banco descartável).
  assert.equal(await page.locator('.card', { hasText: 'Entradas em cada etapa ao longo do tempo' }).locator('svg polyline').count(), 5);
  assert.deepEqual(evidence.kpis, { empresas: String(totalEmpresas), pendentes: String(pendentes) });
  await page.screenshot({ path: artifactPath('v2-dash-geral-visao.png'), fullPage: true });

  // 3. Liberar, pedir complemento e recusar pela interface, com reautenticação real.
  const decidir = async (reg, rotulo, texto) => {
    await page.getByRole('tab', { name: /Liberações/ }).click();
    await page.locator('.dx-reg', { hasText: reg.login }).getByRole('button', { name: 'Analisar e liberar' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    if (rotulo !== 'Liberar cadastro') await dialog.getByRole('radio', { name: rotulo }).click();
    await dialog.locator('textarea').fill(texto);
    await dialog.getByLabel('Confirme sua senha').fill('Synthetic-only-password-12345');
    await dialog.getByRole('checkbox').check();
    ctx.tick();
    await dialog.getByRole('button', { name: `${rotulo} →` }).click();
    await dialog.waitFor({ state: 'detached' });
  };
  await decidir(aprovar, 'Liberar cadastro', 'Dados conferidos com a instituição sintética.');
  await decidir(complementar, 'Pedir complemento', 'Informe o CNPJ da organização e o seu cargo.');
  await decidir(recusar, 'Recusar cadastro', 'Organização fora da chamada sintética.');
  evidence.estados = { aprovar: await estado(aprovar.id), complementar: await estado(complementar.id), recusar: await estado(recusar.id) };
  assert.deepEqual(evidence.estados, { aprovar: 'APPROVED', complementar: 'COMPLEMENT_REQUIRED', recusar: 'REJECTED' });
  const reason = (await ctx.root.query('SELECT reason, reviewed_by FROM identity.registration WHERE id=$1', [aprovar.id])).rows[0];
  assert.equal(reason.reason, 'Dados conferidos com a instituição sintética.');
  assert.equal(reason.reviewed_by, 'lsnADMIN');

  // 4. Liberações reflete o banco depois das decisões (a aba "Fase de cadastro" foi removida).
  assert.equal(await page.getByRole('tab', { name: /Fase de cadastro/ }).count(), 0);
  await page.getByRole('button', { name: 'Atualizar' }).click();
  await page.locator('.dx-reg', { hasText: aprovar.login }).waitFor({ state: 'detached' });
  await page.locator('.dx-reg', { hasText: recusar.login }).waitFor({ state: 'detached' });
  // Com complemento aberto o pedido fica só para consulta (o servidor recusaria a decisão).
  await page.locator('.dx-reg', { hasText: complementar.login }).getByRole('button', { name: 'Ver pedido' }).waitFor();
  const colunas = page.locator('.card', { hasText: 'Pedidos de cadastro por dia' }).locator('.dx-bar');
  assert.equal(await colunas.count(), 30);
  assert.ok((await colunas.last().locator('span').evaluate((el) => el.getBoundingClientRect().height)) > 0, 'pedidos de hoje aparecem na última coluna');
  await page.screenshot({ path: artifactPath('v2-dash-geral-liberacoes.png'), fullPage: true });

  // 5. A empresa sintética (sem identidade legal) aparece em card, com a falta de cadastro legal como pendência.
  await page.getByRole('tab', { name: /^Empresas/ }).click();
  await page.getByLabel('Buscar empresa').fill('Dash Geral');
  const cardSint = page.locator('.ev4 .co', { hasText: 'Empresa sintética do Dash Geral' });
  assert.match(await cardSint.locator('.pd').textContent(), /Cadastro legal \(CNPJ ou CPF\) não informado/);
  await cardSint.getByRole('button', { name: 'Ver empresa Empresa sintética do Dash Geral' }).click();
  await page.locator('.ev4.det').getByRole('heading', { name: 'Empresa sintética do Dash Geral', level: 2 }).waitFor();
  await page.getByRole('button', { name: /Voltar para Empresas/ }).click();

  // 6. Cadastro manual pela API real (como o "Cadastrar startup"): chega "zerada" e a listagem traz documento e contatos.
  await ctx.request('/auth/reauthenticate', { cookie: admin.cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  ctx.tick();
  const manual = (await ctx.request('/startups', { cookie: admin.cookie, method: 'POST', expected: 201, body: {
    name: 'Manual sintética com CNPJ', sector: 'Tecnologia', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável manual', email: 'manual@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Plataforma sintética de teste para o Dash Geral de Empresas.' },
  } })).json;
  const nomeAdmin = (await ctx.root.query("SELECT name FROM adtis.app_user WHERE id='lsnADMIN'")).rows[0].name;
  const listar = async () => (await ctx.request('/startups', { cookie: admin.cookie, expected: 200 })).json.items.find((x) => x.id === manual.id);
  let linha = await listar();
  assert.deepEqual([linha.documentType, linha.document, linha.intakeOrigin, linha.contactName, linha.contactEmail, linha.contactPhone, linha.registeredByName, linha.stageEntries],
    ['CNPJ', '11.222.333/0001-81', null, 'Responsável manual', 'manual@example.invalid', '+5585988887777', nomeAdmin, []]);
  assert.equal('onboarding_private' in linha || 'summary' in linha, false, 'a listagem não expõe o restante do cadastro');
  await page.goto(ctx.origin + '/#dash-geral?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
  const shell = page.frameLocator('iframe[src*="module=empresas"]');
  const perfil = shell.locator('.ev4.det');
  await perfil.getByRole('heading', { name: 'Manual sintética com CNPJ', level: 2 }).waitFor();
  await perfil.getByText('Consulta à Receita').first().waitFor();
  await perfil.locator('.dh .cp').getByText('11.222.333/0001-81').waitFor();
  await perfil.locator('.dh .cp').getByText('(85) 98888-7777').waitFor();
  await perfil.locator('.gqs .gq li').first().waitFor();
  evidence.manualProfile = { origem: (await perfil.locator('.dh .strip').textContent()).startsWith('SISTEMA INTERNO'), n1: await perfil.locator('.gqs .gq li').count(), status: (await perfil.locator('.cur b').textContent()).trim() };
  assert.equal(evidence.manualProfile.origem, true);
  assert.ok(evidence.manualProfile.n1 > 5, 'N1 vem do checklist do servidor');
  assert.equal(evidence.manualProfile.status, 'Cadastrada · aguardando liberação');
  await page.screenshot({ path: artifactPath('v2-dash-geral-perfil.png'), fullPage: true });

  // 7. "Liberar para a triagem" pela interface: protocolo real gravado no banco, com justificativa, autor e auditoria.
  const stage = (body, expected) => { ctx.tick(); return ctx.request(`/startups/${manual.id}/stage-entries`, { cookie: admin.cookie, method: 'POST', body, expected }); };
  assert.equal((await stage({ stage: 'TRIAGEM', reason: 'curta' }, 422)).json.code, 'INVALID_FIELD');
  assert.equal((await stage({ stage: 'ACOMPANHAMENTO', reason: 'Tentativa de pular a triagem sem protocolo.' }, 409)).json.code, 'TRIAGE_REQUIRED');
  await perfil.getByRole('button', { name: /^Liberar para a triagem/ }).click();
  const modal = shell.getByRole('dialog', { name: 'Liberar para a triagem' });
  await modal.getByLabel(/Justificativa/).fill('CNPJ válido, contatos completos e cadastro conferido pela equipe.');
  // Filtros de entrada DISEC Meta 4 (saúde, CNPJ, decisor, integridade): os quatro precisam passar.
  for (const nome of ['Saúde', 'CNPJ', 'Decisor', 'Integridade']) await modal.getByRole('radiogroup', { name: 'Filtro ' + nome }).getByRole('radio', { name: 'Passa', exact: true }).click();
  await modal.getByRole('checkbox').check();
  ctx.tick();
  await modal.getByRole('button', { name: 'Confirmar liberação' }).click();
  // Liberada para a triagem: vai direto para a Central de Análises, já na empresa.
  await page.waitForURL(/#central-analise\?empresa=/, { timeout: 20000 });
  const numero = (await ctx.root.query("SELECT protocol FROM adtis.startup_stage_entry WHERE startup_id=$1 AND stage='TRIAGEM'", [manual.id])).rows[0]?.protocol;
  assert.match(numero, /^ADTIS-TRI-\d{4}-\d{6}$/);
  await page.screenshot({ path: artifactPath('v2-dash-geral-protocolo.png') });
  await page.goto(ctx.origin + '/#dash-geral?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
  await perfil.locator('.cur b', { hasText: 'Em triagem' }).waitFor();
  await perfil.locator('.dh .prot b', { hasText: numero }).waitFor();
  await perfil.locator('details.pr summary', { hasText: numero }).waitFor();
  const gravado = (await ctx.root.query('SELECT stage, protocol, reason, created_by, snapshot FROM adtis.startup_stage_entry WHERE startup_id=$1', [manual.id])).rows;
  assert.deepEqual(gravado.map((r) => [r.stage, r.protocol, r.reason, r.created_by]), [['TRIAGEM', numero, 'CNPJ válido, contatos completos e cadastro conferido pela equipe.', 'lsnADMIN']]);
  assert.equal(gravado[0].snapshot.documentType, 'CNPJ');
  assert.deepEqual(Object.values(gravado[0].snapshot.filters).map((f) => f.status), ['pass', 'pass', 'pass', 'pass']);
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM adtis.audit_event WHERE action='STARTUP_SENT_TO_TRIAGE' AND target=$1", [manual.id])).rows[0].n, 1);
  linha = await listar();
  assert.deepEqual(linha.stageEntries.map((x) => [x.stage, x.protocol, x.createdByName]), [['TRIAGEM', numero, nomeAdmin]]);
  // Uma vez por etapa; acompanhamento só depois da avaliação DISEC confirmada e publicada; protocolo é imutável.
  assert.equal((await stage({ stage: 'TRIAGEM', reason: 'Segunda tentativa de entrar na triagem.' }, 409)).json.code, 'STAGE_ALREADY_ENTERED');
  assert.equal((await stage({ stage: 'ACOMPANHAMENTO', reason: 'Ainda sem nota aprovada nesta empresa.' }, 409)).json.code, 'PUBLICATION_REQUIRED');
  await assert.rejects(ctx.root.query("UPDATE adtis.startup_stage_entry SET reason='alterada por fora do fluxo' WHERE startup_id=$1", [manual.id]));
  evidence.protocolo = { numero, gravado: gravado.length, auditoria: true };

  // 7b. Protocolo por fase gerado dentro do perfil da empresa e vinculado permanentemente a startup_id.
  await perfil.locator('details.pr summary', { hasText: /ADTIS-CAD-/ }).waitFor();
  await perfil.getByRole('button', { name: '+ Gerar protocolo de fase' }).click();
  await perfil.getByLabel('Fase vinculada').selectOption('DADOS');
  await perfil.getByLabel('Referência ou documento (opcional)').fill('ATA-DADOS-01');
  await perfil.getByLabel('Descrição do protocolo').fill('Conferência inicial de dados da empresa registrada no perfil.');
  await perfil.getByRole('button', { name: 'Emitir e vincular à empresa' }).click();
  await perfil.locator('details.pr summary', { hasText: /ADTIS-DAD-/ }).waitFor();
  const gravadoFase = (await ctx.root.query('SELECT phase, protocol, origin, summary, created_by FROM adtis.startup_phase_protocol WHERE startup_id=$1 ORDER BY created_at, id', [manual.id])).rows;
  assert.deepEqual(gravadoFase.map((r) => [r.phase, r.origin, r.created_by]), [
    ['CADASTRO', 'AUTOMATIC', 'lsnADMIN'],
    ['DADOS', 'MANUAL', 'lsnADMIN'],
  ]);
  assert.match(gravadoFase[0].protocol, /^ADTIS-CAD-\d{4}-\d{6}$/);
  assert.match(gravadoFase[1].protocol, /^ADTIS-DAD-\d{4}-\d{6}$/);
  await assert.rejects(ctx.root.query("UPDATE adtis.startup_phase_protocol SET summary='alterado por fora' WHERE startup_id=$1", [manual.id]));
  const unificados = (await ctx.request(`/startups/${manual.id}/protocols`, { cookie: admin.cookie, expected: 200 })).json.items;
  assert.deepEqual(unificados.map((x) => x.phase).sort(), ['CADASTRO', 'DADOS', 'TRIAGEM']);
  assert.equal((await ctx.request(`/startups/${manual.id}/protocols`, { cookie: admin.cookie, method: 'POST', body: { phase: 'TRIAGEM', summary: 'Tentativa de gerar triagem fora da liberação oficial.' }, expected: 422 })).json.code, 'INVALID_PHASE');
  linha = await listar();
  assert.equal(linha.phaseProtocols.length, 2);
  assert.deepEqual(linha.phaseProtocols.map((p) => p.protocol).sort(), [gravadoFase[0].protocol, gravadoFase[1].protocol].sort());
  await perfil.getByRole('button', { name: 'Linha do tempo', exact: true }).click();
  assert.ok((await perfil.locator('.psec-tl-item').count()) >= 3);
  await perfil.getByRole('button', { name: 'Lista', exact: true }).click();
  const buscaProt = (await ctx.request('/search?q=' + encodeURIComponent(gravadoFase[1].protocol) + '&kind=protocol', { cookie: admin.cookie, expected: 200 })).json.items;
  assert.equal(buscaProt.length, 1);
  assert.equal(buscaProt[0].startup_id, manual.id);

  // 8. Ranking Geral (módulo novo) aberto pela navegação do shell, com GET /api/v2/ranking real.
  const rankingApi = (await ctx.request('/v2/ranking', { cookie: admin.cookie, expected: 200 })).json;
  await page.goto(ctx.origin + '/#ranking-geral', { waitUntil: 'domcontentloaded' });
  const rk = page.frameLocator('iframe[src*="module=ranking"]');
  await rk.getByRole('heading', { name: 'Ranking Geral', level: 1 }).waitFor();
  await rk.getByText(/Atualizado às \d\d:\d\d/).waitFor();
  const noRanking = (await rk.locator('[data-situacao="No ranking"] b').textContent()).trim();
  const publicadasApi = rankingApi.items.filter((x) => x.resultStatus === 'PUBLISHED' && x.position != null).length;
  assert.equal(noRanking, String(publicadasApi), 'contagem "No ranking" igual ao que a API publicou');
  // Tabela paginada (5 por página) + cards "A caminho do ranking": uma entrada por empresa da API.
  assert.equal(await rk.locator('.tbl .tr').count() + await rk.locator('.path .pc').count(), Math.min(publicadasApi, 5) + rankingApi.items.length - publicadasApi, 'uma linha ou card por empresa da API');
  assert.equal(await page.locator('#ranking-geral').isHidden(), true, 'a página antiga fica oculta');
  evidence.ranking = { itens: rankingApi.items.length, publicadas: publicadasApi };
  await page.screenshot({ path: artifactPath('v2-ranking-geral.png'), fullPage: true });

  // 9. As 10 empresas fictícias do script de carga entram pela rota real do cadastro (POST /api/startups):
  //    5 com origem "Sistema interno" e 5 com origem "Sistema formulário", cada uma levada a uma etapa pelos
  //    endpoints reais (protocolo, triagem, DISEC, aprovação por OUTRA pessoa, publicação, acompanhamento).
  const { EMPRESAS_FICTICIAS, ETAPAS_FICTICIAS, avancarEmpresa } = await import('../scripts/seed-empresas-ficticias.mjs');
  const { roleActions } = await import('../shared/permissions.mjs');
  await ctx.request('/auth/reauthenticate', { cookie: admin.cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const grant = (await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  const aprovadorId = 'aprovador_' + randomUUID();
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Aprovadora sintética','USUARIO',true)", [aprovadorId]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ADMIN_DELEGADO',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')",
    [aprovadorId, [...roleActions.ANALISTA, 'evaluation.approve', 'evaluation.publish'], grant]);
  const aprovadorSessao = await ctx.session(aprovadorId);
  const via = (cookie) => async (path, body) => { ctx.tick(); const r = await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}) }); return { status: r.response.status, json: r.json }; };
  const api = via(admin.cookie), aprovador = via(aprovadorSessao.cookie);
  // Como no ambiente local: primeiro só o cadastro (versão anterior do script), depois a retomada sem
  // aprovadora (para em "Avaliada") e, por fim, a retomada com aprovadora, sem repetir passos.
  const ficticias = [];
  for (const e of EMPRESAS_FICTICIAS) ficticias.push((await api('/startups', e)).json.id);
  const lista = (await api('/startups')).json.items;
  const retomar = EMPRESAS_FICTICIAS.map((e) => { const l = lista.find((x) => String(x.document || '').replace(/\D/g, '') === e.document); return { id: l.id, analysisId: l.analysisId }; });
  assert.deepEqual(retomar.map((x) => x.id), ficticias, 'a retomada encontra cada empresa pelo CNPJ');
  const semAprovador = [];
  for (const [i, e] of EMPRESAS_FICTICIAS.entries()) semAprovador.push(await avancarEmpresa(api, null, retomar[i], e, ETAPAS_FICTICIAS[i]));
  const LIMITE = ['CONFIRMADA', 'PUBLICADA', 'ACOMPANHAMENTO'];
  assert.deepEqual(semAprovador, ETAPAS_FICTICIAS.map((x) => LIMITE.includes(x.etapa) ? 'AVALIADA' : x.etapa));
  const alcancadas = [];
  for (const [i, e] of EMPRESAS_FICTICIAS.entries()) alcancadas.push(await avancarEmpresa(api, aprovador, retomar[i], e, ETAPAS_FICTICIAS[i]));
  assert.deepEqual(alcancadas, ETAPAS_FICTICIAS.map((x) => x.etapa));
  assert.equal((await api('/startups', EMPRESAS_FICTICIAS[0])).json.code, 'DOCUMENT_ALREADY_REGISTERED');
  const todas = (await ctx.request('/startups', { cookie: admin.cookie, expected: 200 })).json.items;
  const linhasF = ficticias.map((id) => todas.find((x) => x.id === id));
  assert.deepEqual(linhasF.map((x) => x.intakeOrigin ?? null), EMPRESAS_FICTICIAS.map((e) => e.profile.intakeOrigin ?? null));
  assert.ok(linhasF.every((x) => x.documentType === 'CNPJ' && x.contactEmail.endsWith('.example') && x.contactPhone.startsWith('+55')));
  assert.deepEqual(linhasF.map((x) => x.stageEntries.map((p) => p.stage).join('+')),
    ETAPAS_FICTICIAS.map((x) => x.etapa === 'CADASTRADA' ? '' : x.etapa === 'ACOMPANHAMENTO' ? 'TRIAGEM+ACOMPANHAMENTO' : 'TRIAGEM'));
  const rankingF = (await ctx.request('/v2/ranking', { cookie: admin.cookie, expected: 200 })).json.items;
  const situacao = (id) => { const r = rankingF.find((x) => x.startupId === id); return r ? r.resultStatus + (r.position != null ? '#' : '') : '-'; };
  evidence.ficticias = { etapas: Object.fromEntries(EMPRESAS_FICTICIAS.map((e, i) => [e.name, alcancadas[i] + ' / ' + situacao(ficticias[i])])) };
  for (const i of [0, 1, 6]) assert.equal(situacao(ficticias[i]), 'PUBLISHED#', EMPRESAS_FICTICIAS[i].name);
  await page.goto(ctx.origin + '/#dash-geral', { waitUntil: 'domcontentloaded' });
  const dg = page.frameLocator('iframe[src*="module=empresas"]');
  await dg.getByRole('tab', { name: /^Empresas/ }).click();
  for (const [i, e] of EMPRESAS_FICTICIAS.entries()) {
    const card = dg.locator('.ev4 .co', { hasText: e.name });
    assert.equal((await card.locator('.strip b').textContent()).trim(), i < 5 ? 'SISTEMA INTERNO' : 'SISTEMA FORMULÁRIO', e.name);
  }
  await page.screenshot({ path: artifactPath('v2-dash-geral-ficticias-cards.png'), fullPage: true });
  await page.goto(ctx.origin + '/#ranking-geral', { waitUntil: 'domcontentloaded' });
  await rk.getByText(/Atualizado às \d\d:\d\d/).waitFor();
  await rk.locator('.pod', { hasText: 'Verdana Agrotech' }).waitFor();
  assert.equal((await rk.locator('[data-situacao="No ranking"] b').textContent()).trim(), '3');
  await rk.locator('.path .pc', { hasText: 'Lumen Energia Solar' }).waitFor();
  await page.screenshot({ path: artifactPath('v2-dash-geral-ficticias.png'), fullPage: true });

  // 10. Acompanhamento de Empresas (módulo novo) pela navegação do shell, com planos, tarefas e documentos reais.
  await page.goto(ctx.origin + '/#acompanhamento-empresarial', { waitUntil: 'domcontentloaded' });
  const ac = page.frameLocator('iframe[src*="module=acompanhamento"]');
  await ac.getByRole('heading', { name: 'Acompanhamento de Empresas', level: 1 }).waitFor();
  await ac.getByText(/Atualizado às \d\d:\d\d/).waitFor();
  assert.equal(await page.locator('#acompanhamento-empresarial').isHidden(), true, 'a página antiga fica oculta');
  const kpiAc = async (rotulo) => (await ac.locator('.kpi', { hasText: rotulo }).locator('b').textContent()).trim();
  assert.equal(await kpiAc('Em acompanhamento'), '1');
  assert.equal(await kpiAc('Tarefas abertas'), '3');
  assert.equal(await kpiAc('Documentos pendentes'), '1');
  assert.equal(await kpiAc('Reuniões em 30 dias'), '1');
  const cardAc = ac.locator('.emp', { hasText: 'Verdana Agrotech' });
  assert.match(await cardAc.locator('.sit').textContent(), /1 tarefa atrasada/);
  assert.match(await cardAc.locator('.emp-ml').textContent(), /Plano de desenvolvimento 2027.*23%/);
  // Pulsar e Recicla Já estão publicadas sem protocolo de acompanhamento: aparecem como prontas.
  assert.equal(await ac.locator('.prontas li').count(), 2);
  await cardAc.getByRole('button', { name: 'Abrir acompanhamento de Verdana Agrotech' }).click();
  await ac.getByRole('heading', { name: 'Verdana Agrotech', level: 2 }).waitFor();
  assert.equal(await ac.locator('.metas li').count(), 2);
  assert.equal(await ac.locator('.itens li.atr').count(), 1);
  await ac.locator('.tl li').first().waitFor();
  evidence.acompanhamento = { emAcompanhamento: 1, eventos: await ac.locator('.tl li').count() };
  await page.screenshot({ path: artifactPath('v2-acompanhamento-detalhe.png'), fullPage: true });

  // 11. Links contextuais e links diretos por empresa, contra o backend real.
  const verdana = todas.find((x) => x.name === 'Verdana Agrotech');
  // Coerência: indicadores da tela = contagens da API.
  assert.equal(todas.filter((x) => x.stageEntries.some((p) => p.stage === 'ACOMPANHAMENTO')).length, 1, 'KPI Em acompanhamento = protocolos na API');
  assert.equal(rankingF.filter((x) => x.position != null).length, 3, 'situação No ranking = posições na API');
  // Evolução vinda de /api/v2/reports?mode=history (uma publicação: primeira desta versão).
  await ac.locator('table.evo tbody tr').first().waitFor();
  assert.match(await ac.locator('table.evo tbody tr').first().textContent(), /primeira desta versão/);
  assert.equal(await ac.getByRole('link', { name: /Perfil da empresa/ }).getAttribute('href'), '/#dash-geral?empresa=' + verdana.id);
  assert.equal(await ac.getByRole('link', { name: /Análise na Central/ }).getAttribute('href'), '/#central-analise?empresa=' + verdana.id);
  // Link direto para o Acompanhamento abre o detalhe da empresa.
  await page.goto(ctx.origin + '/#acompanhamento-empresarial?empresa=' + verdana.id, { waitUntil: 'domcontentloaded' });
  await page.frameLocator('iframe[src*="module=acompanhamento"][src*="empresa="]').getByRole('heading', { name: 'Verdana Agrotech', level: 2 }).waitFor();
  // Link direto para o perfil: tem os atalhos para a Central e para o Acompanhamento.
  await page.goto(ctx.origin + '/#dash-geral?empresa=' + verdana.id, { waitUntil: 'domcontentloaded' });
  const pf = page.frameLocator('iframe[src*="module=empresas"][src*="empresa="]');
  await pf.getByRole('heading', { name: 'Verdana Agrotech', level: 2 }).waitFor();
  assert.equal(await pf.getByRole('link', { name: /^Central de Análise/ }).first().getAttribute('href'), '/#central-analise?empresa=' + verdana.id);
  assert.equal(await pf.getByRole('link', { name: /Acompanhamento/ }).first().getAttribute('href'), '/#acompanhamento-empresarial?empresa=' + verdana.id);
  // Link direto para a Central abre a análise da empresa no iframe da Central.
  await page.goto(ctx.origin + '/#central-analise?empresa=' + verdana.id, { waitUntil: 'domcontentloaded' });
  // Ao ler #empresa/<id>, a Central abre a janela da etapa atual da empresa (pelo botão da fila) ou, sem ação
  // disponível na linha, a visão geral da análise.
  await page.waitForFunction((id) => { try { return document.getElementById('adtis-analises-frame').contentWindow.location.hash === '#empresa/' + id; } catch { return false; } }, verdana.id);
  const janela = page.frameLocator('#adtis-analises-frame').getByRole('dialog').filter({ hasText: 'Verdana Agrotech' }).first();
  await janela.waitFor();
  evidence.janelaCentral = ((await janela.textContent()) || '').replace(/\s+/g, ' ').slice(0, 80);
  // Cadastro manual: o que veio do cadastro (CNPJ, razão social, contato…) aparece para conferência, não para preencher.
  if (evidence.janelaCentral.includes('CADASTRO MANUAL')) {
    const cnpjDados = await janela.locator('input[placeholder="00.000.000/0001-00"]').inputValue();
    assert.match(cnpjDados, /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/, 'CNPJ do cadastro preenchido na janela Dados');
    evidence.dadosManual = { cnpj: cnpjDados, conferir: await janela.getByText('Conferir', { exact: true }).count() };
    assert.ok(evidence.dadosManual.conferir >= 3, 'campos do cadastro marcados como Conferir');
    await page.screenshot({ path: artifactPath('v2-central-dados-manual.png'), fullPage: true });
  }
  evidence.links = { acompanhamento: true, perfil: true, central: true };
  await page.screenshot({ path: artifactPath('v2-central-link-direto.png'), fullPage: true });

  assert.deepEqual(errors, []);
  evidence.errors = errors.length;
  console.log('DASH_GERAL_RESULT', JSON.stringify(evidence));
} finally {
  await browser?.close();
  await ctx.close();
}
