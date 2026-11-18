/** Real HTTP + disposable PostgreSQL, guarded by an exact cluster identifier. */
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import net from "node:net";
import pg from "pg";
import { connection, authConnection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { provisionAdmin } from "../scripts/provision-admin.mjs";
import { totp } from "../server/totp.mjs";
const digest = (v) => createHash("sha256").update(v).digest("hex");

await test("V2 identity: HTTP, MFA replay/recovery, scoped accounts, invitation/reset and synthetic SMTP", async () => {
  const root = await connectTestAdmin(),
    database = "adtis_identity_v2_" + randomUUID().replaceAll("-", "");
  let db, authDb, pool, server, smtp;
  let base,
    authCount = 0,
    smtpContent = "";
  try {
    await root.query(`CREATE DATABASE "${database}"`);
    process.env.DB_NAME = database;
    process.env.AUTH_MODE = "admin";
    db = new pg.Client(connection(true));
    await db.connect();
    await migrate(db, {
      appPassword: process.env.DB_APP_PASSWORD,
      authPassword: process.env.DB_AUTH_PASSWORD,
    });
    await import("../scripts/seed.mjs");
    const password = randomBytes(24).toString("hex");
    await provisionAdmin(db, password);
    await db.query(
      `INSERT INTO adtis.v2_account(user_id,access_role,permissions,email) VALUES('marina','SUPERADMIN','["*"]','marina@example.test'),('lsnADMIN','SUPERADMIN','["*"]','admin@example.test') ON CONFLICT(user_id) DO NOTHING`,
    );
    authDb = new pg.Client(authConnection());
    await authDb.connect();
    assert.equal(authDb.connection.stream.authorized, true);
    await assert.rejects(
      authDb.query("SELECT * FROM adtis.v2_credential"),
      (e) => e.code === "42501",
    );
    const app = await import("../server/app.mjs");
    ({ pool } = await import("../server/repository.mjs"));
    await assert.rejects(
      pool.query("SELECT adtis.v2_auth_lookup('lsnADMIN')"),
      (e) => e.code === "42501",
    );
    const restart = async () => {
      if (server) await new Promise((r) => server.close(r));
      server = app.createApp({ authQuery: authDb.query.bind(authDb) });
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      base = `http://127.0.0.1:${server.address().port}`;
      process.env.APP_ORIGIN = base;
      authCount = 0;
    };
    await restart();
    const request = async (path, method = "GET", body, cookie = "") => {
      if (["/auth/login", "/auth/recover"].includes(path) && ++authCount > 8)
        await restart();
      const response = await fetch(base + "/api/v2" + path, {
        method,
        headers: {
          Origin: base,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        data: await response.json(),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
    const expect = async (path, method, body, cookie, status = 200) => {
      const r = await request(path, method, body, cookie);
      assert.equal(
        r.status,
        status,
        `${method} ${path}: ${JSON.stringify(r.data)}`,
      );
      return r;
    };
    const admin = await expect("/auth/login", "POST", {
      username: "lsnADMIN",
      password,
    });
    assert.match(admin.cookie, /^adtis_v2_session=/);
    const cookie = admin.cookie;
    assert.equal(
      (await expect("/auth/session", "GET", null, cookie)).data.actor
        .accessRole,
      "SUPERADMIN",
    );
    const raw = cookie.split("=")[1];
    assert.equal(
      (
        await db.query("SELECT 1 FROM adtis.v2_session WHERE token_hash=$1", [
          digest(raw),
        ])
      ).rowCount,
      1,
    );
    assert.equal(
      (
        await db.query("SELECT 1 FROM adtis.v2_session WHERE token_hash=$1", [
          raw,
        ])
      ).rowCount,
      0,
    );
    const organizations = (
      await db.query("SELECT id FROM adtis.startup ORDER BY id LIMIT 2")
    ).rows.map((r) => r.id);
    assert.equal(organizations.length, 2);
    const add = async (
      username,
      accessRole,
      permissions,
      organizationIds,
      extra = {},
    ) =>
      expect(
        "/accounts",
        "POST",
        {
          username,
          name: "Synthetic " + username,
          email: username + "@example.test",
          accessRole,
          permissions,
          organizationIds,
          ...extra,
        },
        cookie,
        201,
      );
    await add(
      "member",
      "COLLABORATOR",
      ["portal.read", "portal.write"],
      [organizations[0]],
    );
    await add("outsider", "COLLABORATOR", ["portal.read"], [organizations[1]]);
    await add(
      "delegate",
      "ADMIN",
      ["accounts.manage", "portal.read"],
      [organizations[0]],
    );
    await add("disabled", "COLLABORATOR", ["portal.read"], [organizations[0]], {
      active: false,
    });
    assert.equal(
      (
        await db.query(
          "SELECT active FROM adtis.v2_account WHERE user_id='disabled'",
        )
      ).rows[0].active,
      false,
    );
    await expect("/accounts/lsnADMIN", "PATCH", { active: false }, cookie, 403);
    await expect("/invitations", "POST", { userId: "member" }, cookie, 201);
    const messages = async () =>
      (await expect("/mail", "GET", null, cookie)).data.messages.sort(
        (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
      );
    const tokenOf = (message) => message.text.match(/token=([a-f0-9]{64})/)[1];
    const inviteToken = tokenOf(
      (await messages()).find((m) => m.to === "member@example.test"),
    );
    assert.equal(
      (
        await db.query("SELECT 1 FROM adtis.v2_token WHERE token_hash=$1", [
          inviteToken,
        ])
      ).rowCount,
      0,
    );
    const memberPassword = randomBytes(24).toString("hex");
    await expect(
      "/auth/accept-invitation",
      "POST",
      { token: inviteToken, password: memberPassword },
      "",
      200,
    );
    await expect(
      "/auth/accept-invitation",
      "POST",
      { token: inviteToken, password: memberPassword },
      "",
      422,
    );
    const member = await expect("/auth/login", "POST", {
      username: "member",
      password: memberPassword,
    });
    assert.equal(
      (await expect("/portal/companies", "GET", null, member.cookie)).data
        .companies.length,
      1,
    );
    await expect("/accounts", "GET", null, member.cookie, 403);
    await expect(
      "/portal/companies/" + organizations[1],
      "GET",
      null,
      member.cookie,
      404,
    );
    await expect("/invitations", "POST", { userId: "delegate" }, cookie, 201);
    const delegateToken = tokenOf(
      (await messages()).find((m) => m.to === "delegate@example.test"),
    );
    await expect("/auth/accept-invitation", "POST", {
      token: delegateToken,
      password: memberPassword,
    });
    const delegate = await expect("/auth/login", "POST", {
      username: "delegate",
      password: memberPassword,
    });
    const accounts = (await expect("/accounts", "GET", null, delegate.cookie))
      .data.accounts;
    assert.ok(accounts.some((a) => a.id === "member"));
    assert.ok(
      !accounts.some((a) => ["lsnADMIN", "outsider", "marina"].includes(a.id)),
    );
    await expect(
      "/accounts",
      "POST",
      {
        username: "escalate",
        name: "Bad",
        email: "bad@example.test",
        accessRole: "SUPERADMIN",
        permissions: [],
        organizationIds: [organizations[0]],
      },
      delegate.cookie,
      403,
    );
    await expect(
      "/accounts/member",
      "PATCH",
      { permissions: ["ranking.read"] },
      delegate.cookie,
      403,
    );
    await expect(
      "/accounts/member",
      "PATCH",
      { organizationIds: [organizations[1]] },
      delegate.cookie,
      403,
    );
    // RLS itself excludes the other company, independent of the HTTP list filter.
    const api = new pg.Client(connection());
    await api.connect();
    try {
      await api.query("BEGIN");
      await api.query("SELECT set_config('adtis.actor_id','delegate',true)");
      const visible = (
        await api.query("SELECT user_id FROM adtis.v2_account")
      ).rows.map((x) => x.user_id);
      assert.ok(!visible.includes("outsider"));
      assert.ok(!visible.includes("lsnADMIN"));
      await api.query("ROLLBACK");
    } finally {
      await api.end();
    }
    const enrollment = await expect(
      "/auth/mfa/enroll",
      "POST",
      {},
      member.cookie,
    );
    const secret = enrollment.data.secret;
    assert.ok(
      (
        await db.query(
          "SELECT mfa_pending FROM adtis.v2_credential WHERE user_id='member'",
        )
      ).rows[0].mfa_pending !== secret,
    );
    const confirm = await expect(
      "/auth/mfa/confirm",
      "POST",
      { code: totp(secret) },
      member.cookie,
    );
    assert.equal(confirm.data.recoveryCodes.length, 10);
    await expect("/auth/session", "GET", null, member.cookie, 401);
    const challenge = await expect("/auth/login", "POST", {
      username: "member",
      password: memberPassword,
    });
    assert.equal(challenge.data.mfaRequired, true);
    assert.equal(challenge.cookie, undefined);
    await expect(
      "/auth/login",
      "POST",
      { challengeToken: challenge.data.challengeToken, code: totp(secret) },
      "",
      401,
    );
    const recovered = await expect("/auth/login", "POST", {
      challengeToken: challenge.data.challengeToken,
      code: confirm.data.recoveryCodes[0],
    });
    assert.ok(recovered.cookie);
    await expect(
      "/auth/login",
      "POST",
      {
        challengeToken: challenge.data.challengeToken,
        code: confirm.data.recoveryCodes[1],
      },
      "",
      401,
    );
    const challenge2 = await expect("/auth/login", "POST", {
      username: "member",
      password: memberPassword,
    });
    await expect(
      "/auth/login",
      "POST",
      {
        challengeToken: challenge2.data.challengeToken,
        code: confirm.data.recoveryCodes[0],
      },
      "",
      401,
    );
    const second = await expect("/auth/login", "POST", {
      challengeToken: challenge2.data.challengeToken,
      code: confirm.data.recoveryCodes[1],
    });
    await expect(
      "/auth/mfa/disable",
      "POST",
      { code: totp(secret, Date.now() + 30000) },
      second.cookie,
    );
    await expect("/auth/session", "GET", null, second.cookie, 401);
    const beforeReset = await expect("/auth/login", "POST", {
      username: "member",
      password: memberPassword,
    });
    await expect("/auth/recover", "POST", { username: "member" });
    const resetToken = tokenOf(
      (await messages())
        .filter(
          (m) =>
            m.to === "member@example.test" && m.subject.includes("Redefinir"),
        )
        .at(-1),
    );
    const newPassword = randomBytes(24).toString("hex");
    await expect("/auth/reset", "POST", {
      token: resetToken,
      password: newPassword,
    });
    await expect(
      "/auth/reset",
      "POST",
      { token: resetToken, password: newPassword },
      "",
      422,
    );
    await expect("/auth/session", "GET", null, beforeReset.cookie, 401);
    await expect(
      "/auth/login",
      "POST",
      { username: "member", password: memberPassword },
      "",
      401,
    );
    const changed = await expect("/auth/login", "POST", {
      username: "member",
      password: newPassword,
    });
    await expect("/auth/recover", "POST", { username: "member" });
    const expiredToken = tokenOf(
      (await messages())
        .filter(
          (m) =>
            m.to === "member@example.test" && m.subject.includes("Redefinir"),
        )
        .at(-1),
    );
    await db.query(
      "UPDATE adtis.v2_token SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
      [digest(expiredToken)],
    );
    await expect(
      "/auth/reset",
      "POST",
      { token: expiredToken, password: newPassword },
      "",
      422,
    );
    await expect("/auth/logout", "POST", {}, changed.cookie);
    await expect("/auth/session", "GET", null, changed.cookie, 401);
    await expect("/auth/recover", "POST", { username: "member" });
    const concurrentToken = tokenOf(
      (await messages())
        .filter(
          (m) =>
            m.to === "member@example.test" && m.subject.includes("Redefinir"),
        )
        .at(-1),
    );
    const resetResults = await Promise.all(
      [1, 2].map(() =>
        request("/auth/reset", "POST", {
          token: concurrentToken,
          password: newPassword,
        }),
      ),
    );
    assert.deepEqual(
      resetResults.map((r) => r.status).sort(),
      [200, 422],
      "a reset token is consumed exactly once under concurrency",
    );
    smtp = net.createServer((s) => {
      s.write("220 synthetic\r\n");
      let data = false;
      s.on("data", (b) => {
        const value = b.toString();
        smtpContent += value;
        if (data) {
          if (value.includes("\r\n.\r\n")) {
            data = false;
            s.write("250 ok\r\n");
          }
        } else if (value.startsWith("DATA")) {
          data = true;
          s.write("354 go\r\n");
        } else if (value.startsWith("QUIT")) s.end("221 bye\r\n");
        else s.write("250 ok\r\n");
      });
    });
    await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
    process.env.ADTIS_SMTP_PORT = String(smtp.address().port);
    await restart();
    assert.equal(smtpContent, "");
    const pending = (await messages()).find((m) => !m.delivered);
    await expect("/mail", "POST", { id: pending.id }, cookie);
    assert.match(smtpContent, /RCPT TO:<member@example.test>/);
    assert.equal(
      (await messages()).find((m) => m.id === pending.id).delivered,
      true,
    );
    await add("super_one", "SUPERADMIN", ["*"], []);
    await add("super_two", "SUPERADMIN", ["*"], []);
    // Legacy password login cannot bypass newly enabled LSN MFA.
    const lsnEnroll = await expect("/auth/mfa/enroll", "POST", {}, cookie);
    await expect(
      "/auth/mfa/confirm",
      "POST",
      { code: totp(lsnEnroll.data.secret) },
      cookie,
    );
    const legacy = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "lsnADMIN", password }),
    });
    const legacyBody = await legacy.json();
    assert.equal(legacyBody.mfaRequired, true);
    assert.equal(legacy.headers.get("set-cookie"), null);
    assert.equal(
      (
        await authDb.query(
          "SELECT adtis.v2_auth_legacy_session($1,$2,$3,$4) AS ok",
          [
            "lsnADMIN",
            digest(randomBytes(32).toString("hex")),
            (
              await db.query(
                "SELECT password_hash FROM adtis.admin_credential WHERE user_id='lsnADMIN'",
              )
            ).rows[0].password_hash,
            28800,
          ],
        )
      ).rows[0].ok,
      false,
    );
    const stored = (
      await db.query(
        "SELECT recovery_hashes FROM adtis.v2_credential WHERE user_id='member'",
      )
    ).rows[0].recovery_hashes;
    assert.ok(!stored.includes(confirm.data.recoveryCodes[0]));
    // Concurrent self-demotions cannot remove the final active superadmin.
    await db.query(
      "UPDATE adtis.v2_account SET active=false WHERE user_id IN ('marina','lsnADMIN')",
    );
    const managers = [new pg.Client(connection()), new pg.Client(connection())];
    try {
      await Promise.all(managers.map((c) => c.connect()));
      for (let i = 0; i < managers.length; i++) {
        await managers[i].query("BEGIN");
        await managers[i].query("SELECT set_config('adtis.actor_id',$1,true)", [
          i ? "super_two" : "super_one",
        ]);
      }
      const demote = async (client, id) => {
        try {
          await client.query("SELECT adtis.v2_manage_account($1,$2::jsonb)", [
            id,
            JSON.stringify({
              accessRole: "ANALYST",
              permissions: ["portal.read"],
              organizationIds: [],
              active: true,
            }),
          ]);
          await client.query("COMMIT");
          return "demoted";
        } catch (error) {
          await client.query("ROLLBACK");
          assert.equal(error.code, "42501");
          return "protected";
        }
      };
      const demotions = await Promise.all(
        managers.map((c, i) => demote(c, i ? "super_two" : "super_one")),
      );
      assert.deepEqual(demotions.sort(), ["demoted", "protected"]);
      assert.equal(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM adtis.v2_account WHERE active AND access_role='SUPERADMIN'",
          )
        ).rows[0].n,
        1,
      );
    } finally {
      await Promise.all(managers.map((c) => c.end()));
    }
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (smtp) await new Promise((r) => smtp.close(r));
    if (pool) await pool.end();
    if (authDb) await authDb.end();
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await root.end();
  }
});
