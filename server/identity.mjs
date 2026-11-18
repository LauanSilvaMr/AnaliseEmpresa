import { randomBytes, createHash } from "node:crypto";
import { DomainError, insist } from "./domain.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";
import {
  generateSecret,
  encryptSecret,
  decryptSecret,
  verifyTotp,
} from "./totp.mjs";
import { createMailService } from "./mail.mjs";
import { isHosted } from "./config.mjs";
import { sessionDurationSeconds } from "./session-policy.mjs";
import {
  hasPermission,
  validateDelegation,
  legacyIdentityActor,
} from "./identity-permissions.mjs";
export { hasPermission, legacyIdentityActor };
export const identityDigest = (value) =>
  createHash("sha256").update(value).digest("hex");
const randomToken = () => randomBytes(32).toString("hex");
const ttl = () => sessionDurationSeconds();
export function identityCookie(token = "") {
  return `adtis_v2_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? ttl() : 0}${isHosted() || process.env.APP_ORIGIN?.startsWith("https:") ? "; Secure" : ""}`;
}
export function identityToken(req) {
  const values = (req?.headers?.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .filter((x) => x.startsWith("adtis_v2_session="));
  const token = values.length === 1 ? values[0].slice(17) : "";
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}
function object(body, keys) {
  insist(
    body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).every((k) => keys.includes(k)),
    422,
    "INVALID_BODY",
    "Conteúdo inválido.",
  );
}
function string(value, max = 200) {
  insist(
    typeof value === "string" && value.trim().length > 0 && value.length <= max,
    422,
    "INVALID_FIELD",
    "Campo obrigatório inválido.",
  );
  return value.trim();
}
function invalid() {
  throw new DomainError(
    401,
    "INVALID_CREDENTIALS",
    "Usuário, senha ou código inválido.",
  );
}
let dummy;
export function createIdentityService({
  authQuery,
  transaction,
  mail = createMailService(),
} = {}) {
  insist(
    typeof authQuery === "function",
    500,
    "IDENTITY_CONFIG",
    "Consulta de autenticação ausente.",
  );
  const call = async (name, values = []) => {
    const r = await authQuery(
      `SELECT adtis.${name}(${values.map((_, i) => "$" + (i + 1)).join(",")}) AS value`,
      values,
    );
    return r.rows[0]?.value;
  };
  const tx = async (actor, fn) => {
    const run = transaction || (await import("./repository.mjs")).transaction;
    return run(actor, fn);
  };
  const listAccounts = (actor) =>
    tx(actor, async (c) => {
      const r = await c.query(
        `SELECT a.user_id AS id,u.name,a.email,a.access_role AS "accessRole",a.permissions,a.active,coalesce((SELECT jsonb_agg(startup_id::text) FROM adtis.v2_membership WHERE user_id=a.user_id),'[]'::jsonb) AS "organizationIds" FROM adtis.v2_account a JOIN adtis.app_user u ON u.id=a.user_id ORDER BY u.name`,
      );
      return r.rows.filter(
        (a) =>
          actor.accessRole === "SUPERADMIN" ||
          a.id === actor.id ||
          (a.accessRole !== "SUPERADMIN" &&
            a.organizationIds.length > 0 &&
            a.organizationIds.every((id) =>
              actor.organizationIds.includes(id),
            )),
      );
    });
  const audit = async (actor, action, target, requestId) =>
    tx(actor, (c) =>
      c.query(
        "INSERT INTO adtis.audit_event(actor_id,role,action,target,request_id) VALUES($1,$2,$3,$4,$5)",
        [actor.id, actor.role, action, target, requestId],
      ),
    );
  const requireActor = (actor) =>
    insist(
      actor?.id,
      401,
      "SESSION_REQUIRED",
      "Entre novamente para continuar.",
    );
  async function finish(
    user,
    { challenge = null, step = null, recovery = null, req } = {},
  ) {
    const token = randomToken();
    const ok = await call("v2_auth_finish", [
      user.actor.id,
      user.password_hash,
      identityDigest(token),
      ttl(),
      challenge,
      step,
      recovery,
    ]);
    if (!ok) invalid();
    const old = identityToken(req);
    if (old) await call("v2_auth_revoke", [identityDigest(old)]);
    return {
      status: 200,
      data: { actor: user.actor },
      headers: { "Set-Cookie": identityCookie(token) },
    };
  }
  return {
    async identity(req) {
      const raw = (req?.headers?.cookie || "")
        .split(";")
        .some((x) => x.trim().startsWith("adtis_v2_session="));
      if (!raw) return null;
      const token = identityToken(req);
      const actor = token
        ? await call("v2_auth_session", [identityDigest(token)])
        : null;
      insist(actor, 401, "SESSION_REQUIRED", "Entre novamente para continuar.");
      return actor;
    },
    async dispatch({ path, method, body = {}, req = {}, actor, requestId }) {
      if (!path.startsWith("/api/v2/")) return null;
      if (path === "/api/v2/auth/login" && method === "POST") {
        object(body, ["username", "password", "challengeToken", "code"]);
        if (body.challengeToken) {
          insist(
            /^[a-f0-9]{64}$/.test(body.challengeToken),
            401,
            "INVALID_CREDENTIALS",
            "Código inválido.",
          );
          const challenge = identityDigest(body.challengeToken),
            user = await call("v2_auth_challenge", [challenge]);
          if (!user?.actor || !user.mfa_enabled) invalid();
          const step = verifyTotp(decryptSecret(user.mfa_secret), body.code, {
            lastStep: Number(user.last_step),
          });
          return finish(user, {
            challenge,
            step,
            recovery:
              typeof body.code === "string" ? identityDigest(body.code) : null,
            req,
          });
        }
        const username = string(body.username, 100);
        insist(
          typeof body.password === "string" &&
            Buffer.byteLength(body.password) <= 1024,
          400,
          "INVALID_LOGIN",
          "Informe usuário e senha.",
        );
        const user = await call("v2_auth_lookup", [username]);
        dummy ||= hashPassword(randomToken());
        const valid = await verifyPassword(
          body.password,
          user?.password_hash || (await dummy),
        );
        if (!valid || !user?.actor) invalid();
        if (user.mfa_enabled) {
          const token = randomToken();
          await call("v2_auth_issue", [
            user.actor.id,
            identityDigest(token),
            "challenge",
          ]);
          return {
            status: 200,
            data: { mfaRequired: true, challengeToken: token },
          };
        }
        return finish(user, { req });
      }
      if (path === "/api/v2/auth/logout" && method === "POST") {
        const token = identityToken(req);
        if (token) await call("v2_auth_revoke", [identityDigest(token)]);
        return {
          status: 200,
          data: { ok: true },
          headers: { "Set-Cookie": identityCookie() },
        };
      }
      if (path === "/api/v2/auth/recover" && method === "POST") {
        object(body, ["username", "email"]);
        const login = string(body.username || body.email, 255),
          user = await call("v2_auth_lookup", [login]);
        if (user?.actor && user.actor.id !== "lsnADMIN") {
          const token = randomToken();
          const contact = await call("v2_auth_contact", [user.actor.id]);
          if (contact) {
            await call("v2_auth_issue", [
              user.actor.id,
              identityDigest(token),
              "reset",
            ]);
            await mail.queue({
              to: contact,
              subject: "Redefinir senha ADTIS",
              text: `Abra ${process.env.APP_ORIGIN || "http://localhost:5173"}/v2/reset?token=${token} para redefinir sua senha em até uma hora.`,
            });
          }
        }
        return { status: 200, data: { ok: true } };
      }
      if (
        ["/api/v2/auth/reset", "/api/v2/auth/accept-invitation"].includes(
          path,
        ) &&
        method === "POST"
      ) {
        object(body, ["token", "password"]);
        insist(
          /^[a-f0-9]{64}$/.test(body.token || ""),
          422,
          "INVALID_TOKEN",
          "Link inválido ou expirado.",
        );
        insist(
          typeof body.password === "string" &&
            body.password.length >= 12 &&
            Buffer.byteLength(body.password) <= 1024,
          422,
          "INVALID_PASSWORD",
          "A senha deve ter pelo menos 12 caracteres e no máximo 1024 bytes.",
        );
        const passwordHash = await hashPassword(body.password);
        const ok = await call("v2_auth_reset", [
          identityDigest(body.token),
          path.endsWith("/reset") ? "reset" : "invitation",
          passwordHash,
        ]);
        insist(ok, 422, "INVALID_TOKEN", "Link inválido ou expirado.");
        return { status: 200, data: { ok: true } };
      }
      const owned =
        path.startsWith("/api/v2/auth/") ||
        /^\/api\/v2\/(accounts(?:\/[^/]+)?|invitations|mail)$/.test(path);
      if (!owned) return null;
      requireActor(actor);
      if (path === "/api/v2/auth/session" && method === "GET") {
        const security = await call("v2_auth_mfa", [actor.id, "read"]);
        return {
          status: 200,
          data: { actor, mfaEnabled: !!security?.mfa_enabled },
        };
      }
      if (path.startsWith("/api/v2/auth/mfa/") && method === "POST") {
        object(body, ["code"]);
        const operation = path.split("/").at(-1);
        const current = await call("v2_auth_mfa", [actor.id, "read"]);
        if (operation === "enroll") {
          insist(
            !current?.mfa_enabled,
            409,
            "MFA_ENABLED",
            "MFA já está ativo.",
          );
          const secret = generateSecret();
          const result = await call("v2_auth_mfa", [
            actor.id,
            "enroll",
            encryptSecret(secret),
          ]);
          insist(result, 409, "MFA_CONFLICT", "Segurança alterada.");
          return {
            status: 200,
            data: {
              secret,
              otpauthUri: `otpauth://totp/ADTIS:${encodeURIComponent(actor.id)}?secret=${secret}&issuer=ADTIS&digits=6&period=30`,
            },
          };
        }
        if (operation === "confirm" || operation === "disable") {
          const encrypted =
            operation === "confirm"
              ? current?.mfa_pending
              : current?.mfa_secret;
          insist(
            encrypted,
            409,
            "MFA_NOT_ENROLLED",
            "Inicie a configuração MFA.",
          );
          const step = verifyTotp(decryptSecret(encrypted), body.code, {
            lastStep: Number(current.last_step),
          });
          insist(
            step !== null,
            422,
            "INVALID_MFA",
            "Código inválido ou já utilizado.",
          );
          const codes =
            operation === "confirm"
              ? Array.from({ length: 10 }, () =>
                  randomBytes(12).toString("hex"),
                )
              : [];
          const ok = await call("v2_auth_mfa", [
            actor.id,
            operation,
            encrypted,
            step,
            JSON.stringify(codes.map(identityDigest)),
          ]);
          insist(ok, 409, "MFA_CONFLICT", "Segurança alterada.");
          await audit(actor, `identity.mfa.${operation}`, actor.id, requestId);
          return {
            status: 200,
            data:
              operation === "confirm"
                ? { recoveryCodes: codes, sessionRevoked: true }
                : { ok: true, sessionRevoked: true },
            headers: { "Set-Cookie": identityCookie() },
          };
        }
        return null;
      }
      insist(
        hasPermission(actor, "accounts.manage"),
        403,
        "FORBIDDEN",
        "Sem permissão para gerir contas.",
      );
      if (path === "/api/v2/accounts" && method === "GET")
        return { status: 200, data: { accounts: await listAccounts(actor) } };
      if (
        (path === "/api/v2/accounts" && method === "POST") ||
        (/^\/api\/v2\/accounts\/[^/]+$/.test(path) && method === "PATCH")
      ) {
        object(body, [
          "username",
          "name",
          "email",
          "accessRole",
          "permissions",
          "organizationIds",
          "active",
        ]);
        const id =
          method === "POST"
            ? string(body.username, 100)
            : decodeURIComponent(path.split("/").at(-1));
        insist(
          /^[\p{L}\p{N}_.@-]{1,100}$/u.test(id),
          422,
          "INVALID_ACCOUNT",
          "Identificador inválido.",
        );
        const existing = (await listAccounts(actor)).find((a) => a.id === id);
        if (method === "PATCH")
          insist(existing, 404, "NOT_FOUND", "Conta não encontrada.");
        if (method === "POST")
          insist(!existing, 409, "ACCOUNT_EXISTS", "Conta já existe.");
        const next = {
          ...existing,
          ...body,
          permissions: body.permissions || existing?.permissions || [],
          organizationIds:
            body.organizationIds || existing?.organizationIds || [],
        };
        if (method === "POST") next.name = string(next.name, 100);
        if (next.email !== undefined)
          insist(
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email) &&
              !/[\r\n]/.test(next.email),
            422,
            "INVALID_EMAIL",
            "E-mail inválido.",
          );
        if (next.active !== undefined)
          insist(
            typeof next.active === "boolean",
            422,
            "INVALID_ACCOUNT",
            "Estado inválido.",
          );
        insist(
          Array.isArray(next.organizationIds) &&
            next.organizationIds.every((id) => /^[a-f0-9-]{36}$/i.test(id)),
          422,
          "INVALID_SCOPE",
          "Empresa inválida.",
        );
        validateDelegation(actor, next, existing);
        const result = await tx(actor, async (c) => {
          const r = await c.query(
            "SELECT adtis.v2_manage_account($1,$2::jsonb) AS value",
            [id, JSON.stringify(next)],
          );
          await c.query(
            "INSERT INTO adtis.audit_event(actor_id,role,action,target,request_id) VALUES($1,$2,$3,$4,$5)",
            [actor.id, actor.role, "identity.account.save", id, requestId],
          );
          return r.rows[0].value;
        });
        return { status: method === "POST" ? 201 : 200, data: result };
      }
      if (path === "/api/v2/invitations" && method === "POST") {
        object(body, ["userId"]);
        const account = (await listAccounts(actor)).find(
          (a) => a.id === body.userId,
        );
        insist(account, 404, "NOT_FOUND", "Conta não encontrada.");
        validateDelegation(actor, account, account);
        insist(
          account.id !== "lsnADMIN" && account.email && account.active,
          422,
          "INVALID_ACCOUNT",
          "Conta protegida ou sem e-mail.",
        );
        const token = randomToken();
        await call("v2_auth_issue", [
          account.id,
          identityDigest(token),
          "invitation",
        ]);
        await mail.queue({
          to: account.email,
          subject: "Convite ADTIS",
          text: `Abra ${process.env.APP_ORIGIN || "http://localhost:5173"}/v2/accept-invitation?token=${token} para definir sua senha em até uma hora.`,
        });
        await audit(actor, "identity.invitation.issue", account.id, requestId);
        return { status: 201, data: { queued: true } };
      }
      if (path === "/api/v2/mail") {
        insist(
          actor.accessRole === "SUPERADMIN",
          403,
          "FORBIDDEN",
          "Caixa de homologação reservada ao Superadmin.",
        );
        if (method === "GET")
          return { status: 200, data: { messages: await mail.list() } };
        if (method === "POST") {
          object(body, ["id"]);
          return { status: 200, data: await mail.deliver(body.id) };
        }
      }
      return null;
    },
  };
}
