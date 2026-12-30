// Captura da barra lateral (expandida e recolhida) no runtime descartável, para conferência visual.
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx = await testRuntime(process.argv[2]);
let browser;
try {
  const { cookie } = await ctx.session('lsnADMIN');
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin, httpOnly: true, sameSite: 'Strict' }]);
  await context.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const page = await context.newPage();
  await page.goto(ctx.origin); await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === 'ready');
  await page.waitForTimeout(800);
  await page.screenshot({ path: artifactPath('sidebar-expandida.png') });
  const info = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: b.x, y: b.y, w: b.width, h: b.height, bg: cs.backgroundColor, pos: cs.position }; };
    return { seguranca: [...document.querySelectorAll('.adtis-sidebar button')].some((b) => /Segurança da minha conta/.test(b.textContent)), ordemNav: [...document.querySelectorAll('#adtis-menu [data-adtis-view]')].map((a) => a.dataset.adtisView), toggle: r('.adtis-sidebar-toggle'), logout: r('#adtis-logout-control'), controls: r('#adtis-session-controls'), nav: r('#adtis-menu'), sidebar: r('.adtis-sidebar') };
  });
  console.log('SIDEBAR_INFO', JSON.stringify(info));
  console.log('TOGGLE_SCRIPT', await page.evaluate(() => ({ carregado: window.ADTIS_SIDEBAR_TOGGLE === true, topo: (() => { const b = document.querySelector('.adtis-sidebar-toggle').getBoundingClientRect(); const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return el?.className || el?.tagName; })() })));
  await page.locator('.adtis-sidebar-toggle').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: artifactPath('sidebar-recolhida.png') });
  const recolhida = await page.evaluate(() => ({ classe: document.getElementById('adtis-workspace').className, aria: document.querySelector('.adtis-sidebar-toggle').getAttribute('aria-label'), largura: document.querySelector('.adtis-sidebar').getBoundingClientRect().width }));
  console.log('COLLAPSED', JSON.stringify(recolhida));
  if (!recolhida.classe.includes('adtis-is-collapsed') || recolhida.aria !== 'Expandir menu') throw Error('Recolher menu não recolheu a barra.');
  await page.locator('.adtis-sidebar-toggle').click();
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1366, height: 700 });
  await page.screenshot({ path: artifactPath('sidebar-baixa.png') });
} finally { await browser?.close(); await ctx.close(); }
