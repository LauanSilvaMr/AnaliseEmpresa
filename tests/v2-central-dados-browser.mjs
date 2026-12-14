// Janela Dados da Central (banco descartável, Receita simulada, navegador real):
//  - cadastro manual liberado para a triagem abre direto em Dados;
//  - CNPJ e protocolo de triagem vêm preenchidos e marcados para conferência;
//  - "Reconfirmar na Receita" reconsulta pelo CNPJ (rota oficial triage-refresh) e atualiza só os dados públicos.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';

let consultas = 0;
const registryFetcher = async () => {
  consultas++;
  return {
    ok: true,
    text: async () => JSON.stringify({
      cnpj: '11222333000181', razao_social: 'Razão Reconfirmada na Receita Ltda', situacao_cadastral: 2,
      descricao_situacao_cadastral: 'ATIVA', cnae_fiscal: 6201501, municipio: 'Fortaleza', uf: 'CE',
      data_inicio_atividade: '2019-05-10', cep: '60115000', descricao_tipo_de_logradouro: 'Avenida',
      logradouro: 'Santos Dumont', numero: '1000', bairro: 'Aldeota',
    }),
  };
};

const ctx = await testRuntime(process.argv[2], {}, { realtime: true, registryFetcher });
let browser;
try {
  const admin = await ctx.session('lsnADMIN');
  const cookie = admin.cookie;
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const manual = (await ctx.request('/startups', { cookie, method: 'POST', expected: 201, body: {
    name: 'Manual sintética da janela Dados', sector: 'Tecnologia', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'dados@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Empresa sintética para a janela Dados da Central.' },
  } })).json;
  const protocolo = (await ctx.request(`/startups/${manual.id}/stage-entries`, { cookie, method: 'POST', expected: 201,
    body: { stage: 'TRIAGEM', reason: 'Liberação sintética para conferir a janela Dados.', filters:{health:{status:'pass',reason:''},cnpj:{status:'pass',reason:''},decisionMaker:{status:'pass',reason:''},integrity:{status:'pass',reason:''}} } })).json.protocol;

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const janela = central.getByRole('dialog').filter({ hasText: 'Conferência e preenchimento' }).first();
  await janela.waitFor({ timeout: 30000 });

  // CNPJ e protocolo de triagem preenchidos, para conferência.
  assert.equal(await janela.locator('input[placeholder="00.000.000/0001-00"]').inputValue(), '11.222.333/0001-81');
  const doc = janela.locator('[data-w="doc"]');
  assert.equal(await doc.locator('input:not([type=checkbox])').first().inputValue(), protocolo);
  assert.equal((await doc.locator('.bd').textContent()).trim(), 'Conferir');
  console.log('PASS DADOS_CNPJ_E_PROTOCOLO', protocolo);

  // Reconfirmação pela Receita: atualiza razão social e endereço; o CNPJ não muda.
  const antes = consultas;
  await janela.getByRole('button', { name: 'Reconfirmar na Receita' }).click();
  const msg = janela.locator('.rcfmsg');
  await msg.waitFor({ timeout: 20000 });
  const texto = (await msg.textContent()).trim();
  console.log('mensagem:', texto);
  assert.ok(consultas > antes, 'a Receita foi consultada');
  assert.match(texto, /Receita reconsultada/);
  assert.equal(await janela.locator('[data-w="razao"] input:not([type=checkbox])').first().inputValue(), 'Razão Reconfirmada na Receita Ltda');
  assert.match(await janela.locator('[data-w="endereco"] input:not([type=checkbox])').first().inputValue(), /Santos Dumont/);
  assert.equal(await janela.locator('input[placeholder="00.000.000/0001-00"]').inputValue(), '11.222.333/0001-81');
  const peso = await janela.locator('[data-w="razao"] input:not([type=checkbox])').first().evaluate((n) => getComputedStyle(n).fontWeight);
  assert.ok(Number(peso) >= 600, 'valores em destaque');
  await page.screenshot({ path: artifactPath('v2-central-dados-reconfirmar.png') });
  console.log('PASS DADOS_RECONFIRMAR_NA_RECEITA');
  // Base mais concreta: origem de cada valor, conferência compacta, motivo de cada campo inválido e
  // justificativa por motivo da lista. A data dos dados é o dia local (antes vinha do UTC e virava "futuro").
  assert.equal(await janela.locator('[data-invalido="data_dados"]').count(), 0, 'data dos dados no dia local');
  assert.match(await janela.locator('[data-origem="razao"]').textContent(), /Origem: Receita/);
  assert.equal(await janela.locator('label.cfk').count(), 0, 'sem os cartões grandes de "Conferido"');
  const just = janela.locator('[data-w="just"]');
  await just.getByLabel('Motivo da justificativa').selectOption('');
  await just.locator('textarea').fill('dfsfsdfsfsfsfss');
  await janela.locator('[data-invalido="just"]').waitFor();
  assert.match(await janela.locator('[data-pendencias-dados]').textContent(), /Corrija: Justificativa/);
  await just.getByLabel('Motivo da justificativa').selectOption('receita');
  await janela.locator('[data-invalido="just"]').waitFor({ state: 'detached' });
  await page.screenshot({ path: artifactPath('v2-dados-base-concreta.png') });
  console.log('PASS DADOS_ORIGEM_MOTIVOS_E_JUSTIFICATIVA');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await ctx.close?.();
}
