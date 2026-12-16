// O App real mantém Acompanhamento bloqueado; a exportação AcompanhamentoCompleto é exercitada
// separadamente por um harness explícito, sem alterar a liberação do produto. APIs são fixtures
// nos contratos reais. Esta cobertura não equivale à homologação do backend.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';

const sessao = (acoes) => ({ actor: { id: 'operador', name: 'Operadora Sintética' }, activeContext: { type: 'INTERNAL' }, capabilities: acoes.map((action) => ({ action, context: 'INTERNAL', scope: { type: 'GLOBAL' } })) });
const id = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const dias = (n) => new Date(Date.now() + n * 86400000).toISOString();
const acomp = { stage: 'ACOMPANHAMENTO', protocol: 'ADTIS-ACO-2026-000001', reason: 'Resultado publicado.', createdAt: dias(-20) };
const triagem = { stage: 'TRIAGEM', protocol: 'ADTIS-TRI-2026-000001', reason: 'Cadastro conferido.', createdAt: dias(-60) };
const pub = (nota, trilha) => ({ publishedAt: dias(-25), result: { final: nota, status: trilha, notes: { maturity: nota - 4, alignment: nota + 2, readiness: nota - 1 } } });
const E = (n, name, extra) => ({ id: id(n), name, sector: 'Saúde digital', city: 'Fortaleza', analysisId: 'a' + n, responsible: 'Ana Analista', stageEntries: [triagem], ...extra });
const empresas = [
  E(1, 'Verdana Agrotech', { sector: 'Agricultura e agronegócio', city: 'Limoeiro do Norte', stageEntries: [triagem, acomp], disecPublished: pub(88.8, 'Converter'), currentPublishedAt: dias(-25) }),
  E(2, 'Pulsar Saúde Digital', { stageEntries: [triagem, acomp], disecPublished: pub(75.6, 'Converter'), currentPublishedAt: dias(-25) }),
  E(3, 'Recicla Já', { sector: 'Economia circular e reciclagem', stageEntries: [triagem, acomp], disecPublished: pub(55.6, 'Nutrir'), currentPublishedAt: dias(-25) }),
  E(4, 'Cardume Aquicultura', { disecPublished: pub(66, 'Desenvolver'), currentPublishedAt: dias(-3) }),
  E(5, 'Lumen Energia Solar', { stageEntries: [] }),
];
const T = (n, title, state, due, overdue = false) => ({ id: 't' + n, title, state, due_at: due, overdue, requires_evidence: false });
const planos = {
  [id(1)]: [{ id: 'p1', title: 'Plano de escala regional', state: 'ACTIVE', route: 'Converter', objectives: 'Ampliar a base de produtores atendidos no semiárido.', next_evaluation_at: dias(60), created_at: dias(-18),
    goals: [{ id: 'g1', title: 'Produtores atendidos', indicator: 'Produtores ativos', unit: 'produtores', baseline: 0, target: 200, current_value: 100, state: 'ACTIVE', due_at: dias(90) },
      { id: 'g2', title: 'Piloto com cooperativa', indicator: 'Pilotos', unit: 'piloto', baseline: 0, target: 1, current_value: 1, state: 'COMPLETED' }],
    tasks: [T(1, 'Enviar relatório de impacto', 'OPEN', dias(-4), true), T(2, 'Revisar modelo de preço', 'DOING', dias(10)), T(3, 'Assinar termo de parceria', 'DONE', dias(-10))],
    meetings: [{ id: 'm1', title: 'Mentoria de mercado', state: 'SCHEDULED', starts_at: dias(5), mentor_name: 'Mentora Sintética' }, { id: 'm2', title: 'Reunião de abertura', state: 'COMPLETED', starts_at: dias(-15) }],
    interactions: [] }],
  [id(2)]: [{ id: 'p2', title: 'Plano de validação clínica', state: 'ACTIVE', created_at: dias(-10), next_evaluation_at: dias(80),
    goals: [{ id: 'g3', title: 'Unidades de saúde', baseline: 0, target: 4, current_value: 1, state: 'ACTIVE' }],
    tasks: [T(4, 'Mapear unidades parceiras', 'DOING', dias(20))], meetings: [], interactions: [] }],
  [id(3)]: [],
};
const documentos = { [id(1)]: [{ id: 'd1', title: 'Certidão negativa', state: 'REQUESTED', created_at: dias(-8), due_at: dias(7) }, { id: 'd2', title: 'Contrato social', state: 'APPROVED', created_at: dias(-16) }], [id(2)]: [], [id(3)]: [] };
// GET /api/v2/reports?mode=history: a variação vem do servidor e só entre avaliações da mesma versão.
const relatorio = { [id(1)]: [
  { startupId: id(1), evaluationId: 'e0', methodVersion: 1, score: 79.5, route: 'Desenvolver', resultStatus: 'PUBLISHED', publicationAt: dias(-200), scoreDelta: null },
  { startupId: id(1), evaluationId: 'e1', methodVersion: 1, score: 88.8, route: 'Converter', resultStatus: 'PUBLISHED', publicationAt: dias(-25), scoreDelta: 9.3, previousPublishedScore: 79.5 },
  { startupId: id(1), evaluationId: 'e2', methodVersion: 2, score: 70, route: 'Desenvolver', resultStatus: 'PUBLISHED', publicationAt: dias(-2), scoreDelta: null },
] };
const timeline = { [id(1)]: [{ id: 1, kind: 'task', next_state: 'DONE', reason: 'Termo assinado pelas partes.', created_at: dias(-9) }, { id: 2, kind: 'document', next_state: 'APPROVED', reason: 'Contrato conferido.', created_at: dias(-12) }] };

test('Acompanhamento bloqueado no App; componente completo preservado: indicadores, ordem por atenção, filtros, detalhe, permissões e layout', { timeout: 120000 }, async (t) => {
  const bundle = await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import App from './web-analytics/src/App';
      import {AcompanhamentoCompleto} from './web-analytics/src/modules/acompanhamento';
      // Harness explícito do componente não liberado; a rota real continua testada pelo App.
      function CompletoHarness() {
        const [session, setSession] = React.useState(null);
        React.useEffect(() => { fetch('/api/session').then(r => r.json()).then(setSession); }, []);
        return session ? <AcompanhamentoCompleto session={session} reportCompanyId={new URLSearchParams(location.search).get('empresa')} onClearReportCompany={() => { const url = new URL(location.href); url.searchParams.delete('empresa'); history.replaceState(null, '', url); }}/> : null;
      }
      createRoot(document.getElementById('root')).render(new URLSearchParams(location.search).has('test-completo') ? <CompletoHarness/> : <App/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, splitting: true, format: 'esm', platform: 'browser', jsx: 'automatic', outdir: '/tmp/adtis-acompanhamento-test', write: false, logLevel: 'silent',
  });
  const files = new Map(bundle.outputFiles.map((f) => [f.path.split('/').at(-1), f.text]));
  const css = [...files.keys()].filter((n) => n.endsWith('.css')).map((n) => `<link rel="stylesheet" href="/${n}">`).join('');
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://local').pathname.split('/').at(-1);
    if (files.has(name)) { res.setHeader('Content-Type', name.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(files.get(name)); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><html><head>${css}</head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); return new Promise((r) => server.close(r)); });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let session = sessao(['startup.read', 'workflow.read', 'document.read', 'reports.read']);
  let falharStartups = false;
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/events/stream') { await route.fulfill({ status: 204 }); return; }
    calls.push(path);
    if (path === '/api/startups' && falharStartups) { await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'UNAVAILABLE', detail: 'Banco indisponível.' }) }); return; }
    let body = { items: [] };
    const m = path.match(/^\/api\/workflow\/startups\/([^/]+)\/(plans|documents|timeline)$/);
    if (path === '/api/session') body = session;
    else if (path === '/api/startups') body = { items: empresas };
    else if (m) body = { items: ({ plans: planos, documents: documentos, timeline })[m[2]][m[1]] || [] };
    else if (path === '/api/v2/reports') body = { items: relatorio[new URL(route.request().url()).searchParams.get('ids')] || [], mode: 'history' };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const semRolagemHorizontal = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await t.test('rota real permanece bloqueada e sem consultas operacionais', async () => {
    await page.goto(origin + '/web-analytics/index.html?module=acompanhamento');
    await page.getByRole('heading', { name: 'Em desenvolvimento', level: 1 }).waitFor();
    assert.equal(await page.locator('[data-acompanhamento-bloqueado]').count(), 1);
    assert.equal(await page.getByRole('link', { name: 'Painel de Empresas' }).getAttribute('href'), '/#dash-geral');
    assert.equal(await page.getByRole('link', { name: 'Central de Análises' }).getAttribute('href'), '/#central-analise');
    assert.equal(calls.filter(path => path.startsWith('/api/workflow/') || path === '/api/startups' || path === '/api/v2/reports').length, 0, 'módulo bloqueado não consulta dados operacionais');
    assert.equal(await page.locator('.kpi, .grade, .det').count(), 0);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.ok(await semRolagemHorizontal());
    }
  });

  await t.test('exportação completa preservada em harness explícito', async () => {
    // A cobertura abaixo exercita somente a exportação preservada, sem liberar o produto.
    await page.goto(origin + '/web-analytics/index.html?module=acompanhamento&test-completo');
    await page.getByRole('heading', { name: 'Acompanhamento de Empresas', level: 1 }).waitFor();
    await page.getByText(/Atualizado às \d\d:\d\d/).waitFor();
    assert.equal(await page.locator('header.border-b').count(), 0, 'sem o cabeçalho genérico do host');

    // Indicadores: 3 em acompanhamento (Cardume está pronta, Lumen fora); tarefas abertas 3 (1 atrasada); 1 documento pendente; 1 reunião em 30 dias.
    const kpi = async (rotulo) => (await page.locator('.kpi', { hasText: rotulo }).locator('b').textContent()).trim();
    assert.equal(await kpi('Em acompanhamento'), '3');
    assert.equal(await kpi('Tarefas abertas'), '3');
    assert.match(await page.locator('.kpi', { hasText: 'Tarefas abertas' }).textContent(), /1 atrasada/);
    assert.equal(await kpi('Documentos pendentes'), '1');
    assert.equal(await kpi('Reuniões em 30 dias'), '1');
    assert.match(await page.locator('.kpi', { hasText: 'Em acompanhamento' }).textContent(), /1 pronta\(s\) para entrar/);

    // Ordem por atenção: atraso → sem plano → em dia; Lumen não aparece; Cardume só em "Prontas".
    const nomes = async () => page.locator('.grade .emp h3').allTextContents();
    assert.deepEqual(await nomes(), ['Verdana Agrotech', 'Recicla Já', 'Pulsar Saúde Digital']);
    const verdana = page.locator('.emp', { hasText: 'Verdana Agrotech' });
    assert.match(await verdana.locator('.sit').textContent(), /1 tarefa atrasada/);
    assert.match(await verdana.locator('.emp-ml').textContent(), /Plano de escala regional.*75%/);
    assert.match(await verdana.locator('.emp-dl').textContent(), /2 aberta\(s\) · 1 atrasada\(s\).*Mentoria|2 aberta\(s\) · 1 atrasada\(s\)/);
    assert.match(await verdana.locator('.emp-dl').textContent(), /1 pendente\(s\)/);
    assert.equal(await verdana.locator('.tag').textContent(), 'Converter');
    assert.match(await page.locator('.emp', { hasText: 'Recicla Já' }).locator('.sit').textContent(), /Sem plano ativo/);
    assert.match(await page.locator('.emp', { hasText: 'Pulsar Saúde Digital' }).locator('.sit').textContent(), /Em dia/);
    const pronta = page.locator('.prontas li', { hasText: 'Cardume Aquicultura' });
    assert.equal(await pronta.getByRole('link', { name: /Enviar Cardume Aquicultura/ }).getAttribute('href'), '/#dash-geral?empresa=' + id(4));
    assert.equal(await page.getByText('Lumen Energia Solar').count(), 0);
    assert.ok(await semRolagemHorizontal());
    await page.screenshot({ path: artifactPath('acompanhamento-lista.png'), fullPage: true });

    // Filtros com contagens e busca.
    assert.equal((await page.locator('[data-filtro="atraso"] b').textContent()).trim(), '1');
    await page.locator('[data-filtro="atraso"]').click();
    assert.deepEqual(await nomes(), ['Verdana Agrotech']);
    await page.locator('[data-filtro="todas"]').click();
    await page.getByLabel('Buscar empresa').fill('reciclagem');
    assert.deepEqual(await nomes(), ['Recicla Já']);
    await page.getByLabel('Buscar empresa').fill('');

    // Detalhe: foco no título, metas, tarefas (atrasada marcada), reuniões, documentos e linha do tempo; Voltar devolve o foco.
    const abrir = page.getByRole('button', { name: 'Abrir acompanhamento de Verdana Agrotech' });
    await abrir.click();
    const titulo = page.getByRole('heading', { name: 'Verdana Agrotech', level: 2 });
    await titulo.waitFor();
    assert.equal(await titulo.evaluate((el) => el === document.activeElement), true);
    assert.match(await page.locator('.det-nota').textContent(), /88,8/);
    assert.equal(await page.locator('.metas li').count(), 2);
    assert.match(await page.locator('.metas li').first().textContent(), /Produtores atendidos.*50%/);
    assert.match(await page.locator('.itens li.atr').textContent(), /Enviar relatório de impacto.*atrasada/);
    await page.locator('.tl li', { hasText: 'Termo assinado pelas partes.' }).waitFor();
    assert.ok(await page.locator('.tl li', { hasText: 'Plano criado' }).count() === 1);
    assert.equal(await page.getByRole('link', { name: /Gestão completa/ }).getAttribute('href'), '/pages/acompanhamento-360.html#empresa/CAD-' + id(1));
    // Evolução: v1 79,5 → 88,8 (▲ +9,3); a avaliação v2 não é comparada com a v1.
    const evo = page.locator('table.evo tbody tr');
    await evo.first().waitFor();
    assert.equal(await evo.count(), 3);
    assert.match(await evo.nth(0).textContent(), /v2.*70,0.*primeira desta versão/);
    assert.match(await evo.nth(1).textContent(), /v1.*88,8.*▲ \+9,3/);
    // Links contextuais para a mesma empresa nos outros módulos.
    assert.equal(await page.getByRole('link', { name: /Perfil da empresa/ }).getAttribute('href'), '/#dash-geral?empresa=' + id(1));
    assert.equal(await page.getByRole('link', { name: /Análise na Central/ }).getAttribute('href'), '/#central-analise?empresa=' + id(1));
    assert.ok(calls.includes(`/api/workflow/startups/${id(1)}/timeline`));
    assert.ok(!calls.includes(`/api/workflow/startups/${id(2)}/timeline`), 'linha do tempo só da empresa aberta');
    assert.ok(await semRolagemHorizontal());
    await page.screenshot({ path: artifactPath('acompanhamento-detalhe.png'), fullPage: true });
    await page.getByRole('button', { name: /Voltar para empresas/ }).click();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Abrir acompanhamento de Verdana Agrotech');

    // Link direto (?empresa=) abre o detalhe da empresa; empresa fora do acompanhamento mostra aviso.
    await page.goto(origin + '/web-analytics/index.html?module=acompanhamento&test-completo&empresa=' + id(2));
    await page.getByRole('heading', { name: 'Pulsar Saúde Digital', level: 2 }).waitFor();
    await page.goto(origin + '/web-analytics/index.html?module=acompanhamento&test-completo&empresa=' + id(5));
    await page.getByRole('alert').filter({ hasText: 'não está em acompanhamento' }).waitFor();
    await page.getByRole('button', { name: 'Ver empresas em acompanhamento' }).click();
    await page.locator('.grade .emp').first().waitFor();

    // Tela estreita sem rolagem horizontal.
    await page.setViewportSize({ width: 390, height: 900 });
    assert.ok(await semRolagemHorizontal());
    await page.screenshot({ path: artifactPath('acompanhamento-estreito.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });

    // Sem workflow.read nem document.read: nenhuma chamada de workflow, indicadores "—" e aviso no cartão.
    session = sessao(['startup.read']);
    calls.length = 0;
    await page.reload();
    await page.getByText(/Atualizado às/).waitFor();
    assert.equal(calls.filter((p) => p.startsWith('/api/workflow/')).length, 0);
    assert.equal(await kpi('Tarefas abertas'), '—');
    assert.equal(await kpi('Documentos pendentes'), '—');
    assert.equal(await page.locator('.emp-sem').count(), 3);

    // Erro da API: alerta com "Tentar de novo", sem dados inventados.
    falharStartups = true;
    await page.reload();
    await page.getByRole('alert').filter({ hasText: 'Banco indisponível.' }).waitFor();
    assert.equal(await page.locator('.emp').count(), 0);
    falharStartups = false;
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await page.locator('.emp').first().waitFor();

    assert.deepEqual(errors.filter((e) => !/503/.test(e)), []);
  });
});
