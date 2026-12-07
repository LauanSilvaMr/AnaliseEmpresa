import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { authPool } from "./auth.mjs";
import { pool, transaction, shape } from "./repository.mjs";
import { hashPassword, verifyPassword } from "./password.mjs";
import {
  accessSecret,
  protectAccessToken,
  emailVerificationCode,
  emailVerificationVerifier,
  sealVerificationCode,
  activationPhraseVerifier,
} from "./delivery-secrets.mjs";
import { insist } from "./domain.mjs";
import { normalizeRegistrationEmail } from "../shared/institutional-identity.mjs";
const permissionCatalog = JSON.parse(
  readFileSync(new URL("../shared/permissions.json", import.meta.url), "utf8"),
);
const permissionCatalogMap = new Map(permissionCatalog.map((p) => [p.action, p]));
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
    "supervisorGrantId",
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

  const allowedInviteRoles = new Set([
    "ADMIN_DELEGADO",
    "ANALISTA",
    "GESTOR_STARTUP",
    "COLABORADOR",
  ]);
  const role = typeof b.role === "string" ? b.role.trim() : "";
  insist(
    role !== "SUPERADMIN",
    403,
    "USE_EXPLICIT_SUPERADMIN_GRANT_AFTER_ACCEPTANCE",
    "Concessão de Super Administrador exige fluxo específico após ativação.",
  );
  insist(
    allowedInviteRoles.has(role),
    422,
    "INVALID_ROLE",
    "Selecione um perfil válido para o convite.",
  );
  const expectedContext =
    role === "GESTOR_STARTUP" || role === "COLABORADOR"
      ? "ENTERPRISE"
      : "INTERNAL";
  const context =
    typeof b.context === "string" && b.context.trim()
      ? b.context.trim()
      : expectedContext;
  insist(
    context === expectedContext,
    422,
    "INVALID_CONTEXT",
    "O contexto selecionado não corresponde ao perfil informado.",
  );
  const actions = Array.isArray(b.actions)
    ? [...new Set(b.actions.map((a) => String(a || "").trim()).filter(Boolean))]
    : [];
  insist(
    actions.length > 0 && actions.length <= 80,
    422,
    "INVALID_CAPABILITY",
    "Informe ao menos uma capacidade válida para o convite.",
  );
  const uuidPattern = /^[a-f0-9-]{36}$/i;
  const startupId =
    typeof b.startupId === "string" && b.startupId.trim()
      ? b.startupId.trim().toLowerCase()
      : null;
  if (context === "ENTERPRISE") {
    insist(
      Boolean(startupId && uuidPattern.test(startupId)),
      422,
      "STARTUP_REQUIRED",
      "Selecione a empresa associada para convites do Portal Empresa.",
    );
  } else if (startupId !== null) {
    insist(
      uuidPattern.test(startupId),
      422,
      "INVALID_STARTUP_ID",
      "Identificador de empresa inválido.",
    );
  }
  const explicitParentId =
    b.parentId !== undefined && b.parentId !== null && String(b.parentId).trim() !== ""
      ? String(b.parentId).trim().toLowerCase()
      : null;
  if (explicitParentId !== null) {
    insist(
      uuidPattern.test(explicitParentId),
      403,
      "GRANT_EXCEEDS_AUTHORITY",
      "Concessão parental informada é inválida ou excede sua autoridade.",
    );
  }
  const supervisorGrantId =
    typeof b.supervisorGrantId === "string" && b.supervisorGrantId.trim()
      ? b.supervisorGrantId.trim().toLowerCase()
      : null;
  insist(
    supervisorGrantId === null || (uuidPattern.test(supervisorGrantId) && context === "INTERNAL"),
    422,
    "INVALID_SUPERVISOR",
    "Selecione um admin delegado válido como supervisor.",
  );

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
      if (startupId) {
        const stRes = await c.query(
          "SELECT id FROM adtis.startup WHERE id = $1 AND deleted_at IS NULL AND archived_at IS NULL",
          [startupId],
        );
        insist(
          stRes.rowCount === 1,
          404,
          "STARTUP_NOT_FOUND",
          "Empresa associada não encontrada ou indisponível.",
        );
      }

      for (const act of actions) {
        const meta = permissionCatalogMap.get(act);
        insist(
          meta &&
            meta.delegable === true &&
            meta.context === context &&
            !(meta.scope === "GLOBAL" && startupId !== null),
          403,
          "INVALID_CAPABILITY",
          `Capacidade não delegável ou incompatível com o contexto/escopo: ${act}.`,
        );
      }

      const snapRes = await c.query("SELECT identity.snapshot() data");
      const isSuperadmin =
        Array.isArray(snapRes.rows[0]?.data?.capabilities) &&
        snapRes.rows[0].data.capabilities.some((cap) => cap?.action === "superadmin.manage");
      // Pessoas da equipe interna só são adicionadas pelo Superadmin (Gestão de Pessoas).
      // O Portal Empresa continua emitindo convites de representante e colaborador no próprio escopo.
      insist(
        context !== "INTERNAL" || isSuperadmin,
        403,
        "SUPERADMIN_REQUIRED",
        "Somente o Superadmin pode adicionar pessoas à equipe interna.",
      );
      const rawAssignments = Array.isArray(snapRes.rows[0]?.data?.assignments)
        ? snapRes.rows[0].data.assignments
        : [];
      const nowTime = Date.now();
      const expScore = (exp) => {
        if (!exp || String(exp).toLowerCase() === "infinity") return Number.MAX_SAFE_INTEGER;
        const t = Date.parse(exp);
        return Number.isFinite(t) ? t : 0;
      };
      const grants = rawAssignments
        .filter((g) => expScore(g.expiresAt) > nowTime)
        .sort((a, b) => {
          const sa = a.role === "SUPERADMIN" ? 1 : 0;
          const sb = b.role === "SUPERADMIN" ? 1 : 0;
          if (sa !== sb) return sb - sa;
          const ga = !a.startupId ? 1 : 0;
          const gb = !b.startupId ? 1 : 0;
          if (ga !== gb) return gb - ga;
          return expScore(b.expiresAt) - expScore(a.expiresAt);
        });

      const eligibleParents = grants.filter((g) => {
        if (g.role === "COLABORADOR") return false;
        if (g.role === "GESTOR_STARTUP" && role !== "COLABORADOR") return false;
        if (g.context !== context && g.role !== "SUPERADMIN") return false;
        if (g.startupId && (!startupId || String(g.startupId).toLowerCase() !== startupId)) {
          return false;
        }
        const grantedActions = Array.isArray(g.actions) ? g.actions : [];
        return actions.every((act) => grantedActions.includes(act));
      });

      // Supervisor: admin delegado indicado pelo Superadmin. Fica no modelo do convite; no reenvio o pai
      // gravado é a concessão do próprio supervisor, que volta a ser tratada como supervisor.
      const supervisor = supervisorGrantId;
      const parentLookup = supervisor && explicitParentId === supervisor ? null : explicitParentId;
      const resolvedParent = parentLookup
        ? eligibleParents.find((g) => String(g.id).toLowerCase() === parentLookup)
        : eligibleParents[0];

      insist(
        resolvedParent?.id,
        403,
        "GRANT_EXCEEDS_AUTHORITY",
        "Sua conta não possui concessão parental ativa autorizada para emitir este perfil e capacidades.",
      );

      await c.query("SELECT identity.issue_access($1,$2,$3,$4,$5,$6,$7,$8)", [
        "INVITE",
        normalizedLogin,
        secret.digest,
        secret.ciphertext,
        "env-v1",
        {
          fullName,
          role,
          actions,
          context,
          startupId,
          teamId: b.teamId || null,
          startsAt: b.startsAt || null,
          expiresAt: b.expiresAt || null,
          activationPolicy: b.activationPolicy || "SELF_SERVICE",
          additionalVerification: b.additionalVerification === true,
          administrativeNotes: b.administrativeNotes || "",
          verificationResends: resendCount,
          requiresActivationPhrase: phraseRequired,
          ...(supervisor ? { supervisorGrantId: supervisor } : {}),
        },
        resolvedParent.id,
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
      // Por último: a partir daqui o convite passa a ter o supervisor como emissor (db/093).
      if (supervisor) {
        await c.query("SELECT identity.assign_invitation_supervisor($1,$2,$3)", [
          secret.digest,
          supervisor,
          requestId,
        ]);
      }
    },
    { authorizationWrite: true },
  );
  return { queued: true };
}
export async function startInstitutionalRegistration(b,requestId,publicationSlug=null){
    const email = normalizeRegistrationEmail(b.email);
    const name = typeof b.name === "string" ? b.name.trim() : "";
    insist(email && name.length > 0 && name.length <= 100 &&
      typeof b.phone === "string" && b.phone.trim().length >= 8 && b.phone.length <= 30 &&
      typeof b.organization === "string" && b.organization.trim().length >= 2 && b.organization.length <= 150 &&
      typeof b.purpose === "string" && b.purpose.trim().length >= 8 && b.purpose.length <= 500,
      422, "INVALID_REGISTRATION", "Confira o e-mail completo e os dados da solicitação.");
    const deliveryKey = key(), secret = accessSecret("INVITE", deliveryKey), code = emailVerificationCode();
    const params=[
      email, name, secret.digest, secret.ciphertext, "env-v1",
      emailVerificationVerifier({code, digest: secret.digest, login: email}, deliveryKey),
      sealVerificationCode(code, secret.digest, deliveryKey), randomBytes(32).toString("hex"), verificationTtl(),
      {phone: b.phone.trim(), organization: b.organization.trim(), purpose: b.purpose.trim()}, requestId,
    ];
    if(publicationSlug)await pool.query("SELECT captacao.start_institutional_registration($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",[publicationSlug,...params]);
    else await pool.query("SELECT identity.start_inline_registration($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",params);
    return {queued: true, continuationToken: secret.token, expiresInSeconds: verificationTtl()*60, resendAfterSeconds: 60};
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
  if (path === "/api/identity/registration/start") {
    const b = await bodyOf(req);
    shape(b, ["email", "name", "phone", "organization", "purpose"]);
    reply(res,202,await startInstitutionalRegistration(b,requestId));
    return true;
  }
  if (path === "/api/identity/registration/status") {
    const b = await bodyOf(req);
    shape(b, ["token"]);
    const data = (await pool.query("SELECT identity.own_registration_status($1) data", [tokenDigest(b.token)])).rows[0].data;
    insist(data, 422, "INVALID_TOKEN", "Link inválido ou expirado.");
    reply(res, 200, data);
    return true;
  }
  if (path === "/api/identity/registration/complement" || path === "/api/identity/registration/complement/reply") {
    const b=await bodyOf(req),answer=path.endsWith("/reply");
    shape(b,answer?["token","complementId","revision","response"]:["token"]);
    const digest=tokenDigest(b.token);
    if(answer){
      insist(typeof b.complementId==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.complementId)&&Number.isSafeInteger(b.revision)&&b.revision>0&&typeof b.response==="string"&&b.response.trim().length>=12&&b.response.trim().length<=2000,422,"INVALID_COMPLEMENT","Confira a resposta e atualize a solicitação.");
      await pool.query("SELECT identity.reply_registration_complement($1,$2,$3,$4,$5)",[digest,b.complementId,b.revision,b.response.trim(),requestId]);
      reply(res,200,{ok:true});
    }else{
      const data=(await pool.query("SELECT identity.registration_complement_view($1) data",[digest])).rows[0].data;
      insist(data,422,"INVALID_TOKEN","Link inválido ou expirado.");reply(res,200,data);
    }
    return true;
  }
  if (path === "/api/identity/registration/delivery") {
    const b = await bodyOf(req);
    shape(b, ["token"]);
    const data = (await pool.query("SELECT identity.registration_delivery_status($1) data", [tokenDigest(b.token)])).rows[0].data;
    reply(res, 200, {...data, delivered: data.state === "DELIVERED"});
    return true;
  }
  if (path === "/api/identity/registration/resend") {
    const b = await bodyOf(req);
    shape(b, ["token"]);
    const digest = tokenDigest(b.token), deliveryKey = key();
    const info = (await pool.query("SELECT identity.access_info($1) data", [digest])).rows[0].data;
    const code = emailVerificationCode(), secret = protectAccessToken("INVITE", b.token, deliveryKey);
    try {
      await pool.query("SELECT identity.resend_registration($1,$2,$3,$4,$5,$6,$7)", [
        digest, secret.ciphertext, emailVerificationVerifier({code, digest, login: info.login}, deliveryKey),
        sealVerificationCode(code, digest, deliveryKey), randomBytes(32).toString("hex"), verificationTtl(), requestId,
      ]);
    } catch (error) {
      insist(error.message !== "REGISTRATION_RESEND_WAIT", 429, "REGISTRATION_RESEND_WAIT", "Aguarde o envio atual e o intervalo de reenvio. São permitidos até três reenvios.");
      throw error;
    }
    reply(res, 202, {queued: true, expiresInSeconds: verificationTtl()*60, resendAfterSeconds: 60});
    return true;
  }
  if (path === "/api/identity/register") {
    // Compatibility URL uses the same required profile and transactional start contract.
    const originalReply = reply;
    return handleAccess({path:"/api/identity/registration/start", req, res, bodyOf, requestId, authQuery,
      reply: (response, status, data) => originalReply(response, status, status===202 ? {queued:true} : data)});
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
      existingCredential: info.selfRegistration && !info.emailVerified ? false : info.existingCredential === true,
      fullName: info.selfRegistration && !info.emailVerified ? "" : info.fullName || "",
      requiresConsent: info.selfRegistration === true,
      requiresInstitutionalRegistration: info.requiresInstitutionalRegistration === true,
      ...(info.requiresInstitutionalRegistration ? {publicationSlug:info.publicationSlug} : {}),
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
      !result.publicRegistration && result.reason === "ATTEMPTS_EXHAUSTED" ? 429 : 422,
      !result.publicRegistration && result.reason === "ATTEMPTS_EXHAUSTED" ? "VERIFICATION_ATTEMPTS_EXHAUSTED" : "INVALID_EMAIL_VERIFICATION",
      !result.publicRegistration && result.reason === "ATTEMPTS_EXHAUSTED"
        ? "Limite de tentativas atingido. Solicite um novo convite."
        : "E-mail ou código inválido, expirado ou limite atingido. Solicite um novo código se necessário.",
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
    shape(b, ["token", "password", "passwordConfirmation", "name", "termsAccepted", "privacyAcknowledged"]);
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
    if (info.selfRegistration) insist(b.termsAccepted === true && b.privacyAcknowledged === true,
      422, "REGISTRATION_CONSENT_REQUIRED", "Leia e confirme os termos de uso e a política de privacidade.");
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
    const result = info.selfRegistration
      ? await pool.query("SELECT identity.complete_registration($1,$2,$3,$4,$5,$6) data",
        [digest, newHash, b.name || info.fullName || "Conta ADTIS", b.termsAccepted, b.privacyAcknowledged, requestId])
      : await pool.query("SELECT identity.accept_access($1,$2,$3,$4,$5) id",
        [digest, newHash, expected, b.name || info.fullName || "Conta ADTIS", requestId]);
    const completed = info.selfRegistration ? result.rows[0].data : result.rows[0];
    reply(res, 201, { id: completed.id, ...(completed.protocol ? {protocol: completed.protocol} : {}), login: info.login, loginRequired: true, activationStatus: info.purpose === "RECOVERY" ? "PASSWORD_UPDATED" : info.approvalRequired ? "PENDING_APPROVAL" : info.accessStartsAt && new Date(info.accessStartsAt) > new Date() ? "WAITING_START" : "ACTIVE", publicationSlug: info.publicationSlug });
    return true;
  }
  return false;
}
