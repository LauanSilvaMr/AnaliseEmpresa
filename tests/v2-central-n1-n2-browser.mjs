// N1 (triagem de mesa) e N2 (entrevista) da metodologia DISEC Meta 4 no navegador real (banco descartável):
//  - a Meta 4 é ativada pela rota oficial (scripts/ativar-metodologia-meta4.mjs);
//  - a N1 abre com as 24 perguntas de mesa (B1, B3, B5, A1–A5), nota preliminar e régua do B1;
//  - respostas, notas, "preenchido por" e evidência são gravadas; concluir leva à Agenda;
//  - a N2 traz as 20 perguntas da entrevista (B2, B4, C1–C3) e a aba "Confirmar a N1" com as respostas da mesa.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';
import { ativarMeta4 } from '../scripts/ativar-metodologia-meta4.mjs';
import { COLETA, SITUACOES } from '../shared/analysis-flow.mjs';

const pass = (m) => console.log('PASS', m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const admin = await ctx.session('lsnADMIN');
  const cookie = admin.cookie;
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const api = async (path, body) => {
    const r = await ctx.request(path, body === undefined ? { cookie } : { cookie, method: 'POST', body });
    return { status: r.response.status, json: r.json };
  };

  // Ativação oficial da Meta 4 (ou confirmação de que já é a ativa), com as 44 perguntas.
  const { versao } = await ativarMeta4(api);
  const metodo = (await api('/disec/methods')).json.items.find((m) => m.version === versao).config;
  assert.equal(metodo.model, 'meta4');
  const nPerg = (fase) => metodo.phases[fase].reduce((n, id) => n + metodo.criteria.find((c) => c.id === id).questions.length, 0);
  assert.equal(nPerg('desk'), 24);
  assert.equal(nPerg('interview'), 20);
  pass(`METODOLOGIA_META4_ATIVA v${versao}`);

  // Empresa sintética: cadastro manual, filtros de entrada e protocolo de triagem; Dados conferidos.
  const manual = (await ctx.request('/startups', { cookie, method: 'POST', expected: 201, body: {
    name: 'Sintética N1 N2 Meta 4', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'n1n2@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Kits sintéticos de diagnóstico para a atenção primária.' },
  } })).json;
  const passa = { status: 'pass', reason: '' };
  await ctx.request(`/startups/${manual.id}/stage-entries`, { cookie, method: 'POST', expected: 201,
    body: { stage: 'TRIAGEM', reason: 'Liberação sintética para a triagem de mesa Meta 4.', filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
  const aid = manual.analysisId;
  let f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  assert.ok(f, 'empresa liberada entra na Central');
  const acao = async (body, expected = 200) => {
    const j = (await ctx.request('/analysis-flow/' + aid, { cookie, method: 'POST', body: { revision: f.revision, ...body }, expected })).json;
    if (expected === 200) f = j;
    return j;
  };
  if (!f.analysts.includes('lsnADMIN')) await acao({ action: 'analistas', analysts: ['lsnADMIN'] });
  const campos = { cnpj: '11.222.333/0001-81', nome: 'Sintética N1 N2 Meta 4', responsavel: 'Responsável sintético', data_dados: '01/12/2026',
    razao: 'Sintética N1 N2 Ltda', contato: 'n1n2@example.invalid', doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0],
    just: 'Cadastro sintético conferido.', setor: 'Saúde', segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000', endereco: 'Rua Sintética, 100',
    porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' };
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  assert.equal(f.stage, 2);
  pass('FILTROS_E_DADOS');

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const abrir = async (nome, botao) => {
    const d = central.getByRole('dialog', { name: nome });
    try { await d.waitFor({ timeout: 15000 }); } catch { await central.getByRole('button', { name: botao }).first().click({ timeout: 30000 }); }
    return d;
  };
  const n1 = await abrir(/^N1 · /, /Triagem de mesa/);
  await n1.waitFor({ timeout: 30000 });

  // 24 perguntas de mesa, nota preliminar e "Concluir" bloqueado até B1, B3, B5 e o enquadramento.
  // A N1 abre na F1 (informativo); as 24 perguntas ficam 21 na F2 (A1 a A5, B3, B5) e 3 na F3 (B1).
  const fase = (n) => n1.getByRole('tab', { name: new RegExp(`^F${n}`) });
  await fase(1).waitFor({ timeout: 20000 });
  assert.equal(await n1.locator('.dsc-perg textarea').count(), 0);
  await fase(2).click();
  await n1.locator('.dsc-perg textarea').first().waitFor({ timeout: 20000 });
  const naF2 = await n1.locator('.dsc-perg textarea').count();
  const concluir = n1.getByRole('button', { name: 'Concluir N1 → Agenda' });
  assert.equal(await concluir.count(), 0, 'Concluir só aparece no resultado');
  await fase(4).click();
  assert.match(await n1.locator('.r1').textContent(), /PRELIMINAR[\s\S]*Falta para concluir/);
  assert.equal(await concluir.isDisabled(), true);
  await fase(3).click();
  await n1.getByLabel('Vertical principal').waitFor();
  assert.equal(naF2 + (await n1.locator('.dsc-perg textarea').count()), 24, 'N1 com 24 perguntas');
  pass('N1_24_PERGUNTAS');

  await n1.getByLabel('Vertical principal').selectOption('V2');
  await n1.getByLabel('Tipo de encaixe').selectOption('direct');
  await n1.locator('textarea[placeholder^="Por que a solução"]').fill('Kits de diagnóstico in vitro para a atenção primária.');
  const cartao = (code) => n1.locator('.dsc-c').filter({ has: central.locator(`.n2qn:text-is("${code}")`) }).first();
  await n1.getByLabel(/^B1\.1 /).fill('Kits de diagnóstico rápido vendidos a laboratórios e UBS.');
  await cartao('B1').getByRole('button', { name: 'Usar a nota sugerida' }).click();
  await n1.getByLabel(/Evidência · Aderência às verticais/).fill('Site e catálogo do produto');
  assert.match(await cartao('B1').locator('.dsc-perg-h').textContent(), /1\/3 respondidas/);
  await fase(2).click();
  await n1.getByLabel(/^B3\.1 /).fill('Reduz o tempo de diagnóstico na atenção primária.');
  await n1.getByLabel(/^A1\.1 /).fill('Produto em operação, com registro em andamento.');
  await cartao('B3').getByRole('button', { name: /^4/ }).click();
  await n1.getByLabel(/Evidência · Impacto no SUS/).fill('Estudo de caso publicado');
  await cartao('B5').getByRole('button', { name: /^3/ }).click();
  await cartao('B5').getByRole('button', { name: 'Startup' }).click();
  await cartao('A1').getByRole('button', { name: /^3/ }).click();
  await fase(4).click();
  await n1.locator('.r1-ok').waitFor();
  assert.match(await n1.locator('.r1-t').textContent(), /Desenvolver/, 'trilha preliminar no resultado');
  assert.match(await n1.locator('.r1-mx-q.on').textContent(), /Desenvolver/, 'quadrante da trilha marcado no mapa');
  assert.equal(await n1.locator('.r1-mx-p').count(), 1, 'ponto da startup no mapa');
  await n1.locator('.r1-mx').scrollIntoViewIfNeeded();
  await page.screenshot({ path: artifactPath('v2-central-n1-resultado.png'), fullPage: false });
  assert.equal(await concluir.isDisabled(), false, 'B1, B3, B5 e enquadramento completos');
  await page.screenshot({ path: artifactPath('v2-central-n1-perguntas.png'), fullPage: false });
  await concluir.click();
  await n1.waitFor({ state: 'detached', timeout: 30000 });

  f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  assert.equal(f.stage, 3, 'N1 concluída leva à Agenda');
  // A1 = 3 → Maturidade 50; B1 5 (30), B3 4 (20), B5 3 (12,5) → Alinhamento (30 + 15 + 6,25) / 62,5 = 82.
  assert.equal(f.data.n1.preliminar.maturidade, 50);
  assert.equal(f.data.n1.preliminar.alinhamento, 82);
  assert.equal(f.data.n1.preliminar.trilha, 'Desenvolver');
  const gravada = (await ctx.root.query('SELECT payload, result, completed_at FROM adtis.disec_evaluation WHERE id=$1', [f.data.n1.avaliacao])).rows[0];
  assert.equal(gravada.completed_at, null, 'a avaliação segue em aberto');
  assert.equal(gravada.result.final, null, 'preliminar nunca aparece como final');
  const nota = (id) => gravada.payload.scores.find((x) => x.id === id);
  assert.deepEqual([nota('vertical').value, nota('vertical').filledBy], [5, 'analyst']);
  assert.deepEqual([nota('territory').value, nota('territory').filledBy], [3, 'startup']);
  assert.equal(nota('vertical').answers[0].text, 'Kits de diagnóstico rápido vendidos a laboratórios e UBS.');
  assert.equal(nota('technology').answers[0].id, 'a1-estagio');
  assert.equal(gravada.payload.phase, 'desk');
  pass('N1_CONCLUIDA_RESPOSTAS_GRAVADAS_PRELIMINAR');

  // Agenda e liberação da N2 (o horário é levado ao passado no banco descartável).
  const t = new Date(Date.now() - 3 * 3600e3);
  do t.setUTCDate(t.getUTCDate() + 1); while ([0, 6].includes(t.getUTCDay()));
  await acao({ action: 'agenda', data: t.toISOString().slice(0, 10), hora: '10:00' });
  await ctx.root.query("UPDATE adtis.analysis_flow SET data=jsonb_set(data,'{reuniao}','{\"data\":\"2026-01-05\",\"hora\":\"10:00\"}') WHERE analysis_id=$1", [aid]);
  f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  await acao({ action: 'iniciar-n2' });
  const coleta = Object.fromEntries(COLETA.map(([k]) => [k, { st: 'ok', tags: [], obs: '' }]));
  await acao({ action: 'n2', n2: { passo: 3, convidados: ['lsnADMIN'], time: 'Time sintético', inicio: '09:00', termino: '', coleta, notas: {}, justificativa: '', enquadramento: '', vertical: '' }, concluir: false });
  assert.equal(f.stage, 4);

  await page.reload({ waitUntil: 'domcontentloaded' });
  const n2 = await abrir(/^N2 · /, /N2/);
  await n2.waitFor({ timeout: 30000 });
  await n2.locator('.n2st').getByRole('button', { name: /Perguntas/ }).click();
  await n2.locator('.dsc-perg textarea').first().waitFor({ timeout: 20000 });
  assert.equal(await n2.locator('.dsc-perg textarea').count(), 20, 'N2 com 20 perguntas de entrevista');
  await n2.getByLabel(/^C1\.1 /).fill('Quer piloto com a âncora em 2027.');
  await page.screenshot({ path: artifactPath('v2-central-n2-perguntas.png'), fullPage: false });
  pass('N2_20_PERGUNTAS');
  await n2.getByRole('button', { name: /Confirmar a N1/ }).click();
  await n2.getByLabel(/^B1\.1 /).waitFor();
  assert.equal(await n2.getByLabel(/^B1\.1 /).inputValue(), 'Kits de diagnóstico rápido vendidos a laboratórios e UBS.', 'a N2 confirma a N1 com as respostas da mesa');
  assert.equal(await n2.locator('.dsc-perg textarea').count(), 24);
  pass('N2_CONFIRMA_N1_COM_RESPOSTAS');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await ctx.close?.();
}
