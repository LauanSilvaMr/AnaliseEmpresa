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
  const page=await context.newPage();
  await context.route('https://fonts.googleapis.com/**',r=>r.abort());
  await context.route('https://fonts.gstatic.com/**',r=>r.abort());
  await page.goto(ctx.origin);await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  const adminLink=page.getByRole('link',{name:'Administração & DISEC',exact:true});
  await adminLink.waitFor();await adminLink.click();
  const body=page.frameLocator('#adtis-analytics-frame');
  const areas=[
   ['methods','Metodologia DISEC','Metodologia e versões'],
   ['audit','Auditoria & Segurança','Histórico de auditoria'],
   ['health','Diagnóstico & Saúde','Saúde operacional'],
   ['integrations','APIs e Integrações','APIs e integrações'],
   ['caixas','Caixas Institucionais','Pedidos de caixa institucional'],
   ['institution','Gestão Institucional','Configuração institucional'],
   ['reports','Relatórios Oficiais','Relatórios DISEC'],
   ['filho','Sistema Filho (Analítica)','Diagnósticos Recebidos do Sistema Filho'],
  ];
  for(const [id,label,title] of areas){
   ctx.tick();const tab=body.getByRole('tab',{name:label,exact:true});await tab.click();
   await body.locator('[data-native-admin-area="'+id+'"]').waitFor();
   if(id==='filho'){
    // The diagnostics heading belongs to a nested tab, not the default Resumo view.
    const childTabs=body.getByRole('tablist',{name:'Abas do Sistema Filho'});
    const summary=childTabs.getByRole('tab',{name:'Resumo & Funil',exact:true});
    assert.equal(await summary.getAttribute('aria-selected'),'true');
    await childTabs.getByRole('tab',{name:/^Diagnósticos & Oportunidades [(][0-9]+[)]$/}).click();
   }
   await body.getByRole('heading',{name:title,exact:true}).waitFor();
   assert.equal(await tab.getAttribute('aria-selected'),'true');
   assert.equal(new URL(page.url()).hash,'#administracao-disec');
   assert.equal(await page.locator('#visao-geral').isVisible(),false);
   assert.equal(await page.locator('.adtis-sidebar').isVisible(),true);
   assert.equal(await body.locator('iframe[src*="administracao-avancada"]').count(),0);
   assert.equal(await body.getByText('Dados fictícios para visualização.',{exact:false}).count(),0);
   assert.equal(await body.locator('[data-native-admin-area]').count(),1);
  }
  assert.equal(context.pages().length,1,'administration never creates another tab');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:artifactPath('admin-shell-'+width+'.png'),fullPage:true});
  await page.getByRole('link',{name:'Visão Geral',exact:true}).click();
  await page.locator('#visao-geral').waitFor();
  assert.equal(await page.locator('#web-analytics').isVisible(),false);
  assert.equal(await adminLink.isVisible(),true);
  await context.close();
 }
 const company=randomUUID();
 await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) VALUES($1,$2,'Empresa sintética do filtro','Teste','Cidade sintética')",[company,'admin-shell-'+company]);
 const reportContext=await browser.newContext();await reportContext.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 const reportPage=await reportContext.newPage();await reportContext.route('https://fonts.googleapis.com/**',r=>r.abort());ctx.tick();
 const filtered=reportPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/v2/reports'&&new URL(r.url()).searchParams.get('ids')===company);
 await reportPage.goto(ctx.origin+'/#administracao?empresa='+company,{waitUntil:'domcontentloaded'});
 const reportFrame=reportPage.frameLocator('#adtis-analytics-frame');
 await reportFrame.getByRole('heading',{name:'Relatórios DISEC',exact:true}).waitFor();
 assert.equal((await filtered).status(),200);
 const exportLink=reportFrame.getByRole('link',{name:'Exportar CSV',exact:true});
 await exportLink.waitFor();
 assert.equal(new URL(await exportLink.getAttribute('href'),ctx.origin).searchParams.get('ids'),company);
 const all=reportPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/v2/reports'&&!new URL(r.url()).searchParams.has('ids'));
 await reportFrame.getByRole('button',{name:'Mostrar todas as empresas',exact:true}).click();
 await reportPage.waitForURL(url=>!new URLSearchParams(url.hash.split('?')[1]).has('empresa'));
 assert.equal((await all).status(),200);
 assert.equal(new URL(reportPage.url()).hash,'#administracao-disec?area=reports');
 await exportLink.waitFor();
 assert.equal(new URL(await exportLink.getAttribute('href'),ctx.origin).searchParams.has('ids'),false);
 await reportContext.close();
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role) VALUES('admin-shell-reader','Leitor sintético','USUARIO')");
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,issued_by,parent_id) VALUES('admin-shell-reader','ANALISTA',ARRAY['evaluation.read'],'INTERNAL','GLOBAL','lsnADMIN',(SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND parent_id IS NULL AND revoked_at IS NULL LIMIT 1))");
 const reader=await ctx.session('admin-shell-reader');
 const restricted=await browser.newContext();await restricted.addCookies([{name:'adtis_session',value:reader.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 ctx.tick();const page=await restricted.newPage();await page.route('https://fonts.googleapis.com/**',r=>r.abort());await page.goto(ctx.origin+'/#administracao?area=caixas',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>['ready','restricted'].includes(window.ADTIS_BRIDGE_STATUS));
 assert.equal(await page.getByRole('link',{name:'Administração & DISEC',exact:true}).isVisible(),false);
 assert.equal(await page.locator('#web-analytics').isVisible(),false);
 await ctx.request('/disec/methods',{cookie:reader.cookie,expected:403});
 await ctx.request('/v2/reports',{cookie:reader.cookie,expected:403});
 await restricted.close();
 console.log('PASS ADMIN_SHELL: eight native areas, single sidebar, desktop/mobile, exact legacy deep link, restricted access, no synthetic fallback');
}finally{await browser?.close();await ctx.close();}
