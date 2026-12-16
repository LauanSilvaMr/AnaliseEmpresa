import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='http://localhost:4173';

test('a deep link renders only Administration after the initial shell mount',async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage();await page.goto(origin+'/#administracao?area=caixas');
  await page.frameLocator('#adtis-admin-frame').getByRole('heading',{name:'Caixas institucionais',exact:true}).waitFor();
  assert.equal(await page.locator('#visao-geral').isVisible(),false);
  assert.equal(await page.locator('.adtis-navigation [data-adtis-view][aria-current=page]').count(),0);
  assert.equal(await page.locator('#adtis-admin-menu [aria-current=page]').count(),1);
 }finally{await browser.close();}
});

test('a late hidden Administration frame cannot change the current route',async()=>{
 const browser=await chromium.launch();let release;
 const gate=new Promise(resolve=>{release=resolve;});
 try{
  const page=await browser.newPage();let started;
  const pending=new Promise(resolve=>{started=resolve;});
  await page.route(origin+'/api/session',async route=>{
   if(route.request().frame().url().includes('/pages/administracao-avancada.html')){started();await gate;}
   await route.fulfill({status:404,body:'Not found'});
  });
  await page.goto(origin+'/#administracao');await pending;
  await page.getByRole('link',{name:'Visão Geral',exact:true}).click();release();
  await page.frameLocator('#adtis-admin-frame').locator('body[data-admin-state=ready]').waitFor({state:'attached'});
  // Drain the child's queued postMessage rather than racing its dispatch.
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,100)));
  assert.equal(new URL(page.url()).hash,'#visao-geral');
  assert.equal(await page.locator('#adtis-admin-menu').isVisible(),true);
 }finally{release();await browser.close();}
});

test('collapsed navigation keeps readable labels for administrative choices',async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  await page.goto(origin);await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='preview');
  await page.locator('[data-admin-tab=methods]').click();
  await page.frameLocator('#adtis-admin-frame').locator('body[data-admin-state=ready]').waitFor();
  await page.locator('.adtis-workspace').evaluate(e=>e.classList.add('adtis-is-collapsed'));
  assert.match(await page.locator('[data-admin-tab=mailboxes]').innerText(),/Caixas/);
 }finally{await browser.close();}
});

test('mobile administrative choices display one compact label without duplicate text',async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width:390,height:900}});
  await page.goto(origin+'/#administracao');
  await page.frameLocator('#adtis-admin-frame').locator('body[data-admin-state=ready]').waitFor();
  assert.equal(await page.locator('[data-admin-tab=mailboxes] .adtis-nav-text').isVisible(),false);
  assert.equal(await page.locator('[data-admin-tab=mailboxes] .adtis-admin-short').isVisible(),true);
 }finally{await browser.close();}
});
