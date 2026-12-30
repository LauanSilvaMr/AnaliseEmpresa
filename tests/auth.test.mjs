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
test("original administrator login tolerates case and spaces without bypassing credentials or throttling", async () => {
  const password = randomBytes(24).toString("hex");
  const password_hash = await hashPassword(password);
  const calls = [];
  let blocked = false;
  const query = async (sql, args) => {
    if (sql.includes("auth_login_gate")) { calls.push(args[0]); return { rows: [{ allowed: !blocked }] }; }
    if (sql.includes("auth_credential")) { calls.push(args[0]); return { rows: args[0] === "lsnADMIN" ? [{ id: "lsnADMIN", name: "Admin", role: "ADMIN", password_hash, mfa_required: true }] : [] }; }
    if (sql.includes("auth_record_login_result")) { calls.push(args[0]); return { rows: [{ allowed: true }] }; }
    if (sql.includes("auth_create_session")) return { rows: [{ created: true }] };
    throw Error("Unexpected query");
  };
  const auth = createAuth(query, { unified: true });
  const req = { headers: {} };
  const result = await auth.login({ username: "  LSNADMIN ", password }, req);
  assert.equal(result.actor.id, "lsnADMIN");
  assert.equal(result.mfaRequired, true);
  assert.deepEqual(calls, ["lsnADMIN", "lsnADMIN", "lsnADMIN"]);
  await assert.rejects(auth.login({ username: "lsnadmin", password: "wrong" }, req), e => e.status === 401);
  blocked = true;
  await assert.rejects(auth.login({ username: "LsnAdmin", password }, req), e => e.status === 429);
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
      /^__Host-adtis_session=.*HttpOnly; SameSite=Strict; Path=\/; Max-Age=34560000; Secure$/,
    );
    assert.match(sessionCookie(), /Max-Age=0; Secure/);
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
    const { EventEmitter } = await import("node:events");
    const { Readable } = await import("node:stream");
    let now=Date.parse('2026-11-23T12:00:00Z');
    const server = createApp({ authQuery: async () => ({ rows: [] }), clock: () => now });
    async function request(
      path,
      method = "GET",
      origin = process.env.APP_ORIGIN,
      remoteAddress = '127.0.0.1',
      forwardedFor,
    ) {
      return new Promise((resolve, reject) => {
        const req = Readable.from([
          Buffer.from(
            JSON.stringify({ username: "lsnADMIN", password: "wrong" }),
          ),
        ]);
        req.url = path;
        req.method = method;
        req.headers = { origin, "content-type": "application/json", ...(forwardedFor?{'x-forwarded-for':forwardedFor}:{}) };
        req.socket = { remoteAddress };
        const headers = {};
        const res = Object.assign(new EventEmitter(), {
          setHeader(k, v) {
            headers[k] = v;
          },
          writeHead(status, h) {
            this.status = status;
            this.statusCode = status;
            Object.assign(headers, h);
          },
          end(body) {
            this.writableFinished = true;
            this.emit("finish");
            resolve({ status: this.status, headers, body: JSON.parse(body) });
          },
        });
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
    for (let i = 0; i < 9; i++) assert.equal((await request("/api/auth/login", "POST")).status,401,'first ten attempts remain eligible for authentication');
    assert.equal((await request("/api/auth/login", "POST")).status, 429);
    assert.equal((await request('/api/auth/login','POST',process.env.APP_ORIGIN,'127.0.0.2')).status,401,'one peer cannot exhaust another peer login budget');
    assert.equal((await request('/api/auth/login','POST',process.env.APP_ORIGIN,'127.0.0.1','127.0.0.3')).status,429,'forwarded header cannot bypass the TCP peer limit');
    now+=60000;
    assert.equal((await request('/api/auth/login','POST')).status,401,'login budget resets in the next window');
  } finally {
    process.env = saved;
  }
});
