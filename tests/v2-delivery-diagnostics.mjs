import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
import { persistentDeliveryWorker } from '../server/delivery-worker.mjs';
import { createResendTransport } from '../server/integrations/resend.mjs';
import { deliveryDiagnostic } from '../server/delivery-diagnostics.mjs';
const ctx=await testRuntime(process.argv[2]);
const worker=await ctx.target.client('app_worker');
try{
 for(const [status,transient] of [[403,false],[429,true]]){
  const email='failure.'+randomBytes(8).toString('hex')+'@adtis.org.br';
  await ctx.request('/identity/registration/start',{method:'POST',body:{email,name:'Falha sintética',phone:'85999990000',organization:'Instituição de teste',purpose:'Homologação de transporte'},expected:202});
  const deliver=persistentDeliveryWorker({query:(...args)=>worker.query(...args),key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport:createResendTransport({apiKey:'re_syntheticKey123456',from:'acesso@adtis.com.br',fetchImpl:async()=>({ok:false,status,headers:{get:()=>status===429?'120':null}})})});
  await assert.rejects(deliver(),error=>deliveryDiagnostic(error).category==='HTTP_'+status);
  const failure=(await ctx.root.query('SELECT f.category,f.transient,f.acceptance_uncertain,s.attempts,s.ciphertext,s.verification_ciphertext,extract(epoch from s.next_attempt_at-now()) wait FROM identity.delivery_failure f JOIN identity.delivery_secret s ON s.digest=f.access_digest JOIN identity.access_token t ON t.digest=s.digest WHERE t.login=$1',[email])).rows[0];
  assert.equal(failure.category,'HTTP_'+status);assert.equal(failure.transient,transient);
  if(transient){assert.equal(failure.attempts,1);assert.ok(Number(failure.wait)>=119&&Number(failure.wait)<150);}
  else{assert.equal(failure.attempts,8);assert.equal(failure.ciphertext,'');assert.equal(failure.verification_ciphertext,null);}
 }
 await ctx.root.query("UPDATE identity.delivery_secret SET first_attempt_at=now()-interval '24 hours',next_attempt_at=now() WHERE attempts<8");
 const noSend=persistentDeliveryWorker({query:(...args)=>worker.query(...args),key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport:async()=>assert.fail('Expired idempotency window must not send')});
 assert.equal(await noSend(),false);
 assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.delivery_failure WHERE category='IDEMPOTENCY_EXPIRED'")).rows[0].n,1);
 // New OTP dedupe resets the old horizon, while retrying the same send keeps it.
 const permanent=(await ctx.root.query("SELECT t.login FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest WHERE s.last_error_code='HTTP_403'")).rows[0];
 await ctx.root.query("UPDATE identity.access_token SET created_at=now()-interval '2 minutes' WHERE login=$1",[permanent.login]);
 // Use the original public continuation: private lookup only in this disposable test.
 // The test keeps its own token below; no administrator endpoint exposes it.
 await ctx.root.query('DELETE FROM identity.delivery_secret');
 for(const provider of ['smtp','resend']){
  const email='crash.'+randomBytes(8).toString('hex')+'@adtis.org.br';
  const started=await ctx.request('/identity/registration/start',{method:'POST',body:{email,name:'Falha sintética',phone:'85999990000',organization:'Instituição de teste',purpose:'Homologação de transporte'},expected:202});
  const claim=(await worker.query('SELECT identity.claim_delivery($1) item',[provider])).rows[0].item;
  await ctx.root.query("UPDATE identity.delivery_secret SET lease_until=now()-interval '1 second' WHERE digest=$1",[claim.digest]);
  const again=(await worker.query('SELECT identity.claim_delivery($1) item',[provider])).rows[0].item;
  if(provider==='smtp'){
   assert.equal(again,null,'An uncertain SMTP crash must never automatically resend');
   await ctx.root.query("UPDATE identity.access_token SET created_at=now()-interval '2 minutes' WHERE digest=$1",[claim.digest]);
   await ctx.root.query("UPDATE identity.delivery_secret SET first_attempt_at=now()-interval '24 hours' WHERE digest=$1",[claim.digest]);
   await ctx.request('/identity/registration/resend',{method:'POST',body:{token:started.json.continuationToken},expected:202});
   const reset=(await ctx.root.query('SELECT first_attempt_at,transport_provider FROM identity.delivery_secret WHERE digest=$1',[claim.digest])).rows[0];
   assert.equal(reset.first_attempt_at,null);assert.equal(reset.transport_provider,null);
   await ctx.root.query('DELETE FROM identity.delivery_secret WHERE digest=$1',[claim.digest]);
  }else{
   assert.equal(again.digest,claim.digest);assert.notEqual(again.leaseId,claim.leaseId);
   assert.equal(again.deliveryDedupe,claim.deliveryDedupe,'Safe Resend retry must retain its provider key');
   await worker.query('SELECT identity.settle_delivery($1,$2,true,NULL)',[again.digest,again.leaseId]);
  }
 }
 const admin=await ctx.session('lsnADMIN');
 const report=await ctx.request('/environment/integrations',{cookie:admin.cookie,expected:200});
 assert.ok(report.json.management.delivery.diagnostics.some(d=>d.category==='HTTP_403'));
 assert.doesNotMatch(JSON.stringify(report.json.management.delivery.diagnostics),/re_syntheticKey|@adtis|ciphertext|verifier/);
 console.log('PASS DELIVERY_DIAGNOSTICS: persisted HTTP categories, permanent stop and secret deletion, Retry-After, expired idempotency window, SMTP crash quarantine, fresh resend horizon, authorized monitor');
}finally{await worker.end();await ctx.close();}
