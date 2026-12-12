import {DomainError,insist} from './domain.mjs';
import {normalizeRegistrationEmail} from '../shared/institutional-identity.mjs';
import {verifyPassword} from './password.mjs';
import {sealCommunicationSecret} from './communication-secrets.mjs';
import {strictInstitutionalLogin,continuityTokenDigest,continuityCodeVerifier,continuitySubjectKey,continuityToken,continuityCode,continuityCredentialFingerprint} from './identity-continuity-secrets.mjs';
const invalid=()=>new DomainError(422,'INVALID_CONTINUITY_CODE','Código inválido ou expirado. Solicite uma nova confirmação.');
function shape(body,keys){insist(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===keys.length&&Object.keys(body).every(k=>keys.includes(k)),422,'INVALID_CONTINUITY_INPUT','Confira os campos da confirmação.');}
function login(value){const result=strictInstitutionalLogin(value);insist(result,422,'INVALID_INSTITUTIONAL_IDENTITY','Informe seu endereço completo em adtis.org.br.');return result;}
function trackingLogin(value){const result=normalizeRegistrationEmail(value);insist(result,422,'INVALID_EMAIL','Informe seu e-mail completo.');return result;}
function protocol(value){insist(typeof value==='string'&&/^ADTIS-[a-f0-9]{32}$/i.test(value),422,'INVALID_PROTOCOL','Informe o protocolo ADTIS recebido.');return 'ADTIS-'+value.slice(6).toLowerCase();}
function token(value){try{return continuityTokenDigest(value);}catch{throw invalid();}}
function code(value){if(typeof value!=='string'||!/^\d{8}$/.test(value))throw invalid();return value;}
export function createIdentityContinuityService({query,authQuery,transaction,deliveryKey}){
 const key=()=>{const k=typeof deliveryKey==='function'?deliveryKey():deliveryKey;insist(typeof k==='string'&&/^[a-f0-9]{64}$/.test(k),503,'DELIVERY_UNAVAILABLE','Entrega transacional indisponível.');return k;};
 function material(kind,recipient,p='',subjectRecipient=recipient){
  const k=key(),challengeToken=continuityToken(),digest=continuityTokenDigest(challengeToken),otp=continuityCode(),dedupe=continuityToken();
  const communicationKind=kind==='TRACKING_RENEWAL'?'TRACKING_RENEWAL_CODE':'IDENTITY_CHANGE_CODE';
  return {challengeToken,digest,dedupe,verifier:continuityCodeVerifier({kind,digest,recipient,protocol:p,code:otp},k),subject:continuitySubjectKey({kind,recipient:subjectRecipient,protocol:p},k),ciphertext:sealCommunicationSecret(communicationKind,dedupe,{code:otp,urlPath:'/pages/identity-continuity.html#'+(kind==='TRACKING_RENEWAL'?'renew/':'transition/')+challengeToken},k)};
 }
 const queued=m=>({queued:true,challengeToken:m.challengeToken,expiresInSeconds:600,resendAfterSeconds:60});
 return {
  async startTrackingRenewal(body,requestId){
   shape(body,['email','protocol']);const email=trackingLogin(body.email),p=protocol(body.protocol),m=material('TRACKING_RENEWAL',email,p);
   await query('SELECT identity.start_tracking_renewal($1,$2,$3,$4,$5,$6,$7,$8)',[email,p,m.digest,m.subject,m.verifier,m.ciphertext,m.dedupe,requestId]);return queued(m);
  },
  async confirmTrackingRenewal(body,requestId){
   shape(body,['challengeToken','email','protocol','code']);const digest=token(body.challengeToken),email=trackingLogin(body.email),p=protocol(body.protocol),otp=code(body.code),trackingToken=continuityToken();
   const verifier=continuityCodeVerifier({kind:'TRACKING_RENEWAL',digest,recipient:email,protocol:p,code:otp},key());
   const r=await query('SELECT identity.confirm_tracking_renewal($1,$2,$3,$4) ok',[digest,verifier,continuityTokenDigest(trackingToken),requestId]);if(!r.rows[0]?.ok)throw invalid();
   return {verified:true,trackingToken,expiresInSeconds:172800};
  },
  async startPrincipalTransition(actor,body,requestId){
   shape(body,['newLogin','password']);const newLogin=login(body.newLogin);insist(actor?.id&&actor.id!=='lsnADMIN'&&actor.sessionHash,403,'TRANSITION_DENIED','Esta conta não permite transição de identidade.');
   insist(typeof body.password==='string'&&Buffer.byteLength(body.password,'utf8')<=1024,403,'REAUTH_FAILED','Confirmação inválida.');
   const context=(await authQuery('SELECT identity.mfa_context($1) data',[actor.sessionHash])).rows[0]?.data;
   insist(context?.id===actor.id,401,'SESSION_REQUIRED','Entre novamente para continuar.');
   const gate=(await authQuery('SELECT adtis.auth_login_gate($1) allowed',['reauth:'+context.login])).rows[0]?.allowed;
   insist(gate,429,'LOGIN_THROTTLED','Aguarde para tentar novamente.');
   const user=(await authQuery('SELECT * FROM adtis.auth_credential($1)',[context.login])).rows[0];
   const valid=user?.id===actor.id&&await verifyPassword(body.password,user.password_hash);
   const recorded=(await authQuery('SELECT adtis.auth_record_login_result($1,$2) allowed',['reauth:'+context.login,!!valid])).rows[0]?.allowed;
   insist(recorded!==false,429,'LOGIN_THROTTLED','Aguarde para tentar novamente.');insist(valid,403,'REAUTH_FAILED','Senha inválida.');
   if(user.mfa_required)insist(context.enrolled&&context.recentMfa,403,'MFA_REAUTH_REQUIRED','Confirme um novo código do autenticador para continuar.');
   insist((await authQuery('SELECT identity.mfa_password_confirm($1,$2) ok',[actor.sessionHash,user.password_hash])).rows[0]?.ok,403,'REAUTH_FAILED','Confirmação inválida.');
   const m=material('IDENTITY_CHANGE',newLogin,'',actor.id);
   await transaction(actor,c=>c.query('SELECT identity.start_principal_transition($1,$2,$3,$4,$5,$6,$7,$8)',[newLogin,m.digest,m.subject,continuityCredentialFingerprint(user.password_hash),m.verifier,m.ciphertext,m.dedupe,requestId]),{authorizationWrite:true});return queued(m);
  },
  async confirmPrincipalTransition(actor,body,requestId){
   shape(body,['challengeToken','newLogin','code']);const digest=token(body.challengeToken),newLogin=login(body.newLogin),otp=code(body.code);
   insist(actor?.id&&actor.id!=='lsnADMIN'&&actor.sessionHash,403,'TRANSITION_DENIED','Esta conta não permite transição de identidade.');
   const verifier=continuityCodeVerifier({kind:'IDENTITY_CHANGE',digest,recipient:newLogin,code:otp},key());
   const r=await transaction(actor,c=>c.query('SELECT identity.confirm_principal_transition($1,$2,$3,$4) ok',[digest,newLogin,verifier,requestId]),{authorizationWrite:true});
   if(!r.rows[0]?.ok)throw invalid();return {changed:true,signInRequired:true};
  },
 };
}
