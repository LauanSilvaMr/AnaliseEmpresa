// End-to-end real PostgreSQL test (isolated disposable container) for V4 invitation flow:
// Superadmin creates ADMIN_DELEGADO, ANALISTA, and GESTOR_STARTUP WITHOUT client parentId,
// verifies email codes, sets passwords, logs in (including MFA when required), tests authorized
// operations + cross-tenant/privilege escalation blocks, and verifies audit log entries.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { captureLogin, finishBrowserMfa } from "./mfa-fixtures.mjs";
import { persistentDeliveryWorker } from "../server/delivery-worker.mjs";
import { revealSecret, revealVerificationCode } from "../server/delivery-secrets.mjs";
import { totp } from "../server/mfa-crypto.mjs";

const fromBase32Hex = (str) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const out = [];
  for (const ch of String(str).toUpperCase().replace(/=+$/, "")) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out).toString("hex");
};

const ctx = await testRuntime(process.argv[2]);
const strongPassword = "Adtis-Invite-Test-2026!";

try {
  const adminSess = await ctx.session("lsnADMIN", "INTERNAL");
  const s1Id = randomUUID();
  const s2Id = randomUUID();

  // Create two real startups in PostgreSQL
  await ctx.root.query(
    "INSERT INTO adtis.startup(id, name, sector, city, payload) VALUES ($1, 'BioNorte Inovação', 'Biotecnologia', 'Fortaleza', '{}'), ($2, 'SertãoTech Ltda', 'Energia Limpa', 'Sobral', '{}')",
    [s1Id, s2Id],
  );

  // Security rejections BEFORE valid invitations
  await ctx.request("/identity/invitations", {
    cookie: adminSess.cookie,
    method: "POST",
    body: {
      login: "empresa-sem-startup@adtis.org.br",
      fullName: "Empresa Sem Vínculo",
      role: "GESTOR_STARTUP",
      context: "ENTERPRISE",
      actions: ["enterprise.profile.read"],
    },
    expected: 422,
  });

  await ctx.request("/identity/invitations", {
    cookie: adminSess.cookie,
    method: "POST",
    body: {
      login: "parent-forjado@adtis.org.br",
      fullName: "Parent Forjado",
      role: "ANALISTA",
      context: "INTERNAL",
      parentId: randomUUID(),
      actions: ["startup.read"],
    },
    expected: 403,
  });

  await ctx.request("/identity/invitations", {
    cookie: adminSess.cookie,
    method: "POST",
    body: {
      login: "tentativa-superadmin@adtis.org.br",
      fullName: "Direto Superadmin",
      role: "SUPERADMIN",
      context: "INTERNAL",
      actions: ["startup.read"],
    },
    expected: 403,
  });

  await ctx.request("/identity/invitations", {
    cookie: adminSess.cookie,
    method: "POST",
    body: {
      login: "acao-interna-em-empresa@adtis.org.br",
      fullName: "Ação Cruzada",
      role: "GESTOR_STARTUP",
      context: "ENTERPRISE",
      startupId: s1Id,
      actions: ["document.read"],
    },
    expected: 403,
  });

  const profiles = [
    {
      label: "ADMIN_DELEGADO",
      login: `delegado.${randomUUID().slice(0, 8)}@adtis.org.br`,
      fullName: "Admin Delegado Teste",
      role: "ADMIN_DELEGADO",
      context: "INTERNAL",
      startupId: null,
      actions: ["startup.read", "evaluation.read", "account.read", "invitation.create", "role.grant"],
    },
    {
      label: "ANALISTA",
      login: `analista.${randomUUID().slice(0, 8)}@adtis.org.br`,
      fullName: "Analista Geral Teste",
      role: "ANALISTA",
      context: "INTERNAL",
      startupId: null,
      actions: ["startup.read", "evaluation.read", "captacao.read", "workflow.read", "document.read"],
    },
    {
      label: "GESTOR_STARTUP",
      login: `gestor.${randomUUID().slice(0, 8)}@adtis.org.br`,
      fullName: "Gestora BioNorte",
      role: "GESTOR_STARTUP",
      context: "ENTERPRISE",
      startupId: s1Id,
      actions: ["enterprise.profile.read", "enterprise.profile.write", "enterprise.workflow.read", "enterprise.results.read"],
    },
  ];

  const worker = await ctx.target.client("app_worker");
  const inbox = new Map();
  try {
    const deliver = persistentDeliveryWorker({
      query: (...args) => worker.query(...args),
      key: process.env.ADTIS_DELIVERY_KEY,
      origin: ctx.origin,
      provider: "resend",
      transport: async (msg) => {
        inbox.set(msg.to, msg);
        return { accepted: true, providerMessageId: randomUUID() };
      },
    });

    for (const p of profiles) {
      // Create invitation WITHOUT parentId -> server resolves & validates!
      await ctx.request("/identity/invitations", {
        cookie: adminSess.cookie,
        method: "POST",
        body: {
          login: p.login,
          fullName: p.fullName,
          role: p.role,
          context: p.context,
          startupId: p.startupId,
          actions: p.actions,
          administrativeNotes: `Teste real isolado para ${p.label}`,
        },
        expected: 202,
      });

      const delivered = await deliver();
      assert.equal(delivered, true, `Expected email delivery for ${p.label}`);

      const emailMsg = inbox.get(p.login);
      assert.ok(emailMsg?.url && emailMsg?.code, `Expected synthetic email URL + verification code for ${p.login}`);
      const token = emailMsg.url.split("/").pop();
      const code = emailMsg.code;

      const tokenRows = (
        await ctx.root.query(
          "SELECT digest FROM identity.access_token WHERE login = $1 ORDER BY created_at DESC LIMIT 1",
          [p.login],
        )
      ).rows;
      assert.equal(tokenRows.length, 1);

      // Verify email code
      await ctx.request("/identity/verify-email", {
        method: "POST",
        body: { token, email: p.login, code },
        expected: 200,
      });

      // Accept invitation and define password
      const accepted = await ctx.request("/identity/accept", {
        method: "POST",
        body: {
          token,
          password: strongPassword,
          passwordConfirmation: strongPassword,
          name: p.fullName,
          termsAccepted: true,
          privacyAcknowledged: true,
        },
        expected: 201,
      });
      assert.equal(accepted.json.activationStatus, "ACTIVE");

      // Real login via /api/auth/login
      const loginRes = await ctx.request("/auth/login", {
        method: "POST",
        body: { username: p.login, password: strongPassword },
        expected: 200,
      });
      const userCookie = loginRes.response.headers.get("set-cookie")?.split(";")[0];
      assert.ok(userCookie, `Session cookie missing for ${p.label}`);

      if (loginRes.json.mfaRequired) {
        const setup = await ctx.request("/auth/mfa/setup", {
          cookie: userCookie,
          method: "POST",
          body: {},
          expected: 200,
        });
        await ctx.request("/auth/mfa/verify", {
          cookie: userCookie,
          method: "POST",
          body: { code: totp(fromBase32Hex(setup.json.secret)) },
          expected: 200,
        });
      }

      // Context selection matches real dashboard behavior
      await ctx.request("/identity/context", {
        cookie: userCookie,
        method: "POST",
        body: { type: p.context, startupId: p.startupId },
        expected: 200,
      });

      const sess = await ctx.request("/session", { cookie: userCookie, expected: 200 });
      assert.equal(sess.json.activeContext?.type, p.context);
      assert.ok(Array.isArray(sess.json.capabilities) && sess.json.capabilities.length > 0);

      if (p.role === "ADMIN_DELEGADO") {
        await ctx.request("/identity/accounts?limit=10", { cookie: userCookie, expected: 200 });
        await ctx.request("/analytics/overview", { cookie: userCookie, expected: 403 });
      } else if (p.role === "ANALISTA") {
        await ctx.request("/startups", { cookie: userCookie, expected: 200 });
        await ctx.request("/filho/analitica", { cookie:userCookie,expected:200 });
        await ctx.request("/analytics/child-alerts", { cookie:userCookie,expected:200 });
        await ctx.request("/analytics/child-alerts/sync", { cookie:userCookie,method:"POST",body:{},expected:403 });
        await ctx.request("/analytics/email/overview", { cookie:userCookie,expected:403 });
        await ctx.request("/analytics/child-questions/reset", { cookie:userCookie,method:"POST",body:{},expected:403 });
        await ctx.request("/identity/accounts?limit=10", { cookie: userCookie, expected: 403 });
        await ctx.request("/identity/invitations", {
          cookie: userCookie,
          method: "POST",
          body: {
            login: "escalada@adtis.org.br",
            fullName: "Escalada",
            role: "ANALISTA",
            context: "INTERNAL",
            actions: ["startup.read"],
          },
          expected: 403,
        });
      } else if (p.role === "GESTOR_STARTUP") {
        await ctx.request(`/enterprise/startups/${s1Id}/profile`, {
          cookie: userCookie,
          expected: 200,
        });
        await ctx.request("/filho/analitica", { cookie:userCookie,expected:403 });
        await ctx.request("/analytics/child-alerts", { cookie:userCookie,expected:403 });
        await ctx.root.query("INSERT INTO workflow.plan(startup_id,startup_reference,title,route,reason,owner_id) SELECT $1,$1,'Plano sintético '||n,'Nutrir','Verificação de contagem real','lsnADMIN' FROM generate_series(1,2) n",[s1Id]);
        const panel=await ctx.request("/portal/client-panel", {
          cookie: userCookie,
          expected: 200,
        });
        assert.equal(panel.json.company?.name,'BioNorte Inovação','portal uses selected authenticated enterprise context');
        assert.equal(panel.json.action_plan?.active_plans,2,'plan count must not be inferred from a limited task list');
        // A required projection failure must not masquerade as an empty successful panel.
        await ctx.root.query('ALTER TABLE workflow.task RENAME TO task_isolated_unavailable');
        try {
          const unavailable=await ctx.request('/portal/client-panel',{cookie:userCookie});
          assert.equal(unavailable.response.status,500,'portal must expose unavailable PostgreSQL projection');
        } finally {
          await ctx.root.query('ALTER TABLE workflow.task_isolated_unavailable RENAME TO task');
        }

        // Cross-tenant isolation: must NOT read startup 2, switch to startup 2, or access internal accounts!
        const crossTenantProfile = await ctx.request(`/enterprise/startups/${s2Id}/profile`, {
          cookie: userCookie,
        });
        assert.ok([403, 404].includes(crossTenantProfile.response.status));
        await ctx.request("/identity/context", {
          cookie: userCookie,
          method: "POST",
          body: { type: "ENTERPRISE", startupId: s2Id },
          expected: 403,
        });
        await ctx.request("/identity/accounts?limit=10", {
          cookie: userCookie,
          expected: 403,
        });
      }
      console.log(`PASS PROFILE_INVITE_LIFECYCLE: ${p.label} (${p.login})`);
    }

    // Real Playwright browser E2E: Superadmin emits UI invites in React PeopleGovernanceHub,
    // synthetic worker delivers token + code, each profile activates via #acesso/invite/<token>,
    // logs in via /pages/acesso.html + MFA, and validates allowed views + isolation.
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await adminContext.addCookies([
        { name: "adtis_session", value: adminSess.cookie.slice("adtis_session=".length), url: ctx.origin },
      ]);
      await adminContext.route("https://fonts.googleapis.com/**", (r) => r.abort());
      await adminContext.route("https://fonts.gstatic.com/**", (r) => r.abort());
      const adminPage = await adminContext.newPage();
      adminPage.setDefaultTimeout(15000);
      adminPage.setDefaultNavigationTimeout(20000);

      await adminPage.goto(`${ctx.origin}/web-analytics/index.html?tab=people_governance`, { waitUntil: "domcontentloaded" });
      await adminPage.getByRole("tab", { name: /Convidar Usuário/ }).click();

      const browserProfiles = [
        { role: "ADMIN_DELEGADO", fullName: "Admin Delegado UI", login: `ui.delegado.${randomUUID().slice(0, 8)}@adtis.org.br`, startupId: null },
        { role: "ANALISTA", fullName: "Analista Geral UI", login: `ui.analista.${randomUUID().slice(0, 8)}@adtis.org.br`, startupId: null },
        { role: "GESTOR_STARTUP", fullName: "Gestora BioNorte UI", login: `ui.gestor.${randomUUID().slice(0, 8)}@adtis.org.br`, startupId: s1Id },
      ];

      for (const bp of browserProfiles) {
        ctx.tick();
        await adminPage.getByPlaceholder("nome.sobrenome@adtis.org.br").fill(bp.login);
        await adminPage.getByPlaceholder("Nome completo").fill(bp.fullName);
        await adminPage.getByLabel("Perfil e Contexto do convite").selectOption(bp.role);
        if (bp.startupId) {
          const startupSelect = adminPage.getByLabel("Empresa associada ao convite");
          await startupSelect.locator(`option[value="${bp.startupId}"]`).waitFor({ state: "attached" });
          await startupSelect.selectOption(bp.startupId);
        }
        await adminPage.getByPlaceholder("Motivo institucional da concessão...").fill(`Homologação navegador V4 · ${bp.role}`);
        await adminPage.getByRole("button", { name: "Registrar convite oficial", exact: true }).click();
        await adminPage.getByText(new RegExp(`Convite para ${bp.login.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} registrado`)).waitFor();

        assert.equal(await deliver(), true, `Expected email delivery for browser invite ${bp.role}`);
        const mail = inbox.get(bp.login);
        assert.ok(mail?.url && mail?.code, `Expected synthetic invite URL and code for ${bp.login}`);

        const userContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await userContext.route("https://fonts.googleapis.com/**", (r) => r.abort());
        await userContext.route("https://fonts.gstatic.com/**", (r) => r.abort());
        const userPage = await userContext.newPage();
        userPage.setDefaultTimeout(15000);
        userPage.setDefaultNavigationTimeout(20000);
        const browserFailures=[];
        userPage.on('response',async response=>{if(response.status()>=400 && new URL(response.url()).pathname.startsWith('/api/')){const body=await response.json().catch(()=>null);browserFailures.push({path:new URL(response.url()).pathname,status:response.status(),code:body?.code});}});
        try {
          const activation=userPage.locator('#adtis-access-stage');
          await userPage.goto(mail.url, { waitUntil: "domcontentloaded" });
          await userPage.waitForFunction(() => document.body.dataset.accessStage === "email");
          await activation.getByLabel("E-mail", { exact: true }).fill(bp.login);
          await activation.getByLabel("Código de verificação", { exact: true }).fill(mail.code);
          await activation.getByRole("button", { name: "Verificar código", exact: true }).click();

          await userPage.waitForFunction(() => document.body.dataset.accessStage === "password");
          await activation.getByLabel("Nova senha", { exact: true }).fill(strongPassword);
          await activation.getByLabel("Confirme a nova senha", { exact: true }).fill(strongPassword);
          const accessInfo=(await ctx.request('/identity/access-info',{method:'POST',body:{token:mail.url.split('/').pop()},expected:200})).json;
          assert.equal(accessInfo.requiresConsent,false,'administrative invites follow invitation policy; self-registration consent is tested separately');
          assert.equal(await activation.getByRole('checkbox').count(),0);
          await activation.getByRole("button", { name: "Confirmar senha", exact: true }).click();
          await userPage.waitForFunction(() => document.body.dataset.accessStage === "complete");

          ctx.tick();
          await userPage.goto(`${ctx.origin}/pages/acesso.html?mode=login`, { waitUntil: "domcontentloaded" });
          const loginForm = userPage.locator("#login");
          await loginForm.getByLabel("E-mail ou identificação de acesso", { exact: true }).fill(bp.login);
          await loginForm.getByLabel("Senha", { exact: true }).fill(strongPassword);
          const loginCapture = await captureLogin(userPage);
          await loginForm.getByRole("button", { name: "Entrar", exact: true }).click();
          const loginRes = await loginCapture.promise;
          assert.equal(loginRes.status, 200);
          await finishBrowserMfa(ctx, userPage, loginRes.json, bp.login);
          // A new session explicitly selects its authorized context through the real portal UI.
          await userPage.waitForFunction(()=>document.body?.dataset.portalState==='context' || document.body?.dataset.portalState==='ready' || window.ADTIS_BRIDGE_STATUS==='ready');
          if(await userPage.evaluate(()=>document.body?.dataset.portalState==='context')){
            const contexts=userPage.locator('#contexts').getByRole('button');
            assert.equal(await contexts.count(),1,'fresh single-profile session exposes exactly its assigned context');
            await contexts.click();
          }

          const apiStatus = (path, method = "GET", body) =>
            userPage.evaluate(async ({ path, method, body }) => {
              const slot = sessionStorage.getItem("adtis-account-tab-v1") || "legacy";
              const r = await fetch(`/api${path}`, {
                method,
                headers: {
                  "X-ADTIS-Account": slot,
                  ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
                },
                ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
              });
              return r.status;
            }, { path, method, body });

          if (bp.role === "GESTOR_STARTUP") {
            await userPage.waitForURL("**/pages/portal-empresa.html");
            await userPage.waitForFunction(() => document.body?.dataset.portalState === "ready");
            assert.equal(await userPage.locator("#company").innerText(), "BioNorte Inovação");
            assert.ok([403, 404].includes(await apiStatus(`/enterprise/startups/${s2Id}/profile`)));
            assert.equal(await apiStatus("/identity/accounts?limit=10"), 403);
          } else if (bp.role === "ADMIN_DELEGADO") {
            await userPage.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
            assert.equal(await apiStatus("/identity/accounts?limit=10"), 200);
            assert.equal(await apiStatus("/analytics/overview"), 403);
          } else if (bp.role === "ANALISTA") {
            await userPage.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready");
            assert.equal(await userPage.locator('#adtis-menu [data-adtis-view="analytics"]').isVisible(), false);
            await userPage.getByRole("link", { name: "Diagnóstico & Oportunidades", exact: true }).click();
            const hub = userPage.frameLocator("#adtis-analytics-frame");
            await hub.getByRole("tab", { name: "Resumo & Funil", exact: true }).waitFor();
            assert.equal(await hub.getByRole("tab", { name: "Web Analytics Global", exact: true }).count(), 0);
            assert.equal(await apiStatus("/filho/analitica"), 200);
            assert.equal(await apiStatus("/analytics/child-alerts/sync", "POST", {}), 403);
            assert.equal(await apiStatus("/identity/accounts?limit=10"), 403);
          }
          console.log(`PASS BROWSER_PROFILE_INVITE_E2E: ${bp.role} (${bp.login})`);
        } catch(error) {
          console.error('INVITE_BROWSER_FAILURE',JSON.stringify({role:bp.role,path:new URL(userPage.url()).pathname,bridge:await userPage.evaluate(()=>window.ADTIS_BRIDGE_STATUS),failures:browserFailures,alerts:await userPage.getByRole('alert').allTextContents()}));
          throw error;
        } finally {
          await userContext.close();
        }
      }
      await adminContext.close();
    } finally {
      await browser?.close();
    }
  } finally {
    await worker.end();
  }

  // Verify audit trail recorded invitation + acceptance events
  const auditCount = (
    await ctx.root.query(
      "SELECT count(*)::int AS cnt FROM adtis.audit_event WHERE action LIKE '%INVIT%' OR target LIKE '%identity%' OR action LIKE '%ACCESS%'",
    )
  ).rows[0].cnt;
  const secEvents = (
    await ctx.root.query("SELECT count(*)::int AS cnt FROM identity.security_event")
  ).rows[0].cnt;
  assert.ok(auditCount > 0 || secEvents >= 3, "Expected auditable identity events recorded in DB");

  console.log(`PASS V4_INVITATION_PROFILES_ISOLATED: 3/3 perfis homologados no PostgreSQL real (security_events=${secEvents})`);
} finally {
  await ctx.close();
}
