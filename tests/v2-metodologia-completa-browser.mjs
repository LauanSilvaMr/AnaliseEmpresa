// Metodologia completa (2026.12.4) na tela, em navegador real e PostgreSQL descartável (dados sintéticos):
// a Central abre a N1 de pesquisa (e não o questionário), a analista preenche A1 a A5 com fonte, link e data,
// os indícios do Alinhamento e os riscos; salva, assina o termo da etapa e conclui. Depois abre a N2 única.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';
import { ativarMeta4 } from '../scripts/ativar-metodologia-meta4.mjs';
import { ativarMetodoCompleto } from '../scripts/ativar-metodo-completo.mjs';
import { SITUACOES } from '../shared/analysis-flow.mjs';

const pass = (m) => console.log('PASS', m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const { cookie } = await ctx.session('lsnADMIN');
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const req = async (path, body, expected = 200) => (await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}), expected })).json;
  const api = async (path, body) => { const r = await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}) }); return { status: r.response.status, json: r.json }; };
  await ativarMeta4(api);
  await ativarMetodoCompleto(api);

  const empresa = await req('/startups', { name: 'Sintética Pesquisa Completa', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'pesquisa@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Kits sintéticos de diagnóstico para a atenção primária.' } }, 201);
  const ok = { status: 'pass', reason: '' };
  await req(`/startups/${empresa.id}/stage-entries`, { stage: 'TRIAGEM', reason: 'Liberação sintética.', filters: { health: ok, cnpj: ok, decisionMaker: ok, integrity: ok } }, 201);
  const aid = empresa.analysisId;
  let f = (await req('/analysis-flow')).items.find((i) => i.analysisId === aid);
  const acao = async (corpo) => { f = await req('/analysis-flow/' + aid, { revision: f.revision, ...corpo }); };
  if (!f.analysts.includes('lsnADMIN')) await acao({ action: 'analistas', analysts: ['lsnADMIN'] });
  const campos = { cnpj: '11.222.333/0001-81', nome: 'Sintética Pesquisa Completa', responsavel: 'Responsável sintético', data_dados: '01/12/2026', razao: 'Sintética Pesquisa Ltda', contato: 'pesquisa@example.invalid',
    doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0], just: 'Dados conferidos na Receita.', setor: 'Saúde', segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000',
    endereco: 'Rua Sintética, 100', porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' };
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: false });
  await req(`/analysis-flow/${aid}/terms`, { stage: 1, revision: f.revision, acknowledged: true }, 201);
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  assert.equal(f.stage, 2);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise?empresa=' + empresa.id, { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const n1 = central.getByRole('dialog', { name: /^N1 · / });
  try { await n1.waitFor({ timeout: 15000 }); } catch { await central.getByRole('button', { name: /Triagem de mesa|N1/ }).first().click({ timeout: 30000 }); }
  try { await n1.locator('[data-indice-n1]').waitFor({ timeout: 30000 }); } catch (e) {
    await page.screenshot({ path: artifactPath('completa-n1-falha.png') });
    console.log('DIALOGO', (await n1.textContent().catch(() => 'sem dialogo'))?.slice(0, 600), 'ERROS', JSON.stringify(errors));
    throw e;
  }

  // A pesquisa da versão completa: 5 critérios de Maturidade, 4 indícios, 5 riscos; nada de DISEC oficial.
  assert.equal(await n1.locator('[data-crit]').count(), 5, 'só A1 a A5 na N1');
  assert.equal(await n1.locator('[data-indicio]').count(), 4);
  assert.equal(await n1.locator('[data-risco]').count(), 5);
  assert.equal(await n1.locator('[data-pergunta-n1]').count(), 0, 'não abre o questionário antigo');
  assert.match(await n1.locator('[data-bloco="indicios"]').textContent(), /preliminar/i);
  assert.equal(await page.locator('aside').first().getAttribute('aria-disabled'), 'true', 'barra lateral indisponível na N1');
  pass('N1_COMPLETA_ABRE_SO_MATURIDADE_COM_INDICIOS_E_RISCOS');

  const marcar = async (art, nota, forca) => {
    await art.getByRole('radio', { name: new RegExp(`^${nota} ·`) }).click().catch(async () => art.getByRole('button', { name: new RegExp(`${nota} ·`) }).first().click());
    await art.getByRole('button', { name: /^\+ Fonte consultada/ }).click();
    const codigo = (await art.locator('[role="radiogroup"]').first().getAttribute('aria-label')).replace(/^Nota /, '');
    await art.getByLabel(new RegExp(`^Fonte ${codigo} 1$`)).fill('Fonte pública');
    await art.getByLabel(new RegExp(`^Link ${codigo} 1$`)).fill('https://exemplo.invalid/fonte');
    await art.getByLabel(new RegExp(`^Data da consulta ${codigo} 1$`)).fill('2026-12-12');
    await art.getByLabel(new RegExp(`^Força ${codigo}$`)).selectOption(forca);
    if (forca !== 'declarada') await art.getByLabel(new RegExp(`^Evidência ${codigo}$`)).fill('Registro conferido em fonte oficial.');
  };
  const crit = (id) => n1.locator(`[data-crit="${id}"]`);
  await marcar(crit('technology'), 4, 'fonte_oficial');
  await marcar(crit('traction'), 3, 'declarada');
  await marcar(crit('team'), 3, 'declarada');
  await marcar(crit('regulatory'), 4, 'fonte_oficial');
  await marcar(crit('capital'), 2, 'declarada');
  for (const id of ['vertical', 'anchor', 'sus', 'territory']) {
    const ind = n1.locator(`[data-indicio="${id}"]`);
    await ind.getByRole('button', { name: 'Sinais parciais' }).click();
    await ind.getByRole('button', { name: /^\+ Fonte consultada/ }).click();
    await ind.getByLabel(new RegExp(`^Fonte ${id} 1$`)).fill('Fonte pública');
    await ind.getByLabel(new RegExp(`^Link ${id} 1$`)).fill('https://exemplo.invalid/indicio');
    await ind.getByLabel(new RegExp(`^Data da consulta ${id} 1$`)).fill('2026-12-12');
    await ind.getByLabel(new RegExp(`^Força ${id}$`)).selectOption('declarada');
  }
  await n1.locator('[data-risco="cadastro"]').getByRole('button', { name: 'Nada encontrado' }).click();
  await n1.getByLabel('Vertical provável', { exact: true }).selectOption('V2');
  await page.waitForTimeout(500);
  assert.match(await n1.locator('[data-confianca]').textContent(), /Média/, '2 de 5 critérios com fonte oficial (45% do peso)');
  assert.match(await n1.locator('[data-trilha-prevista]').textContent(), /Nutrir|Desenvolver|Conectar|Converter/);
  await page.screenshot({ path: artifactPath('completa-n1-preenchida.png') });
  assert.equal(await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).isEnabled(), false, 'só conclui depois de salvar o rascunho');

  // Salva, assina o termo da etapa 2 e conclui.
  await n1.getByRole('button', { name: 'Salvar rascunho' }).click();
  await central.locator('#toast').waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.waitForTimeout(1500);
  await n1.getByText(/Assinar termo da etapa/).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  await n1.locator('[data-termos-etapa] input[type="checkbox"]').check();
  await n1.getByRole('button', { name: 'Assinar termo da etapa' }).click();
  await page.screenshot({ path: artifactPath('completa-n1-termo.png') });
  assert.equal(await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).isEnabled(), true, 'pesquisa salva e assinada');
  await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).click();
  for (let i = 0; i < 40 && f.stage !== 3; i += 1) {
    await page.waitForTimeout(500);
    f = (await req('/analysis-flow')).items.find((x) => x.analysisId === aid);
  }
  assert.equal(f.stage, 3, 'N1 concluída leva à Agenda');
  assert.ok(f.data.n1.pesquisa.confidence, 'retrato da pesquisa congelado com a confiança');
  assert.deepEqual(errors, []);
  pass('N1_COMPLETA_PELA_TELA_COM_TERMO_ASSINADO');
} finally {
  await browser?.close();
  await ctx.close?.();
}
