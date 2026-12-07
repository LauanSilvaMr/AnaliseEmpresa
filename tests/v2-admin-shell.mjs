// Administração atual: Gestão de Pessoas e Metodologia, com navegação única e escopo real.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { testRuntime } from "./v2-test-runtime.mjs";
import { artifactPath } from "./artifacts.mjs";
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const admin = await ctx.session("lsnADMIN");
  browser = await chromium.launch({ headless: true });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    await context.route("https://fonts.googleapis.com/**", (r) => r.abort());
    await context.route("https://fonts.gstatic.com/**", (r) => r.abort());
    await context.addCookies([
      {
        name: "adtis_session",
        value: admin.cookie.split("=")[1],
        url: ctx.origin,
        httpOnly: true,
        sameSite: "Strict",
      },
    ]);
    const page = await context.newPage();
    ctx.tick();
    await page.goto(ctx.origin);
    await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
    await page.locator('#adtis-menu [data-adtis-view="pessoas"]').click();
    const people = page.frameLocator("#adtis-superadmin-frame");
    await people
      .getByRole("heading", { name: "Gestão de pessoas", exact: true })
      .waitFor();
    await people.locator("#tabPeople").click();
    await people
      .getByRole("row")
      .filter({ hasText: "Superadmin sintético" })
      .first()
      .waitFor();
    await page.locator('#adtis-menu [data-adtis-view="metodologia"]').click();
    await page
      .locator("#metodologia-disec")
      .getByRole("heading", {
        name: "Metodologia e perguntas da proposta",
        exact: true,
      })
      .waitFor();
    assert.equal(await page.locator("#gestao-de-pessoas").isVisible(), false);
    assert.equal(
      await page
        .getByRole("link", { name: "Administração & DISEC", exact: true })
        .count(),
      0,
      "menu retirado não deve reaparecer",
    );
    assert.equal(context.pages().length, 1);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: artifactPath("admin-shell-" + width + ".png"),
      fullPage: true,
    });
    await page.getByRole("link", { name: "Visão Geral", exact: true }).click();
    await page.locator("#visao-geral").waitFor();
    await context.close();
  }
  const uid = "admin-reader-" + randomUUID();
  await ctx.root.query(
    "INSERT INTO adtis.app_user(id,name,role) VALUES($1,'Leitor sintético','USUARIO')",
    [uid],
  );
  await ctx.root.query(
    "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,issued_by,parent_id) VALUES($1,'ANALISTA',ARRAY['evaluation.read'],'INTERNAL','GLOBAL','lsnADMIN',(SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL LIMIT 1))",
    [uid],
  );
  const reader = await ctx.session(uid);
  await ctx.request("/disec/methods", { cookie: reader.cookie, expected: 403 });
  await ctx.request("/v2/reports", { cookie: reader.cookie, expected: 403 });
  console.log(
    "PASS ADMIN_SHELL: pessoas, metodologia, desktop/mobile, menu único e autorização das APIs",
  );
} finally {
  await browser?.close();
  await ctx.close();
}
