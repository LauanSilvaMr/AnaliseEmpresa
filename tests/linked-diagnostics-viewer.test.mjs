import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const source=await readFile(new URL('../frontend/src/integrations/live.js',import.meta.url),'utf8');
const marker=/\nstart\(\);\s*\}\)\(\);\s*$/;
assert.match(source,marker);
const viewerSource=source.replace(marker,`\nwindow.testLinked={open:openLinkedDiagnosticSubmissions,setSession:value=>{session=value;live=true;}};})();`);
const company='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const snapshot={actor:{id:'analyst'},activeContext:{type:'INTERNAL'},capabilities:[{action:'captacao.read',context:'INTERNAL',scope:{type:'STARTUP',id:company}}]};
const response=(id,startup_id,title)=>({id,startup_id,state:'SUBMITTED',triage_state:'LINKED',definition:{title,sections:[{questions:[{id:'q',label:'Pergunta'}]}]},answers:{q:'Resposta histórica'},revision:1});

test('linked diagnostics viewer preserves answers/journey and discards responses after identity changes',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  let delay=false,release,requested;
  await page.route('http://adtis.test/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});
   if(url.pathname==='/api/captacao/submissions'){
    requested={url,headers:route.request().headers()};
    if(delay)await new Promise(resolve=>{release=resolve;});
    return route.fulfill({json:{items:[response('linked',company,'Vinculado autorizado'),response('unlinked',company,'Outro diagnóstico privado'),response('linked',other,'Outra empresa privada')]}});
   }
   if(url.pathname==='/api/journey/submissions/linked')return route.fulfill({json:{process:{submission_id:'linked',revision:1,stage:'RECEIVED'},events:[],supplements:[],interviews:[{id:'interview',submission_id:'linked',booking_state:'SCHEDULED',starts_at:'2026-12-02T17:30:00Z',participants:'Equipe histórica',agenda:'Entrevista preservada'}]}});
   throw Error('Unexpected viewer request '+url.pathname);
  });
  await page.goto('http://adtis.test/');
  await page.addScriptTag({content:viewerSource});
  await page.evaluate(({snapshot,company})=>{sessionStorage.setItem('adtis-account-tab-v1','a'.repeat(32));window.testLinked.setSession(snapshot);window.testLinked.open(company,['linked']);},{snapshot,company});
  const dialog=page.getByRole('dialog',{name:'Diagnósticos e entrevistas vinculados',exact:true});
  await dialog.getByText('Vinculado autorizado',{exact:true}).waitFor();
  assert.equal(requested.url.searchParams.get('startupId'),company);
  assert.equal(requested.headers['x-adtis-account'],'a'.repeat(32));
  assert.equal(await dialog.getByText('Outro diagnóstico privado',{exact:true}).count(),0);
  assert.equal(await dialog.getByText('Outra empresa privada',{exact:true}).count(),0);
  await dialog.getByText('Consultar respostas enviadas',{exact:true}).click();
  await dialog.getByText('Resposta histórica',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Consultar jornada',exact:true}).click();
  await dialog.getByText('Etapa atual: Recebida',{exact:true}).waitFor();
  await dialog.getByText('Entrevistas registradas',{exact:true}).click();
  await dialog.getByText('Pauta: Entrevista preservada',{exact:true}).waitFor();
  assert.equal(await dialog.getByLabel('Operação',{exact:true}).count(),0,'reader cannot mutate journey');
  delay=true;
  await dialog.getByRole('button',{name:'Atualizar',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[role="status"]').textContent.includes('Consultando'));
  while(!release)await new Promise(resolve=>setTimeout(resolve,10));
  await page.evaluate(snapshot=>window.testLinked.setSession({...snapshot,actor:{id:'another'}}),snapshot);
  release();
  await page.waitForLoadState('networkidle');
  assert.equal(await dialog.getByText('Vinculado autorizado',{exact:true}).count(),0,'stale identity response stays discarded');
  await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.evaluate(company=>window.testLinked.open(company,[]),company);
  assert.equal(await page.locator('#adtis-linked-diagnostics').count(),0,'no standalone capture dashboard without linked IDs');
 }finally{await browser.close();}
});
