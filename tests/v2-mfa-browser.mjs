import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { hashPassword } from '../server/password.mjs';
import { finishBrowserMfa } from './mfa-fixtures.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2]),password='Synthetic-browser-MFA-12345';let browser;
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
 await page.goto(ctx.origin);const form=page.locator('#adtis-live-login');
 await form.getByLabel('Identidade institucional',{exact:true}).fill(user.login);
 await form.getByLabel('Senha',{exact:true}).fill(password);
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login');
 await form.getByRole('button',{name:'Entrar no sistema',exact:true}).click();
 const result=await response;assert.equal(result.status(),200);return result.json();
}
async function enter(page){
 await page.waitForURL('**/pages/portal-empresa.html');
 await page.getByRole('button',{name:'Ambiente interno',exact:true}).click();
 await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
}
try{
 const first=await principal('SUPERADMIN',['invitation.create','superadmin.manage','environment.read','methodology.read','criteria.read']),second=await principal();browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
 const login=await signIn(page,first);assert.equal(login.setupRequired,true);
 const enrollment=page.getByRole('dialog',{name:'Cadastre seu autenticador',exact:true});
 await enrollment.getByLabel('Chave do autenticador',{exact:true}).waitFor();
 await page.screenshot({path:artifactPath('mfa-desktop.png'),mask:[enrollment.getByLabel('Chave do autenticador',{exact:true})]});
 await finishBrowserMfa(ctx,page,login,first.login);await enter(page);
 assert.equal(await page.locator('#adtis-mfa-dialog').count(),0);
 assert.equal(await page.evaluate(()=>Object.entries({...localStorage,...sessionStorage}).some(([key,value])=>/secret|otpauth|recovery/i.test(key+' '+value))),false);
 await page.goto(ctx.origin+'/pages/administracao-avancada.html');
 await page.waitForFunction(()=>document.body?.dataset.adminState==='ready');
 await page.getByRole('button',{name:'APIs e integrações',exact:true}).click();
 await page.getByRole('heading',{name:'ViaCEP',exact:true}).waitFor();
 await ctx.root.query("UPDATE identity.session_security SET mfa_verified_at=now()-interval '6 minutes',recent_auth_at=now()-interval '6 minutes' WHERE token_hash IN (SELECT token_hash FROM adtis.admin_session WHERE user_id=$1)",[first.id]);
 const viaCep=page.getByRole('article').filter({has:page.getByRole('heading',{name:'ViaCEP',exact:true})});
 await page.getByRole('button',{name:'Pausar ViaCEP',exact:true}).click();
 await viaCep.getByLabel('Confirme sua senha',{exact:true}).fill(password);
 const paused=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/environment/integrations'&&r.request().method()==='POST');
 await viaCep.getByRole('button',{name:'Confirmar',exact:true}).click();
 await finishBrowserMfa(ctx,page,{mfaRequired:true,setupRequired:false},first.login);
 assert.equal((await paused).status(),200);
 assert.equal((await ctx.root.query('SELECT cep FROM workflow.integration_settings WHERE singleton')).rows[0].cep,false);
 await page.getByRole('button',{name:'Ativar ViaCEP',exact:true}).click();
 await viaCep.getByLabel('Confirme sua senha',{exact:true}).fill(password);
 await viaCep.getByRole('button',{name:'Confirmar',exact:true}).click();
 await page.getByRole('button',{name:'Pausar ViaCEP',exact:true}).waitFor();
 await page.goto(ctx.origin);await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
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
 await add.getByLabel('Senha',{exact:true}).fill(password);
 const added=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/login');
 await add.getByRole('button',{name:'Confirmar',exact:true}).click();
 await finishBrowserMfa(ctx,page,await (await added).json(),second.login);await enter(page);
 assert.equal(await page.evaluate(async()=> (await window.adtisApiReal.request('/api/session')).actor.id),second.id);
 assert.equal((await context.cookies()).filter(c=>c.name.startsWith('adtis_session_s')).length,2);
 const mobile=await browser.newContext({viewport:{width:390,height:844}}),phone=await mobile.newPage();
 const mobileLogin=await signIn(phone,first);assert.equal(mobileLogin.setupRequired,false);
 await phone.getByRole('dialog',{name:'Verificação em duas etapas',exact:true}).waitFor();
 await phone.screenshot({path:artifactPath('mfa-mobile.png')});
 assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await finishBrowserMfa(ctx,phone,mobileLogin,first.login);await enter(phone);
 console.log('PASS MFA Chromium: enrollment, saved backups, no secret storage, advanced administration step-up after five minutes, cancellation isolation, second account, mobile recovery');
 await context.close();await mobile.close();
}finally{await browser?.close();await ctx.close();}
