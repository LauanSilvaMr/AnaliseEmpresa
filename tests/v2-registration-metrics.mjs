import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
import { revealVerificationCode } from '../server/delivery-secrets.mjs';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2]);
const password='Synthetic-only-metrics-password-12345';
let browser;
try{
 const sa=await ctx.session('lsnADMIN');
 const get=async(days=30)=>(await ctx.request('/identity/registration-metrics?days='+days,{cookie:sa.cookie,expected:200})).json;
 const empty=await get();
 assert.equal(empty.requests,0);assert.equal(empty.completionPercent,null);assert.equal(empty.averageApprovalHours,null);
 assert.deepEqual(empty.accounts,{active:1,suspended:0,disabled:0},'original administrator without account_state remains counted');
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('metrics-legacy-disabled','Legado sintético desativado','USUARIO',false)");
 const start=async()=>{
  const email='metrics.'+randomUUID().replaceAll('-','')+'@adtis.org.br';
  const token=(await ctx.request('/identity/registration/start',{method:'POST',body:{email,name:'Solicitante sintético',phone:'85999990000',organization:'Instituição sintética',purpose:'Solicitar participação institucional'},expected:202})).json.continuationToken;
  return {email,token};
 };
 const verify=async row=>{
  const secret=(await ctx.root.query('SELECT t.digest,s.verification_ciphertext FROM identity.access_token t JOIN identity.delivery_secret s ON s.digest=t.digest WHERE t.login=$1',[row.email])).rows[0];
  await ctx.request('/identity/verify-email',{method:'POST',body:{token:row.token,email:row.email,code:revealVerificationCode({digest:secret.digest,verificationCiphertext:secret.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY)},expected:200});
 };
 const complete=async row=>{
  await verify(row);
  row.uid=(await ctx.request('/identity/accept',{method:'POST',body:{token:row.token,name:'Solicitante sintético',password,termsAccepted:true,privacyAcknowledged:true},expected:201})).json.id;
 };
 await start(); // Pending email.
 await verify(await start()); // Pending security.
 await complete(await start()); // Pending review.
 for(const decision of ['APPROVED','REJECTED']){
  const row=await start();await complete(row);
  const r=(await ctx.root.query('SELECT id,revision FROM identity.registration WHERE user_id=$1',[row.uid])).rows[0];
  await ctx.request('/identity/registrations/'+r.id+'/review',{cookie:sa.cookie,method:'POST',body:{decision,revision:r.revision,reason:'Decisão administrativa sintética dos indicadores'},expected:200});
  if(decision==='APPROVED')await ctx.root.query("UPDATE identity.registration SET verified_at=reviewed_at-interval '2 hours' WHERE id=$1",[r.id]);
 }
 const expired=await start();await verify(expired);
 await ctx.root.query("UPDATE identity.email_verification SET created_at=now()-interval '12 minutes',verified_at=now()-interval '3 minutes',expires_at=now()-interval '1 minute' WHERE recipient=$1",[expired.email]);
 const old=await start();await ctx.root.query("UPDATE identity.registration SET requested_at=now()-interval '91 days' WHERE login=$1",[old.email]);
 const middle=await start();await ctx.root.query("UPDATE identity.registration SET requested_at=now()-interval '8 days' WHERE login=$1",[middle.email]);
 const legacyDigest=randomUUID().replaceAll('-','').repeat(2);
 await ctx.root.query("INSERT INTO identity.access_token(digest,purpose,login,template,expires_at) VALUES($1,'INVITE',$2,'{\"selfRegistration\":true}',now()+interval '1 hour')",[legacyDigest,'legacy.metrics.'+randomUUID().replaceAll('-','')+'@adtis.org.br']);
 const result=await get();
 for(const [key,value] of Object.entries({requests:7,emailVerified:4,securityCompleted:3,pendingEmail:3,pendingSecurity:1,pendingReview:1,approved:1,rejected:1,completionPercent:42.86,averageApprovalHours:2,periodDays:30}))assert.equal(result[key],value,key);
 assert.deepEqual(result.accounts,{active:2,suspended:1,disabled:2},'legacy state fallback and reviewed accounts both contribute');
 assert.equal((await get(7)).requests,6);assert.equal((await get(90)).requests,7);
 await ctx.root.query("UPDATE identity.email_verification SET expires_at=now()+interval '10 minutes',revoked_at=now() WHERE recipient=$1",[expired.email]);
 assert.equal((await get()).emailVerified,4,'revoked proof without a principal is not verified');
 await assert.rejects(ctx.sql('lsnADMIN',sa.digest,c=>c.query('SELECT identity.registration_metrics(NULL)')),e=>e.code==='22023');
 for(const query of ['0','8','31','365','x','30&days=7'])await ctx.request('/identity/registration-metrics?days='+query,{cookie:sa.cookie,expected:422});
 await ctx.request('/identity/registration-metrics',{expected:401});
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role) VALUES('metrics-reader','Leitor sintético','USUARIO')");
 const reader=await ctx.session('metrics-reader');
 await ctx.request('/identity/registration-metrics',{cookie:reader.cookie,expected:403});
 await assert.rejects(ctx.sql('metrics-reader',reader.digest,c=>c.query('SELECT identity.registration_metrics(30)')),e=>e.code==='42501');
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,issued_by,parent_id) VALUES('metrics-reader','ANALISTA',ARRAY['environment.read','account.read'],'INTERNAL','GLOBAL','lsnADMIN',(SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND parent_id IS NULL AND revoked_at IS NULL LIMIT 1))");
 await ctx.request('/identity/registration-metrics',{cookie:reader.cookie,expected:403});
 await assert.rejects(ctx.sql('metrics-reader',reader.digest,c=>c.query('SELECT identity.registration_metrics(30)')),e=>e.code==='42501');
 assert.equal((await ctx.root.query("SELECT has_function_privilege('app_auth','identity.registration_metrics(integer)','EXECUTE') auth,has_function_privilege('app_worker','identity.registration_metrics(integer)','EXECUTE') worker")).rows[0].auth,false);
 assert.equal((await ctx.root.query("SELECT has_function_privilege('app_worker','identity.registration_metrics(integer)','EXECUTE') worker")).rows[0].worker,false);
 assert.ok(!JSON.stringify(result).includes('@adtis.org.br'));
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 for(const width of [1440,390]){
  ctx.tick();
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.addCookies([{name:'adtis_session',value:sa.cookie.split('=')[1],url:ctx.origin}]);
  const page=await context.newPage();await page.goto(ctx.origin+'/pages/administracao-avancada.html');
  await page.getByRole('button',{name:'APIs e integrações',exact:true}).click();
  const section=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Identidade e cadastro',exact:true})});
  await section.getByRole('heading',{name:'Identidade e cadastro',exact:true}).waitFor({timeout:3000});
  const metric=name=>section.locator('dl div').filter({has:page.locator('dt').filter({hasText:new RegExp('^'+name+'$')})}).locator('dd');
  await metric('Solicitações no período').getByText('7',{exact:true}).waitFor();
  assert.equal(await metric('Conclusão do cadastro').textContent(),'42,86%');
  assert.equal(await metric('Tempo médio até a aprovação').textContent(),'2 horas');
  const period=section.getByLabel('Período das solicitações',{exact:true});
  await period.selectOption('7');await section.getByText(/Primeira solicitação nos últimos 7 dias/).waitFor();
  assert.equal(await metric('Solicitações no período').textContent(),'6');assert.equal(await metric('Conclusão do cadastro').textContent(),'50%');
  await period.selectOption('90');await section.getByText(/Primeira solicitação nos últimos 90 dias/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await section.scrollIntoViewIfNeeded();await page.screenshot({path:artifactPath('registration-metrics-'+width+'.png'),fullPage:true});
  if(width===1440){
   let release,seen;const arrived=new Promise(resolve=>{seen=resolve;});
   await page.route('**/api/identity/registration-metrics?days=7',async route=>{const response=await route.fetch();seen();await new Promise(resolve=>{release=resolve;});await route.fulfill({response});});
   await period.selectOption('7');await arrived;
   await period.selectOption('30');await section.getByText(/Primeira solicitação nos últimos 30 dias/).waitFor();
   const lateResponse=page.waitForResponse(r=>r.url().endsWith('/registration-metrics?days=7'));release();await lateResponse;
   await page.waitForLoadState('networkidle');
   assert.equal(await section.getByText(/Primeira solicitação nos últimos 30 dias/).count(),1,'late response does not overwrite selected period');
   await page.unroute('**/api/identity/registration-metrics?days=7');
   await page.route('**/api/identity/registration-metrics?days=90',route=>route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:'FORBIDDEN',detail:'Sem autorização.'})}));
   await period.selectOption('90');await section.getByText('Indicadores indisponíveis. Atualize o período para tentar novamente.',{exact:true}).waitFor();
   assert.equal(await section.locator('dl').count(),0,'failed refresh clears old aggregates');
  }
  await context.close();
 }
 const restricted=await browser.newContext();await restricted.addCookies([{name:'adtis_session',value:reader.cookie.split('=')[1],url:ctx.origin}]);
 const restrictedPage=await restricted.newPage(),metricRequests=[];
 restrictedPage.on('request',r=>{if(r.url().includes('/api/identity/registration-metrics'))metricRequests.push(r.url());});
 await restrictedPage.goto(ctx.origin+'/pages/administracao-avancada.html');await restrictedPage.getByRole('button',{name:'APIs e integrações',exact:true}).click();
 await restrictedPage.getByRole('heading',{name:'E-mail transacional',exact:true}).waitFor();
 assert.equal(await restrictedPage.getByRole('heading',{name:'Identidade e cadastro',exact:true}).count(),0);assert.deepEqual(metricRequests,[]);
 await restricted.close();
 await ctx.root.query("UPDATE identity.registration SET verified_at=reviewed_at+interval '1 hour' WHERE state='APPROVED'");
 assert.equal((await get()).averageApprovalHours,null,'inconsistent interval does not fabricate a negative mean');
 await ctx.root.query("UPDATE identity.registration SET requested_at=now()-interval '91 days'");
 const emptyContext=await browser.newContext();await emptyContext.addCookies([{name:'adtis_session',value:sa.cookie.split('=')[1],url:ctx.origin}]);
 const emptyPage=await emptyContext.newPage();await emptyPage.goto(ctx.origin+'/pages/administracao-avancada.html');
 await emptyPage.getByRole('button',{name:'APIs e integrações',exact:true}).click();
 await emptyPage.getByText('Nenhuma solicitação institucional no período.',{exact:true}).waitFor();
 await emptyPage.getByText('Sem solicitações para calcular',{exact:true}).waitFor();await emptyContext.close();
 console.log('PASS REGISTRATION METRICS: cohort, proof expiry, security/review, exact rate and hours, periods, no PII, scope and private grants');
}finally{await browser?.close();await ctx.close();}
