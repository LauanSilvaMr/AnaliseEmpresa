// Painel de login só com "Entrar": cadastro apenas por link de publicação.
// Roda no runtime descartável (Postgres novo, sem rede); nenhum worker de entrega é iniciado,
// então nenhum e-mail sai: os códigos ficam apenas na fila do banco.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { sharedPublicationFixture } from './shared-publication-fixture.mjs';
import { artifactPath } from './artifacts.mjs';

const ctx = await testRuntime(process.argv[2]);
const evidence = {};
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const state = () => page.evaluate(() => ({
    tabs: !document.getElementById('tabs').hidden,
    login: !document.getElementById('login').hidden,
    signup: !document.getElementById('signup').hidden,
    signupOffers: [...document.querySelectorAll('a,button')]
      .filter((el) => el.offsetParent && /Criar conta|Solicitar cadastro|Ainda não tem conta/.test(el.textContent || ''))
      .map((el) => el.textContent.trim()),
    search: location.search,
  }));

  // 1. Login normal: só "Entrar".
  await page.goto(ctx.origin + '/pages/acesso.html');
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
  evidence.login = await state();
  assert.deepEqual(evidence.login, { tabs: false, login: true, signup: false, signupOffers: [], search: '' });
  await page.screenshot({ path: artifactPath('login-only.png') });

  // 2. ?mode=register sem link de publicação cai no login.
  await page.goto(ctx.origin + '/pages/acesso.html?mode=register');
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
  evidence.registerWithoutLink = await state();
  assert.deepEqual(evidence.registerWithoutLink, { tabs: false, login: true, signup: false, signupOffers: [], search: '?mode=login' });

  // 3. Com link de publicação válido, o formulário de cadastro abre e o pedido é aceito.
  const publication = await sharedPublicationFixture(ctx, { title: 'Chamada sintética', sections: [{ id: 'company', title: 'Identificação', questions: [{ id: 'summary', label: 'Solução', type: 'long', required: true }] }] });
  await page.goto(ctx.origin + '/pages/acesso.html?mode=register&publication=' + publication.slug);
  await page.locator('#signup').waitFor({ state: 'visible' });
  evidence.registerWithLink = await state();
  assert.equal(evidence.registerWithLink.signup, true);
  assert.equal(evidence.registerWithLink.login, false);
  const email = 'link.' + randomUUID().replaceAll('-', '') + '@adtis.org.br';
  await page.getByLabel('Nome completo', { exact: true }).fill('Solicitante sintético');
  await page.getByLabel('Telefone', { exact: true }).fill('85999990000');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Instituição ou organização', { exact: true }).fill('Instituição sintética');
  await page.getByLabel('Finalidade do cadastro', { exact: true }).fill('Participar da chamada institucional');
  await page.locator('#s-pass').fill('Synthetic-login-only-password-12345');
  await page.locator('#s-pass2').fill('Synthetic-login-only-password-12345');
  await page.locator('#s-terms').check();
  const started = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/captacao/register');
  await page.locator('#signup').getByRole('button', { name: 'Criar conta', exact: true }).click();
  evidence.publicationRegisterHttp = (await started).status();
  assert.equal(evidence.publicationRegisterHttp, 202);
  await page.locator('#adtis-otp-stage').waitFor({ state: 'visible' });
  const queued = (await ctx.root.query('SELECT count(*)::int n FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest WHERE t.login=$1', [email])).rows[0].n;
  evidence.publicationCodeQueuedOnly = queued;
  assert.equal(queued, 1, 'o código fica só na fila do banco descartável');
  assert.deepEqual(errors, []);

  // 4. A API de cadastro direto (sem publicação) continua aceitando pedidos: a remoção foi só na interface.
  const direct = 'direct.' + randomUUID().replaceAll('-', '') + '@adtis.org.br';
  const response = await ctx.request('/identity/registration/start', {
    method: 'POST',
    body: { email: direct, name: 'Solicitante direto', phone: '85999990000', organization: 'Instituição sintética', purpose: 'Cadastro direto pela API' },
  });
  evidence.directApiRegisterHttp = response.response.status;
  evidence.directApiRegisterQueued = response.json?.queued === true;
  console.log('LOGIN_ONLY_RESULT', JSON.stringify(evidence));
} finally {
  await browser?.close();
  await ctx.close();
}
