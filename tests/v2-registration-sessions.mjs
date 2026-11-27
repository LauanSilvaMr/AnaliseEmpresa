import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { persistentDeliveryWorker } from "../server/delivery-worker.mjs";
import { revealVerificationCode } from "../server/delivery-secrets.mjs";
import { artifactPath } from "./artifacts.mjs";
import { observeBrowserSession } from "./browser-session-evidence.mjs";
import { captureLogin,finishBrowserMfa } from './mfa-fixtures.mjs';
let captureBrowser;
const ctx = await testRuntime(process.argv[2]);
const results = [],
  pass = (id) => {
    results.push({ id, result: "PASS" });
    console.log("PASS", id);
  };
let worker, browser;
const password = "Synthetic-registration-password-12345",
  email = "registration." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
const requests = [];
// Read only the encrypted synthetic code before the worker removes its delivery secret.
const registrationCode = async (address) => {
  const { rows } = await ctx.root.query(
    "SELECT a.digest, s.verification_ciphertext FROM identity.access_token a JOIN identity.email_verification v ON v.access_digest=a.digest JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1 AND a.template ? 'selfRegistration' AND a.consumed_at IS NULL ORDER BY a.created_at DESC LIMIT 1",
    [address],
  );
  assert.equal(rows.length, 1, "Expected one queued verification for synthetic registration");
  return revealVerificationCode(
    { digest: rows[0].digest, verificationCiphertext: rows[0].verification_ciphertext },
    process.env.ADTIS_DELIVERY_KEY,
  );
};
const raw = async (
  path,
  { cookie = "", slot, body, expected = 200, key = randomUUID() } = {},
) => {
  if(path==="/identity/register") body={phone:"85999990000",organization:"Instituição sintética",purpose:"Homologação de cadastro",...body};
  if(path==="/identity/accept") body={termsAccepted:true,privacyAcknowledged:true,...body};
  const response = await fetch(ctx.origin + "/api" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin: ctx.origin,
      cookie,
      ...(slot ? { "X-ADTIS-Account": slot } : {}),
      ...(body !== undefined
        ? { "Content-Type": "application/json", "Idempotency-Key": key }
        : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json();
  requests.push({ path, status: response.status, expected });
  assert.equal(
    response.status,
    expected,
    JSON.stringify(json) + " " + (ctx.lastError?.message || ""),
  );
  return { response, json };
};
try {
  const sa = await ctx.session("lsnADMIN");
  const protectedBefore = (
    await ctx.root.query(
      "SELECT password_hash,updated_at FROM adtis.admin_credential WHERE user_id='lsnADMIN'",
    )
  ).rows[0];
  worker = await ctx.target.client("app_worker");
  const messages = [];
  const deliver = persistentDeliveryWorker({
    query: (...args) => worker.query(...args),
    key: process.env.ADTIS_DELIVERY_KEY,
    origin: ctx.origin,
    transport: async (message) => messages.push(message),
  });
  await raw("/identity/register", {
    body: { email, name: "Cadastro supervisionado" },
    expected: 202,
  });
  let registrations = (
    await raw("/identity/registrations", { cookie: sa.cookie })
  ).json.items;
  let registration = registrations.find((r) => r.login === email);
  assert.equal(registration.state, "EMAIL_PENDING");
  assert.equal(registration.user_id, null);
  assert.ok(
    (await raw("/notifications", { cookie: sa.cookie })).json.items.some(
      (n) => n.kind === "REGISTRATION" && n.target === registration.id,
    ),
  );
  assert.equal(
    (
      await ctx.root.query(
        "SELECT count(*)::int n FROM identity.principal WHERE login=$1",
        [email],
      )
    ).rows[0].n,
    0,
  );
  pass("REGISTRATION_VISIBLE_TO_SUPERADMIN_BEFORE_EMAIL_VERIFICATION");
  const firstCode = await registrationCode(email);
  await deliver();
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, email);
  const token = messages[0].url.split("/").at(-1);
  assert.match(token, /^[a-f0-9]{64}$/);
  const unverified = await raw("/identity/accept", {
    body: { token, name: "Cadastro supervisionado", password, passwordConfirmation: password },
    expected: 403,
  });
  assert.equal(unverified.json.code, "EMAIL_VERIFICATION_REQUIRED");
  const verified = await raw("/identity/verify-email", {
    body: { token, email, code: firstCode },
  });
  assert.equal(verified.json.verified, true);
  const accepted = await raw("/identity/accept", {
    body: {
      token,
      name: "Cadastro supervisionado",
      password,
      passwordConfirmation: password,
    },
    expected: 201,
  });
  const uid = accepted.json.id;
  assert.equal(accepted.json.activationStatus, "PENDING_APPROVAL");
  await raw("/auth/login", {
    body: { username: email, password },
    expected: 401,
  });
  registration = (
    await raw("/identity/registrations", { cookie: sa.cookie })
  ).json.items.find((r) => r.login === email);
  assert.equal(registration.state, "PENDING_REVIEW");
  assert.ok(registration.verified_at);
  await raw("/identity/accounts/" + uid + "/state", {
    cookie: sa.cookie,
    body: {
      state: "ACTIVE",
      revision: 1,
      reason: "Ativação direta não pode contornar a análise",
    },
    expected: 409,
  });
  await raw("/identity/registrations/" + registration.id + "/review", {
    cookie: sa.cookie,
    body: {
      decision: "APPROVED",
      revision: registration.revision,
      reason: "Cadastro sintético validado pelo responsável",
    },
  });
  await raw("/identity/registrations/" + registration.id + "/review", {
    cookie: sa.cookie,
    body: {
      decision: "REJECTED",
      revision: registration.revision,
      reason: "Revisão obsoleta não deve ser aplicada",
    },
    expected: 409,
  });
  assert.equal(
    (
      await ctx.root.query(
        "SELECT count(*)::int n FROM identity.assignment WHERE user_id=$1",
        [uid],
      )
    ).rows[0].n,
    0,
  );
  pass(
    "VERIFIED_REGISTRATION_REQUIRES_REVIEW_AND_APPROVAL_GRANTS_NO_PERMISSIONS",
  );
  const own = await ctx.session(uid, "NONE");
  await raw("/identity/registrations", { cookie: own.cookie, expected: 403 });
  await raw("/identity/accounts", { cookie: own.cookie, expected: 403 });
  await raw("/identity/accounts/lsnADMIN/sessions", {
    cookie: own.cookie,
    expected: 403,
  });
  assert.equal(
    (
      await ctx.api.query(
        "SELECT has_table_privilege('app_api','identity.registration','SELECT') ok",
      )
    ).rows[0].ok,
    false,
  );
  pass("REGISTRATION_AND_LOGIN_DATA_DENIED_TO_UNAUTHORIZED_ACCOUNT");
  const former="u_"+randomUUID(), formerGrant=randomUUID();
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Outro Superadmin sintético','USUARIO',true)",[former]);
  await ctx.root.query("INSERT INTO identity.account_state(user_id,state) VALUES($1,'ACTIVE')",[former]);
  await ctx.root.query("INSERT INTO identity.assignment(id,user_id,role,actions,context,scope_type,issued_by,expires_at) VALUES($1,$2,'SUPERADMIN',ARRAY(SELECT action FROM identity.permission),'INTERNAL','GLOBAL','lsnADMIN','infinity')",[formerGrant,former]);
  const formerSession=await ctx.session(former);
  const note=randomUUID();await ctx.root.query("INSERT INTO workflow.notification(id,user_id,kind,target,dedupe) VALUES($1,$2,'REGISTRATION',$3,$4)",[note,former,registration.id,'synthetic-registration-'+note]);
  assert.ok((await raw("/notifications",{cookie:formerSession.cookie})).json.items.some(n=>n.id===note));
  await raw("/identity/grants/"+formerGrant+"/revoke",{cookie:sa.cookie,body:{}});
  assert.equal((await raw("/notifications",{cookie:formerSession.cookie})).json.items.some(n=>n.id===note),false);
  await raw("/notifications/"+note+"/read",{cookie:formerSession.cookie,body:{},expected:404});
  pass("REGISTRATION_NOTIFICATION_ACCESS_RECHECKED_AFTER_SUPERADMIN_REVOCATION");
  // Exact cookie selection, invalid selector, logout isolation, and legacy cookie all hit real SQL auth.
  const slotA = randomBytes(16).toString("hex"),
    slotB = randomBytes(16).toString("hex");
  const first = await raw("/auth/login", {
    slot: slotA,
    body: { username: "lsnADMIN", password: "Synthetic-only-password-12345" },
  });
  const cookieA = first.response.headers.get("set-cookie").split(";")[0];
  const second = await raw("/auth/login", {
    cookie: cookieA,
    slot: slotB,
    body: { username: email, password },
  });
  const jar =
    cookieA + "; " + second.response.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await raw("/session", { cookie: jar, slot: slotA })).json.actor.id,
    "lsnADMIN",
  );
  assert.equal(
    (await raw("/session", { cookie: jar, slot: slotB })).json.actor.id,
    uid,
  );
  assert.equal(
    (await raw("/auth/accounts", { cookie: jar })).json.items.length,
    2,
  );
  await raw("/session", {
    cookie: jar,
    slot: randomBytes(16).toString("hex"),
    expected: 401,
  });
  await raw("/auth/logout", { cookie: jar, slot: slotB, body: {} });
  await raw("/session", { cookie: jar, slot: slotB, expected: 401 });
  assert.equal(
    (await raw("/session", { cookie: jar, slot: slotA })).json.actor.id,
    "lsnADMIN",
  );
  assert.equal(
    (await raw("/session", { cookie: sa.cookie })).json.actor.id,
    "lsnADMIN",
  );
  pass("REAL_SQL_MULTI_ACCOUNT_LOGIN_LOGOUT_AND_LEGACY_SESSION_ISOLATION");
  const account = (
    await raw("/identity/accounts?q=" + encodeURIComponent(email), {
      cookie: sa.cookie,
    })
  ).json.items.find((a) => a.id === uid);
  assert.equal(account.login, email);
  assert.ok(account.lastAccessAt);
  assert.ok(account.activeSessionCount >= 1);
  assert.equal(account.registrationState, "APPROVED");
  const metadata = (
    await raw("/identity/accounts/" + uid + "/sessions", { cookie: sa.cookie })
  ).json;
  assert.ok(metadata.items.length >= 2);
  assert.equal(
    /password|token|digest|cookie/i.test(JSON.stringify(metadata)),
    false,
  );
  pass("ADMINISTRATIVE_LOGIN_METADATA_CONTAINS_NO_PASSWORD_OR_SESSION_SECRET");
  const key = randomUUID();
  const recovery = () =>
    raw("/identity/accounts/" + uid + "/recovery", {
      cookie: sa.cookie,
      key,
      body: { reason: "Titular solicitou auxílio para recuperar o acesso" },
      expected: 202,
    });
  await recovery();
  assert.equal(
    (await recovery()).response.headers.get("Idempotency-Replayed"),
    "true",
  );
  assert.equal(
    (
      await ctx.root.query(
        "SELECT password_hash FROM adtis.admin_credential WHERE user_id=$1",
        [uid],
      )
    ).rows[0].password_hash.startsWith("scrypt$"),
    true,
  );
  await deliver();
  assert.equal(messages.length, 2);
  assert.equal(messages[1].to, email);
  assert.equal(messages[1].subject, "Recuperação SICE_WORKSPACE");
  const recovered = "Synthetic-recovered-password-67890";
  await raw("/identity/accept", {
    body: {
      token: messages[1].url.split("/").at(-1),
      password: recovered,
      passwordConfirmation: recovered,
    },
    expected: 201,
  });
  await raw("/identity/accept", {
    body: {token: messages[1].url.split("/").at(-1),password: recovered,passwordConfirmation: recovered},
    expected:409,
  });
  await raw("/session", { cookie: own.cookie, expected: 401 });
  ctx.tick();
  await raw("/auth/login", {
    body: { username: email, password },
    expected: 401,
  });
  await raw("/auth/login", {
    slot: randomBytes(16).toString("hex"),
    body: { username: email, password: recovered },
  });
  await raw("/identity/accounts/lsnADMIN/recovery", {
    cookie: sa.cookie,
    body: { reason: "Conta protegida nunca admite esta recuperação" },
    expected: 403,
  });
  assert.deepEqual(
    (
      await ctx.root.query(
        "SELECT password_hash,updated_at FROM adtis.admin_credential WHERE user_id='lsnADMIN'",
      )
    ).rows[0],
    protectedBefore,
  );
  await raw("/identity/accounts/" + uid + "/recovery", {
    cookie: sa.cookie,
    key,
    body: { reason: "Corpo divergente não pode reutilizar a operação" },
    expected: 409,
  });
  await ctx.root.query(
    "UPDATE identity.session_security SET recent_auth_at=now()-interval '6 minutes' WHERE token_hash=$1",
    [sa.digest],
  );
  await raw("/identity/accounts/" + uid + "/recovery", {
    cookie: sa.cookie,
    key,
    body: { reason: "Titular solicitou auxílio para recuperar o acesso" },
    expected: 403,
  });
  await assert.rejects(
    ctx.sql("lsnADMIN", sa.digest, (c) =>
      c.query("SELECT * FROM identity.cached_response($1,$2)", [
        "POST /api/identity/accounts/" + uid + "/recovery",
        key,
      ]),
    ),
    (e) => e.code === "42501",
  );
  await raw("/auth/reauthenticate", {
    cookie: sa.cookie,
    body: { password: "Synthetic-only-password-12345" },
  });
  pass(
    "ASSISTED_RECOVERY_OWNER_ONLY_ONE_USE_IDEMPOTENCY_AND_LSNADMIN_PROTECTION",
  );
  // Real browser: two tabs share a cookie jar but keep different selected accounts.
  ctx.tick();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    }),
    rootPage = await context.newPage(),
    userPage = await context.newPage();
  const login = async (page, username, pw, freshSlot = false) => {
    await page.goto(ctx.origin);
    // A browser context shares cookies. An independent account must select
    // a different slot rather than overwriting the authenticated legacy cookie.
    if (freshSlot) {
      await page.evaluate(slot => sessionStorage.setItem("adtis-account-tab-v1", slot), randomBytes(16).toString("hex"));
      await page.reload();
    }
    const form = page.locator("form#adtis-live-login");
    await form.getByLabel("Identidade institucional", { exact: true }).fill(username);
    await form.getByLabel("Senha", { exact: true }).fill(pw);
    const response = await captureLogin(page);
    await form.getByRole("button", { name: "Entrar no sistema", exact: true }).click();
    const result=await response.promise;assert.equal(result.status,200);
    await finishBrowserMfa(ctx,page,result.json,username);
    await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready" ||
      ["ready", "context"].includes(document.body?.dataset.portalState));
  };
  const identity = (page) =>
    page.evaluate(async () => {
      const r = await fetch("/api/session", {
        headers: {
          "X-ADTIS-Account":
            sessionStorage.getItem("adtis-account-tab-v1") || "legacy",
        },
      });
      return { status: r.status, data: await r.json() };
    });
  await login(rootPage, "lsnADMIN", "Synthetic-only-password-12345");
  // Do not confuse removal of the previous document's login overlay with
  // readiness of the new authenticated document and its embedded panels.
  await rootPage.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  assert.equal((await identity(rootPage)).data.actor.id, "lsnADMIN");
  const peopleFrame = rootPage.frameLocator("#adtis-superadmin-frame");
  try {
    await rootPage.getByRole("link", { name: "Gestão de Pessoas", exact: true }).click();
    await rootPage.locator("#gestao-de-pessoas").waitFor({state:"visible"});
    await peopleFrame.getByRole("heading", { name: "Gestão de pessoas", exact: true }).waitFor();
  } catch (error) {
    const state = await rootPage.evaluate(() => {
      const panel = document.getElementById("gestao-de-pessoas");
      const frame = document.getElementById("adtis-superadmin-frame");
      const doc = frame?.contentDocument;
      return {hash:location.hash, root:window.ADTIS_BRIDGE_STATUS, panelHidden:panel?.hidden,
        framePath:frame?.contentWindow?.location.pathname, frameStatus:frame?.contentWindow?.ADTIS_BRIDGE_STATUS,
        gate:doc?.documentElement.dataset.adtisAccess,
        heading:doc?.querySelector(".gp-banner h1")?.textContent,
        gateVisible:doc?.getElementById("adtisAccessGate")?.getBoundingClientRect().height>0,
        overlay:!!doc?.getElementById("adtis-live-veil")};
    }).catch(() => ({diagnostic:"unavailable"}));
    console.error("PEOPLE_FRAME_STATE", JSON.stringify(state));
    await rootPage.screenshot({path:artifactPath("people-frame-failure.png"),animations:"disabled"}).catch(()=>{});
    throw error;
  }
  await login(userPage, email, recovered, true);
  assert.equal((await identity(rootPage)).data.actor.id, "lsnADMIN");
  assert.equal((await identity(userPage)).data.actor.id, uid);
  await rootPage.reload();
  await rootPage.getByRole("link", { name: "Gestão de Pessoas", exact: true }).waitFor();
  assert.equal((await identity(rootPage)).data.actor.id, "lsnADMIN");
  await userPage.waitForFunction(()=>["ready","context"].includes(document.body?.dataset.portalState));
  await userPage.getByRole("button", { name: "Sair da conta", exact: true }).click();
  await userPage.locator('form#adtis-live-login input[name="username"]').waitFor();
  assert.equal((await identity(rootPage)).data.actor.id, "lsnADMIN");
  assert.equal((await identity(userPage)).status, 401);
  pass("BROWSER_TWO_TABS_RELOAD_AND_LOGOUT_PRESERVE_OTHER_ACCOUNT");
  // Select the same existing root session in the other tab, then add a new account.
  // A new login must allocate a fresh slot even when both tabs began with the same selector.
  await userPage.getByText("Contas neste navegador", { exact: true }).click();
  await userPage
    .getByRole("button", { name: /Superadmin sintético.*Abrir nesta aba/ })
    .click();
  await userPage
    .getByRole("link", { name: "Gestão de Pessoas", exact: true })
    .waitFor();
  await userPage.getByText("Contas neste navegador", { exact: true }).click();
  await userPage
    .getByRole("button", { name: "Adicionar outra conta", exact: true })
    .click();
  const add = userPage.getByRole("dialog", {
    name: "Adicionar outra conta",
    exact: true,
  });
  await add.getByLabel("Usuário", { exact: true }).fill(email);
  await add.getByLabel("Senha", { exact: true }).fill(recovered);
  await add.getByRole("button", { name: "Confirmar", exact: true }).click();
  await add.waitFor({ state: "hidden" });
  await userPage.waitForFunction(() => ["ready", "context"].includes(document.body?.dataset.portalState));
  assert.equal((await identity(rootPage)).data.actor.id, "lsnADMIN");
  assert.equal((await identity(userPage)).data.actor.id, uid);
  pass("BROWSER_SWITCH_SHARED_SESSION_THEN_ADD_ACCOUNT_ALLOCATES_NEW_SLOT");
  // Keep account.read after removing SUPERADMIN: old account/session data must still disappear.
  const limitedLogin="limited.review." + randomUUID().replaceAll("-", "") + "@adtis.org.br", parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND parent_id IS NULL LIMIT 1")).rows[0].id;
  await ctx.root.query("INSERT INTO identity.principal(user_id,login) VALUES($1,$2)",[former,limitedLogin]);
  const {hashPassword}=await import("../server/password.mjs");
  await ctx.root.query("INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",[former,await hashPassword(password)]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by,expires_at) VALUES($1,'ADMIN_DELEGADO',ARRAY['account.read'],'INTERNAL','GLOBAL',$2,'lsnADMIN','infinity')",[former,parent]);
  const elevatedGrant=randomUUID();await ctx.root.query("INSERT INTO identity.assignment(id,user_id,role,actions,context,scope_type,issued_by,expires_at) VALUES($1,$2,'SUPERADMIN',ARRAY(SELECT action FROM identity.permission),'INTERNAL','GLOBAL','lsnADMIN','infinity')",[elevatedGrant,former]);
  const companyId = randomUUID();
  await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Empresa do cenário de contextos','Teste','Fortaleza')", [companyId]);
  await ctx.root.query("INSERT INTO identity.membership(user_id,startup_id,reference) VALUES($1,$2,$2)", [former, companyId]);
  await ctx.root.query(
    "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES($1,'GESTOR_STARTUP',ARRAY['enterprise.profile.read'],'ENTERPRISE','STARTUP',$2,$2,$3,'lsnADMIN')",
    [former, companyId, parent],
  );
  const limitedPage = await context.newPage();
  captureBrowser = observeBrowserSession(limitedPage, "cadastro-autoridade-navegador");
  ctx.tick();
  await login(limitedPage, limitedLogin, password, true);
  await limitedPage.waitForURL("**/pages/portal-empresa.html");
  const beforeSelection = (await identity(limitedPage)).data;
  assert.equal(beforeSelection.activeContext.type, "NONE");
  assert.deepEqual(beforeSelection.assignments.map(a => a.role).sort(), ["ADMIN_DELEGADO", "GESTOR_STARTUP", "SUPERADMIN"]);
  assert.deepEqual(beforeSelection.contexts.map(c => c.type).sort(), ["ENTERPRISE", "INTERNAL"]);
  await limitedPage.getByRole("button", { name: "Outra empresa", exact: true }).click();
  await limitedPage.getByRole("heading", { name: "Empresa do cenário de contextos", exact: true }).waitFor();
  const enterpriseSelection = (await identity(limitedPage)).data;
  assert.deepEqual(enterpriseSelection.activeContext, { type: "ENTERPRISE", startupId: companyId });
  assert.ok(enterpriseSelection.capabilities.every(capability => capability.context === "ENTERPRISE"));
  await limitedPage.getByRole("button", { name: "Ambiente interno", exact: true }).click();
  await limitedPage.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  assert.equal((await identity(limitedPage)).data.activeContext.type, "INTERNAL");
  await limitedPage.getByRole("link", { name: "Gestão de Pessoas", exact: true }).click();
  const limitedPeople = limitedPage.frameLocator("#adtis-superadmin-frame");
  await limitedPeople.getByRole("heading", { name: "Gestão de pessoas", exact: true }).waitFor();
  await limitedPeople.getByRole("tab", { name: /Solicitações/ }).waitFor();
  await limitedPeople.getByRole("tab", { name: /Pessoas e convites/ }).click();
  const otherAccount = limitedPeople.getByRole("row").filter({ hasText: email });
  await otherAccount.waitFor();
  await otherAccount.getByRole("button", { name: /Detalh|Visualiz|Consultar|Ver conta/ }).click();
  const privateDialog = limitedPeople.getByRole("dialog").filter({ hasText: email });
  await privateDialog.waitFor();
  await captureBrowser("antes");
  await raw("/identity/grants/" + elevatedGrant + "/revoke", { cookie: sa.cookie, body: {} });
  const reloaded = limitedPage.waitForEvent("domcontentloaded");
  await limitedPage.evaluate(() => dispatchEvent(new CustomEvent("adtis:authorization-changed")));
  await reloaded;
  await limitedPage.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  assert.equal(await limitedPage.locator("#visao-geral").isVisible(), false);
  await limitedPage.getByRole("link", { name: "Gestão de Pessoas", exact: true }).click();
  await limitedPeople.getByRole("row").filter({ hasText: limitedLogin }).waitFor();
  assert.equal(await limitedPeople.getByRole("tab", { name: /Solicitações/ }).isVisible(), false);
  assert.equal(await otherAccount.count(), 0);
  assert.equal(await privateDialog.count(), 0);
  assert.equal(await limitedPeople.locator("body").textContent().then(text => text.includes(email)), false);
  const afterRevocation = (await identity(limitedPage)).data;
  assert.equal(afterRevocation.actor.id, former);
  assert.equal(afterRevocation.activeContext.type, "INTERNAL");
  assert.deepEqual(afterRevocation.capabilities.map(c => c.action), ["account.read"]);
  assert.equal((await identity(rootPage)).data.actor.id, "lsnADMIN");
  pass("BROWSER_AUTHORITY_NARROWING_CLEARS_CACHED_ACCOUNT_AND_LOGIN_DATA");
  await captureBrowser("depois");
  await limitedPage.getByRole("button", { name: "Contas neste navegador", exact: true }).click();
  await limitedPage.getByRole("button", { name: "Trocar ambiente", exact: true }).click();
  await limitedPage.waitForURL("**/pages/portal-empresa.html");
  await limitedPage.getByRole("button", { name: "Voltar ao ambiente interno", exact: true }).click();
  await limitedPage.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
  assert.equal((await identity(limitedPage)).data.activeContext.type, "INTERNAL");
  pass("BROWSER_MULTIPLE_CONTEXTS_KEEP_SERVER_SELECTED_ENVIRONMENT_AND_ISOLATED_ADMIN_TAB");
  await limitedPage.close();
  captureBrowser = undefined;
  // Integrated registration verifies the code on the same page before administrative review.
  const signup = await context.newPage(),
    secondEmail = "signup." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
  await signup.goto(ctx.origin);
  await signup.getByRole("link", { name: "Solicitar cadastro", exact: true }).waitFor();
  await signup.screenshot({path:artifactPath("cadastro-entrada.png"),animations:"disabled"});
  await signup.getByRole("link", { name: "Solicitar cadastro", exact: true }).click();
  await signup
    .getByLabel("Nome completo", { exact: true })
    .fill("Segundo cadastro supervisionado");
  await signup.getByLabel("Identidade institucional", { exact: true }).fill(secondEmail);
  await signup.getByLabel("Telefone",{exact:true}).fill("85999990000");
  await signup.getByLabel("Instituição ou organização",{exact:true}).fill("Instituição de teste");
  await signup.getByLabel("Finalidade da solicitação",{exact:true}).fill("Homologação de acesso institucional");
  await signup
    .getByRole("button", { name: "Continuar para verificação", exact: true })
    .click();
  await signup
    .getByRole("heading", { name: "Confirme seu e-mail", exact: true })
    .waitFor();
  await rootPage.getByRole("link", { name: "Gestão de Pessoas", exact: true }).click();
  await peopleFrame.getByRole("tab", { name: /Solicitações/ }).click();
  await peopleFrame
    .getByRole("button", { name: "Atualizar solicitações", exact: true })
    .click();
  const filters = peopleFrame.getByRole("navigation", { name: "Filtrar solicitações por situação" });
  const row = peopleFrame.locator("#pageRequests .request-person-card").filter({ hasText: secondEmail });
  const state = row.locator(".request-person-state");
  await filters.getByRole("button", { name: /^E-mail pendente/ }).click();
  await state.getByText("E-mail pendente", { exact: true }).waitFor();
  assert.equal(
    await row
      .getByRole("button", { name: /^(Analisar|Recusar)$/ })
      .count(),
    0,
  );
  const secondCode = await registrationCode(secondEmail);
  await deliver();
  const message = messages.find((m) => m.to === secondEmail);
  assert.ok(message);
  assert.equal(new URL(signup.url()).pathname,"/pages/acesso.html");
  await signup.getByLabel("Código de verificação", { exact: true }).fill(secondCode);
  await signup.getByRole("button", { name: "Verificar código", exact: true }).click();
  await signup.getByLabel("Nova senha", { exact: true }).fill(password);
  await signup.getByLabel("Confirme a nova senha", { exact: true }).fill(password);
  await signup.getByLabel("Aceito os termos de uso",{exact:true}).check();
  await signup.getByLabel("Li a política de privacidade",{exact:true}).check();
  await signup.getByRole("button", { name: "Confirmar senha", exact: true }).click();
  await signup.getByRole("heading", { name: "Solicitação concluída", exact: true }).waitFor();
  await signup.getByText("Aguarde a aprovação administrativa", { exact: false }).waitFor();
  await peopleFrame
    .getByRole("button", { name: "Atualizar solicitações", exact: true })
    .click();
  await filters.getByRole("button", { name: /^Pendentes/ }).click();
  await state.getByText("Pendente", { exact: true }).waitFor();
  await row.getByRole("button", { name: "Analisar", exact: true }).click();
  const review = peopleFrame.getByRole("dialog", { name: "Aprovar cadastro", exact: true });
  await review.getByLabel("Justificativa administrativa", { exact: true })
    .fill("Cadastro verificado e aprovado pelo Superadmin sintético");
  await review.getByLabel("Confirme sua senha administrativa", { exact: true })
    .fill("Synthetic-only-password-12345");
  await review.getByRole("button", { name: "Aprovar cadastro", exact: true }).click();
  await review.waitFor({ state: "hidden" });
  await filters.getByRole("button", { name: /^Aprovadas/ }).click();
  await state.getByText("Aprovada", { exact: true }).waitFor();
  const popup = rootPage.getByRole("button", {
    name: "Fechar mensagem de inovação",
    exact: true,
  });
  if (await popup.isVisible()) await popup.click();
  await rootPage.locator(".table-scroll").evaluateAll((nodes) =>
    nodes.forEach((node) => {
      node.scrollLeft = 0;
    }),
  );
  for (const width of [1440, 900, 390]) {
    await rootPage.setViewportSize({ width, height: 1000 });
    assert.ok(
      await rootPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await rootPage.screenshot({
      path: artifactPath("cadastros-" + width + ".png"),
      fullPage: false,
      animations: "disabled",
    });
  }
  pass(
    "BROWSER_REGISTRATION_EMAIL_VERIFICATION_REVIEW_AND_APPROVAL_AT_THREE_WIDTHS",
  );
  const rejectedEmail = "rejected." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
  await raw("/identity/register", {
    body: { email: rejectedEmail, name: "Cadastro sintético rejeitado" },
    expected: 202,
  });
  const rejectedCode = await registrationCode(rejectedEmail);
  await deliver();
  const rejectedMail = messages.find((m) => m.to === rejectedEmail);
  assert.ok(rejectedMail);
  await raw("/identity/verify-email", {
    body: { token: rejectedMail.url.split("/").at(-1), email: rejectedEmail, code: rejectedCode },
  });
  const rejected = await raw("/identity/accept", {
    body: {
      token: rejectedMail.url.split("/").at(-1),
      name: "Cadastro sintético rejeitado",
      password,
      passwordConfirmation: password,
    },
    expected: 201,
  });
  const pending = (
    await raw("/identity/registrations", { cookie: sa.cookie })
  ).json.items.find((r) => r.login === rejectedEmail);
  await raw("/identity/registrations/" + pending.id + "/review", {
    cookie: sa.cookie,
    body: {
      decision: "REJECTED",
      revision: pending.revision,
      reason: "Cadastro recusado após análise administrativa sintética",
    },
  });
  ctx.tick();
  await raw("/auth/login", {
    body: { username: rejectedEmail, password },
    expected: 401,
  });
  assert.equal(
    (
      await ctx.root.query(
        "SELECT state FROM identity.account_state WHERE user_id=$1",
        [rejected.json.id],
      )
    ).rows[0].state,
    "DISABLED",
  );
  pass("REJECTED_SELF_REGISTRATION_CANNOT_LOGIN");
  await context.close();
} finally {
  await captureBrowser?.();
  await browser?.close();
  await worker?.end();
  await writeFile(
    artifactPath("CADASTROS-SESSOES.json"),
    JSON.stringify(
      {
        proof: ctx.target.inspect(),
        results,
        requests,
        secretsRecorded: false,
        deliveryTransport: "captured-in-memory",
      },
      null,
      2,
    ),
  );
  await ctx.close();
}
