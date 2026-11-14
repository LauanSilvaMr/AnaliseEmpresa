import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createAuth, sessionToken, sessionCookie } from "../server/auth.mjs";
import { hashPassword } from "../server/password.mjs";
const a = "a".repeat(32),
  b = "b".repeat(32),
  raw = "c".repeat(64);
const req = (slot, cookie = "") => ({
  method: "GET",
  url: "/api/session",
  headers: { "x-adtis-account": slot, cookie },
});
test("selected HttpOnly cookie is exact, legacy-compatible and never falls back", () => {
  const cookie =
    "adtis_session=" + raw + "; adtis_session_s" + a + "=" + "d".repeat(64);
  assert.equal(sessionToken(req(a, cookie)), "d".repeat(64));
  assert.equal(sessionToken(req(b, cookie)), null);
  assert.equal(sessionToken(req("invalid", cookie)), null);
  assert.equal(sessionToken(req("legacy", cookie)), raw);
  assert.equal(
    sessionToken(req(a, cookie + "; adtis_session_s" + a + "=" + raw)),
    null,
  );
  assert.match(
    sessionCookie(raw, req(a)),
    new RegExp("^adtis_session_s" + a + "="),
  );
  assert.match(
    sessionCookie(raw, req(a)),
    /HttpOnly; SameSite=Strict; Path=\//,
  );
  assert.equal(
    sessionToken({
      method: "GET",
      url: "/api/files/id?account=" + a,
      headers: { cookie },
    }),
    "d".repeat(64),
  );
  assert.equal(
    sessionToken({
      method: "GET",
      url: "/api/files/id?account=" + b,
      headers: { cookie },
    }),
    null,
  );
});
test("two browser accounts retain distinct sessions; logout affects only the selected slot", async () => {
  const password = "Synthetic-password-for-slots",
    hash = await hashPassword(password),
    sessions = new Map();
  const users = [
    { id: "lsnADMIN", name: "Root", role: "ADMIN", password_hash: hash },
    { id: "u_other", name: "Other", role: "USUARIO", password_hash: hash },
  ];
  const auth = createAuth(
    async (sql, args) => {
      if (/auth_login_gate|auth_record_login_result/.test(sql))
        return { rows: [{ allowed: true }] };
      if (sql.includes("auth_credential"))
        return { rows: users.filter((u) => u.id === args[0]) };
      if (sql.includes("auth_create_session")) {
        sessions.set(args[1], args[0]);
        return { rows: [{ created: true }] };
      }
      if (sql.includes("auth_revoke_session")) {
        sessions.delete(args[0]);
        return { rows: [] };
      }
      if (sql.includes("auth_session"))
        return { rows: users.filter((u) => u.id === sessions.get(args[0])) };
      throw Error("Unexpected auth query");
    },
    { unified: true },
  );
  const first = await auth.login({ username: "lsnADMIN", password }, req(a));
  const jarA = sessionCookie(first.token, req(a)).split(";")[0];
  const second = await auth.login(
    { username: "u_other", password },
    req(b, jarA),
  );
  const jar = jarA + "; " + sessionCookie(second.token, req(b)).split(";")[0];
  assert.equal((await auth.identity(req(a, jar))).id, "lsnADMIN");
  assert.equal((await auth.identity(req(b, jar))).id, "u_other");
  assert.equal((await auth.accounts(req(b, jar))).items.length, 2);
  assert.equal(
    JSON.stringify(await auth.accounts(req(b, jar))).includes("password_hash"),
    false,
  );
  await auth.logout(req(b, jar));
  await assert.rejects(auth.identity(req(b, jar)), (e) => e.status === 401);
  assert.equal((await auth.identity(req(a, jar))).id, "lsnADMIN");
  assert.ok(
    sessions.has(createHash("sha256").update(first.token).digest("hex")),
  );
  const fullJar = Array.from({ length: 8 }, (_, i) => {
    const value = i.toString(16).padStart(64, "0");
    sessions.set(createHash("sha256").update(value).digest("hex"), "lsnADMIN");
    return "adtis_session_s" + i.toString(16).padStart(32, "0") + "=" + value;
  }).join("; ");
  const count = sessions.size;
  await assert.rejects(
    auth.login(
      { username: "lsnADMIN", password },
      req("f".repeat(32), fullJar),
    ),
    (e) => e.code === "ACCOUNT_LIMIT",
  );
  assert.equal(sessions.size, count);
});
