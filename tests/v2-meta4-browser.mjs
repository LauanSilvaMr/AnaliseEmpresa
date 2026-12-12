// 1.2 · Quadro da Meta 4 na Central: sem meta mostra "meta não definida"; com meta, "faltam X; no ritmo
// atual chegam Y" e a conta aberta. Banco descartável.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";

const pass = (m) => console.log("PASS", m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const admin = await ctx.session("lsnADMIN");
  const cookie = admin.cookie;
  const rota = (await ctx.request("/analytics/meta4-forecast", { cookie, expected: 200 })).json;
  assert.equal(rota.admissoesPorSemana.length, 8, "janela de 8 semanas");
  assert.equal(rota.metaDefinida, false);
  assert.equal(rota.previsao.faltam, null, "sem meta, nada inventado");
  assert.equal(rota.quadro.length, 6, "V1 a V6");
  pass("ROTA_META4_SEM_META");

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(ctx.origin + "/#central-analise", { waitUntil: "domcontentloaded" });
  const central = page.frameLocator("#adtis-analises-frame");
  const painel = central.locator('section[aria-label="Meta 4"]');
  await painel.waitFor({ timeout: 30000 });
  assert.equal(await painel.getAttribute("data-meta4"), "sem-meta");
  assert.match(await painel.locator(".meta4-frase").textContent(), /Meta não definida/);
  assert.equal(await painel.locator("tbody tr").count(), 6);
  assert.match(await painel.locator('tr[data-vertical="V2"]').textContent(), /meta não definida/);
  pass("QUADRO_META4_SEM_META");

  await painel.getByRole("button", { name: "Editar metas" }).click();
  await painel.locator('[data-meta-chave="global"]').fill("10");
  await painel.locator('[data-meta-chave="V2"]').fill("3");
  await painel.locator("[data-salvar-metas]").click();
  await central.locator('section[aria-label="Meta 4"][data-meta4="definida"]').waitFor({ timeout: 15000 });
  assert.match(await painel.locator(".meta4-frase").textContent(), /Faltam 10 admissão\(ões\) para a meta de 10[\s\S]*no ritmo atual chegam 0/);
  const v2 = await painel.locator('tr[data-vertical="V2"]').textContent();
  assert.match(v2, /3/, "meta da V2 no quadro");
  await painel.locator(".meta4-conta summary").click();
  assert.match(await painel.locator(".meta4-conta").textContent(), /últimas 8 semanas[\s\S]*Ritmo: média de 0/);
  const salvo = (await ctx.request("/analytics/meta4-targets", { cookie, expected: 200 })).json.targets;
  assert.deepEqual(salvo, { global: 10, verticais: { V2: 3 } });
  assert.deepEqual(errors, []);
  pass("QUADRO_META4_COM_META");
} finally {
  await browser?.close();
  await ctx.close?.();
}
