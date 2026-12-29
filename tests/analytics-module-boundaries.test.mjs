import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { childPeriodQuery } from '../web-analytics/src/modules/diagnosis/child-period.mjs';

// Calendar-only API: local midnight, month/year transitions, and maximum range.
test('child quick periods use supported inicio/fim dates in Fortaleza', () => {
  const now = new Date('2026-01-01T01:00:00Z');
  assert.deepEqual(Object.fromEntries(childPeriodQuery('24h', now)), { inicio: '2025-12-31', fim: '2025-12-31' });
  assert.deepEqual(Object.fromEntries(childPeriodQuery('7d', now)), { inicio: '2025-12-25', fim: '2025-12-31' });
  assert.deepEqual(Object.fromEntries(childPeriodQuery('30d', now)), { inicio: '2025-12-02', fim: '2025-12-31' });
  assert.equal(childPeriodQuery('24h', new Date('2026-01-01T03:00:00Z')).get('inicio'), '2026-01-01');
});

const capabilities = actions => ({ actor: { id: 'analyst' }, activeContext: { type: 'INTERNAL' }, capabilities: actions.map(action => ({ action, context: 'INTERNAL', scope: { type: 'GLOBAL' } })) });
const record = { instancia: 'principal', id: '12345678-1234-4234-8234-123456789abc', organizacao: 'Empresa de teste', setor: 'Tecnologia', etapa: 5, versao: '1.0', nivel: 'Inicial', atualizado_em: '2026-12-04T12:00:00Z' };
const report = {
  metricas: { online: 0, sessoes: 2 }, periodo: { inicio: '2026-12-01T03:00:00Z', fim: '2026-12-04T13:00:00Z' },
  oportunidades: { TRIAGE: 1 }, funil: [], comparacao: { funil: [] }, ao_vivo: [], janela_presenca: 15,
  origens: [], picos: [], perguntas: [{ texto: 'Pergunta preservada', versao: '1.0', dimensao: 'Gestão', respondidas: 1, em_branco_pct: 0, media: 5, mediana: 5, trava: false }],
  diagnosticos: { items: [record], nextCursor: 'next-page' },
};
const diagnostic = {
  identificacao: { organizacao: record.organizacao, nome: 'Pessoa de teste', email: 'test@example.invalid', telefone: 'Não informado' },
  resultado: { nivel: 'Inicial', percentual: 10, pontos_fortes: [], pontos_atencao: [] },
  form_versao: '1.0', versao: 3, consentimento: { em: '2026-12-04T12:00:00Z' },
  etapas: { 2: { concluida_em: '2026-12-04T12:00:00Z', dados: [{ indice: 1, valores: ['1'] }] } },
  catalogo: [{ indice: 1, tipo: 'sn', texto: 'Pergunta preservada' }], sessoes: [], contatos: [],
};
const opportunity = { state: 'TRIAGE', priority: 'NORMAL', revision: 3, priorityReason: 'Avaliação recebida', ownerId: null, companyId: null, sourceRevision: 3, history: [] };

test('module authorization, lazy loading, scoped realtime, telemetry, and complete child report in browser', { timeout: 90000 }, async t => {
  // The real App/modules are bundled and served locally. All API operations are fixtures;
  // this test never connects to the institutional DB or delivers an invitation/email.
  const bundle = await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import App from './web-analytics/src/App'; createRoot(document.getElementById('root')).render(<App/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, splitting: true, format: 'esm', platform: 'browser', jsx: 'automatic', outdir: '/tmp/adtis-module-test', write: false, logLevel: 'silent',
  });
  const files = new Map(bundle.outputFiles.map(file => [file.path.split('/').at(-1), file.text]));
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://local').pathname.split('/').at(-1);
    if (files.has(name)) { res.setHeader('Content-Type', name.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(files.get(name)); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><html><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ timezoneId: 'Asia/Tokyo' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let expired = false;
  let session = capabilities(['captacao.read', 'account.read']);
  const calls = [];
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    calls.push({ path, query: Object.fromEntries(url.searchParams), method: request.method(), body: request.postDataJSON(), headers: request.headers() });
    if ((expired && path !== '/api/session') || request.headers()['x-adtis-account'] === 'invalid') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'Sessão encerrada.' }) }); return;
    }
    let body = { items: [] };
    if (path === '/api/session') body = session;
    else if (path === '/api/filho/analitica') body = url.searchParams.get('formato') === 'csv' ? { csv: 'Organização\nEmpresa de teste', filename: 'diagnosticos.csv' } : { ...report, diagnosticos: { ...report.diagnosticos, nextCursor: url.searchParams.has('cursor') ? null : 'next-page' } };
    else if (path.includes('/api/filho/diagnosticos/')) body = diagnostic;
    else if (path.includes('/api/filho/oportunidades/')) body = { ...opportunity, ...(request.method() === 'POST' ? { ...request.postDataJSON(), revision: 4 } : {}) };
    else if (path === '/api/filho/responsaveis') body = { items: [{ id: 'owner-1', name: 'Responsável autorizado' }] };
    else if (path === '/api/filho/empresas') body = { items: [{ id: '22345678-1234-4234-8234-123456789abc', name: 'Empresa vinculável', city: 'Fortaleza', sector: 'Tecnologia' }] };
    else if (path === '/api/identity/accounts') body = { items: [{ id: 'other', login: 'other@example.invalid', fullName: 'Outra conta' }] };
    else if (path === '/api/analytics/metrics-definitions') body = { definitions: [] };
    else if (path === '/api/analytics/views') body = { views: [] };
    else if (path === '/api/auth/reauthenticate') body = { ok: true };
    else if (path === '/api/analytics/evaluation/workbench') body = { startups: [] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.addInitScript(() => {
    window.__realtime = { sse: 0, ws: 0, timers: new Map() };
    const setIntervalOriginal = window.setInterval.bind(window), clearIntervalOriginal = window.clearInterval.bind(window);
    window.setInterval = (fn, delay, ...args) => { const id = setIntervalOriginal(fn, delay, ...args); window.__realtime.timers.set(id, delay); return id; };
    window.clearInterval = id => { window.__realtime.timers.delete(id); return clearIntervalOriginal(id); };
    window.EventSource = class {
      constructor(url) { window.__realtime.ssePath = new URL(url, location.href).pathname; window.__realtime.sse++; this.closed = false; }
      addEventListener() {}
      removeEventListener() {}
      close() { if (!this.closed) { this.closed = true; window.__realtime.sse--; } }
    };
    window.WebSocket = class {
      static OPEN = 1;
      constructor() { this.readyState = 1; this.closed = false; window.__realtime.ws++; setTimeout(() => this.onopen?.(), 0); }
      send() {}
      close() { if (!this.closed) { this.closed = true; this.readyState = 3; window.__realtime.ws--; this.onclose?.(); } }
    };
    if (sessionStorage.getItem('adtis-account-tab-v1') === null) sessionStorage.setItem('adtis-account-tab-v1', '0123456789abcdef0123456789abcdef');
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.goto(origin + '/web-analytics/index.html?module=analytics');
  await page.getByRole('alert').filter({ hasText: 'Acesso negado' }).waitFor();
  assert.equal(calls.some(call => call.path.startsWith('/api/analytics/')), false, 'denied Global does not fetch metadata or ingest telemetry');
  assert.deepEqual(await page.evaluate(() => [window.__realtime.sse, window.__realtime.ws]), [0, 0]);
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name));
  assert.equal(resources.some(name => name.includes('GlobalAnalyticsPage')), false, 'denied route does not import Global chunk');

  // A scoped read-only analyst can access diagnostics and see the full retained report.
  await page.evaluate(() => window.postMessage({ type: 'adtis:set-dashboard', module: 'diagnostico' }, location.origin));
  await page.getByRole('tab', { name: 'Inteligência de Captação' }).click();
  await page.getByRole('tab', { name: 'Inteligência analítica e histórico' }).click();
  await page.getByRole('heading', { name: 'Inteligência analítica do Diagnóstico Empresarial' }).waitFor();
  await page.getByLabel('Setor', { exact: true }).fill('Tecnologia');
  await page.getByLabel('Instância', { exact: true }).fill('principal');
  await page.getByLabel('Campanha', { exact: true }).fill('teste');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await page.getByRole('button', { name: 'Próxima página' }).click();
  await page.getByRole('button', { name: 'Início da lista' }).waitFor();
  assert.ok(calls.some(call => call.query.cursor === 'next-page' && call.query.setor === 'Tecnologia' && call.query.instancia === 'principal' && call.query.campanha === 'teste'));
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV', exact: true }).click();
  assert.equal((await downloadPromise).suggestedFilename(), 'diagnosticos.csv');
  await page.getByRole('button', { name: 'Empresa de teste', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Diagnóstico externo' });
  await dialog.getByText('Oportunidade do diagnóstico', { exact: true }).waitFor();
  await dialog.getByText('Respostas', { exact: true }).click();
  assert.equal(await dialog.getByRole('cell', { name: 'Sim', exact: true }).count(), 1);
  assert.equal(await dialog.getByText('Registrar encaminhamento', { exact: true }).count(), 0, 'read-only role has no editor');
  // Browser timezone is Tokyo; displayed detail must still use Fortaleza.
  assert.match(await dialog.textContent(), /04\/12\/2026, 09:00/);
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
  assert.equal(calls.some(call => call.query.periodo), false);

  // Gestão de Pessoas e Convites foi removida do painel: o módulo não carrega nem consulta a API de identidade.
  await page.evaluate(() => window.postMessage({ type: 'adtis:set-dashboard', module: 'people_governance' }, location.origin));
  await page.getByRole('alert').filter({ hasText: 'Módulo não encontrado.' }).waitFor();
  assert.equal(calls.some(call => call.path.startsWith('/api/identity/') || call.path === '/api/startups'), false, 'removed module fetches nothing');
  assert.deepEqual(await page.evaluate(() => [window.__realtime.sse, window.__realtime.ws]), [0, 0]);

  // Elevated fixture grants the existing operations, with no real external mutations.
  session = capabilities(['superadmin.manage', 'captacao.read', 'captacao.assign', 'captacao.decide', 'account.read', 'methodology.simulate']);
  await page.goto(origin + '/web-analytics/index.html?module=analytics');
  await page.getByLabel('Filtrar sistema monitorado').waitFor();
  await page.waitForFunction(() => window.__realtime.sse === 1 && window.__realtime.ws === 1);
  assert.ok(calls.some(call => call.path === '/api/analytics/events' && call.headers['x-adtis-account'] === '0123456789abcdef0123456789abcdef'));
  for (const call of calls.filter(call => call.path === '/api/analytics/events')) {
    for (const key of ['geo_country', 'geo_state', 'geo_city', 'inp_ms', 'cls']) assert.equal(key in call.body.properties, false, `no fabricated ${key}`);
  }
  await page.evaluate(() => window.postMessage({ type: 'adtis:set-dashboard', module: 'diagnostico' }, location.origin));
  await page.getByRole('tab', { name: 'Inteligência de Captação' }).waitFor();
  assert.deepEqual(await page.evaluate(() => [window.__realtime.sse, window.__realtime.ws, window.__realtime.ssePath]), [1, 0, "/api/events/stream"]);
  assert.equal(await page.evaluate(() => [...window.__realtime.timers.values()].some(delay => [20000, 25000, 4000, 3000].includes(delay))), false, 'Global ping/SDK/stale/prototype timers end on exit');
  assert.equal(await page.getByRole('tab', { name: 'Laboratório DISEC & Captação' }).count(), 0, 'DISEC lab is not part of the diagnosis module');
  assert.equal(calls.filter(call => call.path === '/api/analytics/evaluation/simulate').length, 0, 'diagnosis module never submits a simulation');

  await page.getByRole('tab', { name: 'Inteligência de Captação' }).click();
  await page.getByRole('tab', { name: 'Inteligência analítica e histórico' }).click();
  await page.getByRole('button', { name: 'Empresa de teste', exact: true }).click();
  await dialog.getByText('Registrar encaminhamento', { exact: true }).click();
  await dialog.getByLabel('Responsável da oportunidade', { exact: true }).selectOption('owner-1');
  await dialog.getByLabel('Próxima ação da oportunidade', { exact: true }).fill('Reunião de qualificação');
  await dialog.getByLabel('Prazo da oportunidade', { exact: true }).fill('2026-12-10');
  await dialog.getByLabel('Canal de contato', { exact: true }).selectOption('MEETING');
  await dialog.getByLabel('Interesse da organização', { exact: true }).selectOption('true');
  await dialog.getByLabel('Buscar empresa cadastrada', { exact: true }).fill('Empresa');
  await dialog.getByRole('button', { name: 'Buscar empresas', exact: true }).click();
  await dialog.getByLabel('Empresa para vínculo', { exact: true }).selectOption('22345678-1234-4234-8234-123456789abc');
  await dialog.getByLabel('Justificativa do encaminhamento', { exact: true }).fill('Qualificação autorizada no teste');
  await dialog.getByLabel('Confirme sua senha para encaminhar', { exact: true }).fill('fixture-only');
  await dialog.getByRole('button', { name: 'Salvar encaminhamento', exact: true }).click();
  await dialog.getByText('Encaminhamento salvo.', { exact: true }).waitFor();
  const saved = calls.findLast(call => call.path.includes('/api/filho/oportunidades/') && call.method === 'POST');
  assert.deepEqual(saved.body, { revision: 3, reason: 'Qualificação autorizada no teste', state: 'TRIAGE', ownerId: 'owner-1', nextAction: 'Reunião de qualificação', dueOn: '2026-12-10', interested: true, contactChannel: 'MEETING', companyId: '22345678-1234-4234-8234-123456789abc' });
  const authIndex = calls.findLastIndex(call => call.path === '/api/auth/reauthenticate');
  assert.ok(authIndex < calls.indexOf(saved), 'reauthentication precedes revision-protected mutation');
  assert.ok(saved.headers['idempotency-key']);
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
  // A parent session/context notification invalidates the visible module before revalidation.
  session = capabilities(['account.read']);
  const globalFetches = calls.filter(call => call.path === '/api/analytics/views').length;
  await page.evaluate(() => window.postMessage({ type: 'adtis:set-dashboard', module: 'analytics' }, location.origin));
  await page.getByRole('alert').filter({ hasText: 'Acesso negado' }).waitFor();
  assert.equal(calls.filter(call => call.path === '/api/analytics/views').length, globalFetches);
  // Um módulo que a sessão pode abrir recebe 401 da própria API e encerra a identidade visível.
  session = capabilities(['captacao.read']);
  expired = true;
  await page.evaluate(() => window.postMessage({ type: 'adtis:set-dashboard', module: 'diagnostico' }, location.origin));
  await page.getByText('Autenticação necessária.', { exact: true }).waitFor();
  assert.equal(await page.getByText('Outra conta', { exact: true }).count(), 0, '401 removes previous identity data');
  assert.deepEqual(await page.evaluate(() => [window.__realtime.sse, window.__realtime.ws]), [0, 0]);
  expired = false;
  await page.evaluate(() => sessionStorage.setItem('adtis-account-tab-v1', 'malformed-slot'));
  await page.reload();
  await page.getByText('Autenticação necessária.', { exact: true }).waitFor();
  assert.equal(calls.findLast(call => call.path === '/api/session').headers['x-adtis-account'], 'invalid', 'malformed selector never falls back to the default cookie');
  assert.deepEqual(errors, []);
});
