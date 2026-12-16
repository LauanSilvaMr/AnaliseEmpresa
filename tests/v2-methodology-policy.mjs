// API e navegador contra PostgreSQL descartável. A calibração deste teste é SINTÉTICA.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';
import { defaultMethod } from '../shared/disec-method.mjs';
import { metodoVersao2026123 } from '../shared/disec-metodo-2026-12-3.mjs';
import { PERGUNTAS_N1, NAO_ENCONTREI } from '../shared/n1-questionario.mjs';

const ctx=await testRuntime(process.argv[2],{}, {realtime:true});
let browser,page;
try{
  const {cookie}=await ctx.session('lsnADMIN');
  const req=async(path,body,expected=200)=>(await ctx.request(path,{cookie,...(body!==undefined?{method:'POST',body}:{}),expected})).json;
  await req('/auth/reauthenticate',{password:'Synthetic-only-password-12345'});
  const original=(await req('/disec/methods')).items[0];
  const baseVersion=original?.version??0;
  const candidate=metodoVersao2026123(defaultMethod);
  const activation={config:candidate,reason:'Calibração sintética apenas no banco descartável do teste.',baseVersion};
  const denied=await req('/disec/methods',activation,422);
  assert.equal(denied.code,'METHOD_CALIBRATION_REQUIRED');
  assert.equal((await req('/disec/methods')).items[0]?.version??0,baseVersion);
  console.log('PASS ATIVACAO_SEM_CALIBRACAO_BLOQUEADA');
  candidate.calibration={status:'reviewed',caseCount:10,reviewerCount:2,independent:true,averageExtraMinutes:20,report:'SIMULAÇÃO DE TESTE DESCARTÁVEL: não representa calibração real.',reviewedOn:'2026-12-13'};
  const activated=await req('/disec/methods',activation,201);
  assert.equal(activated.version,baseVersion+1);
  assert.equal(activated.config.criteria.length,13);

  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  await context.addCookies([{name:'adtis_session',value:cookie.split('=')[1],url:ctx.origin}]);
  page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(ctx.origin);
  await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  await page.locator('#adtis-menu [data-adtis-view="metodologia"]').click();
  const governance=page.locator('#metodologia-disec');
  await governance.getByRole('button',{name:'Preparar melhorias 2026.12.3 para calibração'}).click();
  await governance.locator('[data-method-calibration]').waitFor();
  assert.equal(await governance.getByRole('button',{name:'Ativar nova versão',exact:true}).isDisabled(),true);
  assert.match(await governance.locator('[data-methodology-proposal]').textContent(),/Calibração pendente/);
  await page.screenshot({path:artifactPath('metodologia-calibracao-pendente.png'),fullPage:true});
  console.log('PASS GOVERNANCA_PREPARA_PROPOSTA_E_EXPLICA_CALIBRACAO');

  const company=await req('/startups',{name:'Sintética Metodologia Evidências',sector:'Saúde',city:'Fortaleza',documentType:'CNPJ',document:'11222333000181',profile:{contactName:'Responsável sintético',email:'metodo@example.invalid',phone:'85988887777',stage:'Validação',summary:'Kits sintéticos para diagnóstico no laboratório.'}},201);
  const pass={status:'pass',reason:''};
  await req(`/startups/${company.id}/stage-entries`,{stage:'TRIAGEM',reason:'Liberação sintética para a triagem de mesa.',filters:{health:pass,cnpj:pass,decisionMaker:pass,integrity:pass}},201);
  const aid=company.analysisId;
  let f=(await req('/analysis-flow')).items.find(x=>x.analysisId===aid);
  const action=async(body)=>f=await req('/analysis-flow/'+aid,{revision:f.revision,...body});
  if(!f.analysts.includes('lsnADMIN'))await action({action:'analistas',analysts:['lsnADMIN']});
  await action({action:'dados',campos:{cnpj:'11.222.333/0001-81',nome:'Sintética Metodologia Evidências',responsavel:'Responsável sintético',data_dados:'13/12/2026',razao:'Sintética Evidências Ltda',contato:'metodo@example.invalid',doc:'Protocolo sintético',data_abertura:'10/03/2020',situacao:'Ativa',just:'Cadastro sintético conferido.',setor:'Saúde',segmento:'Diagnóstico laboratorial e kits (IVD)',cep:'60000-000',endereco:'Rua Sintética, 100',porte:'Microempresa (ME)',natureza:'Sociedade empresária limitada',municipio:'Fortaleza',uf:'CE',lgpd:'sim'},recebidos:['cnpj'],conferidos:['cnpj'],concluir:true});
  await page.goto(ctx.origin+'/#central-analise?empresa='+company.id,{waitUntil:'domcontentloaded'});
  const central=page.frameLocator('#adtis-analises-frame');
  let n1=central.getByRole('dialog',{name:/^N1 · /});
  try{await n1.waitFor({timeout:15000});}catch{await central.getByRole('button',{name:/Triagem de mesa/}).first().click();await n1.waitFor();}
  assert.equal(await n1.locator('[data-decision-details]').count(),0,'verificações de reunião somente na N2');
  assert.equal(await n1.locator('[data-trl]').count(),0,'TRL não é exigido na pesquisa');
  assert.equal(await n1.locator('[data-aprofundamento] textarea[required]').count(),0);
  assert.equal(await n1.locator('[data-crit]').count(),0,'DISEC completo fica na N2');
  for(const question of PERGUNTAS_N1){
    const card=n1.locator(`[data-pergunta-n1="${question.id}"]`);
    if(question.tipo==='texto')await card.getByRole('textbox').fill('Fontes públicas consultadas; informações insuficientes para confirmar nesta pesquisa.');
    else{
      const options=question.opcoes;
      const option=options.find(([value])=>value===NAO_ENCONTREI||value==='nenhum')??options[0];
      await card.getByRole('button',{name:`${question.id}: ${option[1]}`,exact:true}).click();
    }
  }
  await n1.getByRole('button',{name:'Salvar rascunho',exact:true}).click();
  for(let attempt=0;attempt<40;attempt++){
    f=(await req('/analysis-flow')).items.find(x=>x.analysisId===aid);
    if(f.data.n1q?.respostas?.M1===NAO_ENCONTREI)break;
    await new Promise(r=>setTimeout(r,100));
  }
  assert.equal(f.data.n1q?.respostas?.M1,NAO_ENCONTREI,'pesquisa persiste informação não localizada');
  assert.equal((await req(`/disec/analyses/${aid}`)).items.length,0,'N1 não inventa notas DISEC');
  await page.screenshot({path:artifactPath('metodologia-pesquisa-n1.png'),fullPage:true});
  await n1.getByRole('button',{name:/Concluir N1/}).click();
  for(let attempt=0;attempt<40;attempt++){
    f=(await req('/analysis-flow')).items.find(x=>x.analysisId===aid);
    if(f.stage===3)break;
    await new Promise(r=>setTimeout(r,100));
  }
  assert.equal(f.stage,3,'pesquisa segue para a Agenda sem respostas de entrevista');
  assert.equal(f.data.n1.questionario,true);
  assert.equal(f.data.n1.trl,null,'TRL não localizado não recebe nível inventado');
  assert.ok(f.data.n1.pontos.some(x=>x.id==='n1:M3'&&/reunião/i.test(x.texto)));
  assert.equal(f.data.n1.preliminar.trilha,null);
  assert.match(f.protocols?.N1?.protocol??'',/^ADTIS-N1-/,'questionário gera protocolo N1');
  let evaluation=(await req(`/disec/analyses/${aid}`,{action:'create',methodVersion:activated.version})).items[0];
  console.log('PASS N1_QUESTIONARIO_PERSISTE_PESQUISA_SEM_REUNIAO_GERA_PAUTA_E_PROTOCOLO');

  const p={...evaluation.payload,phase:'interview',finalidade:'piloto',primaryVertical:'V2',verticalFit:'direct',secondaryVerticals:[],verticalReason:'Aplicação direta na vertical de diagnóstico.',interviewDate:'2026-12-13',participants:'Analista e decisor sintéticos',scores:candidate.criteria.map(c=>({id:c.id,value:5,filledBy:'analyst',justification:'Verificação sintética.',evidence:'Documento sintético verificado para o critério.',forca:'documento'}))};
  const save=async(action,expected=200)=>req(`/disec/analyses/${aid}`,{action,id:evaluation.id,revision:evaluation.revision,payload:p},expected);
  const blocked=await save('complete',422);
  assert.equal(blocked.code,'PENDING_CRITERIA');assert.match(blocked.detail,/tecnologia/i);
  const check=()=>({status:'compatible',strength:'documento',evidence:'Relatório sintético: condições e desempenho verificados.',verifiedBy:'Revisor técnico',verifiedOn:'2026-12-13',nextAction:''});
  p.decision={executionRole:'Coordenação técnica',deliveryDate:'2027-03-01',technology:check(),regulatory:check(),execution:check(),funding:check(),dataProtection:{...check(),status:'not_applicable'},usesPersonalData:false,intellectualProperty:{status:'granted',evidence:'Proteção sintética registrada separadamente.'}};
  p.trl={solution:'Dispositivo sintético',version:'1.0',intendedUse:'Diagnóstico no laboratório',declaredLevel:7,supportedLevel:6,environment:'relevante',evidence:'Relatório sintético com condições e resultados de desempenho.',assessedBy:'Revisor técnico',assessedOn:'2026-12-13',nextStep:'Validar no ambiente operacional.'};
  evaluation=(await save('save')).items.find(x=>x.id===evaluation.id);
  assert.deepEqual(evaluation.payload.decision,p.decision);
  assert.deepEqual(evaluation.payload.trl,p.trl);
  p.trl.supportedLevel=10;
  assert.equal((await save('save',422)).code,'INVALID_DECISION_DETAILS');
  p.trl.supportedLevel=6;
  evaluation=(await save('complete')).items.find(x=>x.id===evaluation.id);
  assert.ok(evaluation.completed_at);
  assert.equal(evaluation.result.decisionRequirements.filter(x=>x.status==='met').length,5);
  assert.equal(evaluation.result.status,'Converter');
  assert.equal(evaluation.result.final,100);
  assert.deepEqual(errors,[]);
  console.log('PASS API_BLOQUEIA_PENDENCIAS_PRESERVA_DETALHES_E_CONCLUI_COM_COMPROVACAO');
}catch(error){
  if(page){console.log('BROWSER_DIAGNOSTIC',await page.locator('#metodologia-disec').innerText().catch(()=>''));await page.screenshot({path:artifactPath('metodologia-falha.png'),fullPage:true}).catch(()=>{});}
  throw error;
}finally{await browser?.close();await ctx.close();}
