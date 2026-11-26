import { createHash, randomBytes } from "node:crypto";
import { authPool } from "./auth.mjs";
import { pool, transaction, shape } from "./repository.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";
import {
  accessSecret,
  emailVerificationCode,
  emailVerificationVerifier,
  sealVerificationCode,
  activationPhraseVerifier,
} from "./delivery-secrets.mjs";
import { insist } from "./domain.mjs";
import { normalizeInstitutionalIdentity } from "../shared/institutional-identity.mjs";
const tokenDigest = (t) => {
  insist(
    typeof t === "string" && /^[a-f0-9]{64}$/.test(t),
    422,
    "INVALID_TOKEN",
    "Link inválido ou expirado.",
  );
  return createHash("sha256").update(t).digest("hex");
};
const key = () => {
  const k = process.env.ADTIS_DELIVERY_KEY;
  insist(
    /^[a-f0-9]{64}$/.test(k || ""),
    503,
    "DELIVERY_UNAVAILABLE",
    "Entrega transacional não configurada.",
  );
  return k;
};
const verificationTtl = () => {
  const ttl = Number(process.env.ADTIS_EMAIL_CODE_TTL_MINUTES || 10);
  insist(
    Number.isInteger(ttl) && ttl >= 5 && ttl <= 30,
    503,
    "DELIVERY_UNAVAILABLE",
    "Prazo de verificação por e-mail inválido.",
  );
  return ttl;
};
export async function issueInvitation(actor, b, requestId) {
  shape(b, [
    "login",
    "fullName",
    "role",
    "actions",
    "context",
    "startupId",
    "parentId",
    "teamId",
    "startsAt",
    "expiresAt",
    "activationPolicy",
    "additionalVerification",
    "administrativeNotes",
    "verificationResends",
    "invitationExpiresAt",
    "requiresActivationPhrase",
    "activationPhrase",
    "activationPhraseConfirmation",
    "activationPhraseExpiresAt",
  ]);
  const normalizedLogin =
    typeof b.login === "string" ? b.login.trim().toLowerCase() : "";
  insist(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedLogin) && normalizedLogin.length <= 100,
    422,
    "INVALID_LOGIN",
    "Informe um e-mail válido.",
  );
  const fullName =
    typeof b.fullName === "string" && b.fullName.trim()
      ? b.fullName.trim()
      : normalizedLogin;
  const deliveryKey = key();
  const secret = accessSecret("INVITE", deliveryKey);
  const code = emailVerificationCode();
  const verifier = emailVerificationVerifier(
    { code, digest: secret.digest, login: normalizedLogin },
    deliveryKey,
  );
  const verificationCiphertext = sealVerificationCode(
    code,
    secret.digest,
    deliveryKey,
  );
  const deliveryDedupe = randomBytes(32).toString("hex");
  const resendCount = Number(b.verificationResends || 0);
  const phraseRequired = b.requiresActivationPhrase === true;
  const invitationExpiry = b.invitationExpiresAt
    ? new Date(b.invitationExpiresAt) : null;
  const phraseExpiry = phraseRequired
    ? new Date(b.activationPhraseExpiresAt) : null;
  const now = Date.now();

  insist(!invitationExpiry ||
    (Number.isFinite(invitationExpiry.getTime()) &&
     invitationExpiry.getTime() > now),
    422, "INVALID_INVITATION_EXPIRATION",
    "Informe uma validade futura para o convite.");

  const phrase = typeof b.activationPhrase === "string"
    ? b.activationPhrase.normalize("NFC").trim() : "";

  insist(!phraseRequired || (
    phrase.length >= 16 &&
    phrase.length <= 256 &&
    Buffer.byteLength(phrase, "utf8") <= 512 &&
    b.activationPhrase === b.activationPhraseConfirmation &&
    Number.isFinite(phraseExpiry.getTime()) &&
    phraseExpiry.getTime() > now &&
    phraseExpiry.getTime() <=
      (invitationExpiry?.getTime() ?? now + 48 * 60 * 60 * 1000)
  ), 422, "INVALID_ACTIVATION_PHRASE",
  "Confira a palavra-chave e sua validade.");

  const phraseVerifier = phraseRequired
    ? activationPhraseVerifier({
        phrase, digest: secret.digest, login: normalizedLogin
      }, deliveryKey)
    : null;
  await transaction(
    actor,
    async (c) => {
      await c.query("SELECT identity.issue_access($1,$2,$3,$4,$5,$6,$7,$8)", [
        "INVITE",
        normalizedLogin,
        secret.digest,
        secret.ciphertext,
        "env-v1",
        {
          fullName,
          role: b.role,
          actions: b.actions,
          context: b.context,
          startupId: b.startupId || null,
          teamId: b.teamId || null,
          startsAt: b.startsAt || null,
          expiresAt: b.expiresAt || null,
          activationPolicy: b.activationPolicy || "SELF_SERVICE",
          additionalVerification: b.additionalVerification === true,
          administrativeNotes: b.administrativeNotes || "",
          verificationResends: resendCount,
          requiresActivationPhrase: phraseRequired,
        },
        b.parentId,
        requestId,
      ]);
      if (invitationExpiry) {
        await c.query(
          "SELECT identity.set_invitation_expiration($1,$2,$3)",
          [secret.digest, invitationExpiry.toISOString(), requestId]
        );
      }
      await c.query(
        "SELECT identity.attach_email_verification($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          secret.digest,
          normalizedLogin,
          verifier,
          verificationCiphertext,
          deliveryDedupe,
          verificationTtl(),
          resendCount,
          requestId,
        ],
      );
      if (phraseRequired) {
        await c.query(
          "SELECT identity.attach_activation_phrase($1,$2,$3,$4)",
          [secret.digest, phraseVerifier, phraseExpiry.toISOString(), requestId]
        );
      }
    },
    { authorizationWrite: true },
  );
  return { queued: true };
}
// Public endpoints are present only in explicit v2 mode; tokens stay in fragments until POST.
export async function handleAccess({
  path,
  req,
  res,
  reply,
  bodyOf,
  requestId,
  authQuery,
}) {
  if (process.env.ADTIS_V2_ENABLED !== "true" || req.method !== "POST")
    return false;
  if (path === "/api/identity/register") {
    const b = await bodyOf(req);
    shape(b, ["email", "name"]);
    const email = normalizeInstitutionalIdentity(b.email);
    const name = typeof b.name === "string" ? b.name.trim() : "";
    insist(email && name.length > 0 && name.length <= 100,
      422, "INVALID_REGISTRATION", "Informe seu nome e uma identidade válida @adtis.org.br.");
    const deliveryKey = key();
    const secret = accessSecret("INVITE", deliveryKey);
    const code = emailVerificationCode();
    const verifier = emailVerificationVerifier(
      { code, digest: secret.digest, login: email }, deliveryKey);
    const ciphertext = sealVerificationCode(code, secret.digest, deliveryKey);
    const deliveryDedupe = randomBytes(32).toString("hex");
    await pool.query("SELECT identity.request_verified_registration($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", [
      email, name, secret.digest, secret.ciphertext, "env-v1",
      verifier, ciphertext, deliveryDedupe, verificationTtl(), requestId,
    ]);
    reply(res, 202, { queued: true });
    return true;
  }
  if (path === "/api/identity/recovery") {
    const b = await bodyOf(req);
    shape(b, ["login"]);
    const secret = accessSecret("RECOVERY", key());
    await pool.query("SELECT identity.issue_access($1,$2,$3,$4,$5,$6,$7,$8)", [
      "RECOVERY",
      b.login,
      secret.digest,
      secret.ciphertext,
      "env-v1",
      {},
      null,
      requestId,
    ]);
    reply(res, 202, { queued: true });
    return true;
  }
  if (path === "/api/identity/access-info") {
    const b = await bodyOf(req);
    shape(b, ["token"]);
    const info = (
      await pool.query("SELECT identity.access_info($1) data", [
        tokenDigest(b.token),
      ])
    ).rows[0].data;
    reply(res, 200, {
      purpose: info.purpose === "RECOVERY" ? "RECOVERY" : "INVITE",
      requiresEmailVerification: info.requiresEmailVerification === true,
      emailVerified: info.emailVerified === true,
      requiresActivationPhrase: info.requiresActivationPhrase === true,
      activationPhraseVerified: info.activationPhraseVerified === true,
      existingCredential: info.existingCredential === true,
      fullName: info.fullName || "",
    });
    return true;
  }
  if (path === "/api/identity/verify-email") {
    const b = await bodyOf(req);
    shape(b, ["token", "email", "code"]);
    const digest = tokenDigest(b.token);
    const email = String(b.email || "").trim().toLowerCase();
    insist(
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 100 && /^\d{8}$/.test(String(b.code || "")),
      422,
      "INVALID_EMAIL_VERIFICATION",
      "E-mail ou código inválido.",
    );
    const verifier = emailVerificationVerifier(
      { code: String(b.code), digest, login: email },
      key(),
    );
    const result = (
      await pool.query("SELECT identity.verify_email($1,$2,$3,$4) data", [
        digest,
        email,
        verifier,
        requestId,
      ])
    ).rows[0].data;
    insist(
      result.verified === true,
      result.reason === "ATTEMPTS_EXHAUSTED" ? 429 : 422,
      result.reason === "ATTEMPTS_EXHAUSTED" ? "VERIFICATION_ATTEMPTS_EXHAUSTED" : "INVALID_EMAIL_VERIFICATION",
      result.reason === "ATTEMPTS_EXHAUSTED"
        ? "Limite de tentativas atingido. Solicite um novo convite."
        : "E-mail ou código inválido ou expirado.",
    );
    reply(res, 200, { verified: true });
    return true;
  }
  if (path === "/api/identity/verify-phrase") {
    const b = await bodyOf(req);
    shape(b, ["token", "phrase"]);

    const digest = tokenDigest(b.token);
    const phrase = b.phrase;

    insist(
      typeof phrase === "string" &&
        phrase.normalize("NFC").trim().length >= 16 &&
        phrase.normalize("NFC").trim().length <= 256 &&
        Buffer.byteLength(phrase.normalize("NFC").trim(), "utf8") <= 512,
      422,
      "INVALID_ACTIVATION_PHRASE",
      "Informe uma palavra-chave válida.",
    );

    const info = (
      await pool.query(
        "SELECT identity.access_info($1) data",
        [digest],
      )
    ).rows[0].data;

    insist(
      info.requiresActivationPhrase === true,
      422,
      "ACTIVATION_PHRASE_NOT_REQUIRED",
      "Este convite não exige palavra-chave.",
    );

    insist(
      info.emailVerified === true,
      403,
      "EMAIL_VERIFICATION_REQUIRED",
      "Confirme primeiro o código enviado por e-mail.",
    );

    const verifier = activationPhraseVerifier(
      { phrase, digest, login: info.login },
      key(),
    );

    const result = (
      await pool.query(
        "SELECT identity.verify_activation_phrase($1,$2,$3) data",
        [digest, verifier, requestId],
      )
    ).rows[0].data;

    insist(
      result?.verified === true,
      result?.reason === "ATTEMPTS_EXHAUSTED" ? 429 : 422,
      "ACTIVATION_PHRASE_VERIFICATION_FAILED",
      result?.reason === "ATTEMPTS_EXHAUSTED"
        ? "Limite de tentativas atingido."
        : "Palavra-chave inválida ou expirada.",
    );

    reply(res, 200, { verified: true });
    return true;
  }
  if (path === "/api/identity/accept") {
    const b = await bodyOf(req);
    shape(b, ["token", "password", "passwordConfirmation", "name"]);
    const digest = tokenDigest(b.token);
    const info = (
      await pool.query("SELECT identity.access_info($1) data", [digest])
    ).rows[0].data;
    insist(
      info.requiresEmailVerification !== true || info.emailVerified === true,
      403,
      "EMAIL_VERIFICATION_REQUIRED",
      "Confirme o e-mail antes de definir a senha.",
    );
    insist(
      info.requiresActivationPhrase !== true ||
        info.activationPhraseVerified === true,
      403,
      "ACTIVATION_PHRASE_REQUIRED",
      "Confirme a palavra-chave antes de ativar a conta.",
    );
    let expected = null,
      newHash = null;
    if (info.purpose === "INVITE" && info.existingCredential) {
      const u = (
        await (authQuery || ((...args) => authPool().query(...args)))("SELECT * FROM adtis.auth_credential($1)", [
          info.login,
        ])
      ).rows[0];
      insist(
        u && (await verifyPassword(b.password, u.password_hash)),
        403,
        "LOGIN_ACCEPTANCE_REQUIRED",
        "Confirme a senha da conta existente.",
      );
      expected = u.password_hash;
    } else {
      insist(
        b.passwordConfirmation === undefined || b.passwordConfirmation === b.password,
        422,
        "PASSWORD_CONFIRMATION_MISMATCH",
        "A confirmação da senha não confere.",
      );
      try {
        newHash = await hashPassword(b.password);
      } catch {
        insist(
          false,
          422,
          "INVALID_PASSWORD",
          "Senha com 12 caracteres ou mais, até 1024 bytes.",
        );
      }
    }
    const result = await pool.query(
      "SELECT identity.accept_access($1,$2,$3,$4,$5) id",
      [digest, newHash, expected, b.name || info.fullName || "Conta ADTIS", requestId],
    );
    reply(res, 201, { id: result.rows[0].id, login: info.login, loginRequired: true, activationStatus: info.purpose === "RECOVERY" ? "PASSWORD_UPDATED" : info.approvalRequired ? "PENDING_APPROVAL" : info.accessStartsAt && new Date(info.accessStartsAt) > new Date() ? "WAITING_START" : "ACTIVE", publicationSlug: info.publicationSlug });
    return true;
  }
  return false;
}
