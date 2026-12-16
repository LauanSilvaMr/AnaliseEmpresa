import { transactionalMessage } from '../communication-message.mjs';
/** Explicitly selected Brevo transactional HTTPS transport; no external calls in tests. */
import { email, emailBrand } from './email-message.mjs';
import { providerHttpError, providerNetworkError } from '../delivery-diagnostics.mjs';
export function brevoIdempotencyKey(dedupe){
 if(typeof dedupe!=='string'||!/^[a-f0-9]{64}$/.test(dedupe))throw Error('INVALID_VERIFICATION_EMAIL');
 return dedupe.slice(0,8)+'-'+dedupe.slice(8,12)+'-4'+dedupe.slice(13,16)+'-'+((parseInt(dedupe[16],16)&3)|8).toString(16)+dedupe.slice(17,20)+'-'+dedupe.slice(20,32);
}
export function createBrevoTransport({apiKey,fromEmail,fetchImpl=globalThis.fetch,timeoutMs=10000}={}){
 if(typeof apiKey!=='string'||apiKey.length<16||/[\s\x00-\x1f]/.test(apiKey))throw Error('BREVO_API_KEY_REQUIRED');
 if(!email(fromEmail))throw Error('BREVO_FROM_REQUIRED');
 if(typeof fetchImpl!=='function')throw Error('BREVO_FETCH_REQUIRED');
 if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>60000)throw Error('BREVO_TIMEOUT_INVALID');
 return async function sendVerificationMail({to,subject,url,dedupe,code,communication}){
  const {text,html}=transactionalMessage({to,subject,url,dedupe,code,communication}),idempotencyKey=brevoIdempotencyKey(dedupe);
  const payload={sender:{name:emailBrand,email:fromEmail},to:[{email:to}],subject,htmlContent:html,textContent:text,headers:{idempotencyKey}};
  let response;
  try{response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{
    method:'POST',headers:{'api-key':apiKey,'Content-Type':'application/json','Accept':'application/json',idempotencyKey},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(timeoutMs),redirect:'error'
  });}catch(error){throw providerNetworkError('BREVO_NETWORK_FAILURE',error);}
  let result;
  try{result=await response.json();}catch{throw response?.ok ? Error('BREVO_RESPONSE_INVALID') : providerHttpError('BREVO_DELIVERY_REJECTED', response?.status, response?.headers?.get?.('retry-after'));}
  if(!response.ok){
   // A confirmed prior idempotency response is not an inbox delivery receipt.
   if(result?.code==='duplicate_parameter'&&typeof result.message==='string'&&/idempotenc/i.test(result.message)&&/already|processed|used/i.test(result.message))return {accepted:true};
   throw providerHttpError('BREVO_DELIVERY_REJECTED', response?.status, response?.headers?.get?.('retry-after'));
  }
  if(typeof result?.messageId!=='string'||!result.messageId.trim()||result.messageId.length>512||/[\r\n]/.test(result.messageId))throw Error('BREVO_RESPONSE_INVALID');
  return {accepted:true};
 };
}
