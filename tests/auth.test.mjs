import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  createAuth,
  sessionCookie,
  sessionToken,
  realAuthEnabled,
} from "../server/auth.mjs";
import { hashPassword, verifyPassword } from "../server/password.mjs";
import { authConnection } from "../server/config.mjs";

test("password hashing validates format and rejects incorrect credentials", async () => {
  const password = randomBytes(24).toString("hex");
  const hash = await hashPassword(password);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword("wrong", hash), false);
  assert.equal(await verifyPassword(password, "malformed"), false);
  await assert.rejects(hashPassword("short"));
});
test("persistent sessions: hash only, restart, expiration, revocation and authorization", async () => {
  const password = randomBytes(24).toString("hex"),
    password_hash = await hashPassword(password);
  const user = { id: "lsnADMIN", name: "Admin", role: "ADMIN", password_hash };
  const sessions = new Map();
  let active = true,
    role = "ADMIN";
  const query = async (sql, args) => {
    if (sql.includes("auth_credential"))
      return { rows: args[0] === user.id && active ? [user] : [] };
    if (sql.includes("auth_create_session")) {
      sessions.set(args[1], { expires: Date.now() + 900000, revoked: false });
      return { rows: [{ created: active }] };
    }
    if (sql.includes("auth_revoke_session")) {
      if (sessions.has(args[0])) sessions.get(args[0]).revoked = true;
      return { rows: [] };
    }
    const s = sessions.get(args[0]);
    return {
      rows:
        s && !s.revoked && s.expires > Date.now() && active
          ? [{ id: user.id, name: user.name, role }]
          : [],
    };
  };
  const auth = createAuth(query),
    req = { headers: {} };
  for (const body of [
    { username: "absent", password },
    { username: user.id, password: "wrong" },
  ])
    await assert.rejects(auth.login(body, req), (e) => e.status === 401);
  await assert.rejects(auth.login(null, req), (e) => e.status === 400);
  const result = await auth.login({ username: user.id, password }, req);
  assert.equal(result.actor.password_hash, undefined);
  assert.equal(sessions.has(result.token), false);
  const cookie = sessionCookie(result.token);
  const logged = { headers: { cookie } };
  assert.equal(sessionToken(logged), result.token);
  assert.equal((await createAuth(query).identity(logged)).id, user.id);
  role = "ANALISTA";
  await assert.rejects(auth.identity(logged), (e) => e.status === 401);
  role = "ADMIN";
  active = false;
  await assert.rejects(auth.identity(logged));
  active = true;
  const stored = [...sessions.values()][0];
  stored.expires = 0;
  await assert.rejects(auth.identity(logged));
  stored.expires = Date.now() + 900000;
  await auth.logout(logged);
  await assert.rejects(auth.identity(logged));
  await assert.rejects(
    auth.identity({ headers: { cookie: "adtis_demo=forged" } }),
  );
});
test("Railway forces real auth and secure host cookie even with DEMO_MODE", () => {
  const saved = { ...process.env };
  try {
    process.env.RAILWAY_PROJECT_ID = "test";
    process.env.DEMO_MODE = "true";
    process.env.DB_HOST = "private.invalid";
    process.env.DB_APP_PASSWORD = randomBytes(32).toString("hex");
    process.env.DB_AUTH_PASSWORD = randomBytes(32).toString("hex");
    assert.equal(realAuthEnabled(), true);
    const config = authConnection();
    assert.equal(config.user, "app_auth");
    assert.equal(config.ssl.rejectUnauthorized, true);
    assert.match(
      sessionCookie("a".repeat(64)),
      /^__Host-adtis_session=.*HttpOnly; SameSite=Strict; Path=\/; Max-Age=900; Secure$/,
    );
    assert.match(sessionCookie(), /Max-Age=0; Secure/);
  } finally {
    process.env = saved;
  }
});
test("local homologation keeps the session for eight hours and hosted mode stays short", async () => {
  const saved = { ...process.env };
  try {
    delete process.env.RAILWAY_PROJECT_ID;
    delete process.env.RAILWAY_ENVIRONMENT_ID;
    process.env.VERCEL = "0";
    process.env.NODE_ENV = "test";
    process.env.ADTIS_V2_ENABLED = "true";
    assert.match(sessionCookie("a".repeat(64)), /Max-Age=28800(?:;|$)/);
    process.env.NODE_ENV = "production";
    assert.match(sessionCookie("a".repeat(64)), /Max-Age=900; Secure$/);
  } finally { process.env = saved; }
});

test("confirmed Railway test environment grants eight-hour sessions in cookie and database", async () => {
  const saved = { ...process.env };
  try {
    process.env.NODE_ENV = "production";
    process.env.VERCEL = "0";
    process.env.RAILWAY_PROJECT_ID = "4c107902-1857-48f7-bb97-25c42002f594";
    process.env.RAILWAY_ENVIRONMENT_ID = "ab65d7c0-263c-437e-b189-73d581f06698";
    const password = randomBytes(24).toString("hex");
    const password_hash = await hashPassword(password);
    let sessionCall;
    const auth = createAuth(async (sql, args) => {
      if (sql.includes("auth_credential"))
        return { rows: [{ id: "lsnADMIN", name: "Admin", role: "ADMIN", password_hash }] };
      sessionCall = { sql, args };
      return { rows: [{ created: true }] };
    });
    const result = await auth.login({ username: "lsnADMIN", password }, { headers: {} });
    assert.match(sessionCookie(result.token), /Max-Age=28800; Secure$/);
    assert.match(sessionCall.sql, /v2_auth_legacy_session/);
    assert.equal(sessionCall.args[3], 28800);
    assert.match(sessionCookie(), /Max-Age=0; Secure$/);
    process.env.RAILWAY_ENVIRONMENT_ID = "another-environment";
    assert.match(sessionCookie(result.token), /Max-Age=900; Secure$/);
    process.env.RAILWAY_ENVIRONMENT_ID = "ab65d7c0-263c-437e-b189-73d581f06698";
    process.env.RAILWAY_PROJECT_ID = "another-project";
    assert.match(sessionCookie(result.token), /Max-Age=900; Secure$/);
  } finally {
    process.env = saved;
  }
});

test("HTTP Railway: demo denied, private routes require session, login origin enforced", async () => {
  const saved = { ...process.env };
  try {
    process.env.NODE_ENV = "test";
    process.env.RAILWAY_PROJECT_ID = "test";
    process.env.APP_ORIGIN = "https://private.invalid";
    process.env.DB_HOST = "private.invalid";
    process.env.DB_APP_PASSWORD = randomBytes(32).toString("hex");
    process.env.DB_AUTH_PASSWORD = randomBytes(32).toString("hex");
    const { createApp } = await import("../server/app.mjs");
    const { Readable } = await import("node:stream");
    const server = createApp({ authQuery: async () => ({ rows: [] }) });
    async function request(
      path,
      method = "GET",
      origin = process.env.APP_ORIGIN,
    ) {
      return new Promise((resolve, reject) => {
        const req = Readable.from([
          Buffer.from(
            JSON.stringify({ username: "lsnADMIN", password: "wrong" }),
          ),
        ]);
        req.url = path;
        req.method = method;
        req.headers = { origin, "content-type": "application/json" };
        req.socket = { remoteAddress: "127.0.0.1" };
        const headers = {};
        const res = {
          setHeader(k, v) {
            headers[k] = v;
          },
          writeHead(status, h) {
            this.status = status;
            Object.assign(headers, h);
          },
          end(body) {
            resolve({ status: this.status, headers, body: JSON.parse(body) });
          },
        };
        try {
          server.emit("request", req, res);
        } catch (error) {
          reject(error);
        }
      });
    }
    assert.equal((await request("/api/demo/session", "POST")).status, 404);
    assert.equal((await request("/api/startups")).status, 401);
    assert.equal(
      (await request("/api/auth/login", "POST", "https://evil.invalid")).status,
      403,
    );
    assert.equal((await request("/api/auth/login", "POST")).status, 401);
    assert.equal((await request("/api/auth/logout", "POST")).status, 200);
    for (let i = 0; i < 9; i++) await request("/api/auth/login", "POST");
    assert.equal((await request("/api/auth/login", "POST")).status, 429);
  } finally {
    process.env = saved;
  }
});
