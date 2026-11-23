// Live HTTP + PostgreSQL verification against an explicitly disposable, networkless database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { testRuntime } from "./v2-test-runtime.mjs";
import { revealSecret, revealVerificationCode } from "../server/delivery-secrets.mjs";

const ctx = await testRuntime(process.argv[2]);
try {
  const email = "verification-" + randomUUID() + "@example.invalid";
  const response = await ctx.request("/identity/register", {
    method:"POST", body:{email,name:"Cadastro de teste"},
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

  const info = await ctx.request("/identity/access-info",{method:"POST",body:{token},expected:200});
  assert.equal(info.json.requiresEmailVerification,true);
  assert.equal(info.json.emailVerified,false);
  const internalAccess=(await ctx.root.query("SELECT identity.access_info($1) info",[row.digest])).rows[0].info;
  assert.equal(internalAccess.approvalRequired,true);
  assert.equal(info.json.login,undefined,"Public response must not reveal destination");

  const blocked = await ctx.request("/identity/accept", {
    method:"POST",body:{token,password:"Synthetic-only-strong-password-4567",name:"Cadastro de teste"},expected:403,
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
    method:"POST",body:{token,password:"Synthetic-only-strong-password-4567",name:"Cadastro de teste"},expected:201,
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
