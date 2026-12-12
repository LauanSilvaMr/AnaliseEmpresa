// Ranking Geral V4 (React .jsx convertido de ADTIS-V4-Ranking-Geral.html) no navegador. O App real é
// empacotado e servido localmente; TODAS as APIs são fixtures interceptadas no formato real de
// GET /api/v2/ranking, /api/v2/ranking/history e /api/startups. Não equivale à homologação do backend.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';

const sessao = (acoes) => ({ actor: { id: 'operador', name: 'Operadora Sintética' }, activeContext: { type: 'INTERNAL' }, capabilities: acoes.map((action) => ({ action, context: 'INTERNAL', scope: { type: 'STARTUP' } })) });
const id = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const hoje = new Date();
// Publicações nos últimos 4 meses (relativas a hoje), para a série mensal ter pontos com valores diferentes.
const publicadoHa = (meses) => new Date(hoje.getFullYear(), hoje.getMonth() - meses, 1, 12).toISOString();
const R = (n, name, extra) => ({ startupId: id(n), name, sector: 'Saúde', city: 'Fortaleza', evaluationId: `ev${n}`, methodVersion: 1, score: null, pillars: null, route: null,
  resultStatus: 'INCOMPLETE', approvalAt: null, publicationAt: null, hasPending: false, responsible: 'Ana Analista', position: null, createdAt: '2026-10-01T12:00:00Z',
  scoreDelta: null, previousPublishedScore: null, currentEvaluationStatus: 'INCOMPLETE', ...extra });
const P = (n, name, pos, score, route, extra) => R(n, name, { score, position: pos, route, resultStatus: 'PUBLISHED', currentEvaluationStatus: 'PUBLISHED',
  pillars: { maturity: score - 6, alignment: score + 3, readiness: score - 2 }, approvalAt: '2026-11-01T12:00:00Z', publicationAt: publicadoHa(n % 4), ...extra });
const ranking = [
  P(1, 'Biovitta Pesquisa', 1, 84, 'Converter'),
  P(2, 'Orion Biofármacos', 2, 81.8, 'Converter', { sector: 'Biotecnologia' }),
  P(3, 'NexCare Digital', 3, 81.2, 'Desenvolver', { hasPending: true }),
  P(4, 'MedForge Insumos', 4, 68.2, 'Conectar', { sector: 'Insumos' }),
  P(5, 'ReagenteLab', 5, 55, 'Nutrir', { city: 'Sobral' }),
  P(6, 'Labmar Análises', 6, 50, 'Nutrir'),
  R(7, 'Integra Saúde', { resultStatus: 'OFFICIAL', approvalAt: '2026-12-01T12:00:00Z' }),
  R(8, 'CicloVida Tecnologia', { resultStatus: 'IN_REVIEW', hasPending: true }),
  R(9, 'Nova Ideia', { resultStatus: 'NOT_EVALUATED', evaluationId: null, responsible: null }),
];
const empresas = [
  { id: id(1), name: 'Biovitta Pesquisa', analysisId: 'a1', currentAnalysisState: 'PUBLICADA', currentPublishedAt: '2026-11-02T12:00:00Z', documentType: 'CNPJ', contactEmail: 'contato@biovitta.com.br', contactPhone: '+5585988887777' },
  { id: id(2), name: 'Orion Biofármacos', analysisId: 'a2', currentAnalysisState: 'PUBLICADA', currentPublishedAt: '2026-11-02T12:00:00Z', documentType: 'CNPJ' },
  { id: id(4), name: 'MedForge Insumos', analysisId: 'a4', currentAnalysisState: 'PUBLICADA', currentPublishedAt: '2026-11-02T12:00:00Z', documentType: 'CPF' },
  { id: id(8), name: 'CicloVida Tecnologia', analysisId: 'a8', currentAnalysisState: 'EM_TRIAGEM', documentType: 'CNPJ', contactEmail: 'a@ciclo.com.br', contactPhone: '85999990000',
    triageSummary: { status: 'PENDENTE', pendingCount: 2, completion: 40 } },
];
const historicos = {
  [id(1)]: [{ date: '2026-11-02T12:00:00Z', evaluationId: 'ev1', methodVersion: 1, score: 84, position: 1 }, { date: '2026-08-02T12:00:00Z', evaluationId: 'ev0', methodVersion: 1, score: 79.5, position: 2 }],
  [id(2)]: [{ date: '2026-10-12T12:00:00Z', evaluationId: 'ev2', methodVersion: 1, score: 81.8, position: 2 }],
  [id(3)]: [{ date: '2026-11-13T12:00:00Z', evaluationId: 'ev3', methodVersion: 1, score: 81.2, position: 3 }, { date: '2026-09-02T12:00:00Z', evaluationId: 'ev3', methodVersion: 1, score: 81.2, position: 2 }],
};

test('Ranking Geral V4: pódio, tabela, paginação, caminho, filtros, panorama, comparação, painel e CSV', { timeout: 120000 }, async (t) => {
  const bundle = await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import App from './web-analytics/src/App'; createRoot(document.getElementById('root')).render(<App/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, splitting: true, format: 'esm', platform: 'browser', jsx: 'automatic', outdir: '/tmp/adtis-ranking-test', write: false, logLevel: 'silent',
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let session = sessao(['ranking.read', 'startup.read']);
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (path === '/api/events/stream') { await route.fulfill({ status: 204 }); return; }
    calls.push({ path, query: Object.fromEntries(url.searchParams) });
    let body = { items: [] };
    if (path === '/api/session') body = session;
    else if (path === '/api/v2/ranking') body = { items: ranking, summary: [], mode: 'current' };
    else if (path === '/api/v2/ranking/history') body = { items: historicos[url.searchParams.get('startupId')] || [] };
    else if (path === '/api/startups') body = { items: empresas };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const semRolagemHorizontal = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await page.goto(origin + '/web-analytics/index.html?module=ranking');
  await page.getByRole('heading', { name: 'Ranking Geral', level: 1 }).waitFor();
  await page.getByText(/Atualizado às \d\d:\d\d/).waitFor();

  // Banner: degradê liso (sem radial/brilho), abas em pílula com contagens.
  const fundoHero = await page.locator('.rg4 .hero').evaluate((el) => getComputedStyle(el).backgroundImage);
  assert.match(fundoHero, /^linear-gradient/);
  assert.doesNotMatch(fundoHero, /radial/);
  assert.deepEqual(await page.getByRole('tab').allTextContents(), ['Ranking6', 'Panorama', 'Comparar0']);
  assert.equal(await page.getByRole('tab', { name: /Ranking/ }).getAttribute('aria-selected'), 'true');

  // 1. Pódio: 2º | 1º | 3º; 1º verde com texto branco; 2º verde-água; 3º branco; contatos reais ou "não informado".
  const pods = page.locator('.podium .pod');
  assert.equal(await pods.count(), 3);
  assert.deepEqual(await pods.evaluateAll((p) => p.map((x) => x.dataset.lugar)), ['2', '1', '3']);
  const xs = await Promise.all([0, 1, 2].map(async (i) => (await pods.nth(i).boundingBox()).x));
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2]);
  const estilos = await pods.evaluateAll((p) => p.map((x) => ({ bg: getComputedStyle(x).backgroundImage, cor: getComputedStyle(x.querySelector('h3')).color, borda: getComputedStyle(x).borderTopColor })));
  assert.match(estilos[1].bg, /^linear-gradient\(135deg, rgb\(11, 47, 42\)/, '1º verde institucional');
  assert.doesNotMatch(estilos[1].bg, /radial/);
  assert.equal(estilos[1].cor, 'rgb(255, 255, 255)');
  assert.match(estilos[0].bg, /rgb\(230, 244, 238\).*rgb\(207, 233, 222\)/, '2º verde-água #E6F4EE → #CFE9DE');
  assert.equal(estilos[0].borda, 'rgb(159, 208, 189)');
  assert.match(estilos[2].bg, /rgb\(255, 255, 255\)/, '3º branco');
  assert.match(await pods.nth(1).textContent(), /1º LUGAR.*Biovitta Pesquisa.*Saúde · Fortaleza.*\(85\) 98888-7777.*contato@biovitta\.com\.br.*84 \/100.*Converter/);
  assert.match(await pods.nth(0).textContent(), /2º LUGAR.*Orion Biofármacos.*Telefone não informado.*E-mail não informado.*81,8/);
  assert.doesNotMatch(await page.locator('.podium').textContent(), /🏆|🥈|🥉/);

  // 2. Tabela: publicadas pela posição, 3 primeiros em verde sólido, variação real do histórico, etiquetas de pendência.
  const linhas = page.locator('.tbl .tr');
  assert.deepEqual(await page.locator('.tbl .th span[role=columnheader]').allTextContents(), ['Pos.', 'Comparar', 'Empresa', 'Trilha', 'Nota DISEC', 'Pend.', 'Ações']);
  assert.deepEqual(await linhas.locator('.emp b').allTextContents(), ['Biovitta Pesquisa', 'Orion Biofármacos', 'NexCare Digital', 'MedForge Insumos', 'ReagenteLab']);
  assert.deepEqual(await linhas.locator('.rkb').evaluateAll((b) => b.map((x) => `${x.textContent}${x.classList.contains('t') ? 't' : ''}`)), ['1t', '2t', '3t', '4', '5']);
  await linhas.nth(2).locator('.dl.dn').waitFor();
  assert.deepEqual(await linhas.evaluateAll((r) => r.map((x) => x.querySelector('.dl')?.textContent ?? null)), ['▲ 1', '● 0', '▼ 1', null, null]);
  assert.equal(calls.filter((c) => c.path === '/api/v2/ranking/history').length, 5, 'histórico só das 5 linhas visíveis');
  const pend = await linhas.locator('.pnd').evaluateAll((p) => p.map((x) => [x.textContent, getComputedStyle(x).backgroundColor, getComputedStyle(x).color]));
  assert.deepEqual(pend, [
    ['Em dia', 'rgba(20, 87, 75, 0.85)', 'rgb(255, 255, 255)'],
    ['2 pend.', 'rgba(217, 119, 6, 0.85)', 'rgb(255, 255, 255)'],
    ['Pendente', 'rgba(217, 119, 6, 0.85)', 'rgb(255, 255, 255)'],
    ['3 pend.', 'rgba(192, 57, 43, 0.85)', 'rgb(255, 255, 255)'],
    ['Em dia', 'rgba(20, 87, 75, 0.85)', 'rgb(255, 255, 255)'],
  ]);
  assert.deepEqual(await linhas.first().locator('.pill').evaluate((x) => [x.textContent, getComputedStyle(x).backgroundColor, getComputedStyle(x).color]), ['Converter', 'rgb(47, 155, 131)', 'rgb(255, 255, 255)']);
  assert.equal(await linhas.first().locator('.nota b').textContent(), '84');

  // Paginação: 5 por página, ‹ 1 2 ›; volta para a página 1 quando um filtro muda.
  assert.match(await page.locator('.pgr').textContent(), /Mostrando 1–5 de 6 empresas/);
  await page.locator('.pgc .pb', { hasText: '2' }).click();
  assert.deepEqual(await linhas.locator('.emp b').allTextContents(), ['Labmar Análises']);
  assert.match(await page.locator('.pgr').textContent(), /Mostrando 6–6 de 6/);
  await page.getByLabel('Por página').selectOption('10');
  assert.equal(await linhas.count(), 6);
  assert.match(await page.locator('.pgr').textContent(), /Mostrando 1–6 de 6/);
  await page.getByLabel('Por página').selectOption('5');
  await page.getByRole('button', { name: 'Próxima página' }).click();
  await page.locator('[data-trilha="Nutrir"]').click();
  assert.match(await page.locator('.pgr').textContent(), /Mostrando 1–2 de 2/, 'filtro volta para a página 1');
  await page.locator('[data-trilha="Todas"]').click();

  // 3. A caminho do ranking: oito etapas aprovadas, etapa atual e pendências sem prévia de nota.
  const cards = page.locator('.path .pc');
  assert.deepEqual(await cards.locator('.emp b').allTextContents(), ['Integra Saúde', 'CicloVida Tecnologia', 'Nova Ideia']);
  for (const card of await cards.all()) {
    assert.deepEqual(await card.locator('.stp [role=listitem]').evaluateAll((items) => items.map((item) => item.title)), ['Dados', 'N1', 'Agenda', 'N2 · DISEC', 'Revisão', 'Validação', 'Confirmação', 'Publicação']);
  }
  const passos = await cards.evaluateAll((cs) => cs.map((c) => ({
    f: [...c.querySelectorAll('.stp > div.f')].map((x) => x.textContent), c: c.querySelector('.stp > div.c')?.textContent ?? null,
    falta: c.querySelector('.falta').textContent, pend: c.querySelector('.pnd').textContent,
  })));
  assert.deepEqual(passos, [
    { f: ['Dados', 'N1', 'Agenda', 'N2 · DISEC', 'Revisão', 'Validação'], c: 'Confirmação', falta: 'Etapa 7 de 8 · falta concluir Confirmação (confirmação da nota)', pend: 'Sem pendências' },
    { f: [], c: 'Dados', falta: 'Etapa 1 de 8 · falta concluir Dados (cadastro e documentos)', pend: 'Com pendências' },
    { f: [], c: 'Dados', falta: 'Etapa 1 de 8 · falta concluir Dados (cadastro e documentos)', pend: 'Sem pendências' },
  ]);
  assert.equal(await cards.locator('.nota, .track').count(), 0, 'sem prévia de nota');
  await page.screenshot({ path: artifactPath('ranking-v4-lista.png'), fullPage: true });

  // Filtros: chips com contagens, busca, setor, ordenação e "Com pendências".
  assert.deepEqual(await page.locator('.chips [data-trilha]').allTextContents(), ['Todas', 'Converter 2', 'Desenvolver 1', 'Conectar 1', 'Nutrir 2']);
  assert.deepEqual(await page.locator('.chips [data-situacao]').allTextContents(), ['Todas', 'Sem avaliação 1', 'Em avaliação 1', 'Avaliada 0', 'Confirmada 1', 'No ranking 6']);
  await page.locator('[data-situacao="Confirmada"]').click();
  assert.equal(await linhas.count(), 0);
  assert.deepEqual(await cards.locator('.emp b').allTextContents(), ['Integra Saúde']);
  await page.locator('[data-situacao="Todas"]').click();
  await page.getByLabel('Buscar').fill('sobral');
  assert.deepEqual(await linhas.locator('.emp b').allTextContents(), ['ReagenteLab']);
  assert.equal(await cards.count(), 0);
  await page.getByLabel('Buscar').fill('');
  await page.getByLabel('Setor').selectOption('Biotecnologia');
  assert.deepEqual(await linhas.locator('.emp b').allTextContents(), ['Orion Biofármacos']);
  await page.getByLabel('Setor').selectOption('Todos');
  await page.getByRole('button', { name: /Com pendências 4/ }).click();
  assert.deepEqual(await linhas.locator('.emp b').allTextContents(), ['Orion Biofármacos', 'NexCare Digital', 'MedForge Insumos']);
  assert.deepEqual(await cards.locator('.emp b').allTextContents(), ['CicloVida Tecnologia']);
  await page.getByRole('button', { name: /Com pendências/ }).click();
  await page.getByLabel('Ordenar por').selectOption('nome');
  assert.deepEqual(await linhas.locator('.emp b').allTextContents(), ['Biovitta Pesquisa', 'Labmar Análises', 'MedForge Insumos', 'NexCare Digital', 'Orion Biofármacos']);
  await page.getByLabel('Ordenar por').selectOption('pos');

  // Exportar CSV: lista filtrada, ";" e BOM UTF-8, ranking-geral.csv.
  await page.locator('[data-trilha="Converter"]').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
  assert.equal(download.suggestedFilename(), 'ranking-geral.csv');
  const csv = Buffer.concat(await (await download.createReadStream()).toArray()).toString('utf8');
  assert.ok(csv.startsWith('\uFEFF'), 'BOM UTF-8');
  const csvLinhas = csv.slice(1).split('\r\n');
  assert.equal(csvLinhas[0], '"Posição";"Empresa";"Setor";"Cidade";"Responsável";"Trilha";"Nota DISEC";"Maturidade";"Alinhamento";"Prontidão";"Situação";"Pendências"');
  assert.equal(csvLinhas.length, 3);
  assert.equal(csvLinhas[1], '"1";"Biovitta Pesquisa";"Saúde";"Fortaleza";"Ana Analista";"Converter";"84";"78";"87";"82";"No ranking";"0"');
  await page.locator('[data-trilha="Todas"]').click();

  // Painel Detalhes: cabeçalho verde com ×, corpo vazio; foco entra no painel e volta ao botão; fecha com ×, ESC e clique fora.
  await linhas.first().getByRole('button', { name: 'Detalhes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Detalhes de Biovitta Pesquisa' });
  await dialog.waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('dr')), true, 'foco no painel');
  assert.equal(await dialog.locator('.db').evaluate((x) => x.childElementCount), 0, 'corpo vazio, pronto para children');
  await page.screenshot({ path: artifactPath('ranking-v4-detalhes.png') });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Detalhes', 'foco volta para quem abriu');
  await pods.nth(1).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await cards.first().getByRole('button', { name: 'Detalhes' }).click();
  await page.getByRole('dialog', { name: 'Detalhes de Integra Saúde' }).waitFor();
  await page.waitForTimeout(300);
  await page.mouse.click(40, 500);
  await page.getByRole('dialog').waitFor({ state: 'hidden' });

  // Comparar: no máximo 3 (a quarta tira a mais antiga); barras 0–100 e linhas 40–100 com tooltip; tabela; limpar.
  await page.getByRole('tab', { name: /Comparar/ }).click();
  await page.getByText('Escolha de 2 a 3 empresas para comparar').waitFor();
  await page.getByRole('button', { name: 'Ir para o ranking' }).click();
  for (const n of ['Biovitta Pesquisa', 'Orion Biofármacos', 'NexCare Digital', 'MedForge Insumos']) await page.getByLabel(`Comparar ${n}`).check();
  assert.equal(await page.getByLabel('Comparar Biovitta Pesquisa').isChecked(), false, 'a mais antiga saiu');
  assert.equal(await page.getByRole('tab', { name: /Comparar/ }).textContent(), 'Comparar3');
  await page.getByRole('tab', { name: /Comparar/ }).click();
  assert.deepEqual(await page.locator('.lg span').allTextContents(), ['Orion Biofármacos', 'NexCare Digital', 'MedForge Insumos']);
  const graf = page.locator('.card', { hasText: 'Comparação' }).locator('svg');
  await graf.waitFor();
  assert.equal(await graf.locator('rect').count(), 12);
  assert.deepEqual(await graf.locator('text').evaluateAll((t) => t.slice(0, 5).map((x) => x.textContent)), ['100', '75', '50', '25', '0']);
  await graf.locator('rect').first().hover();
  assert.match(await page.locator('.chtip').textContent(), /Orion Biofármacos.*Nota DISEC.*81\.8/);
  await page.getByRole('button', { name: 'Linhas' }).click();
  assert.equal(await graf.locator('polyline').count(), 3);
  assert.deepEqual(await graf.locator('text').evaluateAll((t) => t.slice(0, 5).map((x) => x.textContent)), ['100', '85', '70', '55', '40']);
  await graf.locator('circle').nth(9).hover();
  assert.match(await page.locator('.chtip').textContent(), /MedForge Insumos.*Maturidade.*62\.2/);
  assert.deepEqual(await page.locator('.cmpt tbody tr td:first-child').allTextContents(), ['Posição', 'Trilha', 'Setor', 'Cidade', 'Responsável', 'Pendências']);
  assert.match(await page.locator('.cmpt tbody tr').first().textContent(), /2º.*3º.*4º/);
  await page.screenshot({ path: artifactPath('ranking-v4-comparar.png'), fullPage: true });
  await page.getByRole('button', { name: 'Limpar seleção' }).click();
  await page.getByText('Selecionadas agora: 0.').waitFor();

  // Panorama: 4 indicadores, linha com leitura contínua, distribuição, barras com eixos, três pilares, redesenho ao redimensionar.
  await page.getByRole('tab', { name: 'Panorama' }).click();
  assert.deepEqual(await page.locator('.kp .card').evaluateAll((c) => c.map((x) => x.querySelector('b').textContent)), ['70,0', '6', '1', 'Biovitta Pesquisa']);
  const evolucao = page.locator('.card', { hasText: 'Evolução da nota média' }).locator('svg');
  await evolucao.waitFor();
  assert.equal(await evolucao.locator('circle').count() >= 4, true);
  const caixa = await evolucao.boundingBox();
  await page.mouse.move(caixa.x + caixa.width * 0.15, caixa.y + caixa.height / 2);
  const v1 = await page.locator('.chtip strong').textContent();
  await page.mouse.move(caixa.x + caixa.width * 0.25, caixa.y + caixa.height / 2);
  const v2 = await page.locator('.chtip strong').textContent();
  assert.match(v1, /^\d+,\d$/);
  assert.notEqual(v1, v2, 'valor interpolado entre os pontos');
  assert.equal(await page.locator('.dist > div').count(), 6);
  await page.locator('.dist > div').nth(5).hover();
  assert.match(await page.locator('.chtip').textContent(), /Faixa 90–100.*Empresas.*0/);
  const trilhas = page.locator('.card', { hasText: 'Empresas por trilha' });
  const setores = page.locator('.card', { hasText: 'Nota média por setor' });
  assert.equal(await trilhas.locator('svg rect').count(), 4);
  assert.match(await trilhas.locator('svg').textContent(), /Empresas ↑.*Trilha →/);
  assert.match(await setores.locator('svg').getAttribute('aria-label'), /Biotecnologia 81,8, Insumos 68,2, Saúde 67,\d/);
  await setores.locator('svg rect').first().hover();
  assert.match(await page.locator('.chtip').textContent(), /Biotecnologia.*Nota média.*81,8/);
  const [ht, hs] = [await trilhas.boundingBox(), await setores.boundingBox()];
  assert.equal(Math.round(ht.height), Math.round(hs.height), 'mesma altura na linha');
  const folga = await trilhas.evaluate((c) => c.getBoundingClientRect().bottom - c.querySelector('svg').getBoundingClientRect().bottom);
  assert.ok(folga <= 12, `barras encostam na base do card (folga ${folga}px)`);
  assert.deepEqual(await page.locator('[data-pilar]').evaluateAll((c) => c.map((x) => [x.querySelector('h2').textContent, x.querySelector('.dimh > b').textContent, !!x.querySelector('svg polyline')])),
    [['Maturidade', '64', true], ['Alinhamento', '73', true], ['Prontidão', '68', true]]);
  await page.screenshot({ path: artifactPath('ranking-v4-panorama.png'), fullPage: true });
  const largura1 = Number(await evolucao.getAttribute('width'));
  await page.setViewportSize({ width: 900, height: 1000 });
  await page.waitForFunction((w) => Number(document.querySelector('.grid2 svg').getAttribute('width')) !== w, largura1);
  assert.ok(await semRolagemHorizontal(), 'sem rolagem horizontal a 900px');
  await page.getByRole('tab', { name: /Ranking/ }).click();
  await page.setViewportSize({ width: 640, height: 1000 });
  assert.ok(await semRolagemHorizontal(), 'sem rolagem horizontal a 640px; a tabela rola dentro do card');
  assert.ok(await page.locator('.tbl').evaluate((x) => x.scrollWidth > x.clientWidth));
  await page.screenshot({ path: artifactPath('ranking-v4-estreito.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  assert.deepEqual(errors, []);

  // Sem startup.read: funciona sem /api/startups; contatos ficam "não informado".
  session = sessao(['ranking.read']);
  calls.length = 0;
  await page.reload();
  await page.locator('.tbl .tr').first().waitFor();
  assert.equal(calls.some((c) => c.path === '/api/startups'), false);
  assert.match(await page.locator('.pod.p1').textContent(), /Telefone não informado/);

  // Menos de 3 publicadas: aviso de pódio vazio.
  const resto = ranking.splice(2);
  await page.reload();
  await page.getByText('O pódio ainda está vazio').waitFor();
  ranking.push(...resto);

  // Sem ranking.read o App nega o módulo.
  session = sessao(['startup.read']);
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Acesso negado' }).waitFor();
  assert.deepEqual(errors, []);
});
