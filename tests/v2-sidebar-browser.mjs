// Regression: the fixed collapse control must not cover navigation at short heights.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2],{}, {legacyNavigation:true});
let browser;
try {
 const {cookie}=await ctx.session('lsnADMIN');
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1366,height:768},reducedMotion:'reduce'});
 await context.addCookies([{name:'adtis_session',value:cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 const page=await context.newPage();await page.goto(ctx.origin);await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
 for(const [width,height] of [[1366,768],[1440,900],[1024,600],[390,844]]){
  await page.setViewportSize({width,height});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page fits '+width);
  if(width<780)assert.ok(await page.evaluate(()=>document.getElementById('adtis-live-status').getBoundingClientRect().left>=document.querySelector('.adtis-sidebar').getBoundingClientRect().right),'connection label must remain outside mobile navigation');
  for(const collapsed of width>=780?[false,true]:[false]){
   const toggle=page.locator('.adtis-sidebar-toggle');
   if(width>=780&&await page.locator('.adtis-workspace').evaluate(e=>e.classList.contains('adtis-is-collapsed'))!==collapsed)await toggle.click();
   const links=page.locator('.adtis-sidebar .adtis-nav-item:visible');
   for(const link of await links.all()){
    await link.scrollIntoViewIfNeeded();
    const hit=await link.evaluate(e=>{const b=e.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {label:e.getAttribute('aria-label')||e.textContent.trim(),reachable:!!hit&&e.contains(hit),interceptor:hit?.className};});
    if(!hit.reachable)await page.screenshot({path:artifactPath('sidebar-overlap.png')});
    assert.equal(hit.reachable,true,JSON.stringify({width,height,collapsed,...hit}));
    await link.click({trial:true,timeout:3000});
   }
   await page.locator('#adtis-accounts-control').scrollIntoViewIfNeeded();
   await page.locator('#adtis-accounts-control').click({trial:true,timeout:3000});
   await page.locator('#adtis-logout-control').scrollIntoViewIfNeeded();
   await page.locator('#adtis-logout-control').click({trial:true,timeout:3000});
   await toggle.click({trial:true,timeout:3000});
   if(!collapsed)await page.screenshot({path:artifactPath('sidebar-'+width+'x'+height+'.png')});
  }
 }
 await page.setViewportSize({width:1366,height:768});
 if(await page.locator('.adtis-workspace').evaluate(e=>e.classList.contains('adtis-is-collapsed')))await page.locator('.adtis-sidebar-toggle').click();
 await page.getByRole('link',{name:'Inteligência Empresarial',exact:true}).click();
 await page.getByRole('dialog',{name:'Inteligência Empresarial',exact:true}).waitFor();
 console.log('PASS SIDEBAR Chromium: every navigation target reachable, expanded/collapsed, short desktop and mobile, actual intelligence click');
} finally {await browser?.close();await ctx.close();}
