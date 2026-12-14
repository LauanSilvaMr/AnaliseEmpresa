// Full HTTP/browser navigation against one verified disposable PostgreSQL target.
// Synthetic principals/records only; no delivery worker, jobs, webhooks or external mail.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {testRuntime} from './v2-test-runtime.mjs';
import {artifactPath} from './artifacts.mjs';
import {DASHBOARDS,canAccessDashboard} from '../frontend/src/shell/dashboard-registry.js';
import {canOpenPage} from '../frontend/src/access/session-ui.js';
const ctx=await testRuntime(process.argv[2],{}, {realtime:true});
const results=[],errors=[];
let browser;
try{
 const admin=await ctx.session('lsnADMIN');
 const snapshot=(await ctx.request('/session',{cookie:admin.cookie,expected:200})).json;
 assert.equal(DASHBOARDS.filter(d=>d.protected?canOpenPage(snapshot,d.page):canAccessDashboard(snapshot,d.id)).length,10);
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await context.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 await context.route('https://fonts.googleapis.com/**',r=>r.abort());
 await context.route('https://fonts.gstatic.com/**',r=>r.abort());
 const page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 const initialResources=[];page.on('request',r=>initialResources.push(new URL(r.url()).pathname));
 ctx.tick();await page.goto(ctx.origin,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready',null,{timeout:20000});
 assert.deepEqual(await page.locator('#adtis-menu [data-adtis-view]').evaluateAll(links=>links.map(l=>l.dataset.adtisView)),DASHBOARDS.map(d=>d.id));
 assert.equal(await page.locator('#adtis-module-frame').count(),0);
 assert.equal(initialResources.some(path=>path.startsWith('/web-analytics/assets/')),false,'protected entry must not load any reorganized dashboard');
 for(const d of DASHBOARDS){
  ctx.tick();
  await page.locator('#adtis-menu [data-adtis-view="'+d.id+'"]').click();
  await page.waitForURL(url=>url.hash===d.hash);
  if(d.protected){
   await page.locator(d.hash).waitFor({state:'visible'});
   assert.equal(await page.locator('#adtis-module-frame').count(),0);
  }else{
   const frame=page.frameLocator('#adtis-module-frame');
   await frame.locator('[data-module-host="'+d.id+'"]').waitFor({timeout:20000});
   await frame.locator('[role="status"]').filter({hasText:'Carregando '+d.title}).waitFor({state:'hidden'});
   assert.equal(await page.locator('#adtis-module-frame').count(),1);
   assert.equal(await frame.getByText('Acesso negado.',{exact:true}).count(),0);
  }
  results.push({id:d.id,hash:d.hash,result:'PASS'});
  await page.screenshot({path:artifactPath('dashboard-'+d.id+'.png'),fullPage:false});
 }
 // Histórico e refresh entre os módulos que continuam na navegação.
 await page.locator('#adtis-menu [data-adtis-view="empresas"]').click();
 await page.frameLocator('#adtis-module-frame').locator('[data-module-host="empresas"]').waitFor();
 await page.locator('#adtis-menu [data-adtis-view="ranking"]').click();
 await page.frameLocator('#adtis-module-frame').locator('[data-module-host="ranking"]').waitFor();
 await page.goBack();
 await page.frameLocator('#adtis-module-frame').locator('[data-module-host="empresas"]').waitFor();
 await page.goForward();
 await page.frameLocator('#adtis-module-frame').locator('[data-module-host="ranking"]').waitFor();
 ctx.tick();await page.reload({waitUntil:'domcontentloaded'});
 await page.frameLocator('#adtis-module-frame').locator('[data-module-host="ranking"]').waitFor();
 for(const d of DASHBOARDS.filter(d=>!d.protected)){
  const response=await fetch(ctx.origin+d.path,{redirect:'manual'});
  assert.equal(response.status,302);assert.equal(response.headers.get('location'),'/'+d.hash);
 }
 const response=await fetch(ctx.origin+'/pages/administracao-avancada.html?area=methods',{redirect:'manual'});
 assert.equal(response.headers.get('location'),'/#metodologia-disec');
 const publicChild=await fetch(ctx.origin+'/diagnostico');assert.equal(publicChild.status,200);assert.match(await publicChild.text(),/adtis-sync/);
 const forbidden=['/auth/accounts','/captacao/campaigns','/captacao/questionnaires','/captacao/library'];
 for(const path of forbidden)await ctx.request(path,{cookie:admin.cookie,expected:404});
 await context.close();
 // Existing role vocabulary only; explicit capabilities still determine every grant.
 const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND parent_id IS NULL AND revoked_at IS NULL LIMIT 1")).rows[0].id;
 const profiles=[['ADMIN_DELEGADO',['audit.read','environment.read','reports.read']],['ANALISTA',['startup.read','evaluation.read','captacao.read']],['USUARIO',[]]];
 for(const [role,actions] of profiles){
  const uid='modular-'+randomUUID();
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Perfil sintético modular','USUARIO',true)",[uid]);
  if(actions.length)await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,$2,$3,'INTERNAL','GLOBAL',$4,'lsnADMIN')",[uid,role,actions,parent]);
  const identity=await ctx.session(uid),session=(await ctx.request('/session',{cookie:identity.cookie,expected:200})).json;
  const restricted=await browser.newContext();
  await restricted.addCookies([{name:'adtis_session',value:identity.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const target=await restricted.newPage();let moduleImports=[];
  target.on('request',r=>{const p=new URL(r.url()).pathname;if(/Page-|Hub-|vendor-echarts/.test(p))moduleImports.push(p);});
  for(const d of DASHBOARDS.filter(d=>!d.protected)){
   ctx.tick();moduleImports=[];
   await target.goto(ctx.origin+'/web-analytics/index.html?module='+d.id,{waitUntil:'domcontentloaded'});
   if(canAccessDashboard(session,d.id))await target.locator('[data-module-host="'+d.id+'"]').waitFor({timeout:15000});
   else{await target.getByRole('alert').filter({hasText:'Acesso negado.'}).waitFor();assert.deepEqual(moduleImports,[],role+': denied route imported '+d.id);}
   results.push({profile:role,module:d.id,allowed:canAccessDashboard(session,d.id),result:'PASS'});
  }
  for(const path of ['/analytics/overview','/analytics/approvals','/analytics/webhooks','/identity/mailbox-requests'])await ctx.request(path,{cookie:identity.cookie,expected:403});
  await restricted.close();
 }
 const anonymous=await browser.newPage();
 await anonymous.goto(ctx.origin+'/web-analytics/index.html?module=audit');await anonymous.getByText('Autenticação necessária.',{exact:true}).waitFor();await anonymous.close();
 assert.deepEqual(errors,[],'real browser page errors');
 await writeFile(artifactPath('modularization-results.json'),JSON.stringify({target:ctx.target.inspect(),results,errors,requests:ctx.evidence},null,2));
 console.log('PASS MODULARIZATION: 10 dashboards atuais, caminhos canônicos, refresh/history, legacy deep links, retired endpoints, 3 restricted role matrices, backend denial and public child retained');
}finally{await browser?.close();await ctx.close();}
