import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { hashPassword } from "../server/password.mjs";
import { artifactPath } from "./artifacts.mjs";
import { observeBrowserSession } from "./browser-session-evidence.mjs";
import { finishBrowserMfa,captureLogin } from './mfa-fixtures.mjs';
let captureBrowser;
const ctx=await testRuntime(process.argv[2]),results=[];
const password="Synthetic-access-experience-12345",hash=await hashPassword(password);
const sa=await ctx.session("lsnADMIN");let browser;
const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
async function principal(role,actions){
 const id="u_"+randomUUID(),login="access." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$2,'USUARIO',true)",[id,"Perfil sintético "+role]);
 await ctx.root.query("INSERT INTO identity.principal(user_id,login) VALUES($1,$2)",[id,login]);
 await ctx.root.query("INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",[id,hash]);
 const grant=(await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,$2,$3,'INTERNAL','GLOBAL',$4,'lsnADMIN') RETURNING id",[id,role,actions,parent])).rows[0].id;
 return {id,login,grant};
}
const pass=id=>{results.push({id,result:"PASS"});console.log("PASS",id);};
const loginForm = page => page.locator("form#login:visible,form#adtis-live-login:visible");
const username = page => loginForm(page).getByLabel("E-mail ou identificação de acesso", { exact: true });
const secret = page => loginForm(page).getByLabel("Senha", { exact: true });
const people = page => page.frameLocator("#adtis-superadmin-frame");
const session = page => page.evaluate(() => window.adtisApiReal.request("/api/session"));
async function login(page, user, passwordValue = password) {
  await page.goto(ctx.origin, { waitUntil: "domcontentloaded" });
  await username(page).fill(user);
  await secret(page).fill(passwordValue);
  const response=await captureLogin(page);
  await loginForm(page).getByRole("button", { name: /^(Entrar|Entrar no sistema)$/, exact: true }).click();
  const result=await response.promise;if(result.status===200)await finishBrowserMfa(ctx,page,result.json,user);
}
async function enterInternal(page) {
  await page.waitForURL("**/pages/portal-empresa.html");
  await page.getByRole("heading", { name: "Selecione seu ambiente", exact: true }).waitFor();
  await page.getByRole("button", { name: "Ambiente interno", exact: true }).click();
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready" && Boolean(document.getElementById("dc-root")));
}
async function openPeople(page) {
  await page.getByRole("link", { name: "Gestão de Pessoas", exact: true }).click();
  await people(page).getByRole("heading", { name: "Gestão de pessoas", exact: true }).waitFor();
}
try {
  browser = await chromium.launch({ headless: true });
  const creator = await principal("SUPERADMIN", ["team.manage"]);
  const analyst = await principal("ANALISTA", ["startup.read"]);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  captureBrowser = observeBrowserSession(page, "acesso-navegador");

  await page.goto(ctx.origin, { waitUntil: "domcontentloaded" });
  await username(page).waitFor();
  assert.equal(await username(page).inputValue(), "");
  assert.equal(await secret(page).inputValue(), "");
  assert.equal((await context.cookies()).filter(cookie => cookie.name.startsWith("adtis_session")).length, 0);
  await captureBrowser("sem-sessao");
  await page.getByRole("link", { name: /^(Esqueci minha senha|Esqueci a senha)$/, exact: true }).click();
  await page.waitForURL("**/pages/acesso.html?mode=recovery");
  await page.getByRole("heading", { name: "Recupere seu acesso", exact: true }).waitFor();
  assert.equal(await page.getByLabel("Identidade de acesso ou e-mail legado", { exact: true }).inputValue(), "");
  await page.getByRole("link", { name: "Voltar ao acesso principal", exact: true }).click();
  await username(page).waitFor();
  pass("LOGIN_AND_RECOVERY_START_WITHOUT_PROTECTED_ACCOUNT_PREFILL");

  let attempts = 0;
  await page.route("**/api/auth/login", async route => {
    attempts++;
    await route.continue();
  });
  await username(page).fill(analyst.login);
  await secret(page).fill("Wrong-synthetic-password");
  await loginForm(page).evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await loginForm(page).getByRole("alert").filter({ hasText: "Identificação ou senha inválida" }).waitFor();
  assert.equal(attempts, 1);
  assert.equal(await secret(page).inputValue(), "");
  await loginForm(page).getByRole("status").filter({ hasText: "mesma instância" }).waitFor();
  await page.unroute("**/api/auth/login");
  pass("WRONG_LOGIN_SINGLE_REQUEST_CLEARS_PASSWORD_AND_EXPLAINS_SAFE_NEXT_STEPS");

  ctx.tick();
  await login(page, creator.login);
  const { promise: rendererRequested, resolve: signalRenderer } = Promise.withResolvers();
  const { promise: renderShell, resolve: releaseRenderer } = Promise.withResolvers();
  await page.route("**/vendor/dc-runtime.js", async route => {
    signalRenderer();
    await renderShell;
    await route.continue();
  }, { times: 1 });
  const entering = enterInternal(page);
  try {
    await Promise.race([rendererRequested, entering.then(() => assert.fail("O carregamento do shell não foi interceptado."))]);
    await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "loading");
    assert.equal(await page.getByRole("link", { name: "Visão Geral", exact: true }).isVisible(), false);
  } finally {
    releaseRenderer();
  }
  await entering;
  pass("DEFERRED_SHELL_RENDERER_KEEPS_PROTECTED_NAVIGATION_GATED");
  assert.equal((await session(page)).activeContext.type, "INTERNAL");
  const accountRequests = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/identity/accounts") accountRequests.push(request);
  });
  await openPeople(page);
  // Só o Superadmin adiciona pessoas: para o admin delegado a seção "Adicionar pessoa" fica oculta.
  await people(page).getByRole("tab", { name: /Equipes/ }).waitFor();
  assert.equal(await people(page).locator("#tabNew").isVisible(), false);
  assert.equal(await people(page).locator("#gpNew").isVisible(), false);
  assert.equal(await people(page).getByRole("tab", { name: /^Pessoas/ }).isVisible(), false);
  assert.equal(await page.getByRole("link", { name: "Visão Geral", exact: true }).isVisible(), false);
  assert.equal((await people(page).locator(".gp-chip").textContent()).trim(), "Superadmin");
  assert.equal(await people(page).getByText("Superadmin · nível 1", { exact: true }).isVisible(), false);
  assert.deepEqual(accountRequests, []);
  pass("TEAM_ONLY_SUPERADMIN_LOADS_ALLOWED_MODULE_WITHOUT_ACCOUNT_READ");

  const { promise: held, resolve: signalHeld } = Promise.withResolvers();
  const { promise: release, resolve: releaseHeld } = Promise.withResolvers();
  const { promise: handled, resolve: signalHandled } = Promise.withResolvers();
  let intercepted = false;
  await page.route("**/api/session", async route => {
    if (intercepted || route.request().frame() !== page.mainFrame()) {
      await route.continue();
      return;
    }
    intercepted = true;
    try {
      const response = await route.fetch();
      signalHeld(response.status());
      await release;
      await route.fulfill({ response });
    } catch (error) {
      if (!/aborted|already handled|Target page|Invalid InterceptionId/i.test(error.message)) throw error;
    } finally {
      signalHandled();
    }
  });
  try {
    const reauth = await page.evaluate(value => window.adtisApiReal.request("/api/auth/reauthenticate", {
      method: "POST", body: { password: value },
    }), password);
    assert.equal(reauth.ok, true);
    await page.evaluate(() => { void window.adtisApiReal.refresh(); });
    assert.equal(await held, 200);
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await username(page).waitFor();
  } finally {
    releaseHeld();
  }
  await handled;
  await page.unroute("**/api/session");
  assert.equal(await people(page).getByRole("heading", { name: "Gestão de pessoas", exact: true }).isVisible(), false);
  assert.equal(await page.evaluate(async () => (await fetch("/api/session", {
    headers: { "X-ADTIS-Account": sessionStorage.getItem("adtis-account-tab-v1") },
  })).status), 401);
  pass("LOGOUT_REJECTS_LATE_REAUTH_SESSION_RESPONSE_AND_CLEARS_PRIVATE_SCREEN");

  ctx.tick();
  await login(page, creator.login);
  await enterInternal(page);
  await openPeople(page);
  await ctx.request("/identity/grants/" + creator.grant + "/revoke", { cookie: sa.cookie, method: "POST", body: {}, expected: 200 });
  await page.evaluate(() => { void window.adtisApiReal.refresh(); });
  await page.getByRole("heading", { name: "Acesso sem módulos disponíveis", exact: true }).waitFor();
  assert.equal(await people(page).getByRole("heading", { name: "Gestão de pessoas", exact: true }).isVisible(), false);
  assert.equal(await page.getByRole("link", { name: "Gestão de Pessoas", exact: true }).isVisible(), false);
  pass("LIVE_REVOCATION_REMOVES_OPEN_ADMINISTRATIVE_MODULE");

  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await username(page).waitFor();
  ctx.tick();
  await login(page, analyst.login.split("@")[0]);
  await page.waitForURL("**/pages/portal-empresa.html");
  await page.getByRole("button", { name: "Ambiente interno", exact: true }).click();
  await page.getByRole("heading", { name: "Acesso sem módulos disponíveis", exact: true }).waitFor();
  for (const title of ["Agenda e Documentos", "Central de Análise", "Gestão de Pessoas", "Ranking Geral · Diagnóstico 360", "Relatórios"]) {
    assert.equal(await page.getByRole("link", { name: title, exact: true }).isVisible(), false, title);
  }
  assert.deepEqual((await session(page)).capabilities.map(c => c.action), ["startup.read"]);
  assert.equal(await page.evaluate(() => window.ADTIS_BRIDGE_STATUS), "restricted");
  assert.ok((await session(page)).assignments.some(grant => grant.role === "ANALISTA"));
  await page.screenshot({ path: artifactPath("analista-acesso-limitado.png") });
  pass("STARTUP_ONLY_ANALYST_HAS_CORRECT_ROLE_AND_NO_UNGRANTED_MODULES");
  await captureBrowser("analista");
  await context.close();
}finally{await captureBrowser?.();await browser?.close();await ctx.close();const unexpected=ctx.observedErrors.filter(e=>!e.status && !["42501","28000","23514","23505","P0002","22023","22P02"].includes(e.code)).map(e=>({name:e.name,code:e.code||null,message:e.message?.slice(0,160)}));await writeFile(artifactPath("acesso-experiencia.json"),JSON.stringify({results,http:ctx.evidence,unexpectedServerErrors:unexpected},null,2));if(unexpected.length)console.log("TEARDOWN_DIAGNOSTIC",JSON.stringify(unexpected));assert.equal(unexpected.length,0,"no unaccounted server errors during the flow or teardown");}
