// Modal "Adicionar startup" em tela grande: janela, campos e textos maiores (banco descartável, navegador real).
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";

const ctx = await testRuntime(process.argv[2], {}, {});
let browser;
try {
  const { cookie } = await ctx.session("lsnADMIN");
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin, httpOnly: true, sameSite: "Strict" }]);
  const page = await context.newPage();
  // Tela de carregamento (modelo clássico): atrasa a API para fotografar a verificação de acesso.
  if (process.env.ADTIS_SHOT) {
    const lenta = async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue().catch(() => undefined); };
    await page.route("**/api/**", lenta);
    await page.goto(ctx.origin);
    await page.locator(".al-card").first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-carregando.png") });
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
  await page.goto(ctx.origin);
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  await page.locator("#adtis-home-add-btn").click();
  const modal = page.locator("#adtis-add-dialog");
  const md = modal.locator(".md");
  await md.waitFor();
  const caixa = await md.boundingBox();
  assert.ok(caixa.width > 1400, "janela larga: " + caixa.width);
  const campo = await modal.locator("#adtis-new-nome").evaluate((e) => ({ fs: parseFloat(getComputedStyle(e).fontSize), h: e.closest(".in").getBoundingClientRect().height }));
  assert.ok(campo.fs >= 16 && campo.h >= 52, JSON.stringify(campo));
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT });
  await page.setViewportSize({ width: 390, height: 844 });
  const celular = await md.boundingBox();
  assert.ok(celular.width <= 390, "celular sem estouro: " + celular.width);
  console.log("PASS ADICIONAR_STARTUP_MAIOR");
  // Acompanhamento 360° bloqueado (em desenvolvimento): aviso no lugar do painel e selo no menu.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(ctx.origin + "/#acompanhamento-empresarial");
  await page.reload();
  const ac = page.frameLocator('iframe[src*="module=acompanhamento"]');
  await ac.locator("[data-acompanhamento-bloqueado]").waitFor({ timeout: 45000 });
  assert.match(await ac.locator("[data-acompanhamento-bloqueado]").textContent(), /Em desenvolvimento/);
  assert.equal(await ac.locator(".kpis").count(), 0, "indicadores não aparecem");
  assert.match(await page.locator(".adtis-nav-acompanhamento").textContent(), /Em breve/);
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-acomp.png") });
  console.log("PASS ACOMPANHAMENTO_360_BLOQUEADO");
} finally {
  await browser?.close();
  await ctx.close?.();
}
