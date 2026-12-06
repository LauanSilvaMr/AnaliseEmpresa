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
  evidence.kpis = { empresas: await kpi('Empresas no sistema'), pendentes: await kpi('Aguardando liberação') };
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

  // 4. Fase de cadastro reflete o banco depois das decisões.
  await page.getByRole('tab', { name: /Fase de cadastro/ }).click();
  await page.locator('.dx-reg', { hasText: aprovar.login }).getByText('Liberado').waitFor();
  await page.locator('.dx-reg', { hasText: recusar.login }).getByText('Recusado').waitFor();
  // Com complemento aberto o pedido fica só para consulta (o servidor recusaria a decisão).
  await page.locator('.dx-reg', { hasText: complementar.login }).getByRole('button', { name: 'Ver pedido' }).waitFor();
  await page.screenshot({ path: artifactPath('v2-dash-geral-cadastro.png'), fullPage: true });

  // 5. A empresa sintética (sem identidade legal) aparece em card, com a falta de cadastro legal como pendência.
  await page.getByRole('tab', { name: /^Empresas/ }).click();
  await page.getByLabel('Buscar empresa').fill('Dash Geral');
  const cardSint = page.locator('.dx-card', { hasText: 'Empresa sintética do Dash Geral' });
  assert.match(await cardSint.locator('.dx-card-dl').textContent(), /Cadastro legal \(CNPJ ou CPF\) não informado/);
  await cardSint.getByRole('button', { name: 'Ver empresa Empresa sintética do Dash Geral' }).click();
  await page.locator('.dx-pagina').getByRole('heading', { name: 'Empresa sintética do Dash Geral', level: 2 }).waitFor();
  await page.getByRole('button', { name: '← Voltar ao Dash Geral' }).click();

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
  const perfil = shell.locator('.dx-pagina');
  await perfil.getByRole('heading', { name: 'Manual sintética com CNPJ', level: 2 }).waitFor();
  await perfil.getByText('Consulta à Receita').first().waitFor();
  await perfil.locator('.dx-ph-chips').getByText('11.222.333/0001-81').waitFor();
  await perfil.locator('.dx-ph-chips').getByText('(85) 98888-7777').waitFor();
  await perfil.locator('.dx-checks li').first().waitFor();
  evidence.manualProfile = { origem: (await perfil.locator('.dx-origem').textContent()).startsWith('Sistema interno'), n1: await perfil.locator('.dx-checks li').count(), status: (await perfil.locator('.dx-ph-side .tag').textContent()).trim() };
  assert.equal(evidence.manualProfile.origem, true);
  assert.ok(evidence.manualProfile.n1 > 5, 'N1 vem do checklist do servidor');
  assert.equal(evidence.manualProfile.status, 'Cadastrada · aguardando decisão');
  await page.screenshot({ path: artifactPath('v2-dash-geral-perfil.png'), fullPage: true });

  // 7. "Ir para a triagem" pela interface: protocolo real gravado no banco, com justificativa, autor e auditoria.
  const stage = (body, expected) => { ctx.tick(); return ctx.request(`/startups/${manual.id}/stage-entries`, { cookie: admin.cookie, method: 'POST', body, expected }); };
  assert.equal((await stage({ stage: 'TRIAGEM', reason: 'curta' }, 422)).json.code, 'INVALID_FIELD');
  assert.equal((await stage({ stage: 'ACOMPANHAMENTO', reason: 'Tentativa de pular a triagem sem protocolo.' }, 409)).json.code, 'TRIAGE_REQUIRED');
  await perfil.getByRole('button', { name: /^Ir para a triagem/ }).click();
  const modal = shell.getByRole('dialog', { name: 'Ir para a triagem' });
  await modal.getByLabel(/Justificativa/).fill('CNPJ válido, contatos completos e cadastro conferido pela equipe.');
  await modal.getByRole('checkbox').check();
  ctx.tick();
  await modal.getByRole('button', { name: /Gerar protocolo/ }).click();
  const emitido = shell.getByRole('dialog', { name: 'Protocolo emitido' });
  const numero = (await emitido.locator('.dx-comp-num strong').textContent()).trim();
  assert.match(numero, /^ADTIS-TRI-\d{4}-\d{6}$/);
  await page.screenshot({ path: artifactPath('v2-dash-geral-protocolo.png') });
  await emitido.getByRole('button', { name: 'Concluir' }).click();
  await perfil.locator('.dx-ph-side .tag', { hasText: 'Em triagem' }).waitFor();
  await perfil.locator('.dx-prot summary', { hasText: numero }).waitFor();
  const gravado = (await ctx.root.query('SELECT stage, protocol, reason, created_by, snapshot FROM adtis.startup_stage_entry WHERE startup_id=$1', [manual.id])).rows;
  assert.deepEqual(gravado.map((r) => [r.stage, r.protocol, r.reason, r.created_by]), [['TRIAGEM', numero, 'CNPJ válido, contatos completos e cadastro conferido pela equipe.', 'lsnADMIN']]);
  assert.equal(gravado[0].snapshot.documentType, 'CNPJ');
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM adtis.audit_event WHERE action='STARTUP_SENT_TO_TRIAGE' AND target=$1", [manual.id])).rows[0].n, 1);
  linha = await listar();
  assert.deepEqual(linha.stageEntries.map((x) => [x.stage, x.protocol, x.createdByName]), [['TRIAGEM', numero, nomeAdmin]]);
  // Uma vez por etapa; acompanhamento só com a triagem concluída (nota aprovada); protocolo é imutável.
  assert.equal((await stage({ stage: 'TRIAGEM', reason: 'Segunda tentativa de entrar na triagem.' }, 409)).json.code, 'STAGE_ALREADY_ENTERED');
  assert.equal((await stage({ stage: 'ACOMPANHAMENTO', reason: 'Ainda sem nota aprovada nesta empresa.' }, 409)).json.code, 'TRIAGE_NOT_COMPLETE');
  await assert.rejects(ctx.root.query("UPDATE adtis.startup_stage_entry SET reason='alterada por fora do fluxo' WHERE startup_id=$1", [manual.id]));
  evidence.protocolo = { numero, gravado: gravado.length, auditoria: true };

  assert.deepEqual(errors, []);
  evidence.errors = errors.length;
  console.log('DASH_GERAL_RESULT', JSON.stringify(evidence));
} finally {
  await browser?.close();
  await ctx.close();
}
