import test from 'node:test';
import assert from 'node:assert/strict';
import { providerHttpError, deliveryFailure, formatDeliveryFailure } from '../server/delivery-diagnostics.mjs';
import { createResendTransport } from '../server/integrations/resend.mjs';
import { createBrevoTransport } from '../server/integrations/brevo.mjs';
import { validateMailDestination } from '../server/email-origin.mjs';
import { accessSecret, sealVerificationCode, createDeliveryWorker } from '../server/delivery-secrets.mjs';
const cases = [[401,'AUTHENTICATION'],[403,'FORBIDDEN'],[400,'INVALID_REQUEST'],[422,'INVALID_REQUEST'],[429,'RATE_LIMIT'],[503,'PROVIDER_UNAVAILABLE'],[409,'PROVIDER_REJECTED'],[undefined,'PROVIDER_REJECTED'],['403','PROVIDER_REJECTED']];
for (const [status,reason] of cases) test('HTTP '+status+' maps to '+reason,()=>{
  const source=providerHttpError('RESEND_DELIVERY_REJECTED',status);
  assert.equal(source.message,'RESEND_DELIVERY_REJECTED');
  const error=deliveryFailure(source,'transport');
  assert.equal(error.message,'DELIVERY_FAILED');
  assert.match(formatDeliveryFailure(error), new RegExp('^DELIVERY_FAILED '+reason+' \\| '));
});
test('local recipient policy failure reports the configuration block without exposing the recipient',()=>{
  let blocked;
  try { validateMailDestination('http://localhost:3000/#acesso', 'private@example.org', {}); }
  catch (error) { blocked = error; }
  assert.ok(blocked);
  const failure = deliveryFailure(blocked, 'transport');
  assert.match(formatDeliveryFailure(failure), /^DELIVERY_FAILED LOCAL_RECIPIENT_BLOCKED /);
  assert.doesNotMatch(formatDeliveryFailure(failure), /private@example.org/);
});

test('safe diagnostics do not echo arbitrary error details',()=>{
  const error=deliveryFailure(Error('private-token user@example.com 12345678'),'transport');
  assert.equal(formatDeliveryFailure(error),'DELIVERY_FAILED UNKNOWN | Falha de entrega sem categoria identificada.');
  assert.doesNotMatch(JSON.stringify(error),/private-token|example.com|12345678/);
});
test('local decoding and settlement failures are distinct from transport',()=>{
  assert.match(formatDeliveryFailure(deliveryFailure(Error('secret'),'decode')), /^DELIVERY_FAILED MESSAGE_PREPARATION /);
  assert.match(formatDeliveryFailure(deliveryFailure(Error('secret'),'settle')), /^DELIVERY_FAILED SETTLEMENT /);
});
test('network and malformed provider responses are distinguished',()=>{
  assert.match(formatDeliveryFailure(deliveryFailure(Error('RESEND_NETWORK_FAILURE'),'transport')), /^DELIVERY_FAILED NETWORK /);
  assert.match(formatDeliveryFailure(deliveryFailure(Error('BREVO_RESPONSE_INVALID'),'transport')), /^DELIVERY_FAILED INVALID_RESPONSE /);
  assert.match(formatDeliveryFailure(deliveryFailure(Error('SMTP_REJECTED'),'transport')), /^DELIVERY_FAILED SMTP_REJECTED /);
});
const key='a'.repeat(64), apiKey='re_'+'b'.repeat(32), origin='https://example.invalid';
const address='sender@example.invalid';
const secret=accessSecret('INVITE',key);
const item={purpose:'INVITE',digest:secret.digest,ciphertext:secret.ciphertext,login:'recipient@example.invalid',verificationCiphertext:sealVerificationCode('12345678',secret.digest,key)};
for(const [name,make] of [
  ['Resend',fetchImpl=>createResendTransport({apiKey,from:address,fetchImpl})],
  ['Brevo',fetchImpl=>createBrevoTransport({apiKey,fromEmail:address,fetchImpl})],
]){
  test(name+' HTTP 403 survives the real worker boundary without exposing provider content',async()=>{
    const transport=make(async()=>({ok:false,status:403,json:async()=>({message:'private-token recipient@example.invalid 12345678'})}));
    let released=0;
    const worker=createDeliveryWorker({key,origin,transport,claim:async()=>item,markDelivered:async()=>assert.fail('must not settle success'),release:async digest=>{assert.equal(digest,item.digest);released++;}});
    await assert.rejects(worker(),error=>{
      assert.equal(error.message,'DELIVERY_FAILED');
      const log=formatDeliveryFailure(error);
      assert.match(log,/^DELIVERY_FAILED FORBIDDEN /);
      assert.doesNotMatch(log,/private-token|recipient@example.invalid|12345678/);
      assert.equal(error.cause,undefined);
      return true;
    });
    assert.equal(released,1);
  });
}
test('failed settlement never pretends the message was accepted by the database',async()=>{
  let releases=0;
  const worker=createDeliveryWorker({key,origin,claim:async()=>item,transport:async()=>({accepted:true}),markDelivered:async()=>{throw Error('private DB information')},release:async()=>{releases++;}});
  await assert.rejects(worker(),error=>/^DELIVERY_FAILED SETTLEMENT /.test(formatDeliveryFailure(error)));
  assert.equal(releases,1);
});
