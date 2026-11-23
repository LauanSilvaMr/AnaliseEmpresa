// Validate that the real ZIP UI executes in a browser, not just that its routes exist.
// Uses an isolated PostgreSQL container and an explicitly synthetic authenticated session.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { revealSecret, revealVerificationCode } from '../server/delivery-secrets.mjs';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
const ctx=await testRuntime(process.argv[2],{}, { realtime:true });
let browser;
try {
  const {cookie}=await ctx.session('lsnADMIN');
  const token=cookie.split('=')[1];
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  await context.addCookies([{name:'adtis_session',value:token,url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const errors=[];
  const paths=[
   '/', '/pages/analises.html', '/pages/ranking-geral.html',
   '/pages/gestao-pessoas.html', '/pages/acompanhamento-360.html'
  ];
  for(const path of paths){
   const page=await context.newPage();
   page.on('pageerror',error=>errors.push({page:path,error:String(error.message).slice(0,250)}));
   await page.goto(ctx.origin+path,{waitUntil:'domcontentloaded'});
   // Session establishment is NOT the same as completion of real data hydration.
   // Previously the test passed while makeOverview() failed asynchronously, and
   // the UI then showed "Dados reais indisponíveis".
   await page.waitForFunction(
     ()=>['ready','error','login','preview'].includes(window.ADTIS_BRIDGE_STATUS),
     null,
     {timeout:12000}
   );
   const bridgeState=await page.evaluate(()=>window.ADTIS_BRIDGE_STATUS);
   const failure=await page.locator('#adtis-live-veil').count()
     ? await page.locator('#adtis-live-veil').textContent()
     : null;
   assert.equal(bridgeState,'ready',path+' real-data hydration failed: '+(failure||bridgeState));
   assert.equal(await page.locator('#adtis-live-veil').count(),0,path+' should not display connection failure');
   if(path==='/'){
     const real=await page.evaluate(()=>window.DISEC_DADOS);
     assert.ok(real,'overview requires a real DISEC data projection');
     assert.ok(Array.isArray(real.dimensoes),'overview requires a DISEC dimensions array, including on empty databases');
     assert.equal(real.indicadores.startups.valor,0,'synthetic test database contains no real startups');
   }
   if(path.includes('gestao-pessoas')){
     const result=await page.evaluate(()=>{
       const key='adtis-2-superadmin-v13-demo-session';
       sessionStorage.removeItem(key);
       window.dispatchEvent(new Event('pagehide'));
       return sessionStorage.getItem(key);
     });
     assert.equal(result,null,'authenticated directory must not persist to sessionStorage');
     await page.locator('#tabPeople').click();
     await page.locator('[data-detail-user="lsnADMIN"]').click();
     assert.equal(await page.locator('[data-identity-account="state"]').count(),0,'original administrator protected');
     await page.locator('[data-identity-account="sessions"]').click();
     await page.waitForFunction(()=>document.getElementById('editTitle')?.textContent.includes('Sessões da conta'));
     assert.match(await page.locator('#editBody').innerText(),/Contexto|Nenhum registro/);
     await page.locator('#closeDialog').click();
   }
   assert.ok((await page.locator('body').innerText()).length>60);
   console.log('PASS_BROWSER_LIVE',path);
   await page.close();
  }
  assert.deepEqual(errors,[],'No uncaught exceptions in authenticated ZIP pages');
  await context.close();
  const anonymous=await browser.newContext({viewport:{width:390,height:844}});
  const access=await anonymous.newPage();
  const email='browser-'+randomUUID()+'@example.invalid';
  await access.goto(ctx.origin+'/pages/acesso.html?mode=register');
  await access.locator('[name=name]').fill('Cadastro sintético de navegador');
  await access.locator('[name=email]').fill(email);
  await access.getByRole('button',{name:'Solicitar cadastro'}).click();
  await access.waitForFunction(()=>document.body.dataset.accessStage==='complete');
  const row=(await ctx.root.query("SELECT a.digest,s.ciphertext,s.verification_ciphertext FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1",[email])).rows[0];
  assert.ok(row,'registro real na fila isolada');
  const code=revealVerificationCode({digest:row.digest,verificationCiphertext:row.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);
  const raw=revealSecret({purpose:'INVITE',digest:row.digest,ciphertext:row.ciphertext},process.env.ADTIS_DELIVERY_KEY);
  await access.goto(ctx.origin+'/#acesso/invite/'+raw);
  await access.waitForURL('**/pages/acesso.html');
  await access.waitForFunction(()=>document.body.dataset.accessStage==='email');
  assert.equal(new URL(access.url()).hash,'','token removed from visible URL');
  await access.locator('[name=email]').fill(email);
  await access.locator('[name=code]').fill(code);
  await access.getByRole('button',{name:'Verificar código'}).click();
  await access.waitForFunction(()=>document.body.dataset.accessStage==='password');
  await access.locator('[name=password]').fill('Synthetic-browser-password-8491');
  await access.locator('[name=passwordConfirmation]').fill('Synthetic-browser-password-8491');
  await access.getByRole('button',{name:'Confirmar senha'}).click();
  await access.waitForFunction(()=>document.body.dataset.accessStage==='complete');
  assert.match(await access.locator('#detail').innerText(),/aprovação administrativa/);
  const principal=(await ctx.root.query("SELECT u.active, st.state FROM identity.principal p JOIN adtis.app_user u ON u.id=p.user_id JOIN identity.account_state st ON st.user_id=u.id WHERE p.login=$1",[email])).rows[0];
  assert.deepEqual(principal,{active:false,state:'SUSPENDED'});
  assert.equal(await access.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile page fits viewport');
  await anonymous.close();
  console.log('PASS_BROWSER_ACCESS: registration, encrypted queue, fragment, verification, pending approval, mobile');
}finally{
  if(browser)await browser.close();
  await ctx.close();
}
