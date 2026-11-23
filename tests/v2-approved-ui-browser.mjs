// Validate that the real ZIP UI executes in a browser, not just that its routes exist.
// Uses an isolated PostgreSQL container and an explicitly synthetic authenticated session.
import assert from 'node:assert/strict';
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
   await page.waitForFunction(()=>window.ADTIS_LIVE===true,{timeout:12000});
   // A valid API session must not show the login or connection-failure veil.
   const bad=await page.locator('#adtis-live-veil').count();
   assert.equal(bad,0,path+' should not display authentication failure');
   assert.ok((await page.locator('body').innerText()).length>60);
   console.log('PASS_BROWSER_LIVE',path);
   await page.close();
  }
  assert.deepEqual(errors,[],'No uncaught exceptions in authenticated ZIP pages');
  await context.close();
}finally{
  if(browser)await browser.close();
  await ctx.close();
}
