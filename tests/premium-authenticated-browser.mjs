/** Browser visual contract with mocked HTTP read endpoints only.
 * Production code stays unchanged; this file never contacts a real backend.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { resolve,extname,sep } from 'node:path';
import { chromium } from 'playwright';
const root=resolve('dist'),images=resolve('docs/testes-visuais/premium-dashboard');
mkdirSync(images,{recursive:true});
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1'); const file=resolve(root,'.'+u.pathname);
 if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
 try{const chosen=u.pathname==='/'?resolve(root,'index.html'):file;res.writeHead(200,{'Content-Type':mime[extname(chosen)]||'application/octet-stream'}).end(await readFile(chosen));}
 catch{res.writeHead(404).end('Not found');}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const id='b080b0a0-0000-4000-8000-000000000001';
const sample={id,name:'Empresa de teste de interface',sector:'Diagnóstico',city:'Fortaleza',state:'EM_TRIAGEM',date:'2026-11-22',responsible:'Analista teste',disecApproved:null};
const actions=['reports.read','ranking.read','startup.read','evaluation.read','account.read','account.status','role.grant','invitation.create','team.manage','workflow.read','workflow.manage','document.read','captacao.read'];
const snapshot={
 actor:{id:'visual-admin',name:'Analista Visual',role:'ADMIN'},
 authorizationVersion:1,activeContext:{type:'INTERNAL'},
 contexts:[{type:'INTERNAL'}],assignments:[{id:'grant1',role:'ADMIN_DELEGADO',context:'INTERNAL',actions}],
 capabilities:actions.map(action=>({action,context:'INTERNAL'}))
};
const account={id:'visual-person',name:'Pessoa de teste',login:'pessoa@teste.invalid',state:'ACTIVE',active:true,activationPending:false,teams:[],assignments:[],lastAccessAt:'2026-11-20T12:00:00Z'};
const invitation={id:'invitation-test',login:'convite@teste.invalid',template:{fullName:'Convidado de teste'},expires_at:'2099-01-01T00:00:00Z'};
const metrics={published:0,approved:0,inProgress:1,inReview:0,pendingApprovals:0,evaluation:{count:0,average:null,points:[],bands:[],dimensions:[]}};
function getData(url){
 const p=url.pathname;
 if(p==='/api/session')return snapshot;
 if(p==='/api/startups')return {items:[sample]};
 if(p==='/api/metrics')return metrics;
 if(p==='/api/identity/accounts')return {items:[account],nextCursor:null};
 if(p==='/api/identity/invitations')return {items:[invitation]};
 if(p==='/api/identity/teams')return {items:[]};
 if(p==='/api/identity/permission-groups')return {items:[]};
 if(p==='/api/auth/accounts')return {items:[]};
 if(p.startsWith('/api/enterprise/startups/'))return {fields:{},data:{name:sample.name},history:[],revision:1};
 if(p.endsWith('/messages'))return {items:[{id:'msg-visual-1',author_id:'visual-admin',author_name:'Analista Visual',author_context:'INTERNAL',body:'Mensagem institucional sintética',created_at:'2026-11-22T12:00:00Z'}]};
 if(p.endsWith('/engagement'))return {openTasks:2,completedTasks:5,overdueTasks:1,messages30:1,interactions30:3,meetings30:1,activeOpportunities:1,timeline:[{kind:'MESSAGE',title:'Mensagem registrada',created_at:'2026-11-22T12:00:00Z'}]};
 if(p.endsWith('/opportunities'))return {items:[{id:'opp-visual-1',title:'Piloto de diagnóstico',partner:'Instituição sintética',description:'Proposta sintética apenas para o teste visual.',stage:'CONTACT',revision:1,due_on:'2027-01-20',created_at:'2026-11-20T12:00:00Z',history:[]}]};
 if(p.startsWith('/api/workflow/startups/'))return {items:[]};
 if(p.startsWith('/api/'))return {items:[]};
 return {items:[]};
}
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**',route=>{
   const request=route.request();
   if(request.method()!=='GET')return route.fulfill({status:405,body:'Writes disabled in visual test'});
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(getData(new URL(request.url())))});
 });
 await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
 const nav=page.getByRole('navigation',{name:'Navegação principal ADTIS 2.0'});
 await nav.getByRole('button',{name:'Gestão de Pessoas'}).waitFor({timeout:20000});
 await nav.getByRole('button',{name:'Gestão de Pessoas'}).click();
 await page.getByRole('heading',{name:'Gestão de Pessoas'}).last().waitFor();
 await page.getByText('Pessoa de teste',{exact:true}).waitFor();
 await page.screenshot({path:resolve(images,'04-gestao-pessoas.png'),fullPage:false});
 for (const width of [768,390]) {
   await page.setViewportSize({width,height:840});
   await page.waitForTimeout(60);
   const layout=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('.main-shell')?.getBoundingClientRect().width}));
   assert.ok(layout.main > width*.90,'Pessoas: conteúdo não ocupa o espaço disponível em '+width+'px: '+JSON.stringify(layout));
   assert.ok(layout.scroll <= width+3,'Pessoas: página com rolagem horizontal em '+width+'px: '+JSON.stringify(layout));
   const table=await page.locator('.adtis-pessoas-table').evaluate(el=>({scroll:el.scrollWidth,visible:el.clientWidth,overflow:getComputedStyle(el).overflowX}));
   assert.ok(table.scroll > table.visible && ['auto','scroll'].includes(table.overflow),'Pessoas: todas as colunas devem continuar navegáveis: '+JSON.stringify(table));
   await page.screenshot({path:resolve(images,'04-gestao-pessoas-'+width+'.png'),fullPage:false});
 }
 await page.setViewportSize({width:1366,height:768});
 await nav.getByRole('button',{name:'Acompanhamento Empresarial 360°'}).click();
 await page.getByRole('heading',{name:'Acompanhamento de ponta a ponta'}).waitFor();
 assert.equal(await page.locator('.portfolio360-toolbar').count(),0,'Carteira não deve repetir cabeçalho e cartões executivos');
 await page.getByText(sample.name,{exact:true}).first().waitFor();
 await page.screenshot({path:resolve(images,'05-acompanhamento-carteira.png'),fullPage:false});
 for (const width of [768,390]) {
   await page.setViewportSize({width,height:840});
   await page.waitForTimeout(60);
   const layout=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('.main-shell')?.getBoundingClientRect().width}));
   assert.ok(layout.main > width*.90,'Carteira: conteúdo principal insuficiente em '+width+'px: '+JSON.stringify(layout));
   assert.ok(layout.scroll <= width+3,'Carteira: rolagem horizontal na página de '+width+'px: '+JSON.stringify(layout));
   const table=await page.locator('.adtis-carteira-table-scroll').evaluate(el=>({scroll:el.scrollWidth,visible:el.clientWidth,overflow:getComputedStyle(el).overflowX}));
   assert.ok(table.scroll > table.visible && ['auto','scroll'].includes(table.overflow),'Carteira: colunas devem ter rolagem independente: '+JSON.stringify(table));
   await page.screenshot({path:resolve(images,'05-acompanhamento-carteira-'+width+'.png'),fullPage:false});
 }
 await page.setViewportSize({width:1366,height:768});
 await page.getByRole('button',{name:'Abrir perfil 360°'}).click();
 await page.getByRole('heading',{name:sample.name}).waitFor();
 await page.waitForTimeout(120);
 assert.ok(await page.evaluate(()=>window.scrollY)<35,'Abrir perfil 360° deve posicionar a página no início do perfil');
 await page.screenshot({path:resolve(images,'06-acompanhamento-perfil.png'),fullPage:false});
 for (const width of [768,390]) {
   await page.setViewportSize({width,height:840});
   await page.waitForTimeout(60);
   const layout=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('.main-shell')?.getBoundingClientRect().width}));
   assert.ok(layout.main > width*.90 && layout.scroll <= width+3,
     'Perfil 360: página deve ocupar viewport sem rolagem lateral em '+width+'px: '+JSON.stringify(layout));
   await page.screenshot({path:resolve(images,'06-acompanhamento-perfil-'+width+'.png'),fullPage:false});
 }
 await page.setViewportSize({width:1366,height:768});
 const relationshipCases=[
   {tab:'Mensagens',heading:'Mensagens e comunicação',content:'Mensagem institucional sintética',file:'07-mensagens'},
   {tab:'Engajamento',heading:'Engajamento e atividade',content:'Oportunidades ativas',file:'08-engajamento'},
   {tab:'Oportunidades',heading:'Oportunidades e parcerias',content:'Piloto de diagnóstico',file:'09-oportunidades'},
 ];
 for(const item of relationshipCases){
   await page.getByRole('tab',{name:item.tab,exact:true}).click();
   await page.getByRole('heading',{name:item.heading}).waitFor();
   await page.getByText(item.content,{exact:true}).first().waitFor();
   await page.screenshot({path:resolve(images,item.file+'-1366.png'),fullPage:false});
   await page.setViewportSize({width:390,height:840});
   await page.waitForTimeout(70);
   const width=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(width.scroll<=width.viewport+3,item.tab+': rolagem horizontal indevida em 390px: '+JSON.stringify(width));
   await page.screenshot({path:resolve(images,item.file+'-390.png'),fullPage:false});
   await page.setViewportSize({width:1366,height:768});
 }
 assert.deepEqual(errors,[],'Erros de JavaScript na renderização das telas autenticadas');
 console.log('Browser smoke: Pessoas, Carteira 360, Perfil 360, Mensagens, Engajamento e Oportunidades OK');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
