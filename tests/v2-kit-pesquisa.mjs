// 3.3 · Kit de pesquisa da N1 (e 5.1 · documentos a receber) no navegador real (banco descartável): o link sai com o CNPJ e a fonte marcada
// fica gravada na nota do critério. Os links só abrem a busca; nada é acessado pelo sistema.
// (Montagem igual à de v2-central-n1-n2-browser.mjs.)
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
    name: 'Sintética Kit Pesquisa', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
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
  const campos = { cnpj: '11.222.333/0001-81', nome: 'Sintética Kit Pesquisa', responsavel: 'Responsável sintético', data_dados: '01/12/2026',
    razao: 'Sintética N1 N2 Ltda', contato: 'n1n2@example.invalid', doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0],
    just: 'Cadastro sintético conferido.', setor: 'Saúde', segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000', endereco: 'Rua Sintética, 100',
    porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' };
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  assert.equal(f.stage, 2);
  pass('FILTROS_E_DADOS');

  // 5.6 · Prazos do fluxo enxuto: a migração 112 trocou os padrões (a configuração original da 105 virou a
  // "anterior") e o fluxo novo gravou o prazo com que entrou; o agendador lê o prazo por linha.
  const sla = (await ctx.root.query("SELECT dias, anterior FROM adtis.stage_sla_config WHERE id=1")).rows[0];
  assert.deepEqual(sla.dias, { DADOS: 3, N1: 5, N2: 10, PUBLICACAO: 3 });
  assert.deepEqual(sla.anterior.dias, { DADOS: 5, N1: 10, N2: 15, PUBLICACAO: 5 });
  assert.deepEqual(f.data.prazos?.dias, { DADOS: 3, N1: 5, N2: 10, PUBLICACAO: 3 }, JSON.stringify(f.data));
  const cfgApi = (await ctx.request('/analysis-flow/sla-config', { cookie, expected: 200 })).json;
  assert.deepEqual(cfgApi.config.anterior?.dias, sla.anterior.dias, 'a API entrega o prazo anterior');
  const snap = (await ctx.root.query("SELECT adtis.scheduler_sla_snapshot() AS s")).rows[0].s;
  const linha = snap.rows.find((r) => r.prazos?.dias?.N1 === 5);
  assert.ok(linha && linha.n2b === false, JSON.stringify(snap.rows.slice(0, 2)));
  pass('PRAZOS_GRAVADOS_NA_ENTRADA');

  // 5.7 · Saúde do fluxo pela rota (banco real): poucos casos aparecem como "menos de 5".
  const saude = (await ctx.request('/analytics/flow-health', { cookie, expected: 200 })).json;
  assert.equal(saude.versao, '2026.12.2');
  assert.deepEqual(saude.n2b.faixa, [10, 30]);
  assert.ok(['menos de 5', 0].includes(saude.tempos.entradaAtePublicacao.n), JSON.stringify(saude.tempos));
  pass('SAUDE_DO_FLUXO_ROTA');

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
  // 5.7 · O quadro "Saúde do fluxo" aparece no painel da Central.
  await central.locator('[data-saude-fluxo]').waitFor({ state: 'attached', timeout: 20000 });
  assert.match(await central.locator('[data-saude-fluxo]').textContent(), /Saúde do fluxo.*Com N2b \(referência 10% a 30%\)/s);
  pass('SAUDE_DO_FLUXO_QUADRO');
  await n1.waitFor({ timeout: 30000 });

  const fase = (n) => n1.getByRole('tab', { name: new RegExp(`^F${n}`) });
  await fase(1).waitFor({ timeout: 20000 });
  await fase(2).click();
  const kit = n1.locator('[data-kit-pesquisa]');
  await kit.waitFor({ timeout: 15000 });
  assert.equal(await kit.locator('[data-kit="anvisa"]').getAttribute('href'), 'https://consultas.anvisa.gov.br/#/saude/q/?cnpj=11222333000181');
  assert.equal(await kit.locator('[data-kit="pncp"]').getAttribute('href'), 'https://pncp.gov.br/app/contratos?q=11222333000181');
  assert.equal(await kit.locator('[data-kit="anvisa"]').getAttribute('target'), '_blank');
  pass('KIT_LINK_COM_CNPJ');

  // 5.1 · Coleta em paralelo: a entrada na triagem pediu de uma vez os 4 documentos opcionais (sem prazo);
  // a N1 abre com o formulário e mostra os documentos a receber.
  const pedidos = (await ctx.root.query("SELECT title, state, due_at FROM workflow.document_request WHERE startup_id=$1 ORDER BY title", [manual.id])).rows;
  assert.equal(pedidos.length, 4, JSON.stringify(pedidos));
  assert.ok(pedidos.every((p) => p.title.startsWith('Coleta inicial · ') && p.state === 'REQUESTED' && p.due_at === null));
  const docs = n1.locator('[data-documentos]');
  await docs.waitFor({ timeout: 15000 });
  assert.match(await docs.textContent(), /Documentos a receber \(4\)/);
  pass('COLETA_DOCUMENTOS_A_RECEBER');

  // 5.2 · A N1 pede a data da N2 (sugestão de 10 dias corridos) e grava no fluxo, ainda na etapa 2.
  const marcar = n1.locator('[data-marcar-n2]');
  await marcar.waitFor({ timeout: 10000 });
  const sugerida = await marcar.getByLabel('Data da N2').inputValue();
  assert.match(sugerida, /^\d{4}-\d{2}-\d{2}$/);
  await marcar.getByRole('button', { name: 'Marcar a N2' }).click();
  await marcar.getByText(/Marcada para/).waitFor({ timeout: 15000 });
  const fluxoN1 = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  assert.equal(fluxoN1.stage, 2);
  assert.deepEqual(fluxoN1.data.reuniao, { data: sugerida, hora: '10:00' });
  pass('N2_MARCADA_NA_ABERTURA_DA_N1');

  const a4 = n1.locator('[data-crit="regulatory"]');
  await a4.getByRole('button', { name: /^3/ }).click();
  await a4.getByLabel(/^Evidência · /).fill('Protocolo sintético 25351.000000/2026-00');
  await a4.locator('[data-consulta="ANVISA"]').check();
  await n1.getByRole('button', { name: 'Salvar rascunho' }).click();
  let nota;
  for (let i = 0; i < 40 && nota?.value !== 3; i += 1) {
    await page.waitForTimeout(500);
    const ev = (await ctx.root.query('SELECT payload FROM adtis.disec_evaluation WHERE analysis_id=$1 ORDER BY created_at DESC LIMIT 1', [aid])).rows[0];
    nota = ev?.payload?.scores?.find((x) => x.id === 'regulatory');
  }
  assert.equal(nota.value, 3);
  assert.deepEqual(nota.consultas.map((x) => x.fonte), ['ANVISA']);
  assert.match(nota.consultas[0].em, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(errors, []);
  pass('KIT_FONTE_MARCADA_GRAVADA');
} finally {
  await browser?.close();
  await ctx.close?.();
}
