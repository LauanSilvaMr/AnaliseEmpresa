// Live HTTP + PostgreSQL verification against an explicitly disposable, networkless database.
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { testRuntime } from "./v2-test-runtime.mjs";
import { persistentDeliveryWorker } from "../server/delivery-worker.mjs";
import { revealSecret, revealVerificationCode } from "../server/delivery-secrets.mjs";

const webhookSecret = randomBytes(32);
process.env.RESEND_WEBHOOK_SECRET = "whsec_" + webhookSecret.toString("base64");
const ctx = await testRuntime(process.argv[2]);
try {
  const email = "verification." + randomUUID().replaceAll("-", "") + "@adtis.org.br";
  const response = await ctx.request("/identity/register", {
    method:"POST", body:{email,name:"Cadastro de teste",phone:"85999990000",organization:"Instituição sintética",purpose:"Homologação de cadastro"},
    expected:202,
  });
  assert.deepEqual(response.json,{queued:true});

  const entries = (await ctx.root.query(
    "SELECT a.digest,a.purpose,a.template,v.recipient,v.verifier,v.expires_at,v.verified_at, s.ciphertext,s.verification_ciphertext,s.delivery_dedupe FROM identity.access_token a JOIN identity.email_verification v ON v.access_digest=a.digest JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1",
    [email],
  )).rows;
  assert.equal(entries.length,1);
  const row = entries[0];
  assert.equal(row.purpose,"INVITE");
  assert.equal(row.template.selfRegistration,true);
  assert.equal(row.recipient,email);
  assert.match(row.verifier,/^[a-f0-9]{64}$/);
  assert.match(row.delivery_dedupe,/^[a-f0-9]{64}$/);
  assert.ok(row.verification_ciphertext);
  const code = revealVerificationCode({ digest:row.digest, verificationCiphertext:row.verification_ciphertext }, process.env.ADTIS_DELIVERY_KEY);
  const token = revealSecret({ purpose:"INVITE",digest:row.digest,ciphertext:row.ciphertext },process.env.ADTIS_DELIVERY_KEY);
  assert.match(code,/^\d{8}$/);


  const worker = await ctx.target.client("app_worker");
  try {
    const messageId = randomUUID();
    const deliver = persistentDeliveryWorker({
      query: (...args) => worker.query(...args),
      key: process.env.ADTIS_DELIVERY_KEY,
      origin: ctx.origin,
      provider: "resend",
      transport: async (message) => {
        assert.equal(message.to, email);
        assert.equal(message.selfRegistration, true, "published registration template must be selected from persisted registration");
        assert.equal(message.code, code);
        return { accepted: true, providerMessageId: messageId };
      },
    });
    assert.equal(await deliver(), true);
    const state = async () => (await ctx.root.query(
      "SELECT delivery_state,delivered_at FROM identity.email_verification WHERE access_digest=$1",
      [row.digest],
    )).rows[0];
    assert.deepEqual(await state(), { delivery_state: "ACCEPTED", delivered_at: null });

    const notify = async (type, createdAt) => {
      const body = JSON.stringify({
        type, created_at: createdAt,
        data: { email_id: messageId, tags: { adtis_transactional: "1" } },
      });
      const id = "msg_" + randomUUID();
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = createHmac("sha256", webhookSecret)
        .update(id + "." + timestamp + "." + body).digest("base64");
      const response = await fetch(ctx.origin + "/api/webhooks/resend", {
        method: "POST", body,
        headers: {
          "content-type": "application/json", "svix-id": id,
          "svix-timestamp": timestamp, "svix-signature": "v1," + signature,
        },
      });
      assert.equal(response.status, 200);
    };
    const createdAt = new Date().toISOString();
    await notify("email.delivery_delayed", createdAt);
    assert.deepEqual(await state(), { delivery_state: "DEFERRED", delivered_at: null });
    await notify("email.delivered", createdAt);
    const delivered = await state();
    assert.equal(delivered.delivery_state, "DELIVERED");
    assert.equal(delivered.delivered_at.toISOString(), createdAt);
    await notify("email.delivered", createdAt);
    await notify("email.delivery_delayed", createdAt);
    assert.deepEqual(await state(), delivered);
    console.log("PASS RESEND_RECEIPTS: transport acceptance, deferred receipt, confirmed delivery, idempotency");
  } finally {
    await worker.end();
  }

  const info = await ctx.request("/identity/access-info",{method:"POST",body:{token},expected:200});
  assert.equal(info.json.requiresEmailVerification,true);
  assert.equal(info.json.emailVerified,false);
  const internalAccess=(await ctx.root.query("SELECT identity.access_info($1) info",[row.digest])).rows[0].info;
  assert.equal(internalAccess.approvalRequired,true);
  assert.equal(info.json.login,undefined,"Public response must not reveal destination");

  const blocked = await ctx.request("/identity/accept", {
    method:"POST",body:{token,password:"Synthetic-only-strong-password-4567",name:"Cadastro de teste",termsAccepted:true,privacyAcknowledged:true},expected:403,
  });
  assert.equal(blocked.json.code,"EMAIL_VERIFICATION_REQUIRED");

  const wrong = await ctx.request("/identity/verify-email",{
    method:"POST",body:{token,email,code:code==="00000000"?"11111111":"00000000"},expected:422,
  });
  assert.equal(wrong.json.code,"INVALID_EMAIL_VERIFICATION");

  const ok = await ctx.request("/identity/verify-email",{
    method:"POST",body:{token,email,code},expected:200,
  });
  assert.equal(ok.json.verified,true);
  const now = await ctx.request("/identity/access-info",{
    method:"POST",body:{token},expected:200,
  });
  assert.equal(now.json.emailVerified,true);

  const account = await ctx.request("/identity/accept",{
    method:"POST",body:{token,password:"Synthetic-only-strong-password-4567",name:"Cadastro de teste",termsAccepted:true,privacyAcknowledged:true},expected:201,
  });
  assert.equal(account.json.activationStatus,"PENDING_APPROVAL");
  const principal = (await ctx.root.query(
    "SELECT u.active, st.state FROM identity.principal p JOIN adtis.app_user u ON u.id=p.user_id JOIN identity.account_state st ON st.user_id=u.id WHERE p.login=$1",
    [email],
  )).rows[0];
  assert.deepEqual(principal,{active:false,state:"SUSPENDED"});
  console.log("PASS VERIFIED_REGISTRATION_HTTP_SQL: queued, encrypted code, wrong-code rejection, verified acceptance, pending admin approval");
} finally {
  await ctx.close();
}
