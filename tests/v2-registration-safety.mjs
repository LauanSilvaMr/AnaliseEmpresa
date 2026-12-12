import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
import { revealVerificationCode } from '../server/delivery-secrets.mjs';
const ctx=await testRuntime(process.argv[2]);
const profile={name:'Segurança de cadastro',phone:'85999990000',organization:'Instituição sintética',purpose:'Homologação de segurança'};
const start=async(email)=>ctx.request('/identity/registration/start',{method:'POST',body:{...profile,email},expected:202});
const rowFor=async(email)=>(await ctx.root.query('SELECT a.digest,s.verification_ciphertext FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1 AND a.revoked_at IS NULL',[email])).rows[0];
const codeFor=async(email)=>{const r=await rowFor(email);return revealVerificationCode({digest:r.digest,verificationCiphertext:r.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);};
const verify=(token,email,code,expected)=>ctx.request('/identity/verify-email',{method:'POST',body:{token,email,code},expected});
try{
 const email='privacy.'+randomBytes(8).toString('hex')+'@adtis.org.br';
 const tokens=[];
 for(let i=0;i<4;i++)tokens.push((await start(email)).json.continuationToken);
 const real=tokens[2],decoy=tokens[3];
 // First two real tokens were replaced; the fourth request is rate limited internally.
 const actual=await codeFor(email),wrong=actual==='00000000'?'11111111':'00000000';
 for(let i=0;i<6;i++){
  const a=await verify(real,email,wrong,422),b=await verify(decoy,email,wrong,422);
  assert.equal(a.json.code,b.json.code);assert.equal(a.json.detail,b.json.detail);
 }
 console.log('PASS REGISTRATION_PRIVACY: exhausted real and decoy OTP responses indistinguishable');
 const expiredEmail='expiry.'+randomBytes(8).toString('hex')+'@adtis.org.br',expired=(await start(expiredEmail)).json.continuationToken;
 await verify(expired,expiredEmail,await codeFor(expiredEmail),200);
 await ctx.root.query("UPDATE identity.email_verification SET created_at=now()-interval '20 minutes',expires_at=now()-interval '1 minute' WHERE recipient=$1",[expiredEmail]);
 await ctx.root.query("UPDATE identity.access_token SET created_at=now()-interval '2 minutes' WHERE login=$1",[expiredEmail]);
 await ctx.request('/identity/registration/resend',{method:'POST',body:{token:expired},expected:202});
 const info=await ctx.request('/identity/access-info',{method:'POST',body:{token:expired},expected:200});
 assert.equal(info.json.emailVerified,false);
 await verify(expired,expiredEmail,await codeFor(expiredEmail),200);
 console.log('PASS REGISTRATION_EXPIRY: expired verified proof replaced and requires new OTP');
 // Clean queued synthetic messages so the controlled claim addresses only this test.
 await ctx.root.query('DELETE FROM identity.delivery_secret');
 const leaseEmail='lease.'+randomBytes(8).toString('hex')+'@adtis.org.br',leaseToken=(await start(leaseEmail)).json.continuationToken;
 const leaseRow=await rowFor(leaseEmail);
 await ctx.root.query("UPDATE identity.access_token SET created_at=now()-interval '2 minutes' WHERE login=$1",[leaseEmail]);
 const worker=await ctx.target.client('app_worker');
 try{
  const claim=(await worker.query('SELECT identity.claim_delivery() item')).rows[0].item;
  assert.equal(claim.digest,leaseRow.digest);
  await ctx.request('/identity/registration/resend',{method:'POST',body:{token:leaseToken},expected:429});
  const unchanged=(await ctx.root.query('SELECT lease_id FROM identity.delivery_secret WHERE digest=$1',[claim.digest])).rows[0];
  assert.equal(unchanged.lease_id,claim.leaseId,'Public resend must not steal an active lease');
  assert.equal(Number((await ctx.root.query("SELECT coalesce(template->>'publicResends','0') resends FROM identity.access_token WHERE digest=$1",[claim.digest])).rows[0].resends),0,'Deferred resend must not consume quota');
  await ctx.root.query("UPDATE identity.delivery_secret SET lease_until=now()-interval '1 second' WHERE digest=$1",[claim.digest]);
  await ctx.root.query("UPDATE identity.access_token SET template=template-'lastPublicResend' WHERE digest=$1",[claim.digest]);
  await ctx.request('/identity/registration/resend',{method:'POST',body:{token:leaseToken},expected:202});
  assert.equal((await worker.query('SELECT identity.settle_delivery($1,$2,true,NULL) settled',[claim.digest,claim.leaseId])).rows[0].settled,false);
 }finally{await worker.end();}
 console.log('PASS REGISTRATION_LEASE: active worker lease preserved; stale worker cannot settle replacement');
}finally{await ctx.close();}
