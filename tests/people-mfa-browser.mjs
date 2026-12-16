// Navegador real: formulário de pessoas respeita a confirmação adicional por MFA.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { hashPassword } from "../server/password.mjs";
import { roleActions } from "../shared/permissions.mjs";
import { finishBrowserMfa, captureLogin } from "./mfa-fixtures.mjs";
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
const { religarMfa } = await import("./mfa-enforce-fixture.mjs");
await religarMfa(ctx.root);
let browser;
const password = "Synthetic-people-browser-12345";
try {
  const uid = "u_" + randomUUID(),
    login = "mfa.people." + randomBytes(8).toString("hex") + "@adtis.org.br";
  const parent = (
    await ctx.root.query(
      "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL",
    )
  ).rows[0].id;
  await ctx.root.query(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Superadmin sintético MFA','ADMIN',true)",
    [uid],
  );
  await ctx.root.query(
    "INSERT INTO identity.principal(user_id,login) VALUES($1,$2)",
    [uid, login],
  );
  await ctx.root.query(
    "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",
    [uid, await hashPassword(password)],
  );
  await ctx.root.query(
    "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'SUPERADMIN',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')",
    [uid, roleActions.SUPERADMIN, parent],
  );
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await context.route("https://fonts.gstatic.com/**", (r) => r.abort());
  const page = await context.newPage();
  await page.goto(ctx.origin + "/pages/acesso.html?mode=login");
  await page
    .locator("#login")
    .getByLabel("E-mail ou identificação de acesso", { exact: true })
    .fill(login);
  await page
    .locator("#login")
    .getByLabel("Senha", { exact: true })
    .fill(password);
  const captured = await captureLogin(page);
  await page
    .locator("#login")
    .getByRole("button", { name: "Entrar", exact: true })
    .click();
  const response = await captured.promise;
  assert.equal(response.status, 200);
  await finishBrowserMfa(ctx, page, response.json, login);
  await page.waitForFunction(
    () =>
      document.body?.dataset.portalState === "context" ||
      window.ADTIS_BRIDGE_STATUS === "ready",
  );
  if (
    await page.evaluate(() => document.body?.dataset.portalState === "context")
  )
    await page
      .getByRole("button", { name: "Ambiente interno", exact: true })
      .click();
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  const targetId = "u_" + randomUUID();
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Pessoa sintética alvo MFA','USUARIO',true)", [targetId]);
  await page.getByRole("link", { name: "Controle de Usuários", exact: true }).click();
  const people = page.frameLocator('iframe[src*="module=usuarios"]');
  const row = people.locator(`tr[data-conta="${targetId}"]`);
  await row.waitFor({ timeout: 45000 });
  await row.getByRole("button", { name: "Gerenciar Pessoa sintética alvo MFA", exact: true }).click();
  const form = people.getByRole("dialog", { name: "Gerenciar Pessoa sintética alvo MFA", exact: true });
  await form.waitFor();
  assert.equal(await form.getByRole("button", { name: "Aplicar perfil", exact: true }).isDisabled(), true);
  await form.getByRole("combobox", { name: /^Perfil/ }).selectOption("ANALISTA");
  await form.getByLabel("Válido até", { exact: true }).fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  await form.locator('input[type="password"]').fill(password);
  await ctx.root.query(
    "UPDATE identity.session_security SET mfa_verified_at=now()-interval '6 minutes',recent_auth_at=now()-interval '6 minutes' WHERE token_hash IN (SELECT token_hash FROM adtis.admin_session WHERE user_id=$1)",
    [uid],
  );
  await form.getByRole("button", { name: "Aplicar perfil", exact: true }).click();
  await people.getByRole("dialog", { name: "Verificação em duas etapas", exact: true }).waitFor({ timeout: 8000 });
  assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.assignment WHERE user_id=$1", [targetId])).rows[0].n, 0, "nenhuma concessão antes da confirmação adicional");
  const issued = page.waitForResponse(r => new URL(r.url()).pathname === "/api/identity/grants" && r.request().method() === "POST");
  await finishBrowserMfa(ctx, page, { mfaRequired: true, setupRequired: false }, login, people);
  assert.equal((await issued).status(), 201);
  await form.locator('[data-concessao="ANALISTA"]').waitFor();
  const grant = (await ctx.root.query("SELECT id,role,issued_by FROM identity.assignment WHERE user_id=$1 AND revoked_at IS NULL", [targetId])).rows[0];
  assert.equal(grant.role, "ANALISTA");
  assert.equal(grant.issued_by, uid);
  await form.locator('input[type="password"]').fill(password);
  const revoked = page.waitForResponse(r => new URL(r.url()).pathname === `/api/identity/grants/${grant.id}/revoke` && r.request().method() === "POST");
  await form.locator('[data-concessao="ANALISTA"]').getByRole("button", { name: "Revogar", exact: true }).click();
  assert.equal((await revoked).status(), 200);
  assert.ok((await ctx.root.query("SELECT revoked_at FROM identity.assignment WHERE id=$1", [grant.id])).rows[0].revoked_at);
  await form.getByRole("button", { name: "Fechar", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "Contas neste navegador", exact: true })
      .count(),
    0,
  );
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await mobile.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await mobile.route("https://fonts.gstatic.com/**", (r) => r.abort());
  const phone = await mobile.newPage();
  await phone.goto(ctx.origin + "/pages/acesso.html?mode=login");
  await phone
    .locator("#login")
    .getByLabel("E-mail ou identificação de acesso", { exact: true })
    .fill(login);
  await phone
    .locator("#login")
    .getByLabel("Senha", { exact: true })
    .fill(password);
  const mobileLogin = await captureLogin(phone);
  await phone
    .locator("#login")
    .getByRole("button", { name: "Entrar", exact: true })
    .click();
  const mobileResponse = await mobileLogin.promise;
  assert.equal(mobileResponse.status, 200);
  assert.equal(mobileResponse.json.setupRequired, false);
  await phone
    .getByRole("dialog", { name: "Verificação em duas etapas", exact: true })
    .waitFor();
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await finishBrowserMfa(ctx, phone, mobileResponse.json, login);
  await phone.waitForFunction(
    () =>
      document.body?.dataset.portalState === "context" ||
      window.ADTIS_BRIDGE_STATUS === "ready",
  );
  assert.equal(
    await page.evaluate(
      async () => (await window.adtisApiReal.request("/api/session")).actor.id,
    ),
    uid,
    "login móvel preserva a sessão do desktop",
  );
  await mobile.close();
  await context.close();
  console.log(
    "PASS PEOPLE_MFA_BROWSER: login, matrícula MFA, confirmação recente, concessão e revogação pelo controle atual",
  );
} finally {
  await browser?.close();
  await ctx.close();
}
