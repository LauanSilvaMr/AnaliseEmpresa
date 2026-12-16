import test from 'node:test';
import assert from 'node:assert/strict';
import { providerHttpError, deliveryFailure, deliveryDiagnostic, providerNetworkError } from '../server/delivery-diagnostics.mjs';
import { configuredDeliveryWorker } from '../server/delivery-worker.mjs';
import { accessSecret, createDeliveryWorker } from '../server/delivery-secrets.mjs';
test('persistent diagnostics distinguish HTTP categories and permanent failures',()=>{
 for(const status of [400,401,403,409,422,429,500,503]){
  const d=deliveryDiagnostic(deliveryFailure(providerHttpError('RESEND_DELIVERY_REJECTED',status),'transport'));
  assert.equal(d.category,'HTTP_'+status);
  assert.equal(d.retryable,status===429||status>=500);
 }
});
test('network causes are reduced to fixed DNS, TLS, connection and timeout categories',()=>{
 for(const [code,category] of [['ENOTFOUND','DNS'],['ECONNREFUSED','CONNECTION'],['CERT_HAS_EXPIRED','TLS'],['ETIMEDOUT','TIMEOUT']]){
  const d=deliveryDiagnostic(deliveryFailure(providerNetworkError('RESEND_NETWORK_FAILURE',{cause:{code},message:'private secret'}),'transport'));
  assert.equal(d.category,category);assert.equal(d.acceptanceUncertain,true);assert.doesNotMatch(JSON.stringify(d),/private|secret/);
 }
});
test('Retry-After is bounded, sanitized and propagated to settlement metadata',()=>{
 const d=deliveryDiagnostic(deliveryFailure(providerHttpError('RESEND_DELIVERY_REJECTED',429,'120'),'transport'));
 assert.equal(d.retryAfterSeconds,120);
 assert.equal(deliveryDiagnostic(providerHttpError('RESEND_DELIVERY_REJECTED',429,'secret')).retryAfterSeconds,0);
});
test('release receives safe metadata and release errors cannot mask delivery failure',async()=>{
 const key='b'.repeat(64),secret=accessSecret('RECOVERY',key);let recorded;
 const deliver=createDeliveryWorker({key,origin:'https://example.invalid',claim:async()=>({...secret,purpose:'RECOVERY',login:'test@example.invalid'}),transport:async()=>{throw providerHttpError('RESEND_DELIVERY_REJECTED',403);},markDelivered:async()=>assert.fail(),release:async(digest,diagnostic)=>{recorded=diagnostic;throw Error('private database details');}});
 await assert.rejects(deliver(),error=>{
  assert.equal(error.message,'DELIVERY_FAILED');assert.equal(deliveryDiagnostic(error).category,'LEASE_RELEASE');
  assert.doesNotMatch(JSON.stringify(error),/private/);return true;
 });
 assert.equal(recorded.category,'HTTP_403');assert.equal(recorded.retryable,false);
});

test('production worker requires the institutional sender, without changing local test configuration',()=>{
 assert.throws(()=>configuredDeliveryWorker(async()=>assert.fail(),{NODE_ENV:'production',EMAIL_PROVIDER:'resend',RESEND_API_KEY:'re_syntheticKey123456',RESEND_FROM:'onboarding@resend.dev'}),/RESEND_INSTITUTIONAL_FROM_REQUIRED/);
});
