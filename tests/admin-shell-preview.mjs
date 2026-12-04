import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin=process.argv[2]||'http://localhost:4173';
assert.ok(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
const browser=await chromium.launch({headless:true});
try {
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  await page.route('https://fonts.googleapis.com/**',r=>r.abort());
  const writes=[];page.on('request',r=>{if(r.url().startsWith(origin+'/api/')&&!['GET','HEAD'].includes(r.method()))writes.push(r.url());});
  await page.goto(origin);await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='preview');
  assert.equal(await page.locator('#adtis-admin-link').count(),1,'Administration must be inside the main sidebar');
  assert.equal(await page.locator('#adtis-admin-menu').isVisible(),true,'administrative choices are exposed from the overview');
  assert.equal(await page.locator('#adtis-admin-link').getAttribute('role'),'heading');
  assert.equal(await page.locator('#adtis-admin-link').isVisible(),true);

  if(width>=780){
   const visual=await page.evaluate(()=>{
    const primary=document.querySelector('[data-adtis-view="analises"]');
    const secondary=document.querySelector('[data-admin-tab="audit"]');
    const active=document.querySelector('[data-adtis-view="visao"]');
    const s=e=>getComputedStyle(e);
    const label=e=>s(e.querySelector('.adtis-nav-text'));
    return {primary:s(primary).backgroundColor,secondary:s(secondary).backgroundColor,
     primaryHeight:s(primary).minHeight,secondaryHeight:s(secondary).minHeight,
     primaryRadius:s(primary).borderRadius,secondaryRadius:s(secondary).borderRadius,
     primaryFont:label(primary).fontSize,secondaryFont:label(secondary).fontSize,
     primaryAlign:label(primary).textAlign,secondaryAlign:label(secondary).textAlign,
     active:s(active).backgroundColor,gradient:s(active).backgroundImage,
     icons:[...document.querySelectorAll('#adtis-menu .adtis-nav-item > svg')].map(e=>s(e).display)};
   });
   assert.equal(visual.primary,visual.secondary,'inactive items use a single treatment');
   assert.equal(visual.primaryHeight,visual.secondaryHeight);
   assert.equal(visual.primaryRadius,visual.secondaryRadius);
   assert.equal(visual.primaryFont,visual.secondaryFont);
   assert.equal(visual.primaryAlign,'left');
   assert.equal(visual.secondaryAlign,'left');
   assert.equal(visual.active,'rgb(14, 58, 52)');
   assert.equal(visual.gradient,'none');
   assert.ok(visual.icons.every(v=>v==='none'),'expanded destinations are text-only');
  }
  assert.equal(await page.locator('[data-admin-tab=methods]').getAttribute('aria-label'),'Governança DISEC');
  await page.locator('[data-admin-tab=methods]').click();
  const admin=page.frameLocator('#adtis-admin-frame');
  await admin.getByRole('heading',{name:'Metodologia e versões',exact:true}).waitFor();
  assert.ok(new URL(page.url()).hash.startsWith('#administracao'));
  assert.equal(await page.locator('#visao-geral').isVisible(),false,'the overview must not appear beside Administration');
  assert.equal(await admin.locator('body > aside').isVisible(),false,'no second sidebar');
  const tabs=page.locator('#adtis-admin-menu [data-admin-tab]');
  assert.equal(await tabs.count(),8);
  for(const tab of await tabs.all()){
   await tab.click();
   const selected=await tab.getAttribute('data-admin-tab');
   await admin.locator('body[data-admin-tab="'+selected+'"]').waitFor();
   assert.equal(await page.locator('#administracao').isVisible(),true);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(width>=780)assert.equal(await tabs.last().evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(14, 58, 52)','administrative selection matches the main navigation');
  assert.deepEqual(writes,[],'visual examples never call API mutations');
  await page.getByRole('link',{name:'Visão Geral',exact:true}).click();
  assert.equal(await page.locator('#administracao').isVisible(),false);
  assert.equal(await page.locator('#adtis-admin-menu').isVisible(),true,'leaving Administration must not collapse its choices');
  await page.close();
 }
 console.log('PASS ADMIN_PREVIEW: single sidebar, eight internal areas, desktop/mobile, no API writes');
}finally{await browser.close();}
