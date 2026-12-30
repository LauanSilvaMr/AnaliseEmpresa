import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {testRuntime} from './v2-test-runtime.mjs';
import {artifactPath} from './artifacts.mjs';
import {roleActions} from '../shared/permissions.mjs';
import {chromium} from 'playwright';
import {defaultMethod} from '../shared/disec-method.mjs';
const instance = "homologacao";
const keyId = "ativa";
const key = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const alternate = { instance: "another-instance", keyId, apiKey: randomBytes(32).toString("hex"), secret: randomBytes(32).toString("hex") };
process.env.ADTIS_CHILD_CREDENTIALS = JSON.stringify([{ instance, keyId, apiKey: key, secret }, alternate]);

let ctx = await testRuntime(process.argv[2], {}, { realtime: true });

async function send(method, path, content, { idempotencyKey = randomUUID(), requestId = randomUUID(), connection = { instance, keyId, apiKey: key, secret } } = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify(content);
  const signingInstance = connection.instance;
  const prefix = ["ADTIS-CHILD-V2", signingInstance, connection.keyId, method, path, timestamp, requestId, idempotencyKey, ""].join("\n");
  const signature = createHmac("sha256", Buffer.from(connection.secret, "hex")).update(prefix).update(body).digest("hex");
  const response = await fetch(ctx.origin + path, {
    method, body, headers: {
      "content-type": "application/json", "x-child-instance": connection.instance, "x-key-id": connection.keyId,
      "x-api-key": connection.apiKey, "x-timestamp": timestamp, "x-request-id": requestId,
      "idempotency-key": idempotencyKey, "x-signature": signature, "x-adtis-protocol": "2",
    },
  });
  assert.match(response.headers.get("content-type") ?? "", /json/, method + " " + path);
  return { status: response.status, body: await response.json() };
}
const dimensions = [
  "Estratégia e gestão", "Solução e tecnologia", "Processos e operação",
  "Público e relacionamento", "Finanças e captação de recursos",
];
const questionDimensions = [0,0,0,1,1,1,2,2,2,1,3,3,3,4,4,4];
const multiple = new Set([1,4,7,12,14]);
const formVersion = "2026.11.1";
const form = {
  form_versao: formVersion,
  perguntas: questionDimensions.map((dimension, indice) => ({
    indice, dimensao: dimensions[dimension], texto: "Pergunta sintética " + (indice + 1),
    etapa: indice < 5 ? 2 : indice < 11 ? 3 : 4, tipo: multiple.has(indice) ? "ck" : "sn",
  })),
};
const results=[];
let runtimeClosed=false;
const priorHttp=[];
let company,evaluation;
try {
 const admin=await ctx.session('lsnADMIN');
 const req=(path,options)=>{ctx.tick();return ctx.request(path,options);};
 assert.equal((await send('PUT','/v1/formularios/'+formVersion,form)).status,200);
 const person=randomUUID(),date=new Date().toISOString();
 const diagnostic={id_pessoa:person,identificacao:{nome:'Responsável sintético',organizacao:'Empresa Filho publicada',email:'child-proof@example.invalid'},etapa_concluida:5,versao:1,form_versao:formVersion,consentimento:{versao:formVersion,em:date},email_verificado_em:date,etapas:{'1':{concluida_em:date,dados:{organizacao:'Empresa Filho publicada',responsavel:'Responsável sintético',tipo:'Projeto',setor:'Saúde',email:'child-proof@example.invalid',aceite_termo:true,declaracao_veracidade:true}},'5':{concluida_em:date}},resultado:null,atualizado_em:date};
 for(const stage of [2,3,4]) diagnostic.etapas[stage]={concluida_em:date,dados:form.perguntas.filter(q=>q.etapa===stage).map(q=>({indice:q.indice,valores:q.tipo==='sn'?['1']:['0','1','2','3']}))};
 assert.equal((await send('PUT','/v1/diagnosticos/'+person,diagnostic)).status,200);
 await req('/auth/reauthenticate',{cookie:admin.cookie,method:'POST',body:{password:'Synthetic-only-password-12345'},expected:200});
 const opportunity='/filho/oportunidades/'+instance+'/'+person;
 let relation=(await req(opportunity,{cookie:admin.cookie,expected:200})).json;
 for(const change of [{state:'TRIAGE',ownerId:'lsnADMIN'},{state:'CONTACT',contactChannel:'EMAIL',interested:true},{state:'ANALYSIS'}]) relation=(await req(opportunity,{cookie:admin.cookie,method:'POST',body:{...change,revision:relation.revision,reason:'Encaminhamento sintético confirmado'},expected:200})).json;
 const body={instanceId:instance,personId:person,revision:relation.revision,reason:'Conversão sintética para avaliação humana',documentType:'CNPJ',document:'11222333000181',name:'Empresa Filho publicada',sector:'Saúde',city:'Fortaleza',contactName:'Responsável sintético',email:'child-proof@example.invalid',stage:'Operação'};
 const key=randomUUID();
 company=(await req('/filho/convert-to-startup',{cookie:admin.cookie,method:'POST',body,key,expected:201})).json;
 assert.equal((await req('/filho/convert-to-startup',{cookie:admin.cookie,method:'POST',body,key,expected:201})).json.startupId,company.startupId);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM adtis.disec_evaluation WHERE startup_id=$1',[company.startupId])).rows[0].n,0,'child self assessment must not become an official score');
 const grant=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
 async function actor(role,actions,scope=null){
  const id='proof_'+randomUUID();
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$2,'USUARIO',true)",[id,'Perfil sintético '+role]);
  if(scope)await ctx.root.query('INSERT INTO identity.membership(user_id,startup_id,reference) VALUES($1,$2,$2)',[id,scope]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES($1,$2,$3,$4,$5,$6,$6,$7,'lsnADMIN')",[id,role,actions,scope?'ENTERPRISE':'INTERNAL',scope?'STARTUP':'GLOBAL',scope,grant]);
  return {id,...await ctx.session(id,scope?'ENTERPRISE':'INTERNAL',scope)};
 }
 const analyst=await actor('ANALISTA',roleActions.ANALISTA);
 const manager=await actor('GESTOR_STARTUP',roleActions.GESTOR_STARTUP,company.startupId);
 const foreignId=randomUUID();
 await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) VALUES($1,$2,'Empresa alheia sintética','Teste','Fortaleza')",[foreignId,'foreign-'+foreignId]);
 const foreign=await actor('GESTOR_STARTUP',roleActions.GESTOR_STARTUP,foreignId);
 const path='/disec/analyses/'+company.analysisId,analysis='/analyses/'+company.analysisId;
 let detail=(await req(analysis,{cookie:admin.cookie,expected:200})).json;
 await req('/identity'+analysis+'/assign',{cookie:admin.cookie,method:'POST',body:{userId:analyst.id,reason:'Atribuição do avaliador sintético',revision:detail.revision},expected:200});
 detail=(await req(analysis,{cookie:analyst.cookie,expected:200})).json;
 // Banco descartável: liberação sintética para a triagem (Dash Empresas), exigida antes de avançar a análise.
 await ctx.root.query("INSERT INTO adtis.startup_stage_entry(startup_id,analysis_reference,stage,protocol,reason,created_by) VALUES($1,$2,'TRIAGEM','ADTIS-TRI-2026-900003','Liberação sintética para a prova de publicação.','lsnADMIN')",[company.startupId,company.analysisId]);
 await req(analysis+'/transition',{cookie:analyst.cookie,method:'POST',body:{revision:detail.revision,state:'EM_AUDITORIA',justification:'Triagem da empresa sintética confirmada',triage:{companyStatus:'ATIVA',legalName:'Empresa Filho publicada',cnae:'Desenvolvimento de software'}},expected:200});
 let methods=(await req('/disec/methods',{cookie:admin.cookie,expected:200})).json.items;
 if(!methods.length)methods=[(await req('/disec/methods',{cookie:admin.cookie,method:'POST',body:{config:defaultMethod,baseVersion:0,reason:'Método institucional da prova isolada'},expected:201})).json];
 assert.ok(company.submissionId,'child conversion must produce a versioned questionnaire submission');
 const submission=(await ctx.root.query('SELECT state,triage_state,revision,version_id,answers FROM captacao.submission WHERE id=$1',[company.submissionId])).rows[0];
 assert.equal(submission.state,'SUBMITTED');assert.ok(submission.version_id);assert.ok(Object.keys(submission.answers).length);
 await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'create',methodVersion:methods[0].version},expected:422});
 await req('/captacao/submissions/'+company.submissionId+'/triage',{cookie:admin.cookie,method:'POST',body:{revision:submission.revision,state:'VALIDATED',reason:'Respostas originais conferidas para a entrevista'},expected:200});
 const journey='/journey/submissions/'+company.submissionId;
 const readJourney=async()=>(await req(journey,{cookie:admin.cookie,expected:200})).json;
 let journeyState=await readJourney();assert.equal(journeyState.process.stage,'RECEIVED');
 await req(journey+'/assign',{cookie:admin.cookie,method:'POST',body:{userId:analyst.id,revision:journeyState.process.revision,reason:'Analista designado para entrevista sintética'},expected:200});
 for(const stage of ['IN_TRIAGE','READY_FOR_INTERVIEW']){
  journeyState=await readJourney();
  await req(journey+'/advance',{cookie:admin.cookie,method:'POST',body:{revision:journeyState.process.revision,stage,reason:'Conferência da candidatura e preparo da entrevista'},expected:200});
 }
 journeyState=await readJourney();
 const interview=(await req(journey+'/interviews',{cookie:admin.cookie,method:'POST',body:{revision:journeyState.process.revision,startsAt:new Date().toISOString(),participants:'Analista e representante sintéticos',agenda:'Conferência das respostas originais do Sistema Filho'},expected:200})).json;
 journeyState=await readJourney();
 const survey=Object.fromEntries(['technology','traction','team','capital','regulatory','ip','vertical','synergy','susImpact','persona','territory','intention','agenda','decisionMaker'].map(field=>[field,'Informação sintética conferida de '+field]));
 await req('/journey/interviews/'+interview.id+'/complete',{cookie:admin.cookie,method:'POST',body:{revision:journeyState.process.revision,minutes:'Ata sintética: respostas originais e documentos revisados com o representante',survey,opinion:'Parecer sintético para avaliação administrativa independente'},expected:200});
 for(const stage of ['AWAITING_DECISION']){
  journeyState=await readJourney();
  await req(journey+'/advance',{cookie:admin.cookie,method:'POST',body:{revision:journeyState.process.revision,stage,reason:'Parecer da entrevista encaminhado à revisão institucional'},expected:200});
 }
 journeyState=await readJourney();
 await req(journey+'/decision',{cookie:admin.cookie,method:'POST',body:{revision:journeyState.process.revision,outcome:'ADMIT',reason:'Admissão sintética para continuidade da avaliação humana'},expected:200});
 evaluation=(await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'create',methodVersion:methods[0].version},expected:200})).json.items[0];
 assert.equal(evaluation.result.final,null);
 assert.ok(evaluation.evidenceSources.some(source=>source.type==='CHILD'),'frozen child sources must be exposed with provenance');
 const source=evaluation.evidenceSources.find(source=>source.type==='CHILD');
 assert.equal(source.data.personId,person);
 assert.ok(evaluation.evidenceSources.some(item=>item.type==='SUBMISSION'&&item.data.submissionId===company.submissionId));
 assert.ok(evaluation.evidenceSources.some(item=>item.type==='INTERVIEW'&&item.data.id===interview.id));
 const frozen=(await ctx.root.query('SELECT evidence_context FROM adtis.disec_evaluation WHERE id=$1',[evaluation.id])).rows[0].evidence_context;
 assert.ok(frozen);
 // Regra aprovada (db/024 e matriz de permissões): o ANALISTA só lê empresas da própria carteira,
 // atribuídas ou em revisão. Fora dela, nem a leitura da avaliação é liberada.
 const outsideAnalyst=await actor('ANALISTA',['evaluation.read'],null);
 await req(path,{cookie:outsideAnalyst.cookie,expected:403});
 // Perfil interno global de leitura (empresa, avaliação e metodologia), sem captacao.read: vê a avaliação,
 // mas não as respostas originais de captação (server/disec.mjs, source_access).
 const restricted=await actor('ADMIN_DELEGADO',['evaluation.read','startup.read','methodology.read'],null);
 const redacted=(await req(path,{cookie:restricted.cookie,expected:200})).json;
 assert.deepEqual(redacted.childEvidence,[]);assert.deepEqual(redacted.captureSubmissions,[]);
 assert.equal(redacted.items[0].evidence_context,null);assert.deepEqual(redacted.items[0].evidenceSources,[]);assert.equal(redacted.items[0].evidenceAccess,false);
 assert.ok(!JSON.stringify(redacted).includes(source.sourceRef),'evaluation read alone must not expose frozen original capture sources');
 await assert.rejects(ctx.root.query("UPDATE adtis.disec_evaluation SET evidence_context='{}'::jsonb WHERE id=$1",[evaluation.id]),'frozen source snapshot must reject direct mutation');
 await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'complete',id:evaluation.id,revision:evaluation.revision,payload:evaluation.payload},expected:422});
 const payload={...evaluation.payload,scores:evaluation.payload.scores.map(criterion=>({...criterion,value:1,filledBy:'analyst',justification:'Critério avaliado com evidências da entrevista',evidence:'Resposta original do diagnóstico conferida pelo avaliador'})),primaryVertical:'V4',verticalFit:'direct',verticalReason:'Solução digital confirmada em entrevista',interviewDate:'2026-12-03',participants:'Analista e responsável sintéticos',evidenceValidations:[{criterionId:evaluation.payload.scores.find(sc=>evaluation.method?.criteria?.find(c=>c.id===sc.id)?.required??sc.id==='vertical').id,sourceRef:source.sourceRef,state:'CONFIRMED',notes:'Resposta conferida na avaliação humana'}]};
 await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'complete',id:evaluation.id,revision:evaluation.revision,payload:{...payload,scores:payload.scores.map(criterion=>({...criterion,value:4,evidence:''}))}},expected:422});
 await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'complete',id:evaluation.id,revision:evaluation.revision,payload:{...payload,evidenceValidations:[{...payload.evidenceValidations[0],state:'CONTESTED',notes:'Resposta original contraditória ainda sem esclarecimento'}]}},expected:422});
 await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'save',id:evaluation.id,revision:evaluation.revision,payload:{...payload,evidenceValidations:[{...payload.evidenceValidations[0],sourceRef:'child:foreign:invalid:1:0'}]}},expected:422});
 evaluation=(await req(path,{cookie:analyst.cookie,method:'POST',body:{action:'complete',id:evaluation.id,revision:evaluation.revision,payload},expected:200})).json.items[0];
 assert.equal(evaluation.result.final,0,'nota mínima (1) é um resultado oficial válido: 0 pontos');
 await req(path,{cookie:foreign.cookie,expected:403});
 await req('/disec/evaluations/'+evaluation.id+'/approve',{cookie:analyst.cookie,method:'POST',body:{revision:evaluation.revision,justification:'Tentativa de autoaprovação sintética'},expected:403});
 const approval='/disec/evaluations/'+evaluation.id+'/approve';
 const reviews=await Promise.all([1,2].map(()=>ctx.request(approval,{cookie:admin.cookie,method:'POST',body:{revision:evaluation.revision,justification:'Revisão independente da avaliação sintética'}})));
 assert.deepEqual(reviews.map(result=>result.response.status).sort(),[201,409],'concurrent review must commit exactly once');
 const publication='/disec/evaluations/'+evaluation.id+'/publish',publicationKey=randomUUID();
 await req(publication,{cookie:admin.cookie,method:'POST',body:{},key:publicationKey,expected:201});
 await req(publication,{cookie:admin.cookie,method:'POST',body:{},key:publicationKey,expected:201});
 const ranked=(await req('/v2/ranking',{cookie:admin.cookie,expected:200})).json.items.find(row=>row.startupId===company.startupId);
 assert.equal(ranked.evaluationId,evaluation.id);assert.equal(ranked.score,0);assert.ok(ranked.position>0);
 const portal=(await req('/portal',{cookie:manager.cookie,expected:200})).json;
 assert.equal(portal.evaluationStage,'PUBLISHED');assert.equal(portal.results[0].snapshot.score,0);
 assert.equal(portal.results[0].snapshot.evaluationId,evaluation.id);
 assert.ok(!JSON.stringify(portal).includes(source.sourceRef),'internal provenance must not leak through portal');
 assert.deepEqual((await ctx.root.query('SELECT evidence_context FROM adtis.disec_evaluation WHERE id=$1',[evaluation.id])).rows[0].evidence_context,frozen);
 const browser=await chromium.launch({headless:true});
 try {
  const context=await browser.newContext();
  // A carteira do analista contém apenas a empresa atribuída, mesmo com outras publicações no banco.
  await context.addCookies([{name:'adtis_session',value:analyst.cookie.split('=')[1],url:ctx.origin}]);
  const page=await context.newPage();
  await page.goto(ctx.origin+'/pages/analises.html');
  await page.waitForFunction(id=>window.ADTIS_BRIDGE_STATUS==='ready'&&Object.values(window.Analises.empresas).some(row=>row.realId===id),company.startupId);
  assert.equal((await page.getByTestId('analysis-published').innerText()).trim(),'1');
  assert.equal((await page.getByTestId('analysis-average').innerText()).trim(),'0','panorama must retain a legitimate published zero');
  const publishedRow=page.getByRole('row').filter({hasText:'Empresa Filho publicada'}).first();
  await publishedRow.waitFor();
  assert.equal(await publishedRow.getAttribute('data-etapa'),'8');
  assert.deepEqual(await publishedRow.locator('[data-acao]').evaluateAll(nodes=>nodes.map(n=>n.dataset.acao)),['devolutiva'],'apenas devolutiva após a publicação');
  for(const width of [390,768,1366,1920]){
   await page.setViewportSize({width,height:900});
   assert.ok(await publishedRow.isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'fila publicada deve caber em '+width);
   assert.equal((await page.getByTestId('analysis-average').innerText()).trim(),'0');
   await page.screenshot({path:artifactPath('child-published-'+width+'.png'),fullPage:true});
  }
 } finally {await browser.close();}
 results.push({id:'SIGNED_CHILD_TO_OFFICIAL_PUBLICATION_ZERO_SCORE',result:'PASS',startupId:company.startupId,evaluationId:evaluation.id});
 priorHttp.push(...ctx.evidence);runtimeClosed=true;await ctx.close();ctx=await testRuntime(process.argv[2]);runtimeClosed=false;
 const reopened=await ctx.session(manager.id,'ENTERPRISE',company.startupId);
 const persistent=(await ctx.request('/portal',{cookie:reopened.cookie,expected:200})).json;
 assert.equal(persistent.results[0].snapshot.evaluationId,evaluation.id);assert.equal(persistent.results[0].snapshot.score,0);
 results.push({id:'CHILD_PUBLICATION_RESTART',result:'PASS'});
 console.log('PASS CHILD_PUBLICATION_PROOF',JSON.stringify(results));
}finally{
 await writeFile(artifactPath('child-publication-proof.json'),JSON.stringify({proof:ctx.target.inspect(),results,http:[...priorHttp,...ctx.evidence]},null,2)+'\n');
 if(!runtimeClosed)await ctx.close();
}
