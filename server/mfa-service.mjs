import { readFileSync, lstatSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { newTotpSecret, secretBase32, sealMfaSecret, openMfaSecret, verifyTotp, recoveryCodes, recoveryVerifier, mfaProof, mfaProofVerifier } from './mfa-crypto.mjs';
import { verifyPassword } from './password.mjs';
import { insist } from './domain.mjs';
export function mfaKey(){
 let key=process.env.ADTIS_MFA_KEY;
 if(!key){
  const production=process.env.NODE_ENV==='production'||process.env.VERCEL==='1'||Boolean(process.env.RAILWAY_ENVIRONMENT_ID||process.env.RAILWAY_PROJECT_ID);
  const path=process.env.ADTIS_MFA_KEY_PATH||(!production?'.local/auth/mfa.key':null);
  if(path)try{const info=lstatSync(path);if(info.isFile()&&(info.mode&0o077)===0)key=readFileSync(path,'utf8').trim();}catch{}
 }
 insist(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key),503,'MFA_UNAVAILABLE','A proteção por autenticador precisa ser configurada pelo responsável institucional.');
 return key;
}
export function createMfaService(query){
 async function context(digest){
  insist(digest,401,'SESSION_REQUIRED','Entre novamente para configurar sua segurança.');
  const data=(await query('SELECT identity.mfa_context($1) data',[digest])).rows[0]?.data;
  insist(data,401,'SESSION_REQUIRED','Entre novamente para configurar sua segurança.');
  insist(!data.blocked,429,'MFA_THROTTLED','Aguarde 15 minutos antes de tentar novamente.');
  return data;
 }
 async function passwordProof(data,password,digest){
  const gate=(await query('SELECT adtis.auth_login_gate($1) allowed',['reauth:'+data.login])).rows[0]?.allowed;
  insist(gate,429,'MFA_THROTTLED','Aguarde antes de tentar novamente.');
  const user=(await query('SELECT * FROM adtis.auth_credential($1)',[data.login])).rows[0];
  const valid=!!user&&user.id===data.id&&await verifyPassword(password,user.password_hash);
  const recorded=await query('SELECT adtis.auth_record_login_result($1,$2) allowed',['reauth:'+data.login,valid]);
  insist(recorded.rows[0]?.allowed!==false,429,'MFA_THROTTLED','Aguarde antes de tentar novamente.');
  insist(valid,403,'REAUTH_FAILED','Confirme sua senha atual.');
  const confirmed=(await query('SELECT identity.mfa_password_confirm($1,$2) ok',[digest,user.password_hash])).rows[0]?.ok;
  insist(confirmed,401,'SESSION_REQUIRED','Entre novamente com sua senha.');
 }
 return {
  async status(digest){
   const data=await context(digest);
   return {required:data.required,enrolled:data.enrolled,verified:data.factorLevel===2,recoveryRemaining:data.recoveryRemaining,recentPassword:data.recentPassword};
  },
  async setup(digest){
   const data=await context(digest);insist(!data.enrolled&&data.recentPassword,403,'MFA_SETUP_DENIED','Entre novamente com sua senha para cadastrar o autenticador.');
   const key=mfaKey(),generated=newTotpSecret(),proof=mfaProof(generated.secret,data.id,key);
   const ciphertext=sealMfaSecret(generated.secret,data.id,key);
   const stored=(await query('SELECT identity.mfa_begin($1,$2,$3) ciphertext',[digest,ciphertext,mfaProofVerifier(proof)])).rows[0]?.ciphertext;
   const secret=secretBase32(openMfaSecret(stored,data.id,key));
   return {secret,otpauth:'otpauth://totp/'+encodeURIComponent('ADTIS:'+data.login)+'?secret='+secret+'&issuer=ADTIS&algorithm=SHA1&digits=6&period=30'};
  },
  async verify(digest,body){
   const data=await context(digest),key=mfaKey();
   if(data.factorLevel===2)await passwordProof(data,body.password,digest);
   else insist(data.recentPassword,401,'SESSION_REQUIRED','Entre novamente com sua senha.');
   insist(data.ciphertext,422,'MFA_SETUP_REQUIRED','Cadastre seu autenticador antes de confirmar o código.');
   if(body.recoveryCode!==undefined){
    insist(typeof body.recoveryCode==='string'&&/^[a-f0-9]{20}$/i.test(body.recoveryCode),422,'INVALID_MFA_CODE','Informe o código de recuperação completo.');
    const codes=body.regenerateRecovery===true?recoveryCodes():null;
    const recovered=(await query('SELECT identity.mfa_recover($1,$2,$3,$4) ok',[digest,recoveryVerifier(body.recoveryCode,data.id,key),codes?.map(code=>recoveryVerifier(code,data.id,key))??null,randomUUID()])).rows[0]?.ok;
    if(!recovered)await query('SELECT identity.mfa_failure($1)',[digest]);
    insist(recovered,422,'INVALID_MFA_CODE','Código inválido, expirado ou já utilizado.');
    return {verified:true,recoveryUsed:true,...(codes?{recoveryCodes:codes}:{})};
   }
   const secret=openMfaSecret(data.ciphertext,data.id,key),counter=verifyTotp(secret,body.code,Date.now(),Number(data.lastCounter??-1));
   if(counter===null){await query('SELECT identity.mfa_failure($1)',[digest]);insist(false,422,'INVALID_MFA_CODE','Código inválido, expirado ou já utilizado.');}
   const codes=(!data.enrolled||body.regenerateRecovery===true)?recoveryCodes():null;
   const confirmed=(await query('SELECT identity.mfa_finish($1,$2,$3,$4,$5,$6) ok',[
    digest,data.ciphertext,counter,mfaProof(secret,data.id,key),codes?.map(code=>recoveryVerifier(code,data.id,key))??null,randomUUID(),
   ])).rows[0]?.ok;
   insist(confirmed,422,'INVALID_MFA_CODE','Código inválido, expirado ou já utilizado.');
   return {verified:true,...(codes?{recoveryCodes:codes}:{})};
  },
 };
}
