import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2]);
let browser;
try{
 const id='analyst_'+randomUUID();
 const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Analista Geral isolado','USUARIO',true)",[id]);
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,context,scope_type,actions,parent_id,issued_by) VALUES($1,'ANALISTA','INTERNAL','GLOBAL',ARRAY['captacao.read'],$2,'lsnADMIN')",[id,parent]);
 const session=await ctx.session(id);
 console.log('BROWSER_STAGE session ready');
 browser=await chromium.launch({headless:true});
 console.log('BROWSER_STAGE browser ready');
 const context=await browser.newContext();
 await context.addCookies([{name:'adtis_session',value:session.cookie.slice('adtis_session='.length),url:ctx.origin}]);
 await context.route('https://fonts.googleapis.com/**',route=>route.abort());
 await context.route('https://fonts.gstatic.com/**',route=>route.abort());
 const page=await context.newPage();
 page.setDefaultTimeout(15000);
 page.setDefaultNavigationTimeout(20000);
 const globalRequests=[],errors=[],responses=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)responses.push({path:new URL(r.url()).pathname,status:r.status()});});
 page.on('request',req=>{if(/\/api\/analytics\/(overview|stream|ws|email|jobs|views|metrics-definitions)/.test(req.url()))globalRequests.push(new URL(req.url()).pathname);});
 for(const width of [1440,1280,820,390]){
  await page.setViewportSize({width,height:900});
  console.log('BROWSER_STAGE navigation',width);
  await page.goto(ctx.origin+'/#diagnostico-empresarial',{waitUntil:'domcontentloaded'});
  console.log('BROWSER_STAGE document ready');
  await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  console.log('BROWSER_STAGE bridge ready');
  const hub=page.frameLocator('#adtis-analytics-frame');
  try{await hub.getByRole('tab',{name:'Resumo & Funil',exact:true}).waitFor({timeout:15000});}catch(e){
   await page.screenshot({path:artifactPath('child-access-failure.png'),fullPage:true});
   console.error(JSON.stringify({errors,responses,frames:await Promise.all(page.frames().map(async frame=>({url:frame.url()?new URL(frame.url()).pathname:'unloaded',headings:await frame.locator('h1,h2').allTextContents()})))}));throw e;
  }
  assert.equal(await hub.getByRole('tab',{name:'Web Analytics Global',exact:true}).count(),0);
  assert.equal(await hub.getByRole('tab',{name:/Gerenciar Perguntas/}).count(),0);
  assert.equal(await page.locator('#adtis-menu [data-adtis-view="analytics"]').isVisible(),false);
  assert.equal(await page.locator('#adtis-menu [data-adtis-view="diagnostico"]').isVisible(),true);
  await hub.getByRole('tab',{name:/Alertas/}).click();
  assert.equal(await hub.getByRole('button',{name:'Sincronizar',exact:true}).isDisabled(),true);
  await page.screenshot({path:artifactPath(`analyst-child-${width}.png`),fullPage:true});
 }
 assert.deepEqual(globalRequests,[],'child analyst must not request global administration APIs');
 await ctx.root.query("UPDATE identity.assignment SET scope_type='STARTUP',scope_reference=gen_random_uuid() WHERE user_id=$1",[id]);
 await ctx.request('/analytics/child-alerts',{cookie:session.cookie,expected:403});
 console.log('PASS CHILD_ANALYST_BROWSER: real session, child-only navigation, read-only controls, 4 viewports, no global data requests');
}finally{console.log('BROWSER_STAGE closing browser');await browser?.close();console.log('BROWSER_STAGE closing runtime');await ctx.close();}
