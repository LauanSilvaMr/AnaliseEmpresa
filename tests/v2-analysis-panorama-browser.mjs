import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';

// Explicit disposable Docker ID is mandatory; testRuntime validates isolation before connecting.
let ctx=await testRuntime(process.argv[2]);
let browser;
let runtimeClosed=false;
const priorHttp=[];
const results=[],companies=[];
try {
  const initial=(await ctx.root.query('SELECT count(*)::int n FROM adtis.startup')).rows[0].n;
  assert.equal(initial,0,'run against an empty disposable database, never existing portfolio data');
  let admin=await ctx.session('lsnADMIN');
  browser=await chromium.launch({headless:true});
  const errors=[];
  const context=await browser.newContext();
  context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
  await context.route('https://fonts.googleapis.com/**',route=>route.abort());
  await context.route('https://fonts.gstatic.com/**',route=>route.abort());
  async function authenticate(){
    await context.clearCookies();
    await context.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin}]);
  }
  await authenticate();
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  async function ready(expected){
    await page.goto(ctx.origin+'/pages/analises.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(n=>window.ADTIS_BRIDGE_STATUS==='ready'&&window.Analises&&Object.values(window.Analises.empresas).length===n,expected);
    await page.locator('#adtis-analysis-panorama').waitFor();
    await page.waitForFunction(n=>document.querySelector('[data-testid=analysis-total]')?.textContent.trim()===String(n),expected);
  }
  await ready(0);
  assert.equal(await page.locator('[data-a="view"]').count(),0);
  assert.match(await page.getByTestId('analysis-published').innerText(),/\b0\b/);
  await page.screenshot({path:artifactPath('analysis-empty.png'),fullPage:true});
  results.push({id:'EMPTY_AUTHORIZED_PORTFOLIO',result:'PASS'});
  await ctx.request('/auth/reauthenticate',{cookie:admin.cookie,method:'POST',body:{password:'Synthetic-only-password-12345'},expected:200});
  for(const [index,document] of ['11222333000181','11444777000161','45723174000110'].entries()){
    ctx.tick();
    const company=(await ctx.request('/startups',{cookie:admin.cookie,method:'POST',expected:201,body:{
      name:`Panorama sintético ${index+1}`,sector:index===0?'Saúde digital':'Tecnologia',city:'Fortaleza',documentType:'CNPJ',document,
      profile:{contactName:'Responsável sintético',email:`panorama${index}@example.invalid`,stage:'Validação',summaryMode:'OMITTED',verticals:'V4'},
    }})).json;
    companies.push({...company,name:`Panorama sintético ${index+1}`});
  }
  const portfolio=(await ctx.request('/startups',{cookie:admin.cookie,expected:200})).json.items;
  assert.equal(portfolio.length,3);
  assert.ok(portfolio.every(company=>!company.disecPublished),'manual intake must not fabricate official results');
  // Regra de entrada: o cadastro fica só no Dash Empresas; a Central recebe a empresa depois de liberada para a triagem.
  await ready(0);
  results.push({id:'MANUAL_INTAKE_OUTSIDE_CENTRAL',result:'PASS'});
  for(const company of companies){
    ctx.tick();
    await ctx.request(`/startups/${company.id}/stage-entries`,{cookie:admin.cookie,method:'POST',expected:201,body:{stage:'TRIAGEM',reason:'Liberação sintética para a triagem da Central.',filters:{health:{status:'pass',reason:''},cnpj:{status:'pass',reason:''},decisionMaker:{status:'pass',reason:''},integrity:{status:'pass',reason:''}}}});
  }
  await ready(3);
  const linked=await page.evaluate(()=>Object.values(window.Analises.empresas).map(row=>({id:row.realId,name:row.n})));
  assert.deepEqual(linked.map(row=>row.id).sort(),companies.map(row=>row.id).sort());
  for(const width of [390,768,1366,1920]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`page overflow at ${width}`);
    for(const id of ['analysis-total','analysis-published','analysis-rate','analysis-rhythm','analysis-sectors','analysis-stages','analysis-average']){
      assert.ok(await page.getByTestId(id).isVisible(),`${id} visible at ${width}`);
    }
    for(const company of companies) await page.getByText(company.name,{exact:true}).first().waitFor();
    await page.screenshot({path:artifactPath(`analysis-three-${width}.png`),fullPage:true});
  }
  results.push({id:'THREE_REAL_COMPANIES_FOUR_VIEWPORTS',result:'PASS'});
  const observerContext=await browser.newContext();
  try {
    const observerSession=await ctx.session('lsnADMIN');
    await observerContext.addCookies([{name:'adtis_session',value:observerSession.cookie.split('=')[1],url:ctx.origin}]);
    const observer=await observerContext.newPage();
    await observer.goto(ctx.origin+'/pages/analises.html');
    await observer.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
    const selected=companies[0];
    // Tela nova: não há "Abrir análise"; o botão da linha executa a ação da etapa.
    assert.equal(await page.getByText('Abrir análise').count(),0);
    const row=page.getByRole('row').filter({hasText:selected.name}).first();
    const pop=page.getByRole('dialog',{name:'Analistas · '+selected.name});
    // Sem analista: remove quem estiver atribuído pelo popover.
    await row.locator('[data-anp]').first().click();
    await pop.waitFor();
    for(const on of await pop.locator('.anpi.on').all()){await on.click();await page.waitForFunction(()=>!document.querySelector('.anpi[disabled]'));}
    await pop.getByRole('button',{name:'Concluir',exact:true}).click();
    await row.locator('.rsb.none').waitFor();
    // Analista obrigatório: o botão da etapa avisa e abre o popover, sem abrir a janela.
    await row.locator('[data-acao="dados"]').click();
    await page.locator('#toast').filter({hasText:'Atribua ao menos um analista para avançar de fase'}).waitFor();
    await pop.waitFor();
    assert.equal(await page.getByRole('dialog',{name:'Dados · '+selected.name}).count(),0);
    await page.screenshot({path:artifactPath('analysis-flow-analyst-required.png'),fullPage:false});
    await pop.locator('.anpi').filter({hasText:'Superadmin sintético'}).click();
    await pop.locator('.anpi.on').filter({hasText:'Superadmin sintético'}).waitFor();
    await pop.getByRole('button',{name:'Concluir',exact:true}).click();
    await row.locator('.rsb:not(.none)').waitFor();
    // Com analista: abre a janela Dados (controlada por estado).
    await row.locator('[data-acao="dados"]').click();
    const editor=page.getByRole('dialog',{name:'Dados · '+selected.name});
    await editor.waitFor();
    await editor.getByLabel('Responsável',{exact:true}).fill('Rascunho local preservado durante atualização de outra sessão');
    await page.screenshot({path:artifactPath('analysis-flow-dados.png'),fullPage:false});
    const current=(await ctx.request('/analyses/'+selected.analysisId,{cookie:admin.cookie,expected:200})).json;
    await ctx.request('/auth/reauthenticate',{cookie:admin.cookie,method:'POST',body:{password:'Synthetic-only-password-12345'},expected:200});
    await ctx.request('/identity/analyses/'+selected.analysisId+'/assign',{cookie:admin.cookie,method:'POST',body:{userId:'lsnADMIN',revision:current.revision,reason:'Atualização sintética de responsável entre sessões'},expected:200});
    await observer.waitForFunction(id=>Object.values(window.Analises.empresas).find(row=>row.realId===id)?.assignedTo==='lsnADMIN',selected.id);
    await page.waitForFunction(id=>Object.values(window.Analises.empresas).find(row=>row.realId===id)?.assignedTo==='lsnADMIN',selected.id);
    assert.equal(await editor.getByLabel('Responsável',{exact:true}).inputValue(),'Rascunho local preservado durante atualização de outra sessão');
    assert.ok(await editor.isVisible(),'live refresh must retain the open editor');
    await page.keyboard.press('Escape');
    await editor.waitFor({state:'detached'});
    // O analista definido no fluxo ficou gravado no servidor.
    const fluxo=(await ctx.request('/analysis-flow',{cookie:admin.cookie,expected:200})).json.items.find(i=>i.analysisId===selected.analysisId);
    assert.deepEqual(fluxo.analysts,['lsnADMIN']);
    results.push({id:'TWO_SESSIONS_LIVE_UPDATE_PRESERVES_EDITOR',result:'PASS'});
  } finally {await observerContext.close();}

  const rotaStartups=/\/api\/startups(\?.*)?$/;
  await page.route(rotaStartups,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic API failure'})}));
  await page.reload({waitUntil:'domcontentloaded'});
  const failure=page.locator('#adtis-analysis-load-error');
  await failure.waitFor();
  assert.equal(await page.locator('#adtis-analysis-panorama').isVisible(),false,'failed fetch must not display invented portfolio metrics');
  await page.unroute(rotaStartups);
  await failure.locator('[data-analysis-refresh]').click();
  await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready'&&Object.values(window.Analises.empresas).length===3);
  await page.waitForFunction(()=>document.querySelector('[data-testid=analysis-total]')?.textContent.trim()==='3');
  results.push({id:'API_FAILURE_RETRY',result:'PASS'});
  await context.clearCookies();
  await page.goto('about:blank');
  priorHttp.push(...ctx.evidence);runtimeClosed=true;await ctx.close();
  ctx=await testRuntime(process.argv[2]);runtimeClosed=false;
  admin=await ctx.session('lsnADMIN');
  await authenticate();
  await ready(3);
  assert.deepEqual((await ctx.request('/startups',{cookie:admin.cookie,expected:200})).json.items.map(row=>row.id).sort(),companies.map(row=>row.id).sort());
  assert.deepEqual(errors,[],'browser must not throw JavaScript errors');
  results.push({id:'APPLICATION_RESTART_PERSISTENCE',result:'PASS'});
  console.log('PASS ANALYSIS_PANORAMA_BROWSER',JSON.stringify(results));
} finally {
  await browser?.close();
  await writeFile(artifactPath('analysis-panorama-browser.json'),JSON.stringify({proof:ctx.target.inspect(),results,http:[...priorHttp,...ctx.evidence]},null,2)+'\n');
  if(!runtimeClosed)await ctx.close();
}
