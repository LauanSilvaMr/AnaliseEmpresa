import pg from "pg";
import { randomBytes, createHash } from "node:crypto";
import { authConnection, isHosted } from "./config.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";
import { DomainError, insist } from "./domain.mjs";
import { createMfaService } from "./mfa-service.mjs";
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
// The selector is not a credential. Each tab chooses one HttpOnly cookie;
// a missing/invalid selected cookie must never fall back to another account.
const slotPattern = /^[a-f0-9]{32}$/;
export function accountSlot(req) {
  let slot = req?.headers?.["x-adtis-account"];
  if (slot === undefined && ["GET", "HEAD"].includes(req?.method)) {
    slot = new URL(req.url || "/", "http://localhost").searchParams.get("account") ?? undefined;
  }
  if (slot === undefined || slot === "legacy") return "legacy";
  return typeof slot === "string" && slotPattern.test(slot) ? slot : null;
}
const selectedCookie = (slot) => cookieName() + (slot === "legacy" ? "" : "_s" + slot);
export function sessionToken(req) {
  const slot = accountSlot(req);
  if (slot === null) return null;
  const name = selectedCookie(slot);
  const values = (req.headers.cookie || "").split(";").map(x => x.trim()).filter(x => x.startsWith(name + "="));
  const token = values.length === 1 ? values[0].slice(name.length + 1) : "";
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}
export function sessionCookie(token = "", req) {
  const slot = req ? accountSlot(req) : "legacy";
  insist(slot !== null, 400, "INVALID_ACCOUNT_SELECTOR", "Selecione uma conta válida.");
  return `${selectedCookie(slot)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? 900 : 0}${isHosted() || process.env.APP_ORIGIN?.startsWith("https:") ? "; Secure" : ""}`;
}
function browserSlots(req) {
  const prefix = cookieName();
  const slots = new Set();
  for (const item of (req.headers.cookie || "").split(";")) {
    const name = item.trim().split("=", 1)[0];
    if (name === prefix) slots.add("legacy");
    else if (name.startsWith(prefix + "_s") && slotPattern.test(name.slice(prefix.length + 2))) slots.add(name.slice(prefix.length + 2));
  }
  return [...slots].slice(0, 16);
}
// Same password work for absent users; random value is never an account credential.
let dummyHash;
export function createAuth(
  query = (...args) => authPool().query(...args),
  { unified = process.env.ADTIS_V2_ENABLED === "true" } = {},
) {
  const mfa = createMfaService(query);
  return {
    async mfaSetup(req) { const token=sessionToken(req); return mfa.setup(token ? digest(token) : null); },
    async mfaVerify(req,body) { const token=sessionToken(req); return mfa.verify(token ? digest(token) : null,body); },
    async mfaStatus(req) { const token=sessionToken(req); return mfa.status(token ? digest(token) : null); },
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
      if (unified) {
        const gate = await query(
          "SELECT adtis.auth_login_gate($1) AS allowed",
          [body.username],
        );
        insist(
          gate.rows[0]?.allowed,
          429,
          "LOGIN_THROTTLED",
          "Aguarde para tentar novamente.",
        );
      }
      const { rows } = await query("SELECT * FROM adtis.auth_credential($1)", [
        body.username,
      ]);
      dummyHash ||= hashPassword(randomBytes(32).toString("hex"));
      const user = rows.length === 1 ? rows[0] : undefined;
      const valid = await verifyPassword(
        body.password,
        user?.password_hash || (await dummyHash),
      );
      if (unified) {
        const recorded=await query("SELECT adtis.auth_record_login_result($1,$2) AS allowed",[body.username,!!(valid&&user)]);
        insist(recorded.rows[0]?.allowed!==false,429,"LOGIN_THROTTLED","Aguarde para tentar novamente.");
      }
      insist(
        valid &&
          user &&
          (unified || (user.id === "lsnADMIN" && user.role === "ADMIN")),
        401,
        "INVALID_CREDENTIALS",
        "Usuário ou senha inválidos.",
      );
      insist(accountSlot(req) !== null, 400, "INVALID_ACCOUNT_SELECTOR", "Selecione uma conta válida.");
      // Bound the browser cookie jar; expired cookies do not count as active accounts.
      if (accountSlot(req) !== "legacy") {
        const active = await this.accounts(req);
        insist(active.items.length < 8 || active.items.some(a => a.slot === accountSlot(req)),
          409, "ACCOUNT_LIMIT", "Até oito contas podem ficar abertas neste navegador. Saia de uma delas para adicionar outra.");
      }
      const token = randomBytes(32).toString("hex");
      const created = await query(
        "SELECT adtis.auth_create_session($1,$2,$3) AS created",
        [user.id, digest(token), user.password_hash],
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
        mfaRequired: !!user.mfa_required,
        setupRequired: !!user.mfa_required && !user.mfa_enrolled,
      };
    },
    async accounts(req) {
      const items = [];
      for (const slot of browserSlots(req)) {
        const token = sessionToken({ ...req, headers: { ...req.headers, "x-adtis-account": slot } });
        if (!token) continue;
        const result = await query("SELECT * FROM adtis.auth_session($1)", [digest(token)]);
        const actor = result.rows[0];
        if (actor && (unified || actor.id === "lsnADMIN" && actor.role === "ADMIN")) {
          items.push({ slot, actor: { id: actor.id, name: actor.name, role: actor.role } });
        }
      }
      return { items };
    },
    async identity(req) {
      const token = sessionToken(req);
      const result = token
        ? await query("SELECT * FROM adtis.auth_session($1)", [digest(token)])
        : { rows: [] };
      const actor = result.rows[0];
      if (
        !actor ||
        (!unified && (actor.id !== "lsnADMIN" || actor.role !== "ADMIN"))
      )
        throw new DomainError(
          401,
          "SESSION_REQUIRED",
          "Entre novamente para continuar.",
        );
      const mfaAuthenticated=!!actor.mfa_required;
      delete actor.mfa_required;
      if(mfaAuthenticated)Object.defineProperties(actor,{sessionHash:{value:digest(token)},mfaAuthenticated:{value:true}});
      if (unified)
        Object.defineProperties(actor, {
          ...(!mfaAuthenticated?{sessionHash: { value: digest(token) }}:{}),
          v2: { value: true },
        });
      return actor;
    },
    async reauthenticate(actor, login, password) {
      insist(
        unified && typeof password === "string",
        403,
        "REAUTH_FAILED",
        "Confirmação inválida.",
      );
      const gate = await query("SELECT adtis.auth_login_gate($1) AS allowed", [
        "reauth:" + login,
      ]);
      insist(gate.rows[0]?.allowed, 429, "LOGIN_THROTTLED", "Aguarde para tentar novamente.");
      const { rows } = await query("SELECT * FROM adtis.auth_credential($1)", [
        login,
      ]);
      const user = rows[0];
      const valid = user?.id === actor.id &&
        (await verifyPassword(password, user.password_hash));
      const recorded=await query("SELECT adtis.auth_record_login_result($1,$2) AS allowed", ["reauth:" + login, !!valid]);
      insist(recorded.rows[0]?.allowed!==false,429,"LOGIN_THROTTLED","Aguarde para tentar novamente.");
      insist(
        valid,
        403,
        "REAUTH_FAILED",
        "Senha inválida.",
      );
      if (user.mfa_required) {
        const security=(await query('SELECT identity.mfa_context($1) data',[actor.sessionHash])).rows[0]?.data;
        insist(security?.recentMfa,403,'MFA_REAUTH_REQUIRED','Confirme um novo código do autenticador para continuar.');
      }
      const proof=await query('SELECT identity.mfa_password_confirm($1,$2) AS ok',[actor.sessionHash,user.password_hash]);
      insist(proof.rows[0]?.ok,403,'REAUTH_FAILED','Confirmação inválida.');
      const r = await query(
        "SELECT adtis.auth_confirm_recent_session($1,$2) AS ok",
        [actor.sessionHash, user.password_hash],
      );
      insist(r.rows[0]?.ok, 403, "REAUTH_FAILED", "Confirmação inválida.");
      return { ok: true };
    },
    async ownSessions(req, actor) {
      const token = sessionToken(req);
      const hash = token ? digest(token) : null;
      const result = await query("SELECT adtis.auth_own_sessions($1,$2) AS items", [actor.id, hash]);
      return Array.isArray(result.rows[0]?.items) ? result.rows[0].items : [];
    },
    async revokeOtherSessions(req, actor) {
      const token = sessionToken(req);
      const hash = token ? digest(token) : null;
      const result = await query("SELECT adtis.auth_revoke_other_sessions($1,$2) AS revoked", [actor.id, hash]);
      return Number(result.rows[0]?.revoked || 0);
    },
    async changeOwnPassword(req, actor, body, loginAlias) {
      insist(
        body &&
          typeof body === "object" &&
          !Array.isArray(body) &&
          Object.keys(body).every((k) =>
            ["currentPassword", "newPassword", "newPasswordConfirmation", "revokeOthers"].includes(k),
          ) &&
          typeof body.currentPassword === "string" &&
          typeof body.newPassword === "string" &&
          body.currentPassword.length > 0 &&
          Buffer.byteLength(body.currentPassword) <= 1024,
        422,
        "INVALID_PASSWORD_CHANGE",
        "Informe a senha atual e a nova senha.",
      );
      insist(
        body.newPassword === body.newPasswordConfirmation,
        422,
        "PASSWORD_CONFIRMATION_MISMATCH",
        "A confirmação da nova senha não confere.",
      );
      insist(
        body.newPassword.length >= 12 && Buffer.byteLength(body.newPassword, "utf8") <= 1024,
        422,
        "INVALID_PASSWORD",
        "A nova senha deve ter pelo menos 12 caracteres (até 1024 bytes).",
      );
      const alias = loginAlias || actor.login || actor.id;
      if (unified) {
        const gate = await query("SELECT adtis.auth_login_gate($1) AS allowed", ["pwchange:" + alias]);
        insist(gate.rows[0]?.allowed, 429, "LOGIN_THROTTLED", "Aguarde antes de tentar novamente.");
      }
      const { rows } = await query("SELECT * FROM adtis.auth_credential($1)", [alias]);
      const user = rows[0];
      const valid = user?.id === actor.id && (await verifyPassword(body.currentPassword, user.password_hash));
      if (unified) {
        await query("SELECT adtis.auth_record_login_result($1,$2) AS allowed", ["pwchange:" + alias, !!valid]);
      }
      insist(valid, 403, "INVALID_CURRENT_PASSWORD", "A senha atual informada não confere.");
      const newHash = await hashPassword(body.newPassword);
      const token = sessionToken(req);
      const keepHash = body.revokeOthers !== false && token ? digest(token) : null;
      const changed = await query("SELECT adtis.auth_change_own_password($1,$2,$3,$4) AS ok", [
        actor.id,
        user.password_hash,
        newHash,
        keepHash,
      ]);
      insist(changed.rows[0]?.ok, 403, "PASSWORD_CHANGE_FAILED", "Não foi possível atualizar a senha.");
      return { ok: true, revokedOthers: body.revokeOthers !== false };
    },
    async logout(req) {
      const token = sessionToken(req);
      if (token)
        await query("SELECT adtis.auth_revoke_session($1)", [digest(token)]);
    },
  };
}
