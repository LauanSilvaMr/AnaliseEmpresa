import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';
import {sharedPublicationFixture} from './shared-publication-fixture.mjs';
import { revealVerificationCode } from '../server/delivery-secrets.mjs';
import {persistentDeliveryWorker} from '../server/delivery-worker.mjs';
import {createResendTransport} from '../server/integrations/resend.mjs';
const ctx=await testRuntime(process.argv[2]);
let browser;
const profile={name:'Pessoa de teste',phone:'85999990000',organization:'Instituição de teste',purpose:'Análise de projetos institucionais'};
const start=async(email)=>ctx.request('/identity/registration/start',{method:'POST',body:{...profile,email},expected:202});
const codeFor=async(email)=>{
 const row=(await ctx.root.query('SELECT a.digest,s.verification_ciphertext FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1 AND a.revoked_at IS NULL',[email])).rows[0];
 return revealVerificationCode({digest:row.digest,verificationCiphertext:row.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);
};
try{
 const email='inline.'+randomBytes(8).toString('hex')+'@example.invalid';
 const first=await start(email),token=first.json.continuationToken;
 const delivery = await ctx.request('/identity/registration/delivery',{method:'POST',body:{token},expected:200});
 assert.equal(delivery.json.state,'QUEUED');
 assert.equal(delivery.json.delivered,false);
 assert.match(token,/^[a-f0-9]{64}$/); assert.equal(first.json.queued,true); assert.equal(first.json.expiresInSeconds,600);
 const before=await ctx.request('/identity/access-info',{method:'POST',body:{token},expected:200});
 assert.equal(before.json.emailVerified,false); assert.equal(before.json.existingCredential,false);
 await ctx.request('/identity/registration/resend',{method:'POST',body:{token},expected:429});
 const oldCode=await codeFor(email);
 await ctx.root.query("UPDATE identity.email_verification SET created_at=now()-interval '20 minutes',expires_at=now()-interval '1 minute' WHERE recipient=$1",[email]);
 await ctx.request('/identity/verify-email',{method:'POST',body:{token,email,code:oldCode},expected:422});
 await ctx.root.query("UPDATE identity.access_token SET created_at=created_at-interval '2 minutes' WHERE login=$1",[email]);
 await ctx.request('/identity/registration/resend',{method:'POST',body:{token},expected:202});
 await ctx.request('/identity/verify-email',{method:'POST',body:{token,email,code:oldCode},expected:422});
 const code=await codeFor(email);
 await ctx.request('/identity/verify-email',{method:'POST',body:{token,email,code},expected:200});
 await ctx.request('/identity/accept',{method:'POST',body:{token,name:profile.name,password:'Synthetic-inline-password-12345',passwordConfirmation:'Synthetic-inline-password-12345'},expected:422});
 const accepted=await ctx.request('/identity/accept',{method:'POST',body:{token,name:profile.name,password:'Synthetic-inline-password-12345',passwordConfirmation:'Synthetic-inline-password-12345',termsAccepted:true,privacyAcknowledged:true},expected:201});
 assert.equal(accepted.json.activationStatus,'PENDING_APPROVAL');assert.match(accepted.json.protocol,/^ADTIS-/);
 const duplicate=await start(email);
 const duplicateInfo=await ctx.request('/identity/access-info',{method:'POST',body:{token:duplicate.json.continuationToken},expected:200});
 assert.deepEqual(duplicateInfo.json,before.json,'Unverified continuation must not enumerate an existing account');
 await ctx.request('/identity/verify-email',{method:'POST',body:{token,email,code},expected:422});
 const failedEmail='rollback.'+randomBytes(8).toString('hex')+'@adtis.org.br';
 await ctx.root.query('ALTER TABLE identity.delivery_secret ADD CONSTRAINT synthetic_queue_failure CHECK(false) NOT VALID');
 try{
  const failed=await ctx.request('/identity/registration/start',{method:'POST',body:{...profile,email:failedEmail},expected:409});
  assert.equal(failed.json.continuationToken,undefined);
  assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.registration WHERE login=$1',[failedEmail])).rows[0].n,0);
 }finally{await ctx.root.query('ALTER TABLE identity.delivery_secret DROP CONSTRAINT synthetic_queue_failure');}
 console.log('PASS INLINE_REGISTRATION: continuation, replacement invalidates OTP, consent, protocol, duplicate privacy, no replay, atomic persistence failure');
 const publication=await sharedPublicationFixture(ctx,{title:'Cadastro sintético publicado',sections:[{id:'main',title:'Dados',questions:[{id:'name',type:'short',label:'Nome',required:true}]}]});
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();
  await page.goto(ctx.origin+'/pages/acesso.html?mode=register&publication='+publication.slug);
  await page.getByLabel('Nome completo',{exact:true}).fill(profile.name);
  const identity='browser.'+randomBytes(8).toString('hex')+'@example.invalid';
  await page.getByLabel('E-mail',{exact:true}).fill(identity);
  await page.getByLabel('Telefone',{exact:true}).fill(profile.phone);
  await page.getByLabel('Instituição ou organização',{exact:true}).fill(profile.organization);
  await page.getByLabel('Finalidade do cadastro',{exact:true}).fill(profile.purpose);
  await page.locator('#signup').getByLabel('Senha',{exact:true}).fill('Synthetic-browser-password-12345');
  await page.locator('#signup').getByLabel('Confirmar senha',{exact:true}).fill('Synthetic-browser-password-12345');
  await page.locator('#s-terms').check();
  const started=page.waitForResponse(r=>r.url().endsWith('/api/captacao/register')&&r.status()===202);
  await page.locator('#signup').getByRole('button',{name:'Criar conta',exact:true}).click();
  const browserToken=(await (await started).json()).continuationToken;
  await page.getByLabel('Código de verificação',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Digite o código enviado ao seu e-mail',exact:true}).waitFor();
  assert.ok(!(await page.locator('#otp-email').innerText()).includes(identity));
  await ctx.root.query('DELETE FROM identity.delivery_secret WHERE digest NOT IN (SELECT digest FROM identity.access_token WHERE login=$1)',[identity]);
  const worker=await ctx.target.client('app_worker');
  let unavailable=true,sends=0,receivedCode;
  const transport=createResendTransport({apiKey:'re_synthetic123456',from:'ADTIS <token@adtis.app.br>',fetchImpl:async(url,options)=>{
   const body=JSON.parse(options.body);
   assert.equal(url,'https://api.resend.com/emails');
   assert.deepEqual(body.to,[identity]);
   assert.equal(body.template.id,'adtis-validacao-cadastro');
   assert.ok(body.template.variables.CODE === await codeFor(identity),'queued code must match transport variable');
   assert.ok(body.template.variables.LOGO_URL);
   receivedCode=body.template.variables.CODE;
   sends++;
   return unavailable?{ok:false,status:503}:{ok:true,json:async()=>({id:randomUUID()})};
  }});
  const deliver=persistentDeliveryWorker({query:(...args)=>worker.query(...args),key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport});
  try {
   await assert.rejects(deliver(),/DELIVERY_FAILED/);
   await page.waitForFunction(()=>document.getElementById('otp-delivery').textContent.includes('Falha'));
   await ctx.root.query("UPDATE identity.access_token SET created_at=created_at-interval '2 minutes' WHERE login=$1",[identity]);
   const resendRequestId=randomUUID();
   await ctx.request('/identity/registration/resend',{method:'POST',key:resendRequestId,body:{token:browserToken},expected:202});
   await ctx.request('/identity/registration/resend',{method:'POST',key:resendRequestId,body:{token:browserToken},expected:429});
   unavailable=false;
   assert.equal(await deliver(),true);
   assert.equal(await deliver(),false);
   assert.equal(sends,2);
   const status=await ctx.request('/identity/registration/delivery',{method:'POST',body:{token:browserToken},expected:200});
   assert.equal(status.json.state,'ACCEPTED');assert.equal(status.json.delivered,false);
   await page.waitForFunction(()=>document.getElementById('otp-delivery').textContent.includes('aceito pelo provedor'));

  } finally {await worker.end();}
  await page.screenshot({path:artifactPath('adtis-id-otp-'+width+'.png'),fullPage:true});
  assert.equal(new URL(page.url()).pathname,'/pages/acesso.html');
  await page.getByLabel('Código de verificação',{exact:true}).fill(receivedCode);
  await page.getByRole('button',{name:'Verificar código e concluir cadastro',exact:true}).click();
  await page.getByRole('heading',{name:'Solicitação concluída',exact:true}).waitFor();
  assert.match(await page.locator('#complete-message').innerText(),/aprovação administrativa/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.screenshot({path:artifactPath('adtis-id-concluido-'+width+'.png'),fullPage:true});
  await context.close();
 }
 console.log('PASS INLINE_REGISTRATION_BROWSER: real PostgreSQL OTP and password, 1440/390, no navigation or localStorage token');
}finally{await browser?.close();await ctx.close();}
