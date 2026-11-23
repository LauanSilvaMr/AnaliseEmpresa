/** Browser smoke of the real React dashboards using STATIC PREVIEW only.
 * No database, networked API or real account credentials are touched.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const dir=resolve('dist');
const output=resolve('docs/testes-visuais/premium-dashboard');
mkdirSync(output,{recursive:true});
const types={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const absolute=resolve(dir,'.'+pathname);
  if(absolute!==dir && !absolute.startsWith(dir+sep)){res.writeHead(403).end();return;}
  try {
    const file=pathname==='/'?resolve(dir,'index.html'):absolute;
    const bytes=await readFile(file);
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(bytes);
  } catch {
    if(pathname.startsWith('/api/')){res.writeHead(404).end('Not found');return;}
    try{res.writeHead(200,{'Content-Type':types['.html']}).end(await readFile(resolve(dir,'index.html')));}catch{res.writeHead(404).end('Not found');}
  }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  const url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const errors=[];
  const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const nav=page.getByRole('navigation',{name:'Navegação principal ADTIS 2.0'});
  await page.getByRole('heading',{name:'Panorama da inovação em saúde'}).waitFor({timeout:20000});
  const sidebar=await page.locator('.sidebar-column .sidebar').boundingBox();
  const main=await page.locator('.main-shell').boundingBox();
  assert.ok(sidebar && main && Math.abs(main.x - sidebar.x - sidebar.width) < 5,
    'Conteúdo deve começar imediatamente após a barra lateral, sem espaço duplicado');
  const activeColor=await nav.getByRole('button',{name:'Visão Geral'}).locator('span').first()
    .evaluate(element=>getComputedStyle(element).color);
  assert.notEqual(activeColor,'rgb(255, 255, 255)','O rótulo do menu ativo não pode ficar branco em fundo menta');
  assert.equal(await page.locator('.purpose-popup').count(),0,'Popup legado não deve cobrir o dashboard');
  const bannerColor=await page.locator('.adtis-vg-action h3').first().evaluate(element=>getComputedStyle(element).color);
  assert.equal(bannerColor,'rgb(255, 255, 255)','O alerta verde escuro precisa ter texto branco');
  await page.screenshot({path:resolve(output,'01-visao-geral.png'),fullPage:false});
  await nav.getByRole('button',{name:'Central de Análises'}).click();
  await page.getByRole('heading',{name:'Fila de análises'}).waitFor();
  await page.screenshot({path:resolve(output,'02-central-analises.png'),fullPage:false});
  await nav.getByRole('button',{name:'Ranking Geral'}).click();
  await page.getByRole('heading',{name:'Panorama do ecossistema'}).waitFor();
  await page.screenshot({path:resolve(output,'03-ranking-geral.png'),fullPage:false});
  for (const width of [1920,768,390]) {
    await page.setViewportSize({width,height:840});
    await page.waitForTimeout(80);
    const geometry=await page.evaluate(()=>({
      viewport:innerWidth,
      scroll:document.documentElement.scrollWidth,
      bodyScroll:document.body.scrollWidth,
      structure:['.app-shell','.sidebar-column','.main-shell','.adtis-premium-content','.listing-card','.listing-card>.table-scroll','.ranking-table','.topbar','.unified-footer'].map(selector=>{
        const el=document.querySelector(selector); if(!el)return {selector,absent:true};
        const r=el.getBoundingClientRect(),style=getComputedStyle(el);
        return {selector,left:Math.round(r.left),right:Math.round(r.right),width:Math.round(r.width),
          scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,overflowX:style.overflowX,display:style.display,position:style.position};
      }),
      oversized:[...document.querySelectorAll('body *')].filter(el=>el.scrollWidth>el.clientWidth+45 && el.clientWidth>200).slice(0,10).map(el=>({tag:el.tagName,cls:typeof el.className==='string'?el.className.slice(0,70):'',sw:el.scrollWidth,cw:el.clientWidth})),
      mainX:document.querySelector('.main-shell')?.getBoundingClientRect().left,
      mainWidth:document.querySelector('.main-shell')?.getBoundingClientRect().width,
      outliers:[...document.querySelectorAll('body *')].flatMap(el=>{
        const rect=el.getBoundingClientRect();
        if(rect.right<=innerWidth+5 || rect.width<=10 || rect.left<0 || getComputedStyle(el).display==='none')return [];
        return [{tag:el.tagName,cls:typeof el.className==='string'?el.className.slice(0,90):'',left:Math.round(rect.left),right:Math.round(rect.right),width:Math.round(rect.width)}];
      }).slice(0,12)
    }));
    await page.screenshot({path:resolve(output,'responsive-'+width+'.png'),fullPage:false});
    if (width <= 768) {
      const table=await page.locator('.listing-card>.table-scroll').evaluate(el=>({
        overflow:getComputedStyle(el).overflowX,
        visible:el.clientWidth,
        content:el.scrollWidth
      }));
      assert.ok(table.content > table.visible && ['auto','scroll'].includes(table.overflow),
        'Todas as colunas da classificação precisam permanecer disponíveis na rolagem interna: '+JSON.stringify(table));
    }
    assert.ok(geometry.mainWidth > width * .60,'Conteúdo principal não pode ficar espremido em '+width+'px: '+JSON.stringify(geometry));
    assert.ok(geometry.scroll <= width + 3,'Rolagem horizontal inesperada na página de '+width+'px: '+JSON.stringify(geometry));
  }
  assert.deepEqual(errors,[],'Exceções de JavaScript na prévia');
  console.log('Visual smoke: Visão Geral, Central de Análises, Ranking Geral — sem erros em viewport 1366×768');
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
