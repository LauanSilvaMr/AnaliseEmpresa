import assert from 'node:assert/strict';
import { openMfaSecret,totp } from '../server/mfa-crypto.mjs';
const backups=new WeakMap();
function codesFor(ctx){if(!backups.has(ctx))backups.set(ctx,new Map());return backups.get(ctx);}
export async function captureLogin(page){
 const {promise,resolve}=Promise.withResolvers();
 await page.route('**/api/auth/login',async route=>{
  const response=await route.fetch();const json=await response.json();
  resolve({status:response.status(),json});await route.fulfill({response});
 },{times:1});return {promise};
}
async function proof(ctx,login){
 ctx.target.inspect(); // Refuse any database outside the disposable runner.
 const row=(await ctx.root.query('SELECT p.user_id id,d.secret_ciphertext,d.last_counter FROM identity.principal p JOIN identity.mfa_device d ON d.user_id=p.user_id WHERE p.login=$1',[login])).rows[0];
 assert.ok(row,'synthetic MFA device exists');
 if(Number(row.last_counter)>=Math.floor(Date.now()/30000)){
  const recoveryCode=codesFor(ctx).get(row.id)?.shift();assert.ok(recoveryCode,'synthetic one-use recovery code available');return {id:row.id,recoveryCode};
 }
 return {id:row.id,code:totp(openMfaSecret(row.secret_ciphertext,row.id,process.env.ADTIS_MFA_KEY))};
}
export async function finishSyntheticMfa(ctx,loginResponse,login){
 if(!loginResponse.json.mfaRequired)return;
 const cookie=loginResponse.response.headers.get('set-cookie').split(';')[0];
 if(loginResponse.json.setupRequired)await ctx.request('/auth/mfa/setup',{method:'POST',cookie,body:{},expected:200});
 const {id,...body}=await proof(ctx,login);
 const response=await ctx.request('/auth/mfa/verify',{method:'POST',cookie,body,expected:200});
 if(response.json.recoveryCodes)codesFor(ctx).set(id,[...response.json.recoveryCodes]);
}
export async function finishBrowserMfa(ctx,page,loginResponse,login,dialogRoot=page){
 if(!loginResponse.mfaRequired)return;
 const dialog=dialogRoot.getByRole('dialog',{name:loginResponse.setupRequired?'Cadastre seu autenticador':'Verificação em duas etapas',exact:true});
 await dialog.getByRole('button',{name:'Verificar e continuar',exact:true}).waitFor();
 const {id,code,recoveryCode}=await proof(ctx,login);
 if(recoveryCode)await dialog.getByRole('button',{name:'Usar código de recuperação',exact:true}).click();
 await dialog.getByLabel(recoveryCode?'Código de recuperação':'Código do autenticador',{exact:true}).fill(code||recoveryCode);
 const {promise:verified,resolve:record}=Promise.withResolvers();
 await page.route('**/api/auth/mfa/verify',async route=>{
  const response=await route.fetch();const result=await response.json();
  record({status:response.status(),result});await route.fulfill({response});
 },{times:1});
 await dialog.getByRole('button',{name:'Verificar e continuar',exact:true}).click();
 const response=await verified;assert.equal(response.status,200);
 const result=response.result;
 if(result.recoveryCodes){
  codesFor(ctx).set(id,[...result.recoveryCodes]);
  await dialog.getByRole('checkbox',{name:'Guardei os códigos em um local seguro.',exact:true}).check();
  await dialog.getByRole('button',{name:'Continuar',exact:true}).click();
 }
}
