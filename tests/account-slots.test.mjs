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
test("new login uses the default cookie; existing selected sessions retain exact logout isolation", async () => {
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
  // Model sessions issued before the local-account manager was retired.
  const previousToken = "1".repeat(64);
  sessions.set(createHash("sha256").update(previousToken).digest("hex"), "lsnADMIN");
  const previousCookie = sessionCookie(previousToken, req(a)).split(";")[0];
  const current = await auth.login({ username: "u_other", password }, req("legacy", previousCookie));
  const currentCookie = sessionCookie(current.token, req("legacy")).split(";")[0];
  assert.match(currentCookie, /^adtis_session=/);
  const jar = previousCookie + "; " + currentCookie;
  assert.equal((await auth.identity(req(a, jar))).id, "lsnADMIN");
  assert.equal((await auth.identity(req("legacy", jar))).id, "u_other");
  assert.equal(auth.accounts, undefined, "browser session enumeration is removed");
  const count = sessions.size;
  await assert.rejects(auth.login({ username: "u_other", password }, req(b, jar)), e => e.code === "SINGLE_ACCOUNT_LOGIN");
  assert.equal(sessions.size, count, "a selected slot cannot create another browser account");
  await auth.logout(req("legacy", jar));
  await assert.rejects(auth.identity(req("legacy", jar)), e => e.status === 401);
  assert.equal((await auth.identity(req(a, jar))).id, "lsnADMIN");
  await auth.logout(req(a, jar));
  await assert.rejects(auth.identity(req(a, jar)), e => e.status === 401);
});
