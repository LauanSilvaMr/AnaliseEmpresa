import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { hashPassword } from '../server/password.mjs';
import { finishBrowserMfa } from './mfa-fixtures.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2],{}, {realtime:true}),password='Synthetic-browser-MFA-12345';
let browser,stage='bootstrap';
const diagnostics=[];
const pages=[];
const knownPaths=new Set(['/api/session','/api/auth/login','/api/auth/mfa/setup','/api/auth/mfa/verify','/api/auth/reauthenticate','/api/auth/logout','/api/environment/integrations','/api/disec/methods','/api/startups','/api/metrics','/api/v2/ranking','/api/identity/invitations']);
async function browserPage(viewport){
 const context=await browser.newContext({viewport});
 // No dependence on external font downloads in isolated tests.
 await context.route('https://fonts.googleapis.com/**',route=>route.abort());
 await context.route('https://fonts.gstatic.com/**',route=>route.abort());
 const page=await context.newPage();pages.push(page);
 page.on('response',response=>{
  const path=new URL(response.url()).pathname;
  if(knownPaths.has(path)){
   diagnostics.push({stage,path,method:response.request().method(),status:response.status()});
   if(diagnostics.length>80)diagnostics.shift();
  }
 });
 return {context,page};
}
async function principal(role='ADMIN_DELEGADO',actions=['invitation.create']){
 const id='u_'+randomUUID(),login='mfa.ui.'+randomBytes(8).toString('hex')+'@adtis.org.br';
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'MFA UI sintético','USUARIO',true)",[id]);
 await ctx.root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)',[id,login]);
 await ctx.root.query('INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)',[id,await hashPassword(password)]);
 const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,$2,$3,'INTERNAL','GLOBAL',$4,'lsnADMIN')",[id,role,actions,parent]);
 return {id,login};
}
async function signIn(page,user){
 await page.goto(ctx.origin+'/pages/acesso.html?mode=login',{waitUntil:'domcontentloaded'});const form=page.locator('#login');
 await form.getByLabel('E-mail ou identificação de acesso',{exact:true}).fill(user.login);
 await form.getByLabel('Senha',{exact:true}).fill(password);
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login');
 await form.getByRole('button',{name:'Entrar',exact:true}).click();
 const result=await response;assert.equal(result.status(),200);return result.json();
}
async function enter(page,user){
 // Poll local UI state instead of issuing an authenticated HTTP request on every frame.
 await page.waitForFunction(id=>{
  if(document.body?.dataset.portalState==='context')return true;
  return window.ADTIS_BRIDGE_STATUS==='ready'&&window.adtisApiReal?.getSession()?.actor?.id===id;
 },user.id,{polling:100});
 if(await page.evaluate(()=>document.body?.dataset.portalState==='context'))await page.getByRole('button',{name:'Ambiente interno',exact:true}).click();
 await page.waitForFunction(id=>window.ADTIS_BRIDGE_STATUS==='ready'&&window.adtisApiReal?.getSession()?.actor?.id===id,user.id,{polling:100});
 const session=await page.evaluate(()=>window.adtisApiReal.request('/api/session'));
 assert.equal(session.actor.id,user.id);
 assert.equal(session.activeContext?.type,'INTERNAL');
}
async function openAdministration(page){
 const link=page.getByRole('link',{name:'Administração & DISEC',exact:true});
 await link.click();
 await page.waitForURL(url=>url.hash==='#administracao-disec');
 await page.locator('#web-analytics').waitFor({state:'visible'});
 assert.equal(await link.getAttribute('aria-current'),'page');
 assert.equal(await page.locator('#visao-geral').isVisible(),false);
 return page.frameLocator('#adtis-analytics-frame');
}
try{
 const first=await principal('SUPERADMIN',['invitation.create','superadmin.manage','environment.read','methodology.read','criteria.read']),second=await principal();browser=await chromium.launch({headless:true});
 const {context,page}=await browserPage({width:1440,height:1000});
 stage='initial-enrollment';
 const login=await signIn(page,first);assert.equal(login.setupRequired,true);
 const enrollment=page.getByRole('dialog',{name:'Cadastre seu autenticador',exact:true});
 await enrollment.getByLabel('Chave do autenticador',{exact:true}).waitFor();
 await page.screenshot({path:artifactPath('mfa-desktop.png'),mask:[enrollment.getByLabel('Chave do autenticador',{exact:true})]});
 await finishBrowserMfa(ctx,page,login,first.login);await enter(page,first);
 assert.equal(await page.locator('#adtis-mfa-dialog').count(),0);
 assert.equal(await page.evaluate(()=>Object.entries({...localStorage,...sessionStorage}).some(([key,value])=>/secret|otpauth|recovery/i.test(key+' '+value))),false);
 stage='open-administration';
 // Exercise the real same-document shell navigation. Do not reload a session just established by MFA.
 const hub=await openAdministration(page);
 await hub.getByRole('tab',{name:'APIs e Integrações',exact:true}).click();
 await hub.getByRole('button',{name:'Pausar ViaCEP',exact:true}).waitFor();
 stage='integration-step-up';
 const before=(await ctx.root.query('SELECT cep,revision FROM workflow.integration_settings WHERE singleton')).rows[0];
 assert.equal(before.cep,true);
 await ctx.root.query("UPDATE identity.session_security SET mfa_verified_at=now()-interval '6 minutes',recent_auth_at=now()-interval '6 minutes' WHERE token_hash IN (SELECT token_hash FROM adtis.admin_session WHERE user_id=$1)",[first.id]);
 await hub.getByLabel('Senha para alterar integrações',{exact:true}).fill(password);
 const reauth=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/reauthenticate'&&r.request().method()==='POST');
 await hub.getByRole('button',{name:'Pausar ViaCEP',exact:true}).click();
 const denied=await reauth;
 assert.equal(denied.status(),403);
 assert.equal((await denied.json()).code,'MFA_REAUTH_REQUIRED');
 await hub.getByRole('dialog',{name:'Verificação em duas etapas',exact:true}).waitFor();
 assert.deepEqual((await ctx.root.query('SELECT cep,revision FROM workflow.integration_settings WHERE singleton')).rows[0],before,'no protected change before MFA');
 const paused=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/environment/integrations'&&r.request().method()==='POST');
 await finishBrowserMfa(ctx,page,{mfaRequired:true,setupRequired:false},first.login,hub);
 assert.equal((await paused).status(),200);
 assert.equal((await ctx.root.query('SELECT cep FROM workflow.integration_settings WHERE singleton')).rows[0].cep,false);
 await hub.getByRole('button',{name:'Ativar ViaCEP',exact:true}).waitFor();
 await hub.getByLabel('Senha para alterar integrações',{exact:true}).fill(password);
 const activated=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/environment/integrations'&&r.request().method()==='POST');
 await hub.getByRole('button',{name:'Ativar ViaCEP',exact:true}).click();
 assert.equal((await activated).status(),200);
 await hub.getByRole('button',{name:'Pausar ViaCEP',exact:true}).waitFor();
 assert.equal((await ctx.root.query('SELECT cep FROM workflow.integration_settings WHERE singleton')).rows[0].cep,true);
 stage='account-cancellation';
 // The sidebar account manager is available from every authorized shell panel.
 await page.getByRole('button',{name:'Contas neste navegador',exact:true}).click();
 await page.getByRole('button',{name:'Adicionar outra conta',exact:true}).click();
 const add=page.getByRole('dialog',{name:'Adicionar outra conta',exact:true});
 await add.getByLabel('Usuário',{exact:true}).fill(second.login);await add.getByLabel('Senha',{exact:true}).fill(password);
 const pending=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login');
 await add.getByRole('button',{name:'Confirmar',exact:true}).click();
 const pendingResponse=await pending;assert.equal((await pendingResponse.json()).mfaRequired,true);
 await page.getByRole('dialog',{name:'Cadastre seu autenticador',exact:true}).getByRole('button',{name:'Cancelar',exact:true}).click();
 await add.getByRole('alert').filter({hasText:'cancelada'}).waitFor();
 assert.equal(await page.evaluate(async()=> (await window.adtisApiReal.request('/api/session')).actor.id),first.id);
 const pendingCookies=(await context.cookies()).filter(c=>c.name.startsWith('adtis_session_s'));
 assert.equal(pendingCookies.length,1,'cancellation removed only the pending account cookie');
 stage='second-account';
 await add.getByLabel('Senha',{exact:true}).fill(password);
 const added=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login');
 await add.getByRole('button',{name:'Confirmar',exact:true}).click();
 await finishBrowserMfa(ctx,page,await (await added).json(),second.login);await enter(page,second);
 assert.equal(await page.evaluate(async()=> (await window.adtisApiReal.request('/api/session')).actor.id),second.id);
 assert.equal((await context.cookies()).filter(c=>c.name.startsWith('adtis_session_s')).length,2);
 stage='mobile-login';
 const {context:mobile,page:phone}=await browserPage({width:390,height:844});
 const mobileLogin=await signIn(phone,first);assert.equal(mobileLogin.setupRequired,false);
 await phone.getByRole('dialog',{name:'Verificação em duas etapas',exact:true}).waitFor();
 await phone.screenshot({path:artifactPath('mfa-mobile.png')});
 assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await finishBrowserMfa(ctx,phone,mobileLogin,first.login);await enter(phone,first);
 console.log('PASS MFA Chromium: enrollment, saved backups, no secret storage, advanced administration step-up after five minutes, cancellation isolation, second account, mobile recovery');
 await context.close();await mobile.close();
 }catch(error){
 // Only fixed stage names, allowlisted route/status pairs and finite UI state enums.
 // Never dump session storage, cookies, page HTML, OTPs or screenshots of MFA secrets.
 const state=[];
 for(const page of pages){
  if(page.isClosed())continue;
  try{
   state.push(await page.evaluate(()=>{
    const bridge=window.ADTIS_BRIDGE_STATUS;
    const portal=document.body?.dataset.portalState;
    return {bridge:['ready','loading','restricted','error','login','preview'].includes(bridge)?bridge:'unknown',
     portal:['context','ready','loading','error'].includes(portal)?portal:'unknown',
     shell:!!document.querySelector('#adtis-menu'),
     adminSelected:document.querySelector('[data-adtis-view="administracao"]')?.getAttribute('aria-current')==='page',
     mfaDialog:!!document.querySelector('#adtis-mfa-dialog')};
   }));
  }catch{state.push({unavailable:true});}
 }
 console.error('MFA_BROWSER_FAILURE',JSON.stringify({stage,state,requests:diagnostics}));
 throw error;
}finally{await browser?.close();await ctx.close();}
