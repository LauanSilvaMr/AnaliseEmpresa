import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {randomUUID} from 'node:crypto';
import {testRuntime} from './v2-test-runtime.mjs';
import {artifactPath} from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2],{}, {realtime:true});
let browser;
try{
 const admin=await ctx.session('lsnADMIN');
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390]){
  ctx.tick();const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  await context.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const page=await context.newPage();await page.route('https://fonts.googleapis.com/**',r=>r.abort());
  await page.goto(ctx.origin);await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  assert.equal(await page.locator('#adtis-admin-menu').isVisible(),true);
  await page.locator('[data-admin-tab=methods]').click();const body=page.frameLocator('#adtis-admin-frame');
  await body.getByRole('heading',{name:'Metodologia e versões',exact:true}).waitFor();
  assert.equal(await body.locator('body>aside').isVisible(),false);
  const areas=[['audit','Histórico de auditoria'],['health','Diagnóstico da aplicação'],['integrations','APIs e integrações'],['mailboxes','Pedidos de caixa institucional'],['institution','Configuração institucional'],['reports','Relatórios DISEC'],['child','Analítica do Sistema Filho']];
  for(const [id,title] of areas){
   ctx.tick();await page.locator('[data-admin-tab="'+id+'"]').click();
   await body.getByRole('heading',{name:title,exact:true}).waitFor();
   assert.ok(new URL(page.url()).hash.startsWith('#administracao'));
   assert.equal(await page.locator('#visao-geral').isVisible(),false,'only the selected panel is visible');
   assert.equal(await page.locator('.adtis-sidebar').isVisible(),true);
   assert.equal(await body.getByText('Dados fictícios para visualização.',{exact:false}).count(),0);
  }
  assert.equal(context.pages().length,1,'administration never creates another tab');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:artifactPath('admin-shell-'+width+'.png'),fullPage:true});
  await page.getByRole('link',{name:'Visão Geral',exact:true}).click();
  assert.equal(await page.locator('#administracao').isVisible(),false);
  assert.equal(await page.locator('#adtis-admin-menu').isVisible(),true);
  await context.close();
 }
 const company=randomUUID();
 await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) VALUES($1,$2,'Empresa sintética do filtro','Teste','Cidade sintética')",[company,'admin-shell-'+company]);
 const reportContext=await browser.newContext();await reportContext.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 const reportPage=await reportContext.newPage();await reportPage.route('https://fonts.googleapis.com/**',r=>r.abort());ctx.tick();
 await reportPage.goto(ctx.origin+'/#administracao?empresa='+company,{waitUntil:'domcontentloaded'});
 const reportFrame=reportPage.frameLocator('#adtis-admin-frame');
 await reportFrame.getByRole('button',{name:'Mostrar todas as empresas',exact:true}).click();
 await reportPage.waitForURL(url=>!new URLSearchParams(url.hash.split('?')[1]).has('empresa'));
 assert.equal(new URLSearchParams(new URL(reportPage.url()).hash.split('?')[1]).has('empresa'),false,'clearing the company filter also clears its shell deep link');
 await reportContext.close();
 // An analysis-only synthetic account must not gain administrative navigation.
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role) VALUES('admin-shell-reader','Leitor sintético','USUARIO')");
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,issued_by,parent_id) VALUES('admin-shell-reader','ANALISTA',ARRAY['evaluation.read'],'INTERNAL','GLOBAL','lsnADMIN',(SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND parent_id IS NULL AND revoked_at IS NULL LIMIT 1))");
 const reader=await ctx.session('admin-shell-reader');
 const restricted=await browser.newContext();await restricted.addCookies([{name:'adtis_session',value:reader.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 ctx.tick();const page=await restricted.newPage();await page.route('https://fonts.googleapis.com/**',r=>r.abort());await page.goto(ctx.origin+'/#administracao?area=caixas',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>['ready','restricted'].includes(window.ADTIS_BRIDGE_STATUS));
 assert.equal(await page.locator('#adtis-admin-link').isVisible(),false);
 assert.equal(await page.locator('#administracao').isVisible(),false);
 assert.equal(await page.locator('#adtis-admin-frame').getAttribute('src'),null);
 console.log('PASS ADMIN_SHELL: eight authorized internal areas, one sidebar, desktop/mobile, restricted access, no synthetic fallback');
}finally{await browser?.close();await ctx.close();}
