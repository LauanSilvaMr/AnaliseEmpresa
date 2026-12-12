// Regressão funcional: dados e caixa de e-mail sintéticos em PostgreSQL descartável.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { testRuntime } from "./v2-test-runtime.mjs";
import { persistentDeliveryWorker } from "../server/delivery-worker.mjs";
import { totp } from "../server/mfa-crypto.mjs";
const ctx = await testRuntime(process.argv[2]);
let worker;
function hexSecret(value) {
  let bits = 0,
    n = 0;
  const bytes = [];
  for (const ch of value) {
    n = (n << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((n >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes).toString("hex");
}
try {
  const admin = await ctx.session("lsnADMIN"),
    email = "invite." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
    inbox = [];
  await ctx.request("/identity/invitations", {
    cookie: admin.cookie,
    method: "POST",
    body: {
      login: email,
      fullName: "Pessoa sintética de regressão",
      role: "SUPERADMIN",
      context: "INTERNAL",
      activationPolicy: "SELF_SERVICE",
    },
    expected: 202,
  });
  const record = (
    await ctx.root.query(
      "SELECT template,digest FROM identity.access_token WHERE login=$1 AND purpose='INVITE'",
      [email],
    )
  ).rows[0];
  assert.equal(record.template.activationPolicy, "ADMIN_APPROVAL");
  worker = await ctx.target.client("app_worker");
  const deliver = persistentDeliveryWorker({
    query: (...args) => worker.query(...args),
    key: process.env.ADTIS_DELIVERY_KEY,
    origin: ctx.origin,
    provider: "resend",
    transport: async (msg) => {
      inbox.push(msg);
      return { accepted: true, providerMessageId: randomUUID() };
    },
  });
  assert.equal(await deliver(), true);
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].to, email);
  const token = inbox[0].url.split("/").pop(),
    password = "Synthetic-invitation-password-12345";
  const accept = () =>
    ctx.request("/identity/accept", {
      method: "POST",
      body: {
        token,
        password,
        passwordConfirmation: password,
        name: "Pessoa sintética de regressão",
      },
    });
  assert.equal(
    (await accept()).response.status,
    403,
    "e-mail precisa ser confirmado",
  );
  await ctx.request("/identity/verify-email", {
    method: "POST",
    body: { token, email, code: inbox[0].code },
    expected: 200,
  });
  const accepted = await accept();
  assert.equal(accepted.response.status, 201, JSON.stringify(accepted.json));
  assert.equal(accepted.json.activationStatus, "PENDING_APPROVAL");
  const uid = accepted.json.id;
  assert.equal(
    (
      await ctx.root.query(
        "SELECT role,active FROM adtis.app_user WHERE id=$1",
        [uid],
      )
    ).rows[0].role,
    "ADMIN",
  );
  await ctx.request("/auth/login", {
    method: "POST",
    body: { username: email, password },
    expected: 401,
  });
  const state = (
    await ctx.root.query(
      "SELECT revision FROM identity.account_state WHERE user_id=$1",
      [uid],
    )
  ).rows[0];
  await ctx.request("/identity/accounts/" + uid + "/state", {
    cookie: admin.cookie,
    method: "POST",
    body: {
      state: "ACTIVE",
      revision: Number(state.revision),
      reason: "Aprovação administrativa de regressão",
    },
    expected: 200,
  });
  const login = await ctx.request("/auth/login", {
    method: "POST",
    body: { username: email, password },
    expected: 200,
  });
  assert.equal(login.json.mfaRequired, true);
  const cookie = login.response.headers.get("set-cookie").split(";")[0];
  await ctx.request("/identity/accounts", { cookie, expected: 401 });
  const setup = await ctx.request("/auth/mfa/setup", {
    cookie,
    method: "POST",
    body: {},
    expected: 200,
  });
  await ctx.request("/auth/mfa/verify", {
    cookie,
    method: "POST",
    body: { code: totp(hexSecret(setup.json.secret)) },
    expected: 200,
  });
  await ctx.request("/identity/context", {
    cookie,
    method: "POST",
    body: { type: "INTERNAL" },
    expected: 200,
  });
  const snapshot = await ctx.request("/session", { cookie, expected: 200 });
  assert.ok(
    snapshot.json.capabilities.some((c) => c.action === "superadmin.manage"),
  );
  await ctx.request("/identity/accounts", { cookie, expected: 200 });
  const replay = await accept();
  assert.ok(
    replay.response.status >= 400,
    "convite consumido não pode ser aceito novamente",
  );
  for (const role of [
    "ADMIN_DELEGADO",
    "ANALISTA",
    "GESTOR_STARTUP",
    "COLABORADOR",
  ])
    await ctx.request("/identity/invitations", {
      cookie: admin.cookie,
      method: "POST",
      body: {
        login: "retired." + randomUUID().replaceAll("-", "") + "@adtis.org.br",
        role,
      },
      expected: 422,
    });
  const child = (
    await ctx.root.query(
      "SELECT id,parent_id,scope_type,context FROM identity.assignment WHERE user_id=$1 AND role='SUPERADMIN'",
      [uid],
    )
  ).rows[0];
  const original = (
    await ctx.root.query(
      "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL",
    )
  ).rows[0];
  assert.notEqual(child.id, original.id);
  assert.equal(child.parent_id, original.id);
  assert.equal(child.scope_type, "GLOBAL");
  assert.equal(child.context, "INTERNAL");
  await ctx.request("/identity/grants/" + child.id + "/revoke", {
    cookie: admin.cookie,
    method: "POST",
    body: {},
    expected: 200,
  });
  const revoked = await ctx.request("/session", { cookie, expected: 200 });
  assert.equal(
    revoked.json.capabilities.length,
    0,
    "revogação remove as permissões do convite aceito",
  );
  await ctx.request("/identity/accounts", { cookie, expected: 403 });
  console.log(
    "PASS SUPERADMIN_INVITATION: emissão, e-mail sintético, aprovação obrigatória, senha, login, MFA, acesso, consumo único e revogação",
  );
} finally {
  if (worker) await worker.end();
  await ctx.close();
}
