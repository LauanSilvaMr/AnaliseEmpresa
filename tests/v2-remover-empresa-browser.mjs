// Remover e apagar empresas pela Central de Análises (banco descartável, navegador real, rotas oficiais):
//  - Arquivar tira a empresa da fila; "Arquivadas e Lixeira" restaura e ela volta;
//  - Mover para a Lixeira e, na Lixeira, Apagar definitivamente (frase + senha) remove o registro do banco;
//  - Apagar definitivamente direto da fila (passa pela Lixeira e apaga) remove o registro do banco.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';

const pass = (m) => console.log('PASS', m);
const SENHA = 'Synthetic-only-password-12345';
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const admin = await ctx.session('lsnADMIN');
  const cookie = admin.cookie;
  const passa = { status: 'pass', reason: '' };
  const criar = async (name, document) => {
    const s = (await ctx.request('/startups', { cookie, method: 'POST', expected: 201, body: {
      name, sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document,
      profile: { contactName: 'Responsável sintético', email: 'remover@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Empresa sintética para teste de remoção.' },
    } })).json;
    await ctx.request(`/startups/${s.id}/stage-entries`, { cookie, method: 'POST', expected: 201,
      body: { stage: 'TRIAGEM', reason: 'Liberação sintética para a triagem de mesa.', filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
    return { ...s, name };
  };
  const A = await criar('Sintética Arquivar', '11222333000181');
  const B = await criar('Sintética Lixeira', '11444777000161');
  const C = await criar('Sintética Apagar', '19131243000197');
  const existe = async (id) => (await ctx.root.query('SELECT 1 FROM startup WHERE id=$1', [id])).rowCount === 1;
  const lista = async (q) => (await ctx.request('/startups/' + q, { cookie, expected: 200 })).json.items.map((i) => i.id);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise', { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const botao = (nome) => central.locator(`[data-remover="${nome}"]`);
  await botao(A.name).waitFor({ timeout: 45000 });

  const remover = async (nome, opcao, definitiva = false) => {
    await botao(nome).click();
    const dlg = central.getByRole('dialog', { name: `Remover ${nome}` });
    await dlg.waitFor();
    await dlg.getByRole('radio', { name: new RegExp(opcao) }).check();
    const confirmar = dlg.locator('[data-confirmar-remocao]');
    assert.equal(await confirmar.isDisabled(), true, 'sem confirmação o botão fica desativado');
    await dlg.getByLabel('Motivo').fill('Remoção sintética de teste.');
    await dlg.getByLabel(/Digite o nome da empresa/).fill(nome);
    if (definitiva) {
      await dlg.getByLabel(/EXCLUIR DEFINITIVAMENTE/).fill('EXCLUIR DEFINITIVAMENTE');
      await dlg.getByLabel('Confirme sua senha').fill(SENHA);
    }
    await confirmar.click();
    await dlg.waitFor({ state: 'detached', timeout: 20000 });
    await botao(nome).waitFor({ state: 'detached', timeout: 30000 });
  };

  await remover(A.name, 'Arquivar');
  assert.ok((await lista('archived')).includes(A.id), 'A em Arquivadas');
  pass('ARQUIVAR_TIRA_DA_FILA');

  await remover(C.name, 'Apagar definitivamente', true);
  assert.equal(await existe(C.id), false, 'C apagada do banco');
  pass('APAGAR_DIRETO_DA_FILA');

  await remover(B.name, 'Mover para a Lixeira');
  assert.ok((await lista('trash')).includes(B.id), 'B na Lixeira');
  pass('LIXEIRA_TIRA_DA_FILA');

  await central.locator('[data-abrir-guardadas]').click();
  const g = central.getByRole('dialog', { name: 'Arquivadas e Lixeira' });
  await g.waitFor();
  // Lixeira: apagar B definitivamente.
  let item = g.locator(`[data-guardada="${B.name}"]`);
  await item.waitFor({ timeout: 15000 });
  await item.getByRole('button', { name: 'Apagar' }).click();
  await item.getByLabel('Motivo').fill('Exclusão sintética de teste.');
  await item.getByLabel(/Digite o nome da empresa/).fill(B.name);
  await item.getByLabel(/EXCLUIR DEFINITIVAMENTE/).fill('EXCLUIR DEFINITIVAMENTE');
  await item.getByLabel('Confirme sua senha').fill(SENHA);
  await item.getByRole('button', { name: 'Apagar definitivamente' }).click();
  await item.waitFor({ state: 'detached', timeout: 20000 });
  assert.equal(await existe(B.id), false, 'B apagada do banco');
  pass('APAGAR_DA_LIXEIRA');

  // Arquivadas: restaurar A, que volta para a fila.
  await g.getByRole('tab', { name: 'Arquivadas' }).click();
  item = g.locator(`[data-guardada="${A.name}"]`);
  await item.waitFor({ timeout: 15000 });
  await item.getByRole('button', { name: 'Restaurar' }).click();
  await item.getByLabel('Motivo').fill('Restauração sintética de teste.');
  await item.getByLabel(/Digite o nome da empresa/).fill(A.name);
  await item.getByRole('button', { name: 'Restaurar para a fila' }).click();
  await item.waitFor({ state: 'detached', timeout: 20000 });
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-guardadas.png') }).catch(() => undefined);
  await g.getByRole('button', { name: 'Fechar' }).click();
  await botao(A.name).waitFor({ timeout: 30000 });
  assert.ok(await existe(A.id));
  pass('RESTAURAR_VOLTA_PARA_A_FILA');

  if (process.env.ADTIS_SHOT) {
    await botao(A.name).click();
    await central.getByRole('dialog', { name: `Remover ${A.name}` }).waitFor();
    await page.screenshot({ path: process.env.ADTIS_SHOT }).catch(() => undefined);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await ctx.close?.();
}
