// Banco descartável: formulário primeiro, encaminhamento depois, alinhamento N1 por último.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { nivelMaturidade } from '../shared/diagnostico-plano.mjs';
const ctx = await testRuntime(process.argv[2]);
let browser;
try {
  const admin = await ctx.session('lsnADMIN');
  await ctx.root.query("SELECT set_config('adtis.actor_id','lsnADMIN',false),set_config('adtis.session_hash',$1,false)",[admin.digest]);
  const fixture = [
    { nota: 0, alinhamento: 59, trilha: 'NUTRIR' },
    { nota: 47, alinhamento: 60, trilha: 'DESENVOLVER' },
    { nota: 60, alinhamento: 59, trilha: 'CONECTAR' },
    { nota: 80, alinhamento: 60, trilha: 'CONVERTER' },
  ].map((f,i) => ({ ...f, pessoa: randomUUID(), empresa: randomUUID(), analise: randomUUID(), nome: `Saúde Sintética ${i}`, nivel: nivelMaturidade(f.nota) }));
  await ctx.root.query("INSERT INTO captacao.child_instance(id) VALUES('teste-trilha')");
  await ctx.root.query("INSERT INTO captacao.child_form(instance_id,form_version,questions) VALUES('teste-trilha','2026.11.1',$1)",[JSON.stringify([{indice:0,etapa:2,texto:'Pergunta sintética',dimensao:'Estratégia e gestão',tipo:'sn'}])]);
  for (const [i,f] of fixture.entries()) {
    const perfil = { organizacao:f.nome,responsavel:'Pessoa sintética',email:`sintetico${i}@example.invalid`,telefone:`8598888000${i}`,tipo:'Startup',setor:'Biotecnologia em saúde',porte:'Pequena',tempo:'1 a 3 anos',aceite_termo:true,declaracao_veracidade:true };
    await ctx.root.query(`INSERT INTO captacao.child_diagnostic(instance_id,person_id,form_version,stage,revision,updated_at,identity_data,consent,stages,resultado)
      VALUES('teste-trilha',$1,'2026.11.1',5,1,now(),$2,$3,$4,$5)`,
      [f.pessoa,{organizacao:f.nome,nome:perfil.responsavel,email:perfil.email,telefone:perfil.telefone},{versao:'2026.11.1',em:new Date().toISOString()},{1:{dados:perfil},2:{dados:[{indice:0,valores:['1']}]}},{percentual:f.nota,nivel:f.nivel}]);
  }
  const workbench = async () => (await ctx.request('/analytics/evaluation/workbench',{cookie:admin.cookie,expected:200})).json;
  const antes = await workbench();
  for (const f of fixture) {
    const lead=antes.leads.find(l=>l.person_id===f.pessoa);
    assert.equal(lead.percentual,f.nota);
    assert.equal(lead.company_id,null);
    assert.equal(lead.projected_track,null);
  }
  console.log('PASS formulário gera maturidade sem empresa criada ou N1');

  browser=await chromium.launch();
  const context=await browser.newContext({viewport:{width:1500,height:1000}});
  await context.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin}]);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route('https://fonts.googleapis.com/**',r=>r.abort());
  await page.goto(ctx.origin+'/web-analytics/index.html?module=diagnostico');
  const hub=page;
  await hub.locator('#dg-tab-leads').click({timeout:45000}).catch(async e=>{ console.log('BROWSER_DIAGNOSTIC',JSON.stringify({errors,body:await page.locator('body').innerText()})); throw e; });
  for (const f of fixture) {
    const card=hub.locator('.lcard2').filter({hasText:f.nome});
    await card.waitFor();
    await card.getByText(f.nivel,{exact:true}).waitFor();
    await card.getByText(/N1 pendente/).waitFor();
  }
  await hub.getByRole('button',{name:/^Em desenvolvimento 1$/}).click();
  assert.equal(await hub.locator('.lcard2').count(),1);
  assert.match(await hub.locator('.lcard2').innerText(),/Saúde Sintética 1/);
  console.log('PASS cards e filtro mostram o nível do formulário antes do encaminhamento');

  for (const f of fixture) {
    await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,$2,'Saúde','Fortaleza')",[f.empresa,f.nome]);
    await ctx.root.query("INSERT INTO adtis.analysis(id,startup_id,assigned_to) VALUES($1,$2,'lsnADMIN')",[f.analise,f.empresa]);
    await ctx.root.query("INSERT INTO adtis.analysis_flow(analysis_id,startup_id,stage,updated_by) VALUES($1,$2,2,'lsnADMIN')",[f.analise,f.empresa]);
    await ctx.root.query("UPDATE captacao.child_opportunity SET state='CONVERTED',company_id=$1 WHERE instance_id='teste-trilha' AND person_id=$2",[f.empresa,f.pessoa]);
  }
  const encaminhados=await workbench();
  assert.ok(encaminhados.leads.every(l=>l.company_id&&l.projected_track===null));
  console.log('PASS empresa pode ser encaminhada enquanto aguarda N1');
  for (const f of fixture) {
    await ctx.root.query("UPDATE adtis.analysis SET state='EM_AUDITORIA',triage=$2 WHERE id=$1",[f.analise,{approved:true}]);
    await ctx.root.query("UPDATE adtis.analysis_flow SET stage=3,data=$2 WHERE analysis_id=$1",[f.analise,{n1:{avaliacao:randomUUID(),em:new Date().toISOString(),preliminar:{maturidade:100-f.nota,alinhamento:f.alinhamento,trilha:'IGNORAR TRILHA DA N1'}}}]);
  }
  const depois=await workbench();
  for (const f of fixture) {
    const lead=depois.leads.find(l=>l.person_id===f.pessoa);
    assert.equal(lead.probable_track,f.trilha);
    assert.equal(lead.projected_track,null,'formulário + N1 é só trilha provável');
    assert.equal(lead.n1_alignment,f.alinhamento);
    assert.equal(lead.percentual,f.nota);
  }
  console.log('PASS trilha provável usa maturidade do formulário + alinhamento da N1, sem virar oficial');
  await page.reload();
  await hub.locator('#dg-tab-leads').click({timeout:45000}).catch(async e=>{ console.log('BROWSER_DIAGNOSTIC',JSON.stringify({errors,body:await page.locator('body').innerText()})); throw e; });
  for (const f of fixture) {
    const card=hub.locator('.lcard2').filter({hasText:f.nome});
    await card.getByText('Provável: '+f.trilha[0]+f.trilha.slice(1).toLowerCase(),{exact:true}).waitFor();
    assert.match(await card.innerText(),new RegExp(f.nivel));
  }
  console.log('PASS navegador exibe as quatro trilhas prováveis após N1 sem perder o nível do formulário');

  // Trilha oficial: só a rota do resultado DISEC publicado, mesmo que difira da provável.
  const [oficial]=fixture, rotaOficial=oficial.trilha==='NUTRIR'?'converter':'nutrir';
  await ctx.root.query("INSERT INTO workflow.result_release(startup_id,startup_reference,evaluation_reference,snapshot,published_by) VALUES($1,$1,$2,$3,'lsnADMIN')",[oficial.empresa,randomUUID(),{route:rotaOficial,score:50,pillars:{maturity:3,alignment:3,readiness:3},methodVersion:1,completedAt:new Date().toISOString()}]);
  const publicado=(await workbench()).leads.find(l=>l.person_id===oficial.pessoa);
  assert.equal(publicado.projected_track,rotaOficial.toUpperCase());
  assert.equal(publicado.probable_track,oficial.trilha);
  await page.reload();
  await hub.locator('#dg-tab-leads').click({timeout:45000});
  const cardOficial=hub.locator('.lcard2').filter({hasText:oficial.nome});
  await cardOficial.getByText(rotaOficial[0].toUpperCase()+rotaOficial.slice(1),{exact:true}).waitFor();
  assert.doesNotMatch(await cardOficial.innerText(),/Provável:/);
  assert.deepEqual(errors,[]);
  console.log('PASS trilha oficial vem só do resultado DISEC publicado');
} finally { await browser?.close(); await ctx.close(); }
