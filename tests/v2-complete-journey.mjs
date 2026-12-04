import { artifactPath } from "./artifacts.mjs";
import assert from "node:assert/strict";
import { finishSyntheticMfa } from './mfa-fixtures.mjs';
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { testRuntime } from "./v2-test-runtime.mjs";
import {
  revealSecret,
  revealVerificationCode,
} from "../server/delivery-secrets.mjs";
import { createPrivateStorage } from "../server/private-storage.mjs";
import { roleActions, permissions } from "../shared/permissions.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
import { chromium } from "playwright";

await mkdir(".local", { recursive: true });
const directory = await mkdtemp(resolve(".local/journey-evidence-"));
const storage = createPrivateStorage({
  root: directory,
  scan: async () => "CLEAN",
});
const ctx = await testRuntime(process.argv[2], { storage });
const { root, session } = ctx,
  results = [];
const req = (path, options) => {
  ctx.tick();
  return ctx.request(path, options);
};
const check = async (id, fn) => {
  await fn();
  results.push({ id, result: "PASS" });
  console.log("PASS", id);
};
const rootSession = await session("lsnADMIN");
const rootGrant = (
  await root.query(
    "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL",
  )
).rows[0].id;
const password = "Synthetic-only-journey-password-12345";
async function accept(login,{registrationReview=false}={}) {
  const secret = (
    await root.query(
      "SELECT t.purpose,t.digest,s.ciphertext,s.verification_ciphertext \"verificationCiphertext\" FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest WHERE t.login=$1 AND t.consumed_at IS NULL AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1",
      [login],
    )
  ).rows[0];
  assert.ok(secret, "encrypted invitation queued");
  const token = revealSecret(secret, process.env.ADTIS_DELIVERY_KEY);
  if (secret.verificationCiphertext) {
    const code = revealVerificationCode(secret, process.env.ADTIS_DELIVERY_KEY);
    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code },
      expected: 200,
    });
  }
  const accepted = await req("/identity/accept", {
    method: "POST",
    body: { token, password, name: "Conta de teste " + login.split("@")[0],...(registrationReview?{termsAccepted:true,privacyAcknowledged:true}:{}) },
    expected: 201,
  });
  await req("/identity/accept", {
    method: "POST",
    body: { token, password,...(registrationReview?{termsAccepted:true,privacyAcknowledged:true}:{}) },
    expected: 409,
  });
  if(registrationReview){
    const registration=(await root.query('SELECT id,revision FROM identity.registration WHERE user_id=$1',[accepted.json.id])).rows[0];
    await req('/identity/registrations/'+registration.id+'/review',{cookie:rootSession.cookie,method:'POST',body:{decision:'APPROVED',revision:registration.revision,reason:'Cadastro institucional de captação conferido na jornada sintética'},expected:200});
  }
  const loginResponse = await req("/auth/login", {
    method: "POST",
    body: { username: login, password },
    expected: 200,
  });
  const cookie = loginResponse.response.headers.get("set-cookie").split(";")[0];
  await finishSyntheticMfa(ctx,loginResponse,login);
  let snapshot = (await req("/session", { cookie, expected: 200 })).json;
  const context =
    snapshot.contexts.find((c) => c.type === "INTERNAL") ||
    snapshot.contexts[0];
  if (context)
    await req("/identity/context", {
      cookie,
      method: "POST",
      body: { type: context.type, startupId: context.startupId || null },
      expected: 200,
    });
  snapshot = (await req("/session", { cookie, expected: 200 })).json;
  return { id: accepted.json.id, login, cookie, snapshot };
}
async function invite(
  issuer,
  login,
  role,
  actions,
  startupId = null,
  parentId = rootGrant,
) {
  await req("/identity/invitations", {
    cookie: issuer.cookie,
    method: "POST",
    body: {
      login,
      role,
      actions,
      startupId,
      parentId,
      context: startupId ? "ENTERPRISE" : "INTERNAL",
    },
    expected: 202,
  });
  return accept(login);
}
let runtimeClosed=false,
  manualJourney,
  newerEvaluationId,
  admin,
  analyst,
  manager,
  collaborator,
  company,
  plan,
  task,
  evaluation,
  browser;
try {

  await check("ACTIVATION_PHRASE_FLOW_SYNTHETIC", async () => {
    const login = "phrase." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const phrase = "Palavra chave sintetica ADTIS 2026";
    const expires = new Date(Date.now() + 3600000).toISOString();

    await req("/identity/invitations", {
      cookie: rootSession.cookie,
      method: "POST",
      body: {
        login,
        fullName: "Usuario sintetico",
        role: "ANALISTA",
        actions: ["startup.read"],
        context: "INTERNAL",
        parentId: rootGrant,
        requiresActivationPhrase: true,
        activationPhrase: phrase,
        activationPhraseConfirmation: phrase,
        activationPhraseExpiresAt: expires,
      },
      expected: 202,
    });

    const item = (await root.query(
      `SELECT t.digest, s.ciphertext,
              s.verification_ciphertext "verificationCiphertext"
       FROM identity.access_token t
       JOIN identity.delivery_secret s ON s.digest=t.digest
       WHERE t.login=$1 AND t.revoked_at IS NULL`,
      [login]
    )).rows[0];

    assert.ok(item, "Convite nao encontrado");

    const token = revealSecret(
      { ...item, purpose: "INVITE" },
      process.env.ADTIS_DELIVERY_KEY
    );
    const code = revealVerificationCode(
      item, process.env.ADTIS_DELIVERY_KEY
    );

    await req("/identity/verify-phrase", {
      method: "POST",
      body: { token, phrase },
      expected: 403,
    });

    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code },
      expected: 200,
    });

    await req("/identity/accept", {
      method: "POST",
      body: { token, password, name: "Usuario sintetico" },
      expected: 403,
    });

    await req("/identity/verify-phrase", {
      method: "POST",
      body: { token, phrase: "Palavra incorreta de teste" },
      expected: 422,
    });

    const attempts = (await root.query(
      "SELECT attempts FROM identity.activation_phrase WHERE access_digest=$1",
      [item.digest]
    )).rows[0].attempts;

    assert.equal(attempts, 1);

    await req("/identity/verify-phrase", {
      method: "POST",
      body: { token, phrase },
      expected: 200,
    });

    const accepted = await req("/identity/accept", {
      method: "POST",
      body: { token, password, name: "Usuario sintetico" },
      expected: 201,
    });

    assert.ok(accepted.json.id);

    const used = (await root.query(
      "SELECT used_at IS NOT NULL AS used FROM identity.activation_phrase WHERE access_digest=$1",
      [item.digest]
    )).rows[0];

    assert.equal(used.used, true);
  });


  await check("ACTIVATION_PHRASE_LOCKOUT", async () => {
    const login = "lockout." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const phrase = "Segredo sintetico protegido 2026";

    await req("/identity/invitations", {
      cookie: rootSession.cookie,
      method: "POST",
      body: {
        login,
        role: "ANALISTA",
        actions: ["startup.read"],
        context: "INTERNAL",
        parentId: rootGrant,
        requiresActivationPhrase: true,
        activationPhrase: phrase,
        activationPhraseConfirmation: phrase,
        activationPhraseExpiresAt:
          new Date(Date.now() + 3600000).toISOString(),
      },
      expected: 202,
    });

    const item = (await root.query(
      `SELECT t.digest, s.ciphertext,
              s.verification_ciphertext "verificationCiphertext"
       FROM identity.access_token t
       JOIN identity.delivery_secret s ON s.digest=t.digest
       WHERE t.login=$1 AND t.revoked_at IS NULL`,
      [login]
    )).rows[0];

    assert.ok(item);
    const token = revealSecret(
      { ...item, purpose: "INVITE" },
      process.env.ADTIS_DELIVERY_KEY
    );
    const code = revealVerificationCode(
      item, process.env.ADTIS_DELIVERY_KEY
    );

    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code },
      expected: 200,
    });

    for (let i = 0; i < 5; i++) {
      await req("/identity/verify-phrase", {
        method: "POST",
        body: { token, phrase: "Segredo incorreto para teste" },
        expected: i === 4 ? 429 : 422,
      });
    }

    const state = (await root.query(
      "SELECT attempts, max_attempts FROM identity.activation_phrase WHERE access_digest=$1",
      [item.digest]
    )).rows[0];

    assert.equal(state.attempts, 5);
    assert.equal(state.max_attempts, 5);

    await req("/identity/verify-phrase", {
      method: "POST",
      body: { token, phrase },
      expected: 429,
    });

    await req("/identity/accept", {
      method: "POST",
      body: { token, password, name: "Teste bloqueado" },
      expected: 403,
    });
  });

  await check(
    "INVITATION_EXPIRATION_PHRASE_REPLACEMENT_REVOCATION_AND_SAFE_LIST",
    async () => {
      const login = "phrase.admin." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
      const originalPhrase = "Segredo sintetico administrativo inicial";
      const replacementPhrase = "Segredo sintetico administrativo substituto";
      await req("/identity/invitations", {
        cookie: rootSession.cookie,
        method: "POST",
        body: {
          login,
          role: "ANALISTA",
          actions: ["startup.read"],
          context: "INTERNAL",
          parentId: rootGrant,
          expiresAt: new Date(Date.now() + 4 * 3600000).toISOString(),
          requiresActivationPhrase: true,
          activationPhrase: originalPhrase,
          activationPhraseConfirmation: originalPhrase,
          activationPhraseExpiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        expected: 202,
      });
      const invitation = (
        await root.query(
          `SELECT t.id,t.digest,s.ciphertext,s.verification_ciphertext "verificationCiphertext"
             FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest
            WHERE t.login=$1 AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1`,
          [login],
        )
      ).rows[0];
      const token = revealSecret(
        { ...invitation, purpose: "INVITE" },
        process.env.ADTIS_DELIVERY_KEY,
      );
      const code = revealVerificationCode(
        invitation,
        process.env.ADTIS_DELIVERY_KEY,
      );
      await req("/identity/verify-email", {
        method: "POST",
        body: { token, email: login, code },
        expected: 200,
      });

      const shorter = new Date(Date.now() + 2 * 3600000).toISOString();
      await req(`/identity/invitations/${invitation.id}/expiration`, {
        cookie: rootSession.cookie,
        method: "POST",
        body: { expiresAt: shorter },
        expected: 200,
      });
      await req(`/identity/invitations/${invitation.id}/expiration`, {
        cookie: rootSession.cookie,
        method: "POST",
        body: { expiresAt: new Date(Date.now() + 72 * 3600000).toISOString() },
        expected: 422,
      });

      await req(`/identity/invitations/${invitation.id}/phrase`, {
        cookie: rootSession.cookie,
        method: "POST",
        body: {
          phrase: replacementPhrase,
          confirmation: replacementPhrase,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        expected: 200,
      });
      await req("/identity/verify-phrase", {
        method: "POST",
        body: { token, phrase: originalPhrase },
        expected: 422,
      });
      await req(`/identity/invitations/${invitation.id}/phrase/revoke`, {
        cookie: rootSession.cookie,
        method: "POST",
        body: {},
        expected: 200,
      });
      await req("/identity/verify-phrase", {
        method: "POST",
        body: { token, phrase: replacementPhrase },
        expected: 422,
      });
      await req("/identity/accept", {
        method: "POST",
        body: { token, password, name: "Ativação suspensa" },
        expected: 403,
      });

      const listed = await req("/identity/invitations", {
        cookie: rootSession.cookie,
        expected: 200,
      });
      const listedInvitation = listed.json.items.find(
        (item) => item.id === invitation.id,
      );
      assert.equal(listedInvitation.phraseState, "REVOKED");
      assert.ok(!JSON.stringify(listed.json).includes(originalPhrase));
      assert.ok(!JSON.stringify(listed.json).includes(replacementPhrase));
      assert.ok(
        (
          await root.query(
            `SELECT count(*)::int n FROM identity.security_event
              WHERE target=$1 AND action IN ('INVITATION_EXPIRATION_UPDATED','ACTIVATION_PHRASE_REPLACED','ACTIVATION_PHRASE_REVOKED')`,
            [invitation.id],
          )
        ).rows[0].n >= 3,
      );
      const auditHistory = await req("/audit-events", {
        cookie: rootSession.cookie,
        expected: 200,
      });
      assert.ok(
        auditHistory.json.items.some(
          (event) =>
            event.action === "ACTIVATION_PHRASE_REVOKED" &&
            event.source === "SECURITY",
        ),
      );
      assert.ok(!JSON.stringify(auditHistory.json).includes(replacementPhrase));
    },
  );

  const credentialBefore = (
    await root.query(
      "SELECT password_hash FROM adtis.admin_credential WHERE user_id='lsnADMIN'",
    )
  ).rows[0];
  await check("EMAIL_VERIFICATION_ONE_TIME_LIMITS_RESEND_AND_REVOCATION", async () => {
    const makeInvitation = async (login) => {
      await req("/identity/invitations", {
        cookie: rootSession.cookie,
        method: "POST",
        body: {
          login,
          fullName: "Verificação sintética",
          role: "ANALISTA",
          actions: ["startup.read"],
          context: "INTERNAL",
          parentId: rootGrant,
        },
        expected: 202,
      });
      return (
        await root.query(
          `SELECT t.id,t.digest,t.revoked_at,s.ciphertext,s.verification_ciphertext "verificationCiphertext",
             v.verifier,v.attempts,v.delivery_state,v.resend_count
           FROM identity.access_token t
           JOIN identity.delivery_secret s ON s.digest=t.digest
           JOIN identity.email_verification v ON v.access_digest=t.digest
           WHERE t.login=$1 AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1`,
          [login],
        )
      ).rows[0];
    };
    const login = "verified." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const item = await makeInvitation(login);
    const token = revealSecret(
      { ...item, purpose: "INVITE" },
      process.env.ADTIS_DELIVERY_KEY,
    );
    const code = revealVerificationCode(item, process.env.ADTIS_DELIVERY_KEY);
    assert.ok(!JSON.stringify(item).includes(code), "code remains absent from persistent records");
    await req("/identity/accept", {
      method: "POST",
      body: { token, password, name: "Sem verificação" },
      expected: 403,
    });
    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code: code === "00000000" ? "00000001" : "00000000" },
      expected: 422,
    });
    assert.equal(
      (await root.query("SELECT attempts FROM identity.email_verification WHERE access_digest=$1", [item.digest])).rows[0].attempts,
      1,
    );
    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code },
      expected: 200,
    });
    const accepted = await req("/identity/accept", {
      method: "POST",
      body: { token, password, name: "Conta verificada sintética" },
      expected: 201,
    });
    assert.ok(accepted.json.id);
    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code },
      expected: 422,
    });

    const lockedLogin = "locked." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const lockedItem = await makeInvitation(lockedLogin);
    const lockedToken = revealSecret(
      { ...lockedItem, purpose: "INVITE" },
      process.env.ADTIS_DELIVERY_KEY,
    );
    const lockedCode = revealVerificationCode(lockedItem, process.env.ADTIS_DELIVERY_KEY);
    const wrongLockedCode = lockedCode === "99999999" ? "88888888" : "99999999";
    for (let attempt = 1; attempt <= 5; attempt++)
      await req("/identity/verify-email", {
        method: "POST",
        body: { token: lockedToken, email: lockedLogin, code: wrongLockedCode },
        expected: attempt === 5 ? 429 : 422,
      });
    await req("/identity/verify-email", {
      method: "POST",
      body: { token: lockedToken, email: lockedLogin, code: lockedCode },
      expected: 429,
    });

    const resendLogin = "resend." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const oldItem = await makeInvitation(resendLogin);
    const oldToken = revealSecret(
      { ...oldItem, purpose: "INVITE" },
      process.env.ADTIS_DELIVERY_KEY,
    );
    const oldCode = revealVerificationCode(oldItem, process.env.ADTIS_DELIVERY_KEY);
    await req(`/identity/invitations/${oldItem.id}/resend`, {
      cookie: rootSession.cookie,
      method: "POST",
      body: {},
      expected: 202,
    });
    const replacement = (
      await root.query(
        `SELECT t.id,t.digest,s.ciphertext,s.verification_ciphertext "verificationCiphertext",v.resend_count
         FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest
         JOIN identity.email_verification v ON v.access_digest=t.digest
         WHERE t.login=$1 AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1`,
        [resendLogin],
      )
    ).rows[0];
    assert.equal(replacement.resend_count, 1);
    await req("/identity/verify-email", {
      method: "POST",
      body: { token: oldToken, email: resendLogin, code: oldCode },
      expected: 422,
    });
    await req(`/identity/invitations/${replacement.id}/revoke`, {
      cookie: rootSession.cookie,
      method: "POST",
      body: {},
      expected: 202,
    });
    assert.equal(
      (await root.query("SELECT delivery_state FROM identity.email_verification WHERE access_digest=$1", [replacement.digest])).rows[0].delivery_state,
      "REVOKED",
    );
  });
  await check("ADMIN_INVITATION_DELEGATION_TEAMS_AND_SCOPE", async () => {
    const rights = Object.values(permissions)
      .filter((p) => p.context === "INTERNAL" && p.delegable)
      .map((p) => p.action);
    admin = await invite(
      rootSession,
      "gestor." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
      "ADMIN_DELEGADO",
      rights,
    );
    const parent = admin.snapshot.assignments.find(
      (a) => a.role === "ADMIN_DELEGADO",
    ).id;
    const group = (
      await req("/identity/permission-groups", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          name: "Grupo sintético de acompanhamento",
          context: "INTERNAL",
          actions: ["workflow.read", "workflow.manage"],
        },
        expected: 201,
      })
    ).json;
    assert.ok(
      (
        await req("/identity/permission-groups", {
          cookie: admin.cookie,
          expected: 200,
        })
      ).json.items.some((g) => g.id === group.id),
    );
    analyst = await invite(
      admin,
      "analyst." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
      "ANALISTA",
      roleActions.ANALISTA,
      null,
      parent,
    );
    const page = await req("/identity/accounts", {
      cookie: admin.cookie,
      expected: 200,
    });
    assert.deepEqual(
      new Set(page.json.items.map((u) => u.id)),
      new Set([admin.id, analyst.id]),
    );
    await req("/identity/accounts/lsnADMIN/sessions", {
      cookie: admin.cookie,
      method: "POST",
      body: {},
      expected: 403,
    });
    await req("/identity/accounts/lsnADMIN/state", {
      cookie: rootSession.cookie,
      method: "POST",
      body: {
        state: "SUSPENDED",
        revision: 1,
        reason: "Tentativa de alteração protegida",
      },
      expected: 403,
    });
    await req("/identity/accounts/" + analyst.id + "/edit", {
      cookie: admin.cookie,
      method: "POST",
      body: { name: "Analista da carteira sintética" },
      expected: 200,
    });
    const team = (
      await req("/identity/teams", {
        cookie: admin.cookie,
        method: "POST",
        body: { name: "Equipe sintética de admissão" },
        expected: 201,
      })
    ).json;
    await req("/identity/teams/" + team.id + "/members", {
      cookie: admin.cookie,
      method: "POST",
      body: { userId: analyst.id },
      expected: 201,
    });
    assert.equal(
      (await req("/identity/teams", { cookie: admin.cookie, expected: 200 }))
        .json.items[0].members[0].id,
      analyst.id,
    );
  });
  await check("ACCOUNT_PROVISIONING_ACTIVATION_EXPIRY_TEAM_AND_AUDIT", async () => {
    const team = (
      await req("/identity/teams", {
        cookie: rootSession.cookie,
        method: "POST",
        body: { name: "Equipe de provisionamento sintético" },
        expected: 201,
      })
    ).json;
    const login = "lifecycle." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
    const expiresAt = new Date(Date.now() + 2 * 86400000).toISOString();
    await req("/identity/invitations", {
      cookie: rootSession.cookie,
      method: "POST",
      body: {
        login,
        fullName: "Conta com aprovação administrativa",
        role: "ANALISTA",
        actions: ["startup.read", "evaluation.read", "document.review"],
        context: "INTERNAL",
        startupId: null,
        parentId: rootGrant,
        teamId: team.id,
        startsAt: new Date().toISOString(),
        expiresAt,
        activationPolicy: "ADMIN_APPROVAL",
        additionalVerification: true,
        administrativeNotes: "Acesso temporário para validação sintética da Fase 3.",
      },
      expected: 202,
    });
    const secret = (
      await root.query(
        "SELECT t.digest,s.ciphertext,s.verification_ciphertext \"verificationCiphertext\" FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest WHERE t.login=$1 AND t.consumed_at IS NULL ORDER BY t.created_at DESC LIMIT 1",
        [login],
      )
    ).rows[0];
    const token = revealSecret(
      { purpose: "INVITE", ...secret },
      process.env.ADTIS_DELIVERY_KEY,
    );
    const code = revealVerificationCode(secret, process.env.ADTIS_DELIVERY_KEY);
    await req("/identity/verify-email", {
      method: "POST",
      body: { token, email: login, code },
      expected: 200,
    });
    const accepted = await req("/identity/accept", {
      method: "POST",
      body: { token, password, name: "" },
      expected: 201,
    });
    await req("/auth/login", {
      method: "POST",
      body: { username: login, password },
      expected: 401,
    });
    const page = (
      await req("/identity/accounts?q=" + encodeURIComponent(login), {
        cookie: rootSession.cookie,
        expected: 200,
      })
    ).json.items[0];
    assert.equal(page.id, accepted.json.id);
    assert.equal(page.state, "SUSPENDED");
    assert.equal(page.activationPolicy, "ADMIN_APPROVAL");
    assert.equal(page.additionalVerification, true);
    assert.equal(page.teams[0].id, team.id);
    assert.deepEqual(
      page.assignments.find((assignment) => !assignment.revokedAt).actions,
      ["startup.read", "evaluation.read", "document.review"],
    );
    await req("/identity/accounts/" + accepted.json.id + "/state", {
      cookie: rootSession.cookie,
      method: "POST",
      body: {
        state: "ACTIVE",
        revision: page.revision,
        reason: "Verificação adicional sintética concluída",
      },
      expected: 200,
    });
    await req("/auth/login", {
      method: "POST",
      body: { username: login, password },
      expected: 200,
    });
    await req("/identity/accounts/" + accepted.json.id + "/access", {
      cookie: rootSession.cookie,
      method: "POST",
      body: {
        name: "Conta temporária revisada",
        teamId: team.id,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        activationPolicy: "SELF_SERVICE",
        additionalVerification: false,
        administrativeNotes: "Vigência reduzida após revisão administrativa sintética.",
        reason: "Revisão de vigência do acesso temporário",
        endNow: false,
      },
      expected: 200,
    });
    const audit = await req(
      "/identity/accounts/" + accepted.json.id + "/audit",
      { cookie: rootSession.cookie, expected: 200 },
    );
    assert.ok(
      audit.json.items.some((item) => item.action === "ACCOUNT_ACCESS_UPDATED"),
    );
    assert.equal(
      (
        await root.query(
          "SELECT administrative_notes FROM identity.account_access WHERE user_id=$1",
          [accepted.json.id],
        )
      ).rows[0].administrative_notes,
      "Vigência reduzida após revisão administrativa sintética.",
    );
  });
  let draft, publicSlug, prospect, completedInterviewRevision;
  await check(
    "CAMPAIGN_PROSPECT_ASSIGNMENT_COMPLEMENT_INTERVIEW_DECISION_AND_ADMISSION",
    async () => {
      const definition = {
        title: "Jornada integrada sintética",
        sections: [
          {
            id: "company",
            title: "Identificação",
            questions: [
              { id: "summary", label: "Solução", type: "long", required: true },
            ],
          },
        ],
      };
      const form = (
        await req("/captacao/questionnaires", {
          cookie: rootSession.cookie,
          method: "POST",
          body: { definition },
          expected: 201,
        })
      ).json;
      await req("/captacao/versions/" + form.versionId + "/review", {
        cookie: rootSession.cookie,
        method: "POST",
        body: { revision: 1 },
        expected: 200,
      });
      await req("/captacao/versions/" + form.versionId + "/publish", {
        cookie: rootSession.cookie,
        method: "POST",
        body: { revision: 2 },
        expected: 201,
      });
      const campaign = (
        await req("/v2/campaigns", {
          cookie: rootSession.cookie,
          method: "POST",
          body: {
            versionId: form.versionId,
            name: "Campanha de teste integrada",
            objective: "Validar admissão, acompanhamento e mentoria",
            responsibleId: rootSession.id || "lsnADMIN",
            access: "PUBLIC",
          },
          expected: 201,
        })
      ).json;
      publicSlug = campaign.slug;
      const login = "prospect." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
      await req("/captacao/register", {
        method: "POST",
        body: { slug: publicSlug, email: login, name:'Solicitante sintético de captação',phone:'85999990000',organization:'Instituição sintética',purpose:'Participar da campanha institucional' },
        expected: 202,
      });
      prospect = await accept(login,{registrationReview:true});
      draft = (
        await req("/captacao/forms/" + publicSlug + "/draft", {
          cookie: prospect.cookie,
          method: "POST",
          body: {},
          expected: 201,
        })
      ).json;
      await req("/captacao/drafts/" + draft.id + "/submit", {
        cookie: prospect.cookie,
        method: "POST",
        body: {
          revision: 1,
          answers: {
            summary:
              "Descrição sintética de solução em saúde para validar uma jornada completa.",
          },
        },
        expected: 200,
      });
      await req("/captacao/submissions/" + draft.id + "/convert", {
        cookie: rootSession.cookie,
        method: "POST",
        body: {
          revision: 2,
          startup: {},
          reason: "Conversão antes da decisão institucional",
        },
        expected: 409,
      });
      await req("/journey/submissions/" + draft.id, {
        cookie: analyst.cookie,
        expected: 404,
      });
      await req("/journey/submissions/" + draft.id + "/assign", {
        cookie: rootSession.cookie,
        method: "POST",
        body: {
          revision: 1,
          userId: analyst.id,
          reason: "Distribuição da inscrição à equipe designada",
        },
        expected: 200,
      });
      const base = "/journey/submissions/" + draft.id;
      // Exercise the real capture center, not an API-only simulation.
      const captureBrowser=await chromium.launch({headless:true});
      try{
       const context=await captureBrowser.newContext();
       await context.addCookies([{name:'adtis_session',value:analyst.cookie.split('=')[1],url:ctx.origin}]);
       const page=await context.newPage();await page.goto(ctx.origin);
       await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
       await page.getByRole('link',{name:'Captação e Questionários',exact:true}).click();
       const dlg=page.getByRole('dialog',{name:'Captação e Questionários',exact:true});
       await dlg.getByLabel('Área',{exact:true}).selectOption('submissions');
       await dlg.getByLabel('Pesquisar',{exact:true}).fill(draft.id);
       await dlg.getByRole('button',{name:'Consultar jornada',exact:true}).click();
       await dlg.getByText('Etapa atual: Recebida',{exact:true}).waitFor();
       await dlg.getByLabel('Próxima etapa',{exact:true}).selectOption('IN_TRIAGE');
       await dlg.getByLabel('Justificativa da triagem',{exact:true}).fill('Triagem documental inicial iniciada');
       await dlg.getByRole('button',{name:'Registrar etapa no servidor',exact:true}).click();
       await dlg.getByText('Etapa atual: Em triagem',{exact:true}).waitFor();
       assert.equal((await req(base,{cookie:analyst.cookie,expected:200})).json.process.stage,'IN_TRIAGE');
       console.log('PASS_BROWSER_CAPTURE_TRIAGE: real transition persisted');
      }finally{await captureBrowser.close();}
      await req(base + "/advance", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: 3,
          stage: "COMPLEMENT_REQUIRED",
          reason: "Informar a situação regulatória da solução",
        },
        expected: 200,
      });
      const status = await req(base + "/status", {
        cookie: prospect.cookie,
        expected: 200,
      });
      assert.equal(status.json.stage, "COMPLEMENT_REQUIRED");
      assert.equal(status.json.requests.length, 1);
      assert.equal(status.json.interviews.length, 0);
      await req(base + "/supplements", {
        cookie: prospect.cookie,
        method: "POST",
        body: {
          body: "Complementação sintética sobre o enquadramento regulatório.",
        },
        expected: 200,
      });
      const supplementRow = (
        await root.query(
          "SELECT id FROM captacao.supplement WHERE submission_id=$1",
          [draft.id],
        )
      ).rows[0];
      const supplementalFile = (
        await req("/files", {
          cookie: prospect.cookie,
          method: "POST",
          body: {
            supplementId: supplementRow.id,
            name: "complementacao.pdf",
            mime: "application/pdf",
            data: Buffer.from(
              "%PDF-1.7\nSynthetic supplementary document",
            ).toString("base64"),
          },
          expected: 201,
        })
      ).json;
      const fileRead = await fetch(
        ctx.origin + "/api/files/" + supplementalFile.id,
        { headers: { cookie: analyst.cookie } },
      );
      assert.equal(fileRead.status, 200);
      const supplementStatus = (
        await req(base + "/status", { cookie: prospect.cookie, expected: 200 })
      ).json;
      assert.equal(
        supplementStatus.supplements[0].evidence[0].id,
        supplementalFile.id,
      );
      await req(base + "/advance", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: 4,
          stage: "IN_TRIAGE",
          reason: "Informações adicionais recebidas e verificadas",
        },
        expected: 200,
      });
      await req(base + "/advance", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: 5,
          stage: "READY_FOR_INTERVIEW",
          reason: "Inscrição elegível para entrevista de levantamento",
        },
        expected: 200,
      });
      const interviewBrowser=await chromium.launch({headless:true});
      try{
       const context=await interviewBrowser.newContext();
       const [name,value]=analyst.cookie.split('=');
       await context.addCookies([{name,value,url:ctx.origin}]);
       const page=await context.newPage();await page.goto(ctx.origin);
       await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
       await page.getByRole('link',{name:'Captação e Questionários',exact:true}).click();
       const dlg=page.getByRole('dialog',{name:'Captação e Questionários',exact:true});
       await dlg.getByLabel('Área',{exact:true}).selectOption('submissions');
       await dlg.getByLabel('Pesquisar',{exact:true}).fill(draft.id);
       await dlg.getByRole('button',{name:'Consultar jornada',exact:true}).click();
       await dlg.getByLabel('Data e hora',{exact:true}).fill('2026-12-02T14:30');
       await dlg.getByLabel('Participantes',{exact:true}).fill('Analista e gestor sintéticos');
       await dlg.getByLabel('Pauta',{exact:true}).fill('Levantamento DISEC de tecnologia e alinhamento');
       await dlg.getByRole('button',{name:'Agendar entrevista',exact:true}).click();
       await dlg.getByText('Etapa atual: Entrevista agendada',{exact:true}).waitFor();
       const changeBooking = async (action, label, status, rescheduledAt) => {
         await dlg.getByLabel('Operação', { exact: true }).selectOption(action);
         await dlg.getByLabel('Justificativa da alteração').fill('Alteração de agenda conferida na jornada sintética.');
         if (rescheduledAt) await dlg.getByLabel('Nova data e hora').fill(rescheduledAt);
         await dlg.getByRole('button', { name: label, exact: true }).click();
         await dlg.getByText('Situação da entrevista: ' + status, { exact: true }).waitFor();
       };
       await changeBooking('confirm', 'Confirmar entrevista', 'Confirmada');
       await changeBooking('reschedule', 'Reagendar entrevista', 'Agendada', '2026-12-02T15:30');
       const booking = (await req(base, { cookie: analyst.cookie, expected: 200 })).json;
       assert.equal(booking.interviews.find(row => row.booking_state === 'RESCHEDULED').starts_at, '2026-12-02T17:30:00.000Z');
       const activeInterview = booking.interviews.find(row => row.booking_state === 'SCHEDULED');
       assert.equal(activeInterview.starts_at, '2026-12-02T18:30:00.000Z');
       await req(base + '/interviews', {
         cookie: prospect.cookie, method: 'POST', expected: 403,
         body: { action: 'cancel', interviewId: activeInterview.id, revision: booking.process.revision, reason: 'Solicitação sem autorização.' },
       });
       const change = (body, key, expected = 200) => req(base + '/interviews', {
         cookie: analyst.cookie, method: 'POST', body, key, expected,
       });
       const cancellation = { action: 'cancel', interviewId: activeInterview.id, revision: booking.process.revision, reason: 'Entrevistado solicitou cancelamento.' };
       const cancellationKey = randomUUID();
       const eventStream = await fetch(ctx.origin + '/api/events/stream', {
         headers: { cookie: rootSession.cookie },
         signal: AbortSignal.timeout(10_000),
       });
       assert.equal(eventStream.status, 200);
       const reader = eventStream.body.getReader();
       try {
         const cancelled = await change(cancellation, cancellationKey);
         const eventId = 'act_' + cancelled.response.headers.get('x-request-id');
         let frames = '';
         const decoder = new TextDecoder();
         while (!frames.includes(eventId)) {
           const chunk = await reader.read();
           assert.equal(chunk.done, false, 'a outra sessão recebeu a invalidação');
           frames += decoder.decode(chunk.value, { stream: true });
         }
         const frame = frames.split('\n\n').find(value => value.includes(eventId));
         assert.match(frame, /"eventName":"capture_journey_updated"/);
         assert.ok(!frame.includes(activeInterview.id));
         const reread = (await req(base, { cookie: rootSession.cookie, expected: 200 })).json;
         assert.equal(reread.interviews.find(row => row.id === activeInterview.id).booking_state, 'CANCELLED');
         console.log('PASS_CAPTURE_REALTIME: outra sessão recebeu a invalidação e releu o estado confirmado');
       } finally {
         await reader.cancel().catch(() => {});
       }
       const repeated = await change(cancellation, cancellationKey);
       assert.equal(repeated.response.headers.get('idempotency-replayed'), 'true');
       await change(cancellation, randomUUID(), 409);
       const appointment = {
         participants: 'Analista e gestor sintéticos',
         agenda: 'Levantamento DISEC após cancelamento',
         startsAt: new Date(Date.now() - 86_400_000).toISOString(),
       };
       const replacement = (await change({ ...appointment, revision: booking.process.revision + 1 })).json;
       await change({ action: 'noShow', interviewId: replacement.id, revision: booking.process.revision + 2, reason: 'Ausência confirmada pelo entrevistador.' });
       await change({ ...appointment, revision: booking.process.revision + 3 });
       await dlg.getByRole('button',{name:'Atualizar jornada',exact:true}).click();
       await dlg.getByText('Situação da entrevista: Agendada', { exact: true }).waitFor();
       await dlg.getByLabel('Ata da entrevista',{exact:true}).fill('Ata sintética de levantamento e validação das evidências');
       for(const field of ['Tecnologia','Tração','Equipe','Capital','Regulatório','Propriedade intelectual','Vertical DISEC','Sinergia com âncora','Impacto no SUS','Persona','Território','Intenção','Agenda','Decisor'])await dlg.getByLabel(field,{exact:true}).fill('Evidência sintética para '+field);
       await dlg.getByLabel('Parecer técnico',{exact:true}).fill('Parecer técnico sintético favorável à admissão');
       await dlg.getByRole('button',{name:'Concluir entrevista',exact:true}).click();
       await dlg.getByText('Etapa atual: Entrevista concluída',{exact:true}).waitFor();
       const observed=(await req(base,{cookie:analyst.cookie,expected:200})).json;
       assert.equal(observed.process.stage,'INTERVIEW_DONE');
       completedInterviewRevision = observed.process.revision;
       assert.equal(completedInterviewRevision, booking.process.revision + 5);
       assert.ok(observed.interviews.some(row => row.booking_state === 'CANCELLED'));
       assert.ok(observed.interviews.some(row => row.booking_state === 'NO_SHOW'));
       assert.equal(Object.keys(observed.interviews.find(row => row.completed_at).survey).length,14);
       console.log('PASS_BROWSER_CAPTURE_INTERVIEW: schedule, confirm, reschedule, cancel, no-show and complete persisted');
      }finally{await interviewBrowser.close();}
      await req(base + "/advance", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: completedInterviewRevision,
          stage: "AWAITING_DECISION",
          reason: "Parecer técnico encaminhado à decisão administrativa",
        },
        expected: 200,
      });
      await req(base + "/decision", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: completedInterviewRevision + 1,
          outcome: "ADMIT",
          reason: "Analista não deve decidir a própria admissão",
        },
        expected: 403,
      });
      await req(base + "/decision", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          revision: completedInterviewRevision + 1,
          outcome: "ADMIT",
          reason:
            "Decisão institucional fundamentada nas evidências da entrevista",
        },
        expected: 200,
      });
      company = (
        await req("/captacao/submissions/" + draft.id + "/convert", {
          cookie: rootSession.cookie,
          method: "POST",
          body: {
            revision: 2,
            startup: {
              name: "Empresa da jornada sintética",
              sector: "Saúde digital",
              city: "Fortaleza, CE",
              documentType: "CPF",
              document: "11144477735",
            },
            grantManager: true,
            reason:
              "Criação do cadastro empresarial após admissão institucional",
          },
          expected: 201,
        })
      ).json;
      // Admission grants a critical enterprise capability. The prior password-only
      // session must be replaced by a real login and MFA enrollment.
      await req('/session',{cookie:prospect.cookie,expected:401});
      const promotedLogin=await req('/auth/login',{method:'POST',body:{username:prospect.login,password},expected:200});
      assert.equal(promotedLogin.json.mfaRequired,true);
      await finishSyntheticMfa(ctx,promotedLogin,prospect.login);
      prospect.cookie=promotedLogin.response.headers.get('set-cookie').split(';')[0];
      await req("/identity/context", {
        cookie: prospect.cookie,
        method: "POST",
        body: { type: "ENTERPRISE", startupId: company.startupId },
        expected: 200,
      });
      manager = {
        ...prospect,
        snapshot: (
          await req("/session", { cookie: prospect.cookie, expected: 200 })
        ).json,
      };
      const deniedStream = await fetch(ctx.origin + '/api/events/stream', {
        headers: { cookie: manager.cookie }, signal: AbortSignal.timeout(5_000),
      });
      assert.equal(deniedStream.status, 403);
      await deniedStream.body?.cancel();
      const portal = await req("/portal", {
        cookie: manager.cookie,
        expected: 200,
      });
      assert.equal(portal.json.company.name, "Empresa da jornada sintética");
      assert.equal(portal.json.plans.length, 1);
      plan = portal.json.plans[0];
      assert.equal(
        (
          await root.query(
            "SELECT assigned_to FROM adtis.analysis WHERE id=$1",
            [company.analysisId],
          )
        ).rows[0].assigned_to,
        analyst.id,
      );
      assert.equal(
        (
          await root.query(
            "SELECT answers FROM captacao.submission WHERE id=$1",
            [draft.id],
          )
        ).rows[0].answers.summary,
        "Descrição sintética de solução em saúde para validar uma jornada completa.",
      );
    },
  );
  await check(
    "COLLABORATOR_INVITATION_TASK_PRIVATE_EVIDENCE_REVIEW_AND_REVOKED_SESSION",
    async () => {
      const parent = manager.snapshot.assignments.find(
        (a) => a.role === "GESTOR_STARTUP",
      ).id;
      collaborator = await invite(
        manager,
        "collaborator." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
        "COLABORADOR",
        roleActions.COLABORADOR,
        company.startupId,
        parent,
      );
      task = (
        await req("/workflow/plans/" + plan.id + "/tasks", {
          cookie: analyst.cookie,
          method: "POST",
          body: {
            title: "Entregar validação sintética",
            assignedTo: collaborator.id,
            visibility: "ENTERPRISE",
            requiresEvidence: true,
            dueAt: "2020-01-01T12:00:00Z",
          },
          expected: 201,
        })
      ).json;
      await req("/workflow/plans/" + plan.id + "/tasks", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          title: "Atividade reservada do analista",
          assignedTo: analyst.id,
          visibility: "ENTERPRISE",
        },
        expected: 201,
      });
      const portal = await req("/portal", {
        cookie: collaborator.cookie,
        expected: 200,
      });
      assert.equal(portal.json.plans[0].tasks.length, 1);
      assert.equal(portal.json.plans[0].tasks[0].state, "OPEN");
      assert.equal(portal.json.plans[0].tasks[0].overdue, true);
      assert.deepEqual(Object.keys(portal.json.company), ["id"]);
      const evidence = (
        await req("/files", {
          cookie: collaborator.cookie,
          method: "POST",
          body: {
            taskId: task.id,
            name: "evidencia-sintetica.pdf",
            mime: "application/pdf",
            data: Buffer.from(
              "%PDF-1.7\nSynthetic validation evidence",
            ).toString("base64"),
          },
          expected: 201,
        })
      ).json;
      const file = await fetch(ctx.origin + "/api/files/" + evidence.id, {
        headers: { cookie: collaborator.cookie },
      });
      assert.equal(file.status, 200);
      await req("/workflow/tasks/" + task.id + "/transition", {
        cookie: collaborator.cookie,
        method: "POST",
        body: {
          state: "DONE",
          revision: 1,
          reason: "Tentativa de conclusão sem revisão independente",
        },
        expected: 403,
      });
      await req("/workflow/tasks/" + task.id + "/transition", {
        cookie: collaborator.cookie,
        method: "POST",
        body: {
          state: "REVIEW",
          revision: 1,
          reason: "Entregável enviado para análise técnica",
        },
        expected: 200,
      });
      await req("/workflow/tasks/" + task.id + "/transition", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          state: "DONE",
          revision: 2,
          reason: "Evidência revisada e aprovada pelo analista",
        },
        expected: 200,
      });
      const notifications = await req("/notifications", {
        cookie: analyst.cookie,
        expected: 200,
      });
      assert.ok(
        notifications.json.items.some(
          (n) => n.kind === "task" && n.target === task.id,
        ),
      );
      await req("/identity/accounts/" + collaborator.id + "/sessions", {
        cookie: rootSession.cookie,
        method: "POST",
        body: {},
        expected: 200,
      });
      await req("/portal", { cookie: collaborator.cookie, expected: 401 });
    },
  );
  await check(
    "GOALS_MENTOR_SCHEDULING_CONFLICT_COMPLETION_AND_DASHBOARD",
    async () => {
      const goal = (
        await req("/development/plans/" + plan.id + "/goals", {
          cookie: analyst.cookie,
          method: "POST",
          body: {
            title: "Validar tecnologia",
            indicator: "Entregáveis revisados",
            unit: "entregáveis",
            baseline: 0,
            target: 2,
          },
          expected: 201,
        })
      ).json;
      await req("/development/goals/" + goal.id + "/update", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          value: 1,
          state: "ACTIVE",
          revision: 1,
          reason: "Primeira evidência conferida pelo analista",
        },
        expected: 200,
      });
      const mentor = (
        await req("/development/mentors", {
          cookie: analyst.cookie,
          method: "POST",
          body: {
            name: "Mentor sintético",
            specialties: "Regulatório e saúde digital",
            availability: "Terças, das 14h às 17h",
          },
          expected: 201,
        })
      ).json;
      const body = {
        mentorId: mentor.id,
        title: "Mentoria de regulação",
        startsAt: "2030-01-08T14:00:00-03:00",
        endsAt: "2030-01-08T15:00:00-03:00",
        objectives: "Revisar lacunas regulatórias apontadas no levantamento",
        participants: "Mentor, analista e gestor empresarial",
      };
      const meeting = (
        await req("/development/plans/" + plan.id + "/meetings", {
          cookie: analyst.cookie,
          method: "POST",
          body,
          expected: 201,
        })
      ).json;
      await req("/development/plans/" + plan.id + "/meetings", {
        cookie: analyst.cookie,
        method: "POST",
        body,
        expected: 409,
      });
      await req("/development/meetings/" + meeting.id + "/update", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: 1,
          state: "COMPLETED",
          minutes: "Enquadramento regulatório discutido com a equipe",
          recommendations: "Preparar dossiê de validação técnica e regulatória",
          deliverables: "Dossiê técnico e plano de validação",
        },
        expected: 200,
      });
      const portal = await req("/portal", {
        cookie: manager.cookie,
        expected: 200,
      });
      assert.equal(portal.json.plans[0].goals[0].current_value, 1);
      assert.equal(portal.json.plans[0].meetings[0].state, "COMPLETED");
      const metrics = await req("/v2/dashboard", {
        cookie: admin.cookie,
        expected: 200,
      });
      assert.ok(metrics.json.mentorships >= 1);
      assert.ok(metrics.json.admitted >= 1);
      await req("/development/plans/" + plan.id + "/meetings", {
        cookie: manager.cookie,
        method: "POST",
        body: {
          title: "Reunião solicitada pelo gestor",
          startsAt: "2031-03-05T10:00:00-03:00",
          endsAt: "2031-03-05T11:00:00-03:00",
          objectives: "Conferir o plano de desenvolvimento da empresa",
          participants: "Gestor e analista responsáveis",
        },
        expected: 201,
      });
      for (const actor of [rootSession, admin, analyst]) {
        const plans = await req(
          "/workflow/startups/" + company.startupId + "/plans",
          { cookie: actor.cookie, expected: 200 },
        );
        assert.equal(plans.json.items[0].meetings[0].state, "COMPLETED");
      }
    },
  );
  await check(
    "DISEC_EVALUATION_APPROVAL_PUBLICATION_AND_VERSIONED_REEVALUATION",
    async () => {
      let method = (
        await req("/disec/methods", {
          cookie: rootSession.cookie,
          expected: 200,
        })
      ).json.items[0];
      if (!method)
        method = (
          await req("/disec/methods", {
            cookie: rootSession.cookie,
            method: "POST",
            body: {
              config: defaultMethod,
              baseVersion: 0,
              reason:
                "Ativação institucional da metodologia para a jornada sintética",
            },
            expected: 201,
          })
        ).json;
      const a = (
        await req("/analyses/" + company.analysisId, {
          cookie: analyst.cookie,
          expected: 200,
        })
      ).json;
      const invalidWeights = structuredClone(defaultMethod);
      invalidWeights.weights = { maturity: 50, alignment: 40, readiness: 10 };
      await req("/disec/methods", {
        cookie: rootSession.cookie,
        method: "POST",
        body: {
          config: invalidWeights,
          baseVersion: method.version,
          reason: "Tentativa sintética de alterar os pesos institucionais",
        },
        expected: 422,
      });
      await req("/analyses/" + company.analysisId + "/transition", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: a.revision,
          state: "EM_AUDITORIA",
          justification: "Triagem jurídica conferida no ambiente sintético",
          triage: {
            companyStatus: "ATIVA",
            legalName: "Empresa da jornada sintética",
            cnae: "Desenvolvimento de software",
          },
        },
        expected: 200,
      });
      const path = "/disec/analyses/" + company.analysisId;
      evaluation = (
        await req(path, {
          cookie: analyst.cookie,
          method: "POST",
          body: { action: "create", methodVersion: method.version },
          expected: 200,
        })
      ).json.items[0];
      const payload = {
        ...evaluation.payload,
        scores: evaluation.payload.scores.map((s) => ({
          ...s,
          value: 3,
          justification:
            "Critério validado com as evidências sintéticas da entrevista.",
          evidence:
            "Documento sintético e levantamento registrados na jornada.",
        })),
        primaryVertical: "V4",
        secondaryVerticals: [],
        verticalReason: "Solução de saúde com impacto na atenção primária.",
        interviewDate: "2026-11-12",
        participants: "Analista e decisor sintéticos",
      };
      await req(path, {
        cookie: analyst.cookie,
        method: "POST",
        body: { action: "complete", id: evaluation.id, revision: evaluation.revision, payload: evaluation.payload },
        expected: 422,
      });
      evaluation = (
        await req(path, {
          cookie: analyst.cookie,
          method: "POST",
          body: {
            action: "complete",
            id: evaluation.id,
            revision: evaluation.revision,
            payload,
          },
          expected: 200,
        })
      ).json.items[0];
      const immutable = (
        await root.query(
          "SELECT payload,result,completed_at FROM adtis.disec_evaluation WHERE id=$1",
          [evaluation.id],
        )
      ).rows[0];
      await req("/disec/evaluations/" + evaluation.id + "/approve", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: evaluation.revision,
          justification: "Tentativa de autoaprovação pelo avaliador",
        },
        expected: 403,
      });
      await req("/disec/evaluations/" + evaluation.id + "/approve", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          revision: evaluation.revision,
          justification: "Avaliação revisada pela autoridade administrativa",
        },
        expected: 201,
      });
      const awaitingPublication = (await req("/analytics/evaluation/workbench", {
        cookie: rootSession.cookie,
        expected: 200,
      })).json.startups.find((row) => row.id === company.startupId);
      assert.equal(awaitingPublication.overall, null);
      assert.equal(awaitingPublication.pillars, null);
      await req("/disec/evaluations/" + evaluation.id + "/publish", {
        cookie: admin.cookie,
        method: "POST",
        body: {},
        expected: 201,
      });
      const portal = await req("/portal", {
        cookie: manager.cookie,
        expected: 200,
      });
      assert.equal(portal.json.results[0].snapshot.evaluationId, evaluation.id);
      assert.equal(portal.json.results[0].snapshot.score, 60);
      const workbench = (await req("/analytics/evaluation/workbench", {
        cookie: rootSession.cookie,
        expected: 200,
      })).json;
      const publishedCompany = workbench.startups.find((row) => row.id === company.startupId);
      assert.equal(publishedCompany.overall, 60, "o painel usa o resultado DISEC publicado");
      assert.equal(publishedCompany.track, portal.json.results[0].snapshot.route);
      assert.deepEqual(publishedCompany.pillars, portal.json.results[0].snapshot.pillars);
      const proposal = structuredClone(method.config || defaultMethod);
      proposal.aggregation.maturity = proposal.aggregation.maturity === "weighted" ? "simple" : "weighted";
      proposal.thresholds.maturity = 70;
      const simulation = {
        baseVersion: method.version, config: proposal, reason: "Comparação sintética de ponderação e corte",
      };
      await req("/disec/simulate-portfolio", {
        cookie: manager.cookie, method: "POST", body: simulation, expected: 403,
      });
      const {response, json:impact} = await req("/disec/simulate-portfolio", {
        cookie: rootSession.cookie, method: "POST", body: simulation, expected: 200,
      });
      const change = impact.mudancas.find(item => item.id === evaluation.id);
      assert.equal(impact.modo, "SIMULACAO_COM_RECALCULO");
      assert.equal(change?.nota_atual, 60);
      assert.equal(change?.nota_simulada, 60);
      assert.notEqual(change.trilha_atual, change.trilha_simulada);
      assert.ok(impact.grupos.vertical.some(group => group.nome === "V4"));
      assert.match(impact.exportacao.csv, /Transição/);
      assert.deepEqual((await root.query(
        "SELECT payload,result,completed_at FROM adtis.disec_evaluation WHERE id=$1", [evaluation.id],
      )).rows[0], immutable);
      assert.equal((await root.query("SELECT after_data->>'reason' reason FROM adtis.audit_event WHERE request_id=$1 AND action='DISEC_PORTFOLIO_SIMULATED'",
        [response.headers.get("x-request-id")])).rows[0]?.reason, simulation.reason);
      console.log("PASS_DISEC_PORTFOLIO_RECALCULATION");
      const revision = (
        await req("/workflow/startups/" + company.startupId + "/revisions", {
          cookie: analyst.cookie,
          method: "POST",
          body: {
            originalId: evaluation.id,
            reason: "Novas evidências justificam uma reavaliação autorizada",
          },
          expected: 201,
        })
      ).json;
      const reopened = (
        await req("/workflow/revisions/" + revision.id + "/transition", {
          cookie: admin.cookie,
          method: "POST",
          body: {
            state: "AUTHORIZED",
            revision: 1,
            reason:
              "Reavaliação autorizada com preservação do resultado anterior",
          },
          expected: 200,
        })
      ).json;
      assert.ok(reopened.analysisId);
      const currentCompany=(await req("/startups",{cookie:rootSession.cookie,expected:200})).json.items.find(s=>s.id===company.startupId);
      assert.equal(currentCompany.analysisId,reopened.analysisId);
      assert.equal(currentCompany.disecApproved.currentAnalysis,false);
      assert.equal(currentCompany.disecPublished.evaluationId,evaluation.id);
      assert.equal(currentCompany.currentEvaluationId,reopened.replacementId);
      assert.equal(currentCompany.publicationStatus,"NOT_PUBLISHED");
      assert.equal(currentCompany.pendingItems.some(p=>p.type==="PUBLICATION"),false);
      const replacement = (
        await req("/disec/analyses/" + reopened.analysisId, {
          cookie: analyst.cookie,
          expected: 200,
        })
      ).json.items.find((e) => e.id === reopened.replacementId);
      assert.ok(replacement);
      const ra = (
        await req("/analyses/" + reopened.analysisId, {
          cookie: analyst.cookie,
          expected: 200,
        })
      ).json;
      await req("/analyses/" + reopened.analysisId + "/transition", {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          revision: ra.revision,
          state: "EM_AUDITORIA",
          justification: "Dados jurídicos reconferidos para a nova avaliação",
          triage: {
            companyStatus: "ATIVA",
            legalName: "Empresa da jornada sintética",
            cnae: "Desenvolvimento de software",
          },
        },
        expected: 200,
      });
      await req("/disec/analyses/" + reopened.analysisId, {
        cookie: analyst.cookie,
        method: "POST",
        body: {
          action: "complete",
          id: replacement.id,
          revision: replacement.revision,
          payload,
        },
        expected: 200,
      });
      const updated = (
        await req("/disec/analyses/" + reopened.analysisId, {
          cookie: analyst.cookie,
          expected: 200,
        })
      ).json.items.find((e) => e.id === replacement.id);
      await req("/disec/evaluations/" + updated.id + "/approve", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          revision: updated.revision,
          justification: "Reavaliação conferida pela autoridade administrativa",
        },
        expected: 201,
      });
      await req("/workflow/revisions/" + revision.id + "/transition", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          state: "COMPLETED",
          revision: 2,
          reason:
            "Nova avaliação aprovada; histórico original permanece íntegro",
        },
        expected: 200,
      });
      const approvedCompany=(await req("/startups",{cookie:rootSession.cookie,expected:200})).json.items.find(s=>s.id===company.startupId);
      assert.equal(approvedCompany.currentEvaluationId,reopened.replacementId);
      assert.equal(approvedCompany.pendingItems.some(p=>p.type==="EVALUATION"),false);
      assert.equal(approvedCompany.pendingItems.some(p=>p.type==="APPROVAL"),false);
      assert.equal(approvedCompany.pendingItems.some(p=>p.type==="PUBLICATION"),true);
      assert.deepEqual(
        (
          await root.query(
            "SELECT payload,result,completed_at FROM adtis.disec_evaluation WHERE id=$1",
            [evaluation.id],
          )
        ).rows[0],
        immutable,
      );
      const ranking = await req("/v2/ranking?route=Converter", {
        cookie: admin.cookie,
        expected: 200,
      });
      const dashboard = (
        await req("/v2/dashboard", { cookie: admin.cookie, expected: 200 })
      ).json;
      assert.ok(
        dashboard.methodMetrics.some(
          (m) => m.methodVersion === method.version && m.maturity === 60,
        ),
      );
      assert.ok(
        dashboard.evolution.some((e) => e.startupId === company.startupId),
      );
      const beforePublication = ranking.json.items.find(r => r.startupId === company.startupId);
      assert.equal(beforePublication?.evaluationId,evaluation.id);
      assert.equal(beforePublication.currentEvaluationId,updated.id);
      await req("/disec/evaluations/" + updated.id + "/publish", {
        cookie: admin.cookie, method:"POST",body:{},expected:201,
      });
      newerEvaluationId=updated.id;
      const currentRank = (await req("/v2/ranking?route=Converter", {cookie:admin.cookie,expected:200})).json.items
        .find(r => r.startupId === company.startupId);
      assert.equal(currentRank?.evaluationId,updated.id);
      assert.equal(currentRank.route,"Converter");
      assert.ok(currentRank.position>0);
      assert.equal(currentRank.scoreDelta,0);
      const resultHistory=(await req("/portal",{cookie:manager.cookie,expected:200})).json.results;
      assert.deepEqual(resultHistory.slice(0,2).map(r=>r.snapshot.evaluationId),[updated.id,evaluation.id]);
    },
  );
  await check(
    "SECURITY_CONCURRENT_MUTATIONS_SUSPENSION_RECOVERY_AND_DATABASE_GRANTS",
    async () => {
      const row = (
        await req("/workflow/plans/" + plan.id + "/tasks", {
          cookie: analyst.cookie,
          method: "POST",
          body: { title: "Concorrência sintética", assignedTo: analyst.id },
          expected: 201,
        })
      ).json;
      const body = {
        state: "DOING",
        revision: 1,
        reason: "Início concorrente da atividade sintética",
      };
      const concurrent = await Promise.all([
        req("/workflow/tasks/" + row.id + "/transition", {
          cookie: analyst.cookie,
          method: "POST",
          body,
        }),
        req("/workflow/tasks/" + row.id + "/transition", {
          cookie: analyst.cookie,
          method: "POST",
          body,
        }),
      ]);
      assert.deepEqual(
        concurrent.map((r) => r.response.status).sort(),
        [200, 409],
      );
      const key = randomUUID(),
        doneBody = {
          state: "DONE",
          revision: 2,
          reason: "Conclusão idempotente da atividade sintética",
        };
      const replay = await Promise.all([
        req("/workflow/tasks/" + row.id + "/transition", {
          cookie: analyst.cookie,
          method: "POST",
          body: doneBody,
          key,
          expected: 200,
        }),
        req("/workflow/tasks/" + row.id + "/transition", {
          cookie: analyst.cookie,
          method: "POST",
          body: doneBody,
          key,
          expected: 200,
        }),
      ]);
      assert.ok(
        replay.some(
          (r) => r.response.headers.get("Idempotency-Replayed") === "true",
        ),
      );
      await req("/identity/accounts/" + analyst.id + "/state", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          state: "SUSPENDED",
          revision: 1,
          reason: "Suspensão sintética para testar revogação de sessões",
        },
        expected: 200,
      });
      await req("/analyses", { cookie: analyst.cookie, expected: 401 });
      await req("/identity/accounts/" + analyst.id + "/state", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          state: "ACTIVE",
          revision: 2,
          reason: "Reativação sintética exige nova autenticação",
        },
        expected: 200,
      });
      await req("/analyses", { cookie: analyst.cookie, expected: 401 });
      await req("/identity/recovery", {
        method: "POST",
        body: { login: analyst.login },
        expected: 202,
      });
      const secret = (
        await root.query(
          "SELECT t.purpose,t.digest,s.ciphertext FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest WHERE t.login=$1 AND t.purpose='RECOVERY' AND t.revoked_at IS NULL ORDER BY t.created_at DESC LIMIT 1",
          [analyst.login],
        )
      ).rows[0];
      const token = revealSecret(secret, process.env.ADTIS_DELIVERY_KEY),
        newPassword = "Recovered-synthetic-only-password-12345";
      const consumed = await Promise.all([
        req("/identity/accept", {
          method: "POST",
          body: { token, password: newPassword },
        }),
        req("/identity/accept", {
          method: "POST",
          body: { token, password: newPassword },
        }),
      ]);
      assert.deepEqual(
        consumed.map((r) => r.response.status).sort(),
        [201, 409],
      );
      await req("/auth/login", {
        method: "POST",
        body: { username: analyst.login, password },
        expected: 401,
      });
      const login = await req("/auth/login", {
        method: "POST",
        body: { username: analyst.login, password: newPassword },
        expected: 200,
      });
      analyst.cookie = login.response.headers.get("set-cookie").split(";")[0];
      await req("/identity/context", {
        cookie: analyst.cookie,
        method: "POST",
        body: { type: "INTERNAL" },
        expected: 200,
      });
      const unsafe = (
        await root.query(
          "SELECT n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','captacao','workflow') AND (p.proname ~ '_0[0-9]{2}$') AND has_function_privilege('app_api',p.oid,'EXECUTE')",
        )
      ).rows;
      assert.deepEqual(unsafe, []);
      assert.deepEqual(
        (
          await root.query(
            "SELECT n.nspname||'.'||p.proname AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','captacao','workflow') AND has_function_privilege('app_auth',p.oid,'EXECUTE') ORDER BY 1",
          )
        ).rows.map((r) => r.fn),
        [
          "adtis.auth_change_own_password",
          "adtis.auth_confirm_recent_session",
          "adtis.auth_create_session",
          "adtis.auth_credential",
          "adtis.auth_login_gate",
          "adtis.auth_own_sessions",
          "adtis.auth_record_login_result",
          "adtis.auth_revoke_other_sessions",
          "adtis.auth_revoke_session",
          "adtis.auth_session",
          "identity.mfa_begin",
          "identity.mfa_context",
          "identity.mfa_failure",
          "identity.mfa_finish",
          "identity.mfa_password_confirm",
          "identity.mfa_recover",
        ],
      );
    },
  );
  await check(
    "BROWSER_ALL_FIVE_PROFILES_CONNECTED_PANELS_AND_RESPONSIVE_LAYOUT",
    async () => {
      process.env.ADTIS_TEST_LEGACY_NAVIGATION="false";
      browser = await chromium.launch({ headless: true });
      const profiles = [
        { name: "superadmin", cookie: rootSession.cookie },
        { name: "administrador", ...admin },
        { name: "analista", ...analyst },
        { name: "gestor", ...manager },
      ];
      // The revoked collaborator logs in afresh; no session is resurrected.
      const login = await req("/auth/login", {
        method: "POST",
        body: { username: collaborator.login, password },
        expected: 200,
      });
      collaborator.cookie = login.response.headers
        .get("set-cookie")
        .split(";")[0];
      await req("/identity/context", {
        cookie: collaborator.cookie,
        method: "POST",
        body: { type: "ENTERPRISE", startupId: company.startupId },
        expected: 200,
      });
      profiles.push({ name: "colaborador", ...collaborator });
      for (const p of profiles) {
        ctx.tick();
        const browserSession = (
          await req("/session", { cookie: p.cookie, expected: 200 })
        ).json;
        if (["superadmin", "administrador", "analista"].includes(p.name)) {
          assert.equal(browserSession.activeContext.type, "INTERNAL");
          assert.ok(
            browserSession.capabilities.some(
              (capability) => capability.action === "startup.read",
            ),
            p.name + " must retain startup.read in the internal context",
          );
        }
        const context = await browser.newContext({
          viewport: { width: 1440, height: 1000 },
        });
        const cookie = p.cookie.split("=");
        await context.addCookies([
          { name: cookie[0], value: cookie[1], url: ctx.origin },
        ]);
        const page = await context.newPage(),
          errors = [],
          httpErrors = [];
        page.on("response", async (r) => {
          if (r.url().includes("/api/") && r.status() >= 400)
            httpErrors.push({
              url: r.url(),
              status: r.status(),
              body: await r.text().catch(() => ""),
            });
        });
        page.on("pageerror", (e) => errors.push(e.stack || e.message));
        await page.goto(ctx.origin);
        await page.waitForLoadState("domcontentloaded");
        if (["superadmin", "administrador", "analista"].includes(p.name)) {
          assert.equal(
            await page.getByText("Gestão ADTIS 2.0", { exact: true }).count(),
            0,
            p.name + " must use the original unified shell",
          );
          await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
          if(p.name==='superadmin'){
            await page.getByRole('heading',{name:'Classificação por faixa de nota geral'}).waitFor();
            await page.getByRole('table',{name:'Classificação por faixa de nota geral'}).waitFor();
            await page.screenshot({path:artifactPath('visao-geral-publicada-desktop.png'),fullPage:true,animations:'disabled'});
            for(const [path,artifact] of [
              ['/pages/analises.html','central-de-analises'],
              ['/pages/ranking-geral.html','ranking-geral'],
              ['/pages/administracao-avancada.html','administracao-avancada'],
            ]){
              const panelPage=await context.newPage();
              try {
                await panelPage.goto(ctx.origin+path);
                if(artifact==='administracao-avancada'){
                  await panelPage.waitForFunction(()=>document.body.dataset.adminState==='ready');
                  await panelPage.getByText(/Versão ativa \d+\. Cada ativação cria uma nova versão/).waitFor();
                } else {
                  await panelPage.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
                }
                await panelPage.screenshot({path:artifactPath(artifact+'-desktop.png'),fullPage:true,animations:'disabled'});
              } finally {await panelPage.close();}
            }
          }
          await page.getByRole('link',{name:'Acompanhamento Empresarial 360°',exact:true}).click();
          const frame=page.frameLocator('#adtis-acompanhamento-frame');
          try {
            await frame.locator('[data-open-company="CAD-'+company.startupId+'"]').first().waitFor({state:'visible'});
          } catch(error) {
            await page.screenshot({path:artifactPath(p.name+'-portfolio-failure.png'),fullPage:true});
            throw Error(p.name+' portfolio failed: '+error.message+'; HTTP '+JSON.stringify(httpErrors.map(({url,status})=>({url,status})))+'; panel '+(await frame.locator('body').innerText()).slice(0,3000),{cause:error});
          }
          await frame.locator('[data-open-company="CAD-'+company.startupId+'"]').first().click();
          await frame.getByRole('button',{name:'Voltar à carteira de empresas',exact:true}).waitFor();
          await frame.getByRole('heading',{name:'Resumo do acompanhamento',exact:true}).waitFor();
          if(p.name==='superadmin')await page.screenshot({path:artifactPath('acompanhamento-360-publicado-desktop.png'),fullPage:true,animations:'disabled'});
        } else {
          await page.waitForURL('**/pages/portal-empresa.html');
          assert.equal(browserSession.activeContext.type,'ENTERPRISE',p.name+' context');
          assert.equal(browserSession.activeContext.startupId,company.startupId,p.name+' startup');
          try {
            await page.waitForFunction(()=>['ready','error','context'].includes(document.body.dataset.portalState));
            assert.equal(await page.locator('body').getAttribute('data-portal-state'),'ready',p.name+' portal state');
            const canReadProfile=browserSession.capabilities.some(c=>c.action==='enterprise.profile.read'&&c.scope.id===company.startupId);
            assert.equal(await page.locator('#company').innerText(),canReadProfile?'Empresa da jornada sintética':'Minha empresa',p.name+' company (permission-aware)');
          } catch (error) {
            throw Error(p.name+' portal failed: '+error.message+'; HTTP '+JSON.stringify(httpErrors.map(({url,status})=>({url,status})))+'; page errors '+JSON.stringify(errors),{cause:error});
          }
          await page.getByRole('button',{name:'Desenvolvimento',exact:true}).waitFor();
        }
        ctx.tick();
        if (p.name === 'superadmin') {
          await page.getByRole('link',{name:'Gestão de Pessoas',exact:true}).click();
          const people=page.frameLocator('#adtis-superadmin-frame');
          await people.locator('#makeInvite').waitFor({state:'visible'});
          await people.locator('#makeInvite').click();
          const dlg=people.getByRole('dialog',{name:'Emitir convite real',exact:true});
          await dlg.waitFor();
          const email='browser.' + randomUUID().replaceAll("-", "") + '@adtis.org.br';
          await dlg.locator('[name=fullName]').fill('Usuário provisionado pelo navegador');
          await dlg.locator('[name=login]').fill(email);
          await dlg.locator('[name=role]').selectOption('ANALISTA');
          await dlg.locator('[name=startupId]').selectOption('');
          await dlg.locator('[name=expiresAt]').fill(new Date(Date.now()+30*86400000).toISOString().slice(0,10));
          await dlg.locator('[name=actions][value="startup.read"]').check();
          await dlg.locator('[name=reason]').fill('Convite sintético para homologação');
          await dlg.locator('[name=password]').fill('Synthetic-only-password-12345');
          await dlg.getByRole('button',{name:'Enviar convite',exact:true}).click();
          await dlg.waitFor({state:'hidden'});
          assert.equal((await root.query("SELECT count(*)::int n FROM identity.access_token WHERE login=$1",[email])).rows[0].n,1);
        }
        if (p.name === 'analista') {
          const frame=page.frameLocator('#adtis-acompanhamento-frame');
          await frame.locator('[data-tab="jornada"]').first().click();
          await frame.getByRole('button',{name:'Criar atividade',exact:true}).click();
          const dlg=frame.getByRole('dialog',{name:'Criar atividade',exact:true});
          await dlg.locator('[name=title]').fill('Atividade criada pelo navegador');
          await dlg.locator('[name=description]').fill('Entregável sintético registrado pela interface.');
          await dlg.locator('[name=assignedTo]').selectOption(analyst.id);
          await dlg.getByRole('button',{name:'Confirmar no servidor',exact:true}).click();
          await dlg.waitFor({state:'hidden'});
          assert.equal((await root.query("SELECT count(*)::int n FROM workflow.task WHERE title='Atividade criada pelo navegador'")).rows[0].n,1);
        }
        await page.screenshot({
          path: artifactPath(p.name + "-desktop.png"),
          fullPage: true,
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(250);
        await page.screenshot({
          path: artifactPath(p.name + "-mobile.png"),
          fullPage: true,
        });
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          p.name + " horizontal overflow",
        );
        assert.deepEqual(errors, []);
        await context.close();
      }
    },
  );
  await check(
    "PORTFOLIO_TRANSFER_PRESERVES_ASSESSMENTS_AND_REMOVES_OLD_ACCESS",
    async () => {
      const second = await invite(
        admin,
        "portfolio." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
        "ANALISTA",
        roleActions.ANALISTA,
        null,
        admin.snapshot.assignments.find((a) => a.role === "ADMIN_DELEGADO").id,
      );
      const before = (
        await root.query(
          "SELECT id,evaluator,payload,result,completed_at FROM adtis.disec_evaluation WHERE startup_id=$1 ORDER BY created_at,id",
          [company.startupId],
        )
      ).rows;
      await req("/identity/startups/" + company.startupId + "/portfolio", {
        cookie: admin.cookie,
        method: "POST",
        body: {
          userId: second.id,
          reason:
            "Redistribuição da carteira para continuidade do acompanhamento",
        },
        expected: 200,
      });
      assert.ok(
        !(
          await req("/startups", { cookie: analyst.cookie, expected: 200 })
        ).json.items.some((s) => s.id === company.startupId),
      );
      await req("/workflow/startups/" + company.startupId + "/plans", {
        cookie: analyst.cookie,
        expected: 403,
      });
      await req("/workflow/startups/" + company.startupId + "/plans", {
        cookie: second.cookie,
        expected: 200,
      });
      assert.deepEqual(
        (
          await root.query(
            "SELECT id,evaluator,payload,result,completed_at FROM adtis.disec_evaluation WHERE startup_id=$1 ORDER BY created_at,id",
            [company.startupId],
          )
        ).rows,
        before,
      );
    },
  );
  assert.deepEqual(
    (
      await root.query(
        "SELECT password_hash FROM adtis.admin_credential WHERE user_id='lsnADMIN'",
      )
    ).rows[0],
    credentialBefore,
  );
  await check("MANUAL_REGISTRATION_TO_PUBLISHED_PORTAL_WITHOUT_CAPTURE", async()=>{
    const rootCookie=rootSession.cookie;
    const registered=(await req("/startups",{
      cookie:rootCookie,method:"POST",expected:201,
      body:{
        name:"Empresa manual da homologação",sector:"Saúde digital",city:"Fortaleza",
        documentType:"CPF",document:"52998224725",
        profile:{contactName:"Representante sintético",email:"manual-journey@example.invalid",stage:"Validação",summaryMode:"OMITTED",verticals:"V4"},
      },
    })).json;
    const companyId=registered.id;
    const analysis="/analyses/"+registered.analysisId;
    const evaluationPath="/disec"+analysis;
    const draftPortfolio=(await req("/startups",{cookie:rootCookie,expected:200})).json.items;
    assert.equal(draftPortfolio.find(row=>row.id===companyId)?.currentAnalysisState,"EM_TRIAGEM");
    const unranked=(await req("/v2/ranking",{cookie:rootCookie,expected:200})).json.items
      .find(row=>row.startupId===companyId);
    assert.equal(unranked?.position,null);
    assert.equal(unranked.score,null);
    const rankHistory='/v2/ranking/history?startupId='+companyId;
    assert.deepEqual((await req(rankHistory,{cookie:rootCookie,expected:200})).json.items,[]);
    assert.equal((await req("/metrics",{cookie:rootCookie,expected:200})).json.startups,draftPortfolio.length);

    const representative=await invite(rootSession,"manual." + randomUUID().replaceAll("-", "") + "@adtis.org.br","GESTOR_STARTUP",
      ["enterprise.profile.read","enterprise.results.read","enterprise.document.read"],companyId);
    const portal=async(expectedStage, expectedScore=null)=>{
      const view=(await req("/portal",{cookie:representative.cookie,expected:200})).json;
      assert.equal(view.company.id,companyId);
      assert.equal(view.evaluationStage,expectedStage);
      assert.equal(view.results[0]?.snapshot.score??null,expectedScore);
      assert.equal(JSON.stringify(view).includes("Evidência interna sintética"),false);
      return view;
    };
    await portal("IN_TRIAGE");
    await req(rankHistory,{cookie:representative.cookie,expected:403});
    const foreignDigest=createHash("sha256").update(manager.cookie.split("=")[1]).digest("hex");
    await assert.rejects(ctx.sql(manager.id,foreignDigest,c=>c.query(
      "SELECT workflow.enterprise_evaluation_stage($1)",[companyId]
    )),{code:"42501"});

    await req("/auth/reauthenticate",{
      cookie:rootCookie,method:"POST",body:{password:"Synthetic-only-password-12345"},expected:200,
    });
    await req("/identity"+analysis+"/assign",{
      cookie:rootCookie,method:"POST",body:{userId:analyst.id,reason:"Distribuição autorizada da análise manual",revision:(await req(analysis,{cookie:rootCookie,expected:200})).json.revision},expected:200,
    });
    const triage=(await req(analysis,{cookie:analyst.cookie,expected:200})).json;
    await req(analysis+"/transition",{
      cookie:analyst.cookie,method:"POST",expected:200,
      body:{revision:triage.revision,state:"EM_AUDITORIA",justification:"Triagem manual verificada no ambiente isolado",
        triage:{companyStatus:"ATIVA",legalName:"Empresa manual da homologação",cnae:"Desenvolvimento de software"}},
    });
    await portal("IN_EVALUATION");
    const document=(await req("/workflow/startups/"+companyId+"/documents",{
      cookie:analyst.cookie,method:"POST",expected:201,
      body:{analysisId:registered.analysisId,title:"Esclarecimento técnico",reason:"Descreva a tecnologia utilizada e anexe a evidência disponível."},
    })).json;
    assert.ok((await portal("IN_EVALUATION")).documents.some(row=>row.id===document.id&&row.state==="REQUESTED"));
    const method=(await req(evaluationPath,{cookie:analyst.cookie,expected:200})).json.methods[0];
    const draft=(await req(evaluationPath,{cookie:analyst.cookie,method:"POST",body:{action:"create",methodVersion:method.version},expected:200})).json.items[0];
    const partial={...draft.payload,scores:draft.payload.scores.map((criterion,i)=>i===0?{
      ...criterion,value:3,justification:"Primeiro critério documentado",evidence:"Evidência interna sintética",
    }:criterion)};
    await req(evaluationPath,{
      cookie:analyst.cookie,method:"POST",body:{action:"save",id:draft.id,revision:draft.revision,payload:partial},expected:200,
    });
    const saved=(await req(evaluationPath,{cookie:analyst.cookie,expected:200})).json.items[0];
    assert.equal(saved.payload.scores[0].value,3);
    assert.equal(saved.result.complete,false);
    assert.equal(saved.result.final,null);
    await portal("IN_EVALUATION");
    const complete={...saved.payload,
      scores:saved.payload.scores.map(criterion=>({...criterion,value:3,justification:"Critério validado na jornada manual",evidence:"Evidência interna sintética"})),
      primaryVertical:"V4",verticalReason:"Solução digital verificada na entrevista da empresa.",
      interviewDate:"2026-11-12",participants:"Analista e representante sintéticos",
    };
    const reviewed=(await req(evaluationPath,{
      cookie:analyst.cookie,method:"POST",body:{action:"complete",id:saved.id,revision:saved.revision,payload:complete},expected:200,
    })).json.items[0];
    assert.equal(reviewed.result.final,60);
    await portal("IN_REVIEW");
    const official="/disec/evaluations/"+reviewed.id;
    await req(official+"/approve",{
      cookie:rootCookie,method:"POST",body:{revision:reviewed.revision,justification:"Revisão institucional do cadastro manual"},expected:201,
    });
    await portal("AWAITING_PUBLICATION");
    await req(official+"/publish",{cookie:rootCookie,method:"POST",body:{},expected:201});
    const released=await portal("PUBLISHED",60);
    assert.equal(released.results[0].snapshot.route,"Converter");
    const ranked=(await req("/v2/ranking",{cookie:rootCookie,expected:200})).json.items.find(r=>r.startupId===companyId);
    assert.equal(ranked?.evaluationId,reviewed.id);
    assert.ok(ranked.position>0);

    const revision=(await req("/workflow/startups/"+companyId+"/revisions",{
      cookie:analyst.cookie,method:"POST",expected:201,
      body:{originalId:reviewed.id,reason:"Nova entrevista e evidências da empresa manual"},
    })).json;
    const replacement=(await req("/workflow/revisions/"+revision.id+"/transition",{
      cookie:rootCookie,method:"POST",expected:200,
      body:{state:"AUTHORIZED",revision:1,reason:"Reavaliação da empresa manual autorizada"},
    })).json;
    await portal("IN_TRIAGE",60);
    const newAnalysis="/analyses/"+replacement.analysisId;
    const newEvaluation="/disec"+newAnalysis;
    const newTriage=(await req(newAnalysis,{cookie:analyst.cookie,expected:200})).json;
    await req(newAnalysis+"/transition",{
      cookie:analyst.cookie,method:"POST",expected:200,
      body:{revision:newTriage.revision,state:"EM_AUDITORIA",justification:"Triagem da reavaliação manual confirmada",
        triage:{companyStatus:"ATIVA",legalName:"Empresa manual da homologação",cnae:"Desenvolvimento de software"}},
    });
    await portal("IN_EVALUATION",60);
    const newDraft=(await req(newEvaluation,{cookie:analyst.cookie,expected:200})).json.items
      .find(row=>row.id===replacement.replacementId);
    const updated=(await req(newEvaluation,{
      cookie:analyst.cookie,method:"POST",expected:200,
      body:{action:"complete",id:newDraft.id,revision:newDraft.revision,
        payload:{...complete,scores:complete.scores.map(criterion=>({...criterion,value:4}))}},
    })).json.items.find(row=>row.id===newDraft.id);
    assert.equal(updated.result.final,80);
    const updatedOfficial="/disec/evaluations/"+updated.id;
    await req(updatedOfficial+"/approve",{
      cookie:rootCookie,method:"POST",expected:201,
      body:{revision:updated.revision,justification:"Segunda avaliação da empresa manual revisada"},
    });
    await portal("AWAITING_PUBLICATION",60);
    await req("/workflow/revisions/"+revision.id+"/transition",{
      cookie:rootCookie,method:"POST",expected:200,
      body:{state:"COMPLETED",revision:2,reason:"Reavaliação concluída com histórico preservado"},
    });
    await req(updatedOfficial+"/publish",{cookie:rootCookie,method:"POST",body:{},expected:201});
    const history=(await portal("PUBLISHED",80)).results;
    assert.deepEqual(history.map(record=>record.snapshot.evaluationId),[updated.id,reviewed.id]);
    const current=(await req("/v2/ranking",{cookie:rootCookie,expected:200})).json.items.find(r=>r.startupId===companyId);
    assert.equal(current?.evaluationId,updated.id);
    assert.equal(current.scoreDelta,20);
    const rankRows=(await req(rankHistory,{cookie:rootCookie,expected:200})).json;
    assert.equal(rankRows.source,'CURRENT_AUTHORIZED_PORTFOLIO');
    assert.equal(rankRows.items[0].position,current.position);
    assert.deepEqual(rankRows.items.map(row=>row.evaluationId),[updated.id,reviewed.id]);
    const browser=await chromium.launch({headless:true});
    try {
      const page=await browser.newPage({viewport:{width:1280,height:900}});
      await page.context().addCookies([{name:'adtis_session',value:rootCookie.split('=')[1],url:ctx.origin}]);
      await page.goto(ctx.origin+'/pages/ranking-geral.html');
      await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
      await page.getByRole('row').filter({hasText:'Empresa manual da homologação'}).locator('[data-open]').first().click();
      await page.locator('[data-dtab=history]').click();
      const positionRegion=page.locator('[data-position-history]');
      await positionRegion.getByText('80 pontos',{exact:false}).waitFor();
      await positionRegion.getByText('60 pontos',{exact:false}).waitFor();
      await page.goto(ctx.origin+'/pages/acompanhamento-360.html#empresa/'+companyId);
      await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
      await page.getByRole('heading',{name:'Resumo do acompanhamento'}).waitFor();
      await page.locator('.neo-stat-disec[data-tab=avaliacoes]').click();
      await page.getByRole('heading',{name:'Evolução por critério',exact:true}).waitFor();
      await page.getByRole('heading',{name:'Histórico de posições',exact:true}).waitFor();
      await page.getByRole('row').filter({hasText:'Tecnologia e produto'}).filter({hasText:'+1 pts'}).waitFor();
      await page.screenshot({path:artifactPath('acompanhamento-360-evolucao.png'),animations:'disabled',fullPage:true});
      const representativePage=await browser.newPage({viewport:{width:390,height:844}});
      await representativePage.context().addCookies([{name:'adtis_session',value:representative.cookie.split('=')[1],url:ctx.origin}]);
      await representativePage.goto(ctx.origin+'/pages/portal-empresa.html');
      await representativePage.waitForFunction(()=>document.body.dataset.portalState==='ready');
      await representativePage.getByRole('button',{name:'Resultados DISEC',exact:true}).click();
      const recommendation=history[0].snapshot.recommendation;
      assert.ok(recommendation);
      await representativePage.getByText(recommendation,{exact:true}).first().waitFor();
      await representativePage.screenshot({path:artifactPath('portal-recomendacao-publicada.png'),animations:'disabled',fullPage:true});
    } finally {await browser.close();}
    manualJourney={companyId,representativeId:representative.id,evaluations:[updated.id,reviewed.id]};
  });
  await check("PUBLISHED_SNAPSHOTS_AND_COMPANY_PERSIST_AFTER_APPLICATION_RESTART",async()=>{
    await ctx.close();
    runtimeClosed=true;
    const reopened=await testRuntime(process.argv[2],{storage});
    try {
      const adminSession=await reopened.session("lsnADMIN");
      const portfolio=(await reopened.request("/startups",{cookie:adminSession.cookie,expected:200})).json.items;
      assert.equal(portfolio.find(row=>row.id===company.startupId)?.disecPublished?.evaluationId,newerEvaluationId);
      const ranking=(await reopened.request("/v2/ranking",{cookie:adminSession.cookie,expected:200})).json.items;
      assert.equal(ranking.find(row=>row.startupId===company.startupId)?.evaluationId,newerEvaluationId);
      const overview=(await reopened.request("/metrics",{cookie:adminSession.cookie,expected:200})).json;
      assert.equal(overview.startups,portfolio.length);
      assert.ok(overview.published>0);
      assert.ok(overview.publishedMonths.some(month=>month.total>=4&&month.media>=60));
      const enterprise=await reopened.session(manager.id,"ENTERPRISE",company.startupId);
      const portal=(await reopened.request("/portal",{cookie:enterprise.cookie,expected:200})).json;
      assert.deepEqual(portal.results.slice(0,2).map(row=>row.snapshot.evaluationId),[newerEvaluationId,evaluation.id]);
      const manualSession=await reopened.session(manualJourney.representativeId,"ENTERPRISE",manualJourney.companyId);
      const manualPortal=(await reopened.request("/portal",{cookie:manualSession.cookie,expected:200})).json;
      assert.equal(manualPortal.evaluationStage,"PUBLISHED");
      assert.deepEqual(manualPortal.results.map(row=>row.snapshot.evaluationId),manualJourney.evaluations);
    } finally {await reopened.close();}
  });
} finally {
  if (browser) await browser.close();
  if(!runtimeClosed)await ctx.close();
  await rm(directory, { recursive: true, force: true });
  await writeFile(
    artifactPath("jornada-completa.json"),
    JSON.stringify(
      { proof: ctx.target.inspect(), results, http: ctx.evidence },
      null,
      2,
    ) + "\n",
  );
}
