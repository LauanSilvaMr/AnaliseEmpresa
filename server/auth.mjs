import pg from "pg";
import { randomBytes, createHash } from "node:crypto";
import { authConnection, isHosted } from "./config.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";
import { DomainError, insist } from "./domain.mjs";
import { sessionDurationSeconds } from "./session-policy.mjs";
let database;
export function authPool() {
  if (!database) {
    database = new pg.Pool(authConnection());
    database.on("error", () => console.error("AUTH_DATABASE_POOL_ERROR"));
  }
  return database;
}
export async function closeAuthPool() {
  if (database) await database.end();
}
export function realAuthEnabled() {
  return isHosted() || process.env.AUTH_MODE === "admin";
}
export function validateAuthConfig() {
  if (!realAuthEnabled()) return;
  authConnection();
  const origin = new URL(process.env.APP_ORIGIN);
  if (isHosted() && origin.protocol !== "https:")
    throw Error("APP_ORIGIN deve usar HTTPS.");
}
const digest = (token) => createHash("sha256").update(token).digest("hex");
const cookieName = () =>
  isHosted() ? "__Host-adtis_session" : "adtis_session";
export function sessionToken(req) {
  const values = (req.headers.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .filter((x) => x.startsWith(cookieName() + "="));
  const token =
    values.length === 1 ? values[0].slice(cookieName().length + 1) : "";
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}
export function sessionCookie(token = "") {
  return `${cookieName()}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? sessionDurationSeconds() : 0}${isHosted() || process.env.APP_ORIGIN?.startsWith("https:") ? "; Secure" : ""}`;
}
// Same password work for absent users; random value is never an account credential.
let dummyHash;
export function createAuth(query = (...args) => authPool().query(...args)) {
  return {
    async login(body, req) {
      insist(
        body &&
          typeof body === "object" &&
          !Array.isArray(body) &&
          Object.keys(body).every((k) =>
            ["username", "password"].includes(k),
          ) &&
          typeof body.username === "string" &&
          typeof body.password === "string" &&
          body.username.length <= 100 &&
          Buffer.byteLength(body.password) <= 1024,
        400,
        "INVALID_LOGIN",
        "Informe usuário e senha.",
      );
      const { rows } = await query("SELECT * FROM adtis.auth_credential($1)", [
        body.username,
      ]);
      dummyHash ||= hashPassword(randomBytes(32).toString("hex"));
      const user = rows[0];
      const valid = await verifyPassword(
        body.password,
        user?.password_hash || (await dummyHash),
      );
      insist(
        valid && user?.id === "lsnADMIN" && user.role === "ADMIN",
        401,
        "INVALID_CREDENTIALS",
        "Usuário ou senha inválidos.",
      );
      const token = randomBytes(32).toString("hex");
      const ttl = sessionDurationSeconds();
      const created = await query(
        ttl > 900
          ? "SELECT adtis.v2_auth_legacy_session($1,$2,$3,$4) AS created"
          : "SELECT adtis.auth_create_session($1,$2,$3) AS created",
        [user.id, digest(token), user.password_hash, ...(ttl > 900 ? [ttl] : [])],
      );
      insist(
        created.rows[0]?.created,
        401,
        "INVALID_CREDENTIALS",
        "Usuário ou senha inválidos.",
      );
      const old = sessionToken(req);
      if (old)
        await query("SELECT adtis.auth_revoke_session($1)", [digest(old)]);
      return {
        actor: { id: user.id, name: user.name, role: user.role },
        token,
      };
    },
    async identity(req) {
      const token = sessionToken(req);
      const result = token
        ? await query("SELECT * FROM adtis.auth_session($1)", [digest(token)])
        : { rows: [] };
      const actor = result.rows[0];
      if (!actor || actor.id !== "lsnADMIN" || actor.role !== "ADMIN")
        throw new DomainError(
          401,
          "SESSION_REQUIRED",
          "Entre novamente para continuar.",
        );
      return actor;
    },
    async logout(req) {
      const token = sessionToken(req);
      if (token)
        await query("SELECT adtis.auth_revoke_session($1)", [digest(token)]);
    },
  };
}
