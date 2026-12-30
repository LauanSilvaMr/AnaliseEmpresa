import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import pg from "pg";
import { createAnalyticsHandler } from "../server/analytics/bundle.mjs";
import { routeContract } from "../server/authorization.mjs";
import { createAuth } from "../server/auth.mjs";
import { hashPassword } from "../server/password.mjs";

function makeReq({ method = "GET", url = "/", body = null } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = { "content-type": "application/json" };
  req.socket = { remoteAddress: "127.0.0.1" };
  req.adtisParsedBody = body;
  return req;
}

function makeRes() {
  let statusCode = 200;
  let body = "";
  const headers = {};
  return {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      Object.assign(headers, hdrs);
    },
    end(chunk = "") {
      body += chunk;
    },
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    json() {
      return body ? JSON.parse(body) : null;
    },
  };
}

test("Contratos de autorização cobrem Minha Conta (self) e Central de E-mail (superadmin.manage)", () => {
  assert.deepEqual(routeContract("GET /api/identity/me/sessions"), { self: true });
  assert.deepEqual(routeContract("POST /api/identity/me/sessions/revoke-others"), { self: true });
  assert.deepEqual(routeContract("POST /api/identity/me/password"), { self: true });
  assert.deepEqual(routeContract("GET /api/analytics/email/overview"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("GET /api/analytics/email/templates"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("PUT /api/analytics/email/settings"), { action: "superadmin.manage" });
  assert.deepEqual(routeContract("POST /api/analytics/email/test-send"), { action: "superadmin.manage" });
});

test("Central de E-mail lista 7 templates padrão, atualiza configurações/templates e escapa HTML anti-XSS", async () => {
  const analytics = createAnalyticsHandler({});
  const actor = { id: "lsnADMIN", login: "superadmin@adtis.gov.br", role: "ADMIN" };
  try {
    const listRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/email/templates",
      req: makeReq({ method: "GET", url: "/api/analytics/email/templates" }),
      res: listRes,
      actor,
    });
    assert.equal(listRes.statusCode, 200);
    const listData = listRes.json();
    assert.equal(listData.templates.length, 7);

    const settingsRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/email/settings",
      req: makeReq({
        method: "PUT",
        url: "/api/analytics/email/settings",
        body: {
          brand_name: "ADTIS & Parceiros <Institucional>",
          support_email: "suporte@adtis.org.br",
          provider_mode: "sandbox_log",
        },
      }),
      res: settingsRes,
      actor,
    });
    assert.equal(settingsRes.statusCode, 200);
    assert.equal(settingsRes.json().settings.provider_mode, "sandbox_log");

    const tpl = listData.templates[0];
    const preview = analytics.emailCenter.renderTemplate(
      tpl,
      settingsRes.json().settings,
      {
        recipientName: '<script>alert("xss")</script>Maria',
        verificationCode: "12345678",
        actionUrl: "http://localhost:3000/pages/acesso.html",
      },
    );
    assert.equal(preview.html.includes("<script>"), false);
    assert.ok(preview.html.includes("&lt;script&gt;"));
    assert.ok(preview.html.includes("12345678"));

    const log = await analytics.emailCenter.recordTestLog({
      recipientEmail: "teste@startup.com.br",
      templateKey: tpl.template_key,
      subject: preview.subject,
      provider: "sandbox_log",
      status: "SANDBOX_CAPTURED",
      actorId: actor.login,
    });
    assert.equal(log.status, "SANDBOX_CAPTURED");
    const logsRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/email/logs",
      req: makeReq({ method: "GET", url: "/api/analytics/email/logs?limit=10" }),
      res: logsRes,
      actor,
    });
    assert.equal(logsRes.statusCode, 200);
    assert.equal(logsRes.json().items.length, 1);
  } finally {
    await analytics.close();
  }
});

test("Autoatendimento de conta lista sessões, revoga outras e valida troca de senha forte", async () => {
  const token = "b".repeat(64);
  const currentHash = await hashPassword("SenhaAtualForte@2026");
  const calls = [];
  const auth = createAuth(
    async (sql, args) => {
      calls.push({ sql, args });
      if (sql.includes("adtis.auth_own_sessions")) {
        return {
          rows: [
            {
              items: [
                {
                  id: token.slice(0, 12),
                  createdAt: new Date().toISOString(),
                  expiresAt: new Date(Date.now() + 900_000).toISOString(),
                  isCurrent: true,
                },
              ],
            },
          ],
        };
      }
      if (sql.includes("adtis.auth_revoke_other_sessions")) {
        return { rows: [{ revoked: 2 }] };
      }
      if (sql.includes("adtis.auth_login_gate")) {
        return { rows: [{ allowed: true }] };
      }
      if (sql.includes("adtis.auth_record_login_result")) {
        return { rows: [{ allowed: true }] };
      }
      if (sql.includes("adtis.auth_credential")) {
        return {
          rows: [{ id: "u_123", name: "Gestor Teste", role: "GESTOR_STARTUP", password_hash: currentHash }],
        };
      }
      if (sql.includes("adtis.auth_change_own_password")) {
        return { rows: [{ ok: true }] };
      }
      return { rows: [] };
    },
    { unified: true },
  );

  const req = { headers: { cookie: `adtis_session=${token}` }, method: "POST", url: "/" };
  const actor = { id: "u_123", login: "gestor@startup.com.br" };

  const sessions = await auth.ownSessions(req, actor);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].isCurrent, true);

  const revoked = await auth.revokeOtherSessions(req, actor);
  assert.equal(revoked, 2);

  await assert.rejects(
    () =>
      auth.changeOwnPassword(
        req,
        actor,
        {
          currentPassword: "SenhaAtualForte@2026",
          newPassword: "curta",
          newPasswordConfirmation: "curta",
        },
        actor.login,
      ),
    (err) => err.status === 422 && err.code === "INVALID_PASSWORD",
  );

  const changed = await auth.changeOwnPassword(
    req,
    actor,
    {
      currentPassword: "SenhaAtualForte@2026",
      newPassword: "NovaSenhaAindaMaisForte#2026",
      newPasswordConfirmation: "NovaSenhaAindaMaisForte#2026",
      revokeOthers: true,
    },
    actor.login,
  );
  assert.equal(changed.ok, true);
  assert.equal(calls.some((c) => c.sql.includes("adtis.auth_change_own_password")), true);
});

const LIVE_PG = process.env.ANALYTICS_LIVE_PG === "1";

test(
  "Live PostgreSQL 16: analytics.email_* persiste com RLS, bloqueia DELETE e executa adtis.auth_own_sessions",
  { skip: !LIVE_PG },
  async () => {
    const { connection, authConnection } = await import("../server/config.mjs");
    const pool = new pg.Pool(connection(false));
    const authDb = new pg.Pool(authConnection());
    const analytics = createAnalyticsHandler({ pool });
    try {
      const templates = await analytics.emailCenter.listTemplates();
      assert.ok(templates.length >= 7);

      const entry = await analytics.emailCenter.recordTestLog({
        recipientEmail: "livepg@adtis.local",
        templateKey: "WELCOME",
        subject: `Teste Live PG ${crypto.randomUUID().slice(0, 8)}`,
        provider: "sandbox_log",
        status: "SANDBOX_CAPTURED",
        actorId: "lsnADMIN",
      });
      assert.ok(entry.id);

      await assert.rejects(
        () => pool.query("DELETE FROM analytics.email_test_log WHERE id = $1", [entry.id]),
        (err) => err.code === "42501" || /permission denied|permissão negada/i.test(err.message),
      );

      const sessRes = await authDb.query("SELECT adtis.auth_own_sessions($1, $2) AS items", [
        "lsnADMIN",
        "0".repeat(64),
      ]);
      assert.equal(Array.isArray(sessRes.rows[0]?.items), true);
    } finally {
      await analytics.close();
      await pool.end();
      await authDb.end();
    }
  },
);
