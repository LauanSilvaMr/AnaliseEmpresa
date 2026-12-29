import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

async function startStaticDistServer(distDir) {
  const base = resolve(distDir);
  const server = createServer(async (req, res) => {
    try {
      const urlPath = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      if (urlPath === '/api/disec/methods') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({items:[]})); return; }
      const requested = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
      const full = resolve(base, `.${requested}`);
      if (full !== base && !full.startsWith(base + sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const info = await stat(full);
      if (!info.isFile()) {
        throw new Error('Not a file');
      }
      const content = await readFile(full);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[extname(full)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  };
}

function attachLocalDiagnostics(page, { allowLegacyXdcSvgParseLogs = false } = {}) {
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (
      text.includes('/api/session') ||
      text.includes('Failed to load resource: the server responded with a status of 404') ||
      text.includes('net::ERR_INTERNET_DISCONNECTED')
    ) {
      return;
    }
    if (
      allowLegacyXdcSvgParseLogs &&
      /^Error: <(path|polygon)> attribute (d|points):/.test(text)
    ) {
      return;
    }
    errors.push(`console.error: ${text}`);
  });
  page.on('requestfailed', (req) => {
    const url = req.url();
    const errorText = req.failure()?.errorText ?? 'unknown';
    if (url.startsWith('https://fonts.googleapis.com') || url.startsWith('https://fonts.gstatic.com')) {
      return;
    }
    if (errorText === 'net::ERR_ABORTED') {
      return;
    }
    errors.push(`requestfailed: ${url} (${errorText})`);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.startsWith('http://127.0.0.1') && !url.endsWith('/api/session') && res.status() >= 400) {
      errors.push(`http ${res.status()}: ${url}`);
    }
  });
  return errors;
}

async function collectKpiMetrics(page) {
  return page.evaluate(() => {
    const grid = document.querySelector('#visao-geral section[aria-label="Indicadores"]');
    if (!grid) return null;
    const cards = [...grid.querySelectorAll(':scope > article.card')];
    return cards.map((card) => {
      const rect = card.getBoundingClientRect();
      const cs = getComputedStyle(card);
      const lbl = card.querySelector('.lbl');
      const pill = card.querySelector('.pill');
      const kpi = card.querySelector('.kpi');
      const svg = card.querySelector('svg');
      const empty = card.querySelector('.adtis-kpi-spark-empty');
      const lblCs = lbl ? getComputedStyle(lbl) : null;
      const pillCs = pill ? getComputedStyle(pill) : null;
      const kpiCs = kpi ? getComputedStyle(kpi) : null;
      const svgRect = svg ? svg.getBoundingClientRect() : null;
      const emptyRect = empty ? empty.getBoundingClientRect() : null;
      return {
        width: rect.width,
        height: rect.height,
        paddingTop: cs.paddingTop,
        paddingRight: cs.paddingRight,
        paddingBottom: cs.paddingBottom,
        paddingLeft: cs.paddingLeft,
        gap: cs.gap,
        borderRadius: cs.borderRadius,
        backgroundColor: cs.backgroundColor,
        borderTopColor: cs.borderTopColor,
        boxShadow: cs.boxShadow,
        labelText: lbl?.textContent?.trim() ?? '',
        labelFontSize: lblCs?.fontSize ?? '',
        labelFontWeight: lblCs?.fontWeight ?? '',
        labelColor: lblCs?.color ?? '',
        pillText: pill?.textContent?.trim() ?? '',
        pillBg: pillCs?.backgroundColor ?? '',
        pillColor: pillCs?.color ?? '',
        pillFontSize: pillCs?.fontSize ?? '',
        pillBorderRadius: pillCs?.borderRadius ?? '',
        kpiText: kpi?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        kpiFontSize: kpiCs?.fontSize ?? '',
        kpiFontWeight: kpiCs?.fontWeight ?? '',
        kpiLineHeight: kpiCs?.lineHeight ?? '',
        svgHeight: svgRect?.height ?? null,
        emptyHeight: emptyRect?.height ?? null,
        emptyText: empty?.textContent?.trim() ?? null,
      };
    });
  });
}

test('componentes TSX preservam equivalência visual, responsividade e funcionamento do legado', async (t) => {
  const distDir = resolve(import.meta.dirname, '../dist');
  assert.ok(
    existsSync(join(distDir, 'index.html')) && existsSync(join(distDir, 'v3/v3-homologacao.html')),
    'Execute `npm run build` antes de rodar o teste de equivalência visual.',
  );

  const server = await startStaticDistServer(distDir);
  t.after(() => server.close());

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const screenshotDir = process.env.ADTIS_V3_SCREENSHOT_DIR
    ? resolve(process.env.ADTIS_V3_SCREENSHOT_DIR)
    : null;
  if (screenshotDir) {
    await mkdir(screenshotDir, { recursive: true });
  }

  const viewports = [
    { name: '1366x768', width: 1366, height: 768 },
    { name: '1440x900', width: 1440, height: 900 },
    { name: '1024x768', width: 1024, height: 768 },
    { name: '390x844', width: 390, height: 844 },
  ];

  for (const vp of viewports) {
    const legacyCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    await legacyCtx.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    const legacyPage = await legacyCtx.newPage();
    const legacyErrors = attachLocalDiagnostics(legacyPage, { allowLegacyXdcSvgParseLogs: true });

    await legacyPage.goto(`${server.origin}/`, { waitUntil: 'load' });
    await legacyPage.waitForFunction(
      () => window.ADTIS_BRIDGE_STATUS === 'preview' &&
        document.querySelectorAll('#visao-geral section[aria-label="Indicadores"] > article.card').length === 4,
      null,
      { timeout: 10000 },
    );

    if (vp.name === '1366x768' || vp.name === '1440x900') {
      // Verifica navegação oficial legada entre painéis sem erros.
      await legacyPage.click('.adtis-navigation [data-adtis-view="analises"]');
      await legacyPage.waitForFunction(() => document.getElementById('visao-geral')?.hidden === true);
      await legacyPage.click('.adtis-navigation [data-adtis-view="ranking"]');
      await legacyPage.locator('#adtis-module-frame[src*="module=ranking"]').waitFor({state:'visible'});
      await legacyPage.click('.adtis-navigation [data-adtis-view="visao"]');
      await legacyPage.waitForFunction(() => document.getElementById('visao-geral')?.hidden === false);
    }

    await legacyPage.locator('#visao-geral section[aria-label="Indicadores"] > article.card').first().waitFor({ state: 'visible', timeout: 10000 });
    const legacyMetrics = await collectKpiMetrics(legacyPage);
    if (screenshotDir && (vp.name === '1366x768' || vp.name === '1440x900')) {
      const grid = legacyPage.locator('#visao-geral section[aria-label="Indicadores"]');
      await grid.screenshot({ path: join(screenshotDir, `legacy-kpi-${vp.name}.png`) });
      await legacyPage.screenshot({ path: join(screenshotDir, `legacy-full-${vp.name}.png`) });
    }
    assert.deepEqual(legacyErrors, [], `Erros no legado em ${vp.name}`);
    await legacyCtx.close();

    const v3Ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    await v3Ctx.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    const v3Page = await v3Ctx.newPage();
    const v3Errors = attachLocalDiagnostics(v3Page);

    await v3Page.goto(`${server.origin}/v3/v3-homologacao.html`, { waitUntil: 'load' });
    await v3Page.waitForFunction(
      () => document.querySelectorAll('#visao-geral section[aria-label="Indicadores"] > article.card').length === 4,
      null,
      { timeout: 10000 },
    );

    const v3Metrics = await collectKpiMetrics(v3Page);
    if (screenshotDir && (vp.name === '1366x768' || vp.name === '1440x900')) {
      const grid = v3Page.locator('#visao-geral section[aria-label="Indicadores"]');
      await grid.screenshot({ path: join(screenshotDir, `v3-kpi-${vp.name}.png`) });
      await v3Page.screenshot({ path: join(screenshotDir, `v3-full-${vp.name}.png`) });
    }

    assert.deepEqual(v3Errors, [], `Erros na homologação V3 em ${vp.name}`);
    assert.ok(legacyMetrics && v3Metrics, `Métricas ausentes em ${vp.name}`);
    assert.equal(v3Metrics.length, 4);

    for (let i = 0; i < 4; i++) {
      const orig = legacyMetrics[i];
      const next = v3Metrics[i];
      assert.ok(Math.abs(orig.width - next.width) <= 1.5, `${vp.name} card ${i} width: ${orig.width} vs ${next.width}`);
      assert.ok(Math.abs(orig.height - next.height) <= 1.5, `${vp.name} card ${i} height: ${orig.height} vs ${next.height}`);
      assert.equal(next.paddingTop, orig.paddingTop, `${vp.name} card ${i} paddingTop`);
      assert.equal(next.paddingRight, orig.paddingRight, `${vp.name} card ${i} paddingRight`);
      assert.equal(next.paddingBottom, orig.paddingBottom, `${vp.name} card ${i} paddingBottom`);
      assert.equal(next.paddingLeft, orig.paddingLeft, `${vp.name} card ${i} paddingLeft`);
      assert.equal(next.gap, orig.gap, `${vp.name} card ${i} gap`);
      assert.equal(next.borderRadius, orig.borderRadius, `${vp.name} card ${i} borderRadius`);
      assert.equal(next.backgroundColor, orig.backgroundColor, `${vp.name} card ${i} backgroundColor`);
      assert.equal(next.borderTopColor, orig.borderTopColor, `${vp.name} card ${i} borderTopColor`);
      assert.equal(next.boxShadow, orig.boxShadow, `${vp.name} card ${i} boxShadow`);
      assert.equal(next.labelText, orig.labelText, `${vp.name} card ${i} labelText`);
      assert.equal(next.labelFontSize, orig.labelFontSize, `${vp.name} card ${i} labelFontSize`);
      assert.equal(next.labelFontWeight, orig.labelFontWeight, `${vp.name} card ${i} labelFontWeight`);
      assert.equal(next.labelColor, orig.labelColor, `${vp.name} card ${i} labelColor`);
      assert.equal(next.pillText, orig.pillText, `${vp.name} card ${i} pillText`);
      assert.equal(next.pillBg, orig.pillBg, `${vp.name} card ${i} pillBg`);
      assert.equal(next.pillColor, orig.pillColor, `${vp.name} card ${i} pillColor`);
      assert.equal(next.pillFontSize, orig.pillFontSize, `${vp.name} card ${i} pillFontSize`);
      assert.equal(next.pillBorderRadius, orig.pillBorderRadius, `${vp.name} card ${i} pillBorderRadius`);
      assert.equal(next.kpiText, orig.kpiText, `${vp.name} card ${i} kpiText`);
      assert.equal(next.kpiFontSize, orig.kpiFontSize, `${vp.name} card ${i} kpiFontSize`);
      assert.equal(next.kpiFontWeight, orig.kpiFontWeight, `${vp.name} card ${i} kpiFontWeight`);
      assert.equal(next.kpiLineHeight, orig.kpiLineHeight, `${vp.name} card ${i} kpiLineHeight`);
      assert.ok(
        orig.svgHeight !== null && next.svgHeight !== null && Math.abs(orig.svgHeight - next.svgHeight) <= 1.5,
        `${vp.name} card ${i} svgHeight: ${orig.svgHeight} vs ${next.svgHeight}`,
      );
    }

    if (vp.name === '1366x768') {
      await v3Page.getByRole('button', { name: 'Recolher barra lateral' }).click();
      await v3Page.waitForFunction(() => document.getElementById('adtis-workspace')?.classList.contains('adtis-is-collapsed'));
      await v3Page.getByRole('button', { name: 'Expandir barra lateral' }).click();
      await v3Page.waitForFunction(() => !document.getElementById('adtis-workspace')?.classList.contains('adtis-is-collapsed'));

      await v3Page.getByRole('button', { name: 'Sessão real (sem histórico)' }).click();
      const realMetrics = await collectKpiMetrics(v3Page);
      assert.equal(realMetrics.length, 4);
      for (const [i, card] of realMetrics.entries()) {
        assert.equal(card.svgHeight, null, `card ${i} não deve renderizar SVG em modo real`);
        assert.equal(card.emptyText, 'Histórico ainda indisponível');
        assert.equal(card.emptyHeight, 40, `card ${i} altura neutra esperada 40px`);
      }
      if (screenshotDir) {
        const grid = v3Page.locator('#visao-geral section[aria-label="Indicadores"]');
        await grid.screenshot({ path: join(screenshotDir, 'v3-kpi-real-1366x768.png') });
      }
    }

    await v3Ctx.close();
  }
});

test('entrada em Controle de Usuários mantém o menu compacto antes do JavaScript e sem CSS externo', async t => {
  const server = await startStaticDistServer(resolve(import.meta.dirname, '../dist'));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const offline of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 928 } });
    await page.route('**/*', async route => {
      const request = route.request();
      if (request.resourceType() === 'script' || !request.url().startsWith(server.origin)) return route.abort();
      if (request.resourceType() === 'stylesheet') {
        if (offline) return route.abort();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      return route.continue();
    });
    await page.goto(server.origin + '/#controle-usuarios');
    const icons = await page.locator('.adtis-sidebar svg').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().width));
    assert.ok(icons.length >= 10 && icons.every(width => width <= 24), JSON.stringify(icons));
    assert.equal(await page.locator('.adtis-brand img:visible').count(), 1);
    assert.equal(icons[0], offline ? 20 : 0); // Com o menu expandido o CSS exibe só o texto.
    assert.ok(await page.locator('[data-adtis-view="visao"] .adtis-nav-text').isVisible());
    assert.equal(await page.locator('body link[rel="stylesheet"]').count(), 0);
    await page.close();
  }
});
