import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';

const source = await readFile(new URL('../frontend/src/integrations/live.js', import.meta.url), 'utf8');
const marker = /\nstart\(\);\s*\}\)\(\);\s*$/;
assert.match(source, marker, 'test harness must not execute the HTTP bootstrap');
const testSource = source.replace(marker, `
window.__adtisBridgeTest = { request, registrationDetails, peopleLiveAction, activateForMutationTest:(id='synthetic',actions=['account.read','superadmin.manage'])=>{live=true;session={actor:{id},activeContext:{type:'INTERNAL'},capabilities:actions.map(action=>({action,context:'INTERNAL'}))};}, companyFromHash: typeof companyFromHash === 'function' ? companyFromHash : null, optional, applyRanking, applyPortfolio, projectCompanyProfile, blockSyntheticWrites, verticalOf: typeof verticalOf === 'function' ? verticalOf : null, sourcesFor: typeof sourcesFor === 'function' ? sourcesFor : null, emptyReal, projectRegistrations: typeof projectRegistrations === 'function' ? projectRegistrations : null, identityPayload: typeof identityPayload === 'function' ? identityPayload : null, teamChange: typeof teamChange === 'function' ? teamChange : null, loadAccounts: typeof loadAccounts === 'function' ? loadAccounts : null, disecPayload: typeof disecPayload === 'function' ? disecPayload : null, analysisProjection: typeof analysisProjection === 'function' ? analysisProjection : null, stageOf: typeof stageOf === 'function' ? stageOf : null, panoramaEntries: typeof panoramaEntries === 'function' ? panoramaEntries : null, stageTiming: typeof stageTiming === 'function' ? stageTiming : null, analysisOperations: typeof analysisOperations === 'function' ? analysisOperations : null, projectWorkflow: typeof projectWorkflow === 'function' ? projectWorkflow : null, workflowChange: typeof workflowChange === 'function' ? workflowChange : null, projectPublishedHistory: typeof projectPublishedHistory === 'function' ? projectPublishedHistory : null, applyPeople, accountActionRequest, registrationDecision, invitationActionRequest, invitationOperations, searchCompanies, revisionOperations, analysisRecordActions, startupStage, disecHistorySummary, makeOverview, overviewRanking, workQueue, filterWorkQueue, institutionalAccess, institutionalRecords, filterInstitutionalRecords, diagnosticSubmissionRows, filterDiagnosticSubmissions, intelligenceAccess, intelligenceRows, intelligenceFilter, intelligenceSummary, intelligenceRecommendation, startupPayload, preparePeopleControls, intelligenceRelationships, analysisCan, captureTransitions, captureAdmissionActions, captureAdmissionRequest, captureSurveyFields, workTaskModel, workTaskCreate, internalNotesModel, internalNoteRequest, agendaCalendar, agendaCreate, agendaUpdate, documentCreate:typeof documentCreate==='function'?documentCreate:null, documentOperations:typeof documentOperations==='function'?documentOperations:null, documentDecision:typeof documentDecision==='function'?documentDecision:null, documentEvidenceHistory:typeof documentEvidenceHistory==='function'?documentEvidenceHistory:null, documentValidityDate:typeof documentValidityDate==='function'?documentValidityDate:null, canRenew:typeof canRenew==='function'?canRenew:null, documentRenew:typeof documentRenew==='function'?documentRenew:null };
})();`);

function bridge({ status = 200, pathname = '/', onEvent } = {}) {
  const children = new Map();
  let appendCount = 0;
  const dom = {
    createElement() {
      return {
        id: '',
        style: {},
        setAttribute() {},
        append() {},
        remove() { children.delete(this.id); }
      };
    },
    getElementById(id) { return children.get(id) || null; },
    body: { append(el) { appendCount++; if (el.id) children.set(el.id, el); } },
    addEventListener(event, cb, capture) { onEvent?.(event, cb, capture); }
  };
  const state = {
    location: { pathname },
    window: {},
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    USERS: [], REQUESTS: [], TEAMS: [], AUDIT: [],
    document: dom,
    fetch: async () => ({ ok: status < 400, status, json: async () => ({ error: 'HTTP ' + status }) }),
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
    console,
    TextEncoder,
    setTimeout,
    setInterval,
    clearInterval,
  };
  createContext(state);
  new Script(testSource, { filename: 'frontend/src/integrations/live.js' }).runInContext(state);
  return { api: state.window.__adtisBridgeTest, state, children, getAppendCount: () => appendCount };
}

test('cada dashboard consulta apenas as APIs de que necessita', () => {
  const {api}=bridge();
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('ranking'))), {metrics:false,ranking:true,people:false});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('people'))), {metrics:false,ranking:false,people:true});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('portfolio'))), {metrics:false,ranking:false,people:false});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('analyses'))), {metrics:false,ranking:false,people:false});
  assert.deepEqual(JSON.parse(JSON.stringify(api.sourcesFor('overview'))), {metrics:true,ranking:true,people:false});
});

test('respostas opcionais 403 e 404 mantêm visibilidade por perfil', async () => {
  for (const status of [403, 404]) {
    const { api } = bridge({ status });
    assert.equal(await api.optional('/api/identity/accounts'), null);
  }
});

test('erros 401 e 500 nunca viram dados vazios silenciosamente', async () => {
  for (const status of [401, 500]) {
    const { api } = bridge({ status });
    await assert.rejects(api.optional('/api/metrics'), error => error.status === status);
  }
});

test('ranking recupera uma vertical explícita, sem fixar V6 em toda empresa', () => {
  const { api, state } = bridge({ pathname: '/pages/ranking-geral.html' });
  state.demoCompanies = [];
  const company = { id: 'startup-1', name: 'Soluções ADTIS', vertical: 'V4', sector: 'Tecnologia', date: '2026-11-23' };
  const published = { startupId: 'startup-1', name: 'Soluções ADTIS', score: 70, resultStatus: 'PUBLISHED', pillars: { maturity: 70 }, route: 'Converter' };
  api.applyRanking([company], [published]);
  assert.equal(state.demoCompanies.length, 1);
  assert.equal(state.demoCompanies[0].vertical, 'V4');
  assert.equal(state.demoCompanies[0].realId, 'startup-1');
  assert.equal(state.demoCompanies[0].id, 'startup-1', 'avoid a fabricated EMP-0001 identifier');
});

test('setor não reconhecido não vira classificação vertical fictícia', () => {
  const { api, state } = bridge({ pathname: '/pages/ranking-geral.html' });
  state.demoCompanies = [];
  const company = { id: 'startup-2', name: 'Startup sem vertical', sector: 'Setor indefinido' };
  const row = { startupId: 'startup-2', score: null, resultStatus: 'NOT_EVALUATED' };
  api.applyRanking([company], [row]);
  assert.equal(state.demoCompanies[0].vertical, '');
  assert.equal(state.demoCompanies[0].score, null);
  assert.equal(state.demoCompanies[0].published, false);
  assert.equal(state.demoCompanies[0].pendingCount, 0, 'the view must count real pending records');
});

test('acompanhamento usa a mesma vertical real do registro empresarial', () => {
  const { api, state } = bridge({ pathname: '/pages/acompanhamento-360.html' });
  state.SEED = {};
  state.companies = [];
  state.normalizeRecords = rows => rows;
  api.applyPortfolio([{ id: 'startup-3', name: 'Inovação Social', vertical: 'V5', sector: 'Social' }]);
  assert.equal(state.companies.length, 1);
  assert.equal(state.companies[0].vertical, 'V5');
  api.applyPortfolio([{id:'startup-3',name:'Inovação Social',createdAt:'2026-01-03T12:00:00Z',date:'2026-11-23'}]);
  assert.equal(state.companies[0].joined,'2026-01-03');
});

test('empresa sem vertical possui estado a classificar suportado pelo Acompanhamento', () => {
  const { api, state } = bridge({ pathname: '/pages/acompanhamento-360.html' });
  state.SEED = {};
  state.companies = [];
  state.VERTICALS = { V1: ['IFA'] };
  state.normalizeRecords = rows => rows;
  api.applyPortfolio([{ id: 'startup-4', name: 'Empresa a classificar', sector: 'Sem classificação' }]);
  assert.equal(state.companies[0].vertical, 'V0');
  assert.equal(state.VERTICALS.V0[0], 'A classificar');
});

test('eventos de bloqueio são registrados somente uma vez por página', () => {
  const events = [];
  const { api } = bridge({ pathname: '/pages/gestao-pessoas.html', onEvent: e => events.push(e) });
  api.blockSyntheticWrites();
  api.blockSyntheticWrites();
  assert.equal(events.filter(e => e === 'click').length, 1);
});

test('o estado vazio não cria camadas sobrepostas', () => {
  const { api, children, getAppendCount } = bridge({ pathname: '/pages/ranking-geral.html' });
  api.emptyReal('Sem empresas');
  api.emptyReal('Sem empresas');
  assert.equal(children.size, 1);
  assert.equal(getAppendCount(), 1, 'avoid adding a second full-screen layer');
  assert.ok(children.has('adtis-real-empty'));
});


test('exportação no modo real usa CSV autorizado do servidor, não dados fictícios', async () => {
  const rankingSource = await readFile(new URL('../frontend/src/panels/ranking-geral/scripts/ranking.js', import.meta.url), 'utf8');
  const start = rankingSource.indexOf('function exportCSV(){');
  assert.ok(start > 0, 'exportCSV exists');
  const end = rankingSource.indexOf('\nfunction ', start + 1);
  const extracted = rankingSource.slice(start, end > start ? end : undefined);
  const requests = [], clicked = [];
  const sandbox = {
    window: { ADTIS_LIVE: true, adtisApiReal: { request: async (url, options) => {
      requests.push({ url, options });
      return { type: 'text/csv' };
    } } },
    state: { filters: { classification: '', city: '', sector: 'Saúde', analyst: '', evaluation: '' } },
    filtered() { throw Error('Modo real não pode exportar a coleção demonstrativa'); },
    URL: { createObjectURL: () => 'blob:ranking', revokeObjectURL() {} },
    URLSearchParams,
    document: {
      createElement: () => ({ style: {}, click() { clicked.push(true); }, remove() {} }),
      body: { appendChild() {} }
    },
    toast() {},
    setTimeout: callback => callback(),
    Blob
  };
  createContext(sandbox);
  const promise = new Script(extracted + '\nexportCSV();').runInContext(sandbox);
  await promise;
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.startsWith('/api/v2/ranking/export'));
  assert.equal(new URLSearchParams(requests[0].url.split('?')[1]).get('sector'), 'Saúde');
  assert.equal(requests[0].options.responseType, 'blob');
  assert.equal(clicked.length, 1);
});


test('botão Atualizar do ranking recarrega a API real, sem confirmar dados fictícios', async () => {
  const rankingSource = await readFile(new URL('../frontend/src/panels/ranking-geral/scripts/ranking.js', import.meta.url), 'utf8');
  const start = rankingSource.indexOf('async function refreshRanking(){');
  assert.ok(start > 0, 'função de refresh da integração deve existir');
  const end = rankingSource.indexOf('\nfunction ', start + 1);
  const extracted = rankingSource.slice(start, end > start ? end : undefined);
  const messages=[], button={disabled:false,innerHTML:''};
  let refreshCalls=0;
  const sandbox={
    window:{ADTIS_LIVE:true,adtisApiReal:{refresh:async()=>{refreshCalls++;}}},
    $:selector=>selector==='#refreshBtn'?button:null,
    icon:()=>'<icon>',
    toast:(a,b)=>messages.push(a+': '+b),
    setTimeout:cb=>cb()
  };
  createContext(sandbox);
  await new Script(extracted+'\nrefreshRanking();').runInContext(sandbox);
  assert.equal(refreshCalls,1);
  assert.equal(button.disabled,false);
  assert.ok(messages.every(m=>!m.includes('fictícios')));
});


test('Gestão de Pessoas não rotula registros reais como fictícios', async () => {
  const peopleSource=await readFile(new URL('../frontend/src/panels/gestao-pessoas/scripts/script-03.js',import.meta.url),'utf8');
  const methods=peopleSource.split('\n').filter(line=>/^function render(People|Requests)\(\)/.test(line));
  assert.equal(methods.length,2);
  const elements=Object.fromEntries(['peopleStats','peopleResults','peopleTable','peopleSearch','peopleFilter','requestStats','requestsList','reqCount'].map(id=>[id,{innerHTML:'',textContent:'',value:id==='peopleFilter'?'all':''}]));
  const context={
    window:{ADTIS_LIVE:true},
    USERS:[{id:'u1',name:'Usuário Real',email:'exemplo@dominio.test',role:'Analista Geral',team:'ADTIS',org:'ADTIS',status:'Ativo',expires:'Sem prazo'}],
    REQUESTS:[{id:'r1',person:'Usuário Real',team:'ADTIS',ask:'Cadastro',reason:'Teste',level:'Conta',status:'Pendente'}],
    reqShowResolved:false,
    $:id=>elements[id],
    safe: value=>String(value),
    stateBadge:value=>String(value)
  };
  createContext(context);
  new Script(methods.join('\n')+'\nrenderPeople();renderRequests();').runInContext(context);
  for(const id of ['peopleStats','requestStats']){
    assert.doesNotMatch(elements[id].innerHTML,/fict[ií]ci|demonstraç[ãa]o/i,id+' não deve indicar simulação');
  }
});


test('Gestão de Pessoas impede convite simulado no modo autenticado', () => {
  let handler;
  const {api,state}=bridge({pathname:'/pages/gestao-pessoas.html',onEvent:(type,fn)=>{if(type==='click')handler=fn;}});
  class MockElement {
    constructor(){this.id='makeInvite';this.dataset={};}
    closest(selector){return selector.includes('button')||selector.includes('#makeInvite')?this:null;}
  }
  state.Element=MockElement;
  state.window.alert=()=>{};
  api.blockSyntheticWrites();
  let prevented=0,stopped=0;
  handler({
    target:new MockElement(),
    preventDefault:()=>prevented++,
    stopImmediatePropagation:()=>stopped++
  });
  assert.equal(prevented,1,'convite local não deve substituir chamada autorizada à API');
  assert.equal(stopped,1,'handlers demonstrativos não devem executar após o bloqueio');
});

test('solicitações resolvidas permanecem no histórico sem voltar à fila pendente',()=>{
 const {api}=bridge();
 assert.equal(typeof api.projectRegistrations,'function');
 const rows=api.projectRegistrations([
  {id:'r1',login:'a@test.invalid',state:'PENDING_REVIEW',revision:2},
  {id:'r2',login:'b@test.invalid',state:'APPROVED',revision:3},
  {id:'r3',login:'c@test.invalid',state:'REJECTED',revision:4},
  {id:'r4',login:'d@test.invalid',state:'EMAIL_PENDING',revision:1}
 ]);
 assert.deepEqual(JSON.parse(JSON.stringify(rows.map(r=>[r.id,r.status,r.revision]))),[['r1','Pendente',2],['r2','Aprovada',3],['r3','Rejeitada',4],['r4','E-mail pendente',1]]);
});

test('listagem de contas segue nextCursor sem perder registros',async()=>{
 const {api,state}=bridge();
 assert.equal(typeof api.loadAccounts,'function');
 const calls=[];
 state.fetch=async path=>{
  calls.push(path);
  return {ok:true,json:async()=>calls.length===1?{items:[{id:'a'}],nextCursor:'a'}:{items:[{id:'b'}],nextCursor:null}};
 };
 const result=await api.loadAccounts();
 assert.deepEqual(JSON.parse(JSON.stringify(result.items.map(r=>r.id))),['a','b']);
 assert.equal(calls.length,2);
 assert.ok(calls[1].includes('after=a'));
});

const identityNow=Date.parse('2026-11-23T12:00:00Z');
const parent={id:'parent',role:'SUPERADMIN',context:'INTERNAL',startupId:null,expiresAt:'2027-11-23T12:00:00Z',actions:['startup.read','evaluation.read','enterprise.profile.read','superadmin.manage']};
const identityInput={fullName:'Pessoa Teste',login:'pessoa@example.invalid',role:'SUPERADMIN',startupId:'',expiresAt:'2027-01-01T12:00:00Z',invitationHours:24,teamId:'',reason:'Atendimento institucional'};
test('adicionar pessoa cria somente Superadmin, com as permissões de quem convida e aprovação administrativa',()=>{
 const {api}=bridge();
 assert.equal(typeof api.identityPayload,'function');
 const body=api.identityPayload(identityInput,{assignments:[parent]},identityNow,'invite');
 assert.equal(body.role,'SUPERADMIN');
 assert.equal(body.parentId,'parent');
 assert.equal(body.activationPolicy,'ADMIN_APPROVAL');
 assert.equal(body.context,'INTERNAL');
 assert.equal(body.startupId,null);
 assert.deepEqual(JSON.parse(JSON.stringify(body.actions)),parent.actions);
 assert.equal(body.invitationExpiresAt,'2026-11-24T12:00:00.000Z');
 assert.equal(body.login,'pessoa@example.invalid');
 assert.equal(body.supervisorGrantId,undefined);
});
test('os perfis antigos não podem mais ser concedidos nem convidados',()=>{
 const {api}=bridge();
 for(const role of ['ANALISTA','ADMIN_DELEGADO','GESTOR_STARTUP','COLABORADOR']){
  assert.throws(()=>api.identityPayload({...identityInput,role},{assignments:[parent]},identityNow,'invite'),/Superadmin/);
  assert.throws(()=>api.identityPayload({...identityInput,role,userId:'user-1'},{assignments:[parent]},identityNow,'grant'),/Superadmin/);
 }
 assert.throws(()=>api.identityPayload({...identityInput,expiresAt:'2028-01-01T00:00:00Z'},{assignments:[parent]},identityNow,'invite'));
 assert.throws(()=>api.identityPayload(identityInput,{assignments:[]},identityNow,'invite'));
 assert.throws(()=>api.identityPayload(identityInput,{assignments:[{...parent,role:'ADMIN_DELEGADO'}]},identityNow,'invite'));
});
test('conceder acesso a uma conta existente também é só Superadmin',()=>{
 const {api}=bridge();
 const body=api.identityPayload({...identityInput,userId:'user-1'},{assignments:[parent]},identityNow,'grant');
 assert.equal(body.userId,'user-1');
 assert.equal(body.role,'SUPERADMIN');
 assert.equal(body.context,'INTERNAL');
});
test('equipes utilizam operações de criação, atualização e vínculo sem exclusão física',()=>{
 const {api}=bridge();
 assert.equal(typeof api.teamChange,'function');
 const id='11111111-1111-4111-8111-111111111111';
 assert.deepEqual(JSON.parse(JSON.stringify(api.teamChange(null,{name:'Equipe Técnica'}))),{path:'/api/identity/teams',body:{name:'Equipe Técnica'}});
 assert.deepEqual(JSON.parse(JSON.stringify(api.teamChange(id,{active:false}))),{path:'/api/identity/teams/'+id+'/members',body:{active:false}});
 assert.deepEqual(JSON.parse(JSON.stringify(api.teamChange(id,{userId:'user-1',active:true}))),{path:'/api/identity/teams/'+id+'/members',body:{userId:'user-1',active:true}});
});

test('Central de Análises usa o identificador real da análise e o estado corrente, não o cadastro',()=>{
 const {api}=bridge();
 assert.equal(typeof api.analysisProjection,'function');
 const p=api.analysisProjection({id:'empresa-1',analysisId:'analise-1',name:'Empresa',sector:'Saúde',state:'ACTIVE',currentAnalysisState:'EM_AUDITORIA',assignedTo:'analista-1',responsible:'Analista',revision:4,date:'2026-11-23'},0);
 assert.equal(p.realId,'empresa-1');assert.equal(p.analysisId,'analise-1');assert.equal(p.analysisState,'EM_AUDITORIA');assert.equal(p.assignedTo,'analista-1');assert.equal(p.k,1);assert.equal(p.nota,null);
});
test('DISEC não converte nota pendente em zero e mantém o zero explicitamente informado',()=>{
 const {api}=bridge();
 assert.equal(typeof api.disecPayload,'function');
 const fields={get:k=>({'score:technology':'','score:team':'0','justification:team':'Ausência confirmada','evidence:team':'Entrevista documentada','primaryVertical':'V4','interviewDate':'2026-11-23','participants':'Analista e responsável','verticalReason':'Solução digital'})[k]??'',getAll:k=>k==='secondaryVerticals'?['V5']:[]};
 const method={criteria:[{id:'technology'},{id:'team'}],scale:[{value:0},{value:5}]};
 const p=api.disecPayload(method,fields);
 assert.equal(p.scores[0].value,null);assert.equal(p.scores[1].value,0);
 assert.equal(p.scores[1].evidence,'Entrevista documentada');
 assert.deepEqual(JSON.parse(JSON.stringify(p.secondaryVerticals)),['V5']);
});
test('DISEC rejeita notas que não existem na escala versionada',()=>{
 const {api}=bridge();
 assert.equal(typeof api.disecPayload,'function');
 assert.throws(()=>api.disecPayload({criteria:[{id:'technology'}],scale:[{value:0},{value:5}]},{get:k=>k==='score:technology'?'3':'',getAll:()=>[]}));
});
test('operações DISEC respeitam autoria, conclusão, aprovação e publicação',()=>{
 const {api}=bridge();
 assert.equal(typeof api.analysisOperations,'function');
 const company={analysisId:'a1',realId:'s1',analysisState:'EM_AUDITORIA',assignedTo:'u1',publicationStatus:'NOT_PUBLISHED'};
 const session={activeContext:{type:'INTERNAL'},actor:{id:'u1'},capabilities:['evaluation.read','evaluation.disec.edit','evaluation.approve','evaluation.publish'].map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL',id:null}}))};
 const row={id:'e1',analysis_id:'a1',evaluator:'u1',completed_at:null,approved_at:null,result:{complete:false}};
 let ops=api.analysisOperations(company,{items:[row],canCreate:true,methods:[{version:1}]},session);
 assert.ok(ops.includes('save'));assert.ok(ops.includes('complete'));assert.ok(!ops.includes('approve'));assert.ok(!ops.includes('publish'));
 ops=api.analysisOperations(company,{items:[{...row,completed_at:'2026-11-23',result:{complete:true}}]},session);
 assert.ok(!ops.includes('approve'),'o autor não pode aprovar a própria avaliação');assert.ok(!ops.includes('save'));assert.ok(!ops.includes('publish'));
 const reviewer={...session,actor:{id:'u2'}};
 const reviewed=api.analysisOperations(company,{items:[{...row,completed_at:'2026-11-23',result:{complete:true}}]},reviewer);
 assert.ok(reviewed.includes('approve'),'outro avaliador autorizado pode aprovar');
 ops=api.analysisOperations(company,{items:[{...row,completed_at:'2026-11-23',approved_at:'2026-11-23',result:{complete:true}}]},session);
 assert.ok(ops.includes('publish'));assert.ok(!ops.includes('approve'));
 assert.ok(!api.analysisOperations({...company,assignedTo:'u2'},{items:[row]},session).includes('save'));
});

test('Acompanhamento 360 projeta planos, tarefas, metas, documentos, reuniões e histórico do PostgreSQL',()=>{
 const {api}=bridge();
 assert.equal(typeof api.projectWorkflow,'function');
 const p={id:'p1',title:'Plano',route:'Converter',state:'ACTIVE',owner_id:'u1',revision:4,objectives:'Objetivo real',created_at:'2026-11-01',tasks:[{id:'t1',title:'Tarefa',assigned_to:'u1',state:'REVIEW',revision:2,due_at:'2026-11-30',description:'Evidência',requires_evidence:true,evidence:[{id:'f1',name:'a.pdf'}]}],goals:[{id:'g1',title:'Meta',indicator:'Acessos',unit:'unidades',baseline:'0',target:'5',current_value:'0',state:'ACTIVE',revision:2}],meetings:[{id:'m1',title:'Reunião',state:'SCHEDULED',kind:'MEETING',starts_at:'2026-11-25T14:00:00Z',participants:'Equipe',revision:1}],interactions:[{id:'i1',kind:'NOTE',body:'Nota registrada',actor_id:'u1',created_at:'2026-11-22'}]};
 const c=api.projectWorkflow({items:[p]},{items:[{id:'d1',title:'Documento',reason:'Motivo',state:'CORRECTION',revision:3,created_at:'2026-11-01',evidence:[{id:'f2',name:'b.pdf'}]}]},{items:[{id:7,kind:'task',target:'t1',previous_state:'DOING',next_state:'REVIEW',reason:'Enviado para revisão',actor_id:'u1',created_at:'2026-11-23'}]},[{id:'u1',name:'Responsável'}]);
 assert.equal(c.plans[0].id,'p1');assert.equal(c.plans[0].revision,4);assert.equal(c.tasks[0].status,'Em validação');assert.equal(c.tasks[0].owner,'Responsável');assert.equal(c.tasks[0].evidence[0].id,'f1');assert.equal(c.plans[0].milestones[0].id,'g1');assert.equal(c.plans[0].milestones[0].currentValue,0);assert.equal(c.docs[0].status,'Correção solicitada');assert.equal(c.meetings[0].id,'m1');assert.equal(c.notes[0].text,'Nota registrada');assert.ok(c.events.some(e=>e.detail==='Enviado para revisão'));
});
test('transições reais preservam revisões e não permitem editar tarefas concluídas ou aprovar documentos sem revisão',()=>{
 const {api}=bridge();
 assert.equal(typeof api.workflowChange,'function');
 const change=api.workflowChange('tasks',{id:'t1',serverState:'DOING',revision:3},'DONE','Tarefa executada e conferida');
 assert.equal(change.path,'/api/workflow/tasks/t1/transition');assert.equal(change.body.revision,3);assert.equal(change.body.state,'DONE');
 assert.throws(()=>api.workflowChange('tasks',{id:'t1',serverState:'DONE',revision:4},'OPEN','Reabrir tarefa finalizada'));
 assert.throws(()=>api.workflowChange('documents',{id:'d1',serverState:'REQUESTED',revision:1},'APPROVED','Aprovação indevida'));
 assert.throws(()=>api.workflowChange('plans',{id:'p1',serverState:'ACTIVE',revision:1},'COMPLETED','curto'));
});
test('comparador histórico inclui somente resultados oficialmente publicados',()=>{
 const {api}=bridge();
 assert.equal(typeof api.projectPublishedHistory,'function');
 const base={method_version:2,result:{complete:true,final:60,notes:{maturity:60,alignment:60,readiness:60},status:'Converter'},completed_at:'2026-11-01'};
 const history=api.projectPublishedHistory([{...base,id:'published',published_at:'2026-11-02'},{...base,id:'approved',approved_at:'2026-11-03'},{...base,id:'pending',published_at:'2026-11-04',result:{complete:false}}]);
 assert.equal(history.length,1);assert.equal(history[0].id,'published');assert.equal(history[0].publishedAt,'2026-11-02');assert.equal(history[0].score,60);assert.equal(history[0].route,'Converter');
});


// The old ZIP page persisted its entire in-memory directory on pagehide,
// including authenticated records. Exercise the original closure against
// synthetic records and a storage double, without executing unrelated DOM code.
const peopleLegacy = await readFile(new URL('../frontend/src/panels/gestao-pessoas/scripts/script-22.js', import.meta.url),'utf8');
function storageFixture({live=false,users=[],cached=null}={}){
 const key='adtis-2-superadmin-v13-demo-session', data=new Map(cached?[[key,JSON.stringify(cached)]]:[]);
 const context=createContext({window:{ADTIS_LIVE:live},key,USERS:users,REQUESTS:[],AUDIT:[],TEAMS:[],sessionStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
 const begin=peopleLegacy.indexOf(' const realRows=');
 const start=begin<0?peopleLegacy.indexOf(' function readSnapshot()'):begin;
 const end=peopleLegacy.indexOf(' const snapshot=readSnapshot()');
 assert.ok(start>=0&&end>start);
 const api=new Script(peopleLegacy.slice(start,end)+';({readSnapshot,persist})').runInContext(context);
 return {api,data,key};
}
test('real people records never persist on pagehide',()=>{
 const f=storageFixture({live:true,users:[{_real:true,name:'Synthetic person'}]});
 f.api.persist();assert.equal(f.data.size,0);
});
test('old cache containing real records is discarded before rendering',()=>{
 const f=storageFixture({cached:{version:13,users:[{_real:true,name:'Synthetic person'}],requests:[],audit:[],teams:[]}});
 assert.equal(f.api.readSnapshot(),null);assert.equal(f.data.size,0);
});
test('static preview still retains its own demo snapshot',()=>{
 const f=storageFixture({users:[{id:1,name:'Demo'}]});
 f.api.persist();assert.equal(JSON.parse(f.data.get(f.key)).users[0].name,'Demo');
});

test('identity state operations preserve server revision, reject pending accounts and protect original admin',()=>{
 const {api}=bridge();
 const p={id:'test-user',_real:true,status:'Ativo',revision:3,accountApproved:true};
 const suspend=api.accountActionRequest(p,'state',{reason:'Revisão de segurança'});
 assert.equal(suspend.path,'/api/identity/accounts/test-user/state');
 assert.equal(suspend.body.state,'SUSPENDED');assert.equal(suspend.body.revision,3);
 assert.throws(()=>api.accountActionRequest({...p,status:'Pendente'},'state',{reason:'Revisão de segurança'}));
 assert.throws(()=>api.accountActionRequest({...p,id:'lsnADMIN'},'edit',{name:'Outro'}));
});
test('validity change preserves team and never extends narrower grants',()=>{
 const {api}=bridge(),now=Date.parse('2026-11-23T00:00:00Z');
 const p={id:'test-user',_real:true,name:'Synthetic',startsAt:'2026-10-01T00:00:00Z',teamRecords:[{id:'team-id'}],assignments:[{expiresAt:'2026-12-30T00:00:00Z'}]};
 const request=api.accountActionRequest(p,'validity',{expiresAt:'2026-12-01T00:00:00Z',reason:'Revisão de validade'},now);
 assert.equal(request.body.teamId,'team-id');assert.equal(request.body.expiresAt,'2026-12-01T00:00:00.000Z');
 assert.throws(()=>api.accountActionRequest(p,'validity',{expiresAt:'2027-01-01T00:00:00Z',reason:'Revisão de validade'},now));
 assert.throws(()=>api.accountActionRequest({...p,teamRecords:[{id:'a'},{id:'b'}]},'validity',{expiresAt:'2026-12-01T00:00:00Z',reason:'Revisão de validade'},now));
});
test('registration review accepts explicit decisions only',()=>{
 const {api}=bridge();
 assert.equal(api.registrationDecision('Aprovada'),'APPROVED');assert.equal(api.registrationDecision('Rejeitada'),'REJECTED');
 assert.throws(()=>api.registrationDecision(''));
 assert.throws(()=>api.registrationDecision('unknown'));
});

test('invitation operations reject revoked, consumed and expired mutations other than reissue or revoke',()=>{
 const {api}=bridge(),now=Date.parse('2026-11-23T12:00:00Z');
 const invitation={id:'00000000-0000-4000-8000-000000000001',created_at:'2026-11-22T12:00:00Z',expires_at:'2026-11-24T12:00:00Z',template:{expiresAt:'2026-12-10T12:00:00Z'},phraseState:'ACTIVE'};
 assert.equal(api.invitationActionRequest(invitation,'revoke',{},now).path,'/api/identity/invitations/'+invitation.id+'/revoke');
 assert.equal(api.invitationActionRequest(invitation,'expiration',{expiresAt:'2026-11-24T11:00:00Z'},now).body.expiresAt,'2026-11-24T11:00:00.000Z');
 assert.throws(()=>api.invitationActionRequest(invitation,'expiration',{expiresAt:'2026-11-25T12:00:00Z'},now));
 assert.throws(()=>api.invitationActionRequest({...invitation,revoked_at:'2026-11-23T10:00:00Z'},'resend',{},now));
 assert.throws(()=>api.invitationActionRequest({...invitation,consumed_at:'2026-11-23T10:00:00Z'},'revoke',{},now));
 assert.throws(()=>api.invitationActionRequest({...invitation,expires_at:'2026-11-23T10:00:00Z'},'phrase',{},now));
 assert.equal(api.invitationActionRequest({...invitation,expires_at:'2026-11-23T10:00:00Z'},'resend',{},now).path.endsWith('/resend'),true);
});
test('phrase-protected invitations require a fresh matching phrase for reissue',()=>{
 const {api}=bridge(),now=Date.parse('2026-11-23T12:00:00Z');
 const invite={id:'00000000-0000-4000-8000-000000000001',created_at:'2026-11-22T12:00:00Z',expires_at:'2026-11-24T12:00:00Z',template:{requiresActivationPhrase:true,expiresAt:'2026-12-10T12:00:00Z'}};
 assert.throws(()=>api.invitationActionRequest(invite,'resend',{},now));
 assert.throws(()=>api.invitationActionRequest(invite,'resend',{phrase:'Synthetic phrase only',confirmation:'different',expiresAt:'2026-11-24T12:00:00Z'},now));
 const spec=api.invitationActionRequest(invite,'resend',{phrase:'Synthetic phrase only',confirmation:'Synthetic phrase only',expiresAt:'2026-11-24T12:00:00Z'},now);
 assert.equal(spec.body.phraseExpiresAt,'2026-11-24T12:00:00.000Z');assert.equal(spec.body.phrase,'Synthetic phrase only');
});

test('global search is accent-insensitive, multi-term and limited to authorized input',()=>{const {api}=bridge();const data=[{id:'a',name:'Saúde Digital',city:'Fortaleza'},{id:'b',name:'Saúde Social',city:'Sobral'}];assert.deepEqual(Array.from(api.searchCompanies(data,'saude fortaleza'),x=>x.id),['a']);assert.equal(api.searchCompanies(data,'').length,0);assert.equal(api.searchCompanies(data,'outro').length,0);});
test('responsible grouping is stable for two companies assigned to the same analyst',()=>{const {api}=bridge();assert.equal(api.analysisProjection({id:'a',assignedTo:'analyst'},0).o,api.analysisProjection({id:'b',assignedTo:'analyst'},1).o);});


test('reavaliação exige escopo, avaliação concluída e evita solicitação duplicada',()=>{
 const {api}=bridge();
 const company={realId:'s1',analysisId:'a1'},history={items:[{id:'e1',analysis_id:'a1',completed_at:'2026-11-23',result:{complete:true}}]};
 const session={activeContext:{type:'INTERNAL'},capabilities:['evaluation.read','evaluation.reopen'].map(action=>({action,context:'INTERNAL',scope:{type:'STARTUP',id:'s1'}}))};
 const keys=(revisions,snapshot=session)=>Array.from(api.revisionOperations(company,history,revisions,snapshot),x=>x.key);
 assert.deepEqual(keys([]),['revision:new']);
 assert.equal(api.revisionOperations(company,history,[],session)[0].label,'Solicitar devolução para correção');
 const published={items:[{...history.items[0],published_at:'2026-11-25'}]};
 assert.equal(api.revisionOperations(company,published,[],session)[0].label,'Solicitar reavaliação DISEC');
 assert.deepEqual(keys([{original_id:'e1',state:'REQUESTED'}]),[]);
 assert.deepEqual(keys(null),[]);
 assert.deepEqual(keys([], {...session,capabilities:session.capabilities.map(c=>({...c,scope:{type:'STARTUP',id:'s2'}}))}),[]);
});
test('somente aprovador decide solicitação e encerra substituição já aprovada',()=>{
 const {api}=bridge();const company={realId:'s1',analysisId:'a2'};
 const revisions=[{id:'r1',state:'REQUESTED',revision:1},{id:'r2',state:'AUTHORIZED',revision:2,replacement_id:'e2'}];
 const snapshot={activeContext:{type:'INTERNAL'},capabilities:['evaluation.read','evaluation.approve'].map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))};
 const keys=history=>Array.from(api.revisionOperations(company,history,revisions,snapshot),x=>x.key);
 assert.deepEqual(keys({items:[]}),['revision:r1:AUTHORIZED','revision:r1:REJECTED']);
 assert.deepEqual(keys({items:[{id:'e2',completed_at:'2026-11-23',approved_at:'2026-11-23'}]}),['revision:r1:AUTHORIZED','revision:r1:REJECTED','revision:r2:COMPLETED']);
});

test('analysis comments and flags are scoped, owner-gated and not available for replaced records',()=>{const {api}=bridge();const a={id:'a',startup_id:'s',state:'EM_AUDITORIA',assigned_to:'u',flags:[{resolved:false}]};const s={activeContext:{type:'INTERNAL'},actor:{id:'u'},capabilities:['evaluation.comment','evaluation.flag'].map(action=>({action,context:'INTERNAL',scope:{type:'STARTUP',id:'s'}}))};const run=(a,s)=>Array.from(api.analysisRecordActions(a,s));assert.deepEqual(run(a,s),['comment','flag','resolveFlag']);assert.deepEqual(run({...a,assigned_to:'other'},s),['comment']);assert.deepEqual(run({...a,state:'SUBSTITUIDA'},s),[]);assert.deepEqual(run({...a,startup_id:'other'},s),[]);});

test('wizard stage labels map to the canonical server catalog',()=>{const {api}=bridge();assert.equal(api.startupStage('Ideia / concepção'),'Ideação');assert.equal(api.startupStage('MVP'),'Validação');assert.equal(api.startupStage('Piloto'),'Validação');assert.equal(api.startupStage('Operação inicial'),'Operação');assert.equal(api.startupStage('Escala / tração'),'Tração');assert.equal(api.startupStage('Escala'),'Escala');assert.equal(api.startupStage('other'),null);});

 test('a apresentação de contas exige sinal explícito de acesso ativo e respeita aprovação pendente',()=>{
 const {api,state}=bridge();
 api.applyPeople({items:[{"id":"pending","state":"ACTIVE","active":true,"activationPending":true,"registrationState":"PENDING_REVIEW","assignments":[{}]},{"id":"inactive","state":"ACTIVE","active":false,"activationPending":false,"registrationState":"APPROVED","assignments":[{}]},{"id":"released","state":"ACTIVE","active":true,"activationPending":false,"registrationState":"APPROVED","assignments":[{}]},{"id":"suspended","state":"SUSPENDED","active":false,"activationPending":false,"registrationState":"APPROVED","assignments":[{}]},{"id":"disabled","state":"DISABLED","active":false,"activationPending":false,"assignments":[{}]},{"id":"unknown","state":"ACTIVE","assignments":[{}]}]},null,null,null);
 const actual=JSON.parse(JSON.stringify(state.USERS.map(p=>[p.id,p.status,p.accessReleased,p.rights])));
 assert.deepEqual(actual,[['pending','Pendente',false,0],['inactive','Pendente',false,0],['released','Ativo',true,1],['suspended','Suspenso',false,0],['disabled','Revogado',false,0],['unknown','Pendente',false,0]]);
});

test('DISEC só converte opções canônicas da escala e mantém espaços como pendência',()=>{
 const {api}=bridge(),m={criteria:[{id:'a'}],scale:[{value:0},{value:3},{value:5}]};
 const fields=v=>({get:k=>k==='score:a'?v:'',getAll:()=>[]});
 assert.equal(api.disecPayload(m,fields(' ')).scores[0].value,null);
 assert.equal(api.disecPayload(m,fields('0')).scores[0].value,0);
 assert.equal(api.disecPayload(m,fields('3')).scores[0].value,3);
 for(const invalid of ['0x0','0e0','3e0','0x3'])assert.throws(()=>api.disecPayload(m,fields(invalid)));
});
test('histórico DISEC mostra pendências, precisão versionada e publicação sem arredondar cortes',()=>{
 const {api}=bridge(),m={decimals:2},f=api.disecHistorySummary;
 assert.equal(f({result:{complete:false,final:0,requiredPending:['a'],missingContext:['Entrevista']}}).score,'Pendente');
 assert.equal(f({result:{complete:false,requiredPending:['a'],missingContext:['Entrevista']}}).pending,2);
 const row={result:{complete:true,final:59.999},method:m,completed_at:'2026-01-01'};
 assert.equal(f(row).score,'59,99');assert.equal(f(row).state,'Concluída');
 assert.equal(f({...row,approved_at:'2026-01-02'}).state,'Aprovada');
 assert.equal(f({...row,approved_at:'2026-01-02',published_at:'2026-01-03'}).state,'Publicada');
 assert.equal(f({...row,result:{complete:true,final:0.1+0.2}}).score,'0,30');
 assert.equal(f({...row,method:{decimals:0}}).score,'59');
});

test('visão geral consolida uma publicação real por empresa, separada das reavaliações e da versão histórica',()=>{
 const {api}=bridge();
 const companies=[{"id":"a","name":"Empresa A","state":"EM_AUDITORIA","currentAnalysisState":"EM_AUDITORIA","publicationStatus":"NOT_PUBLISHED","disecPublished":{"evaluationId":"a1","methodVersion":1,"publishedAt":"2026-10-12","currentAnalysis":false,"result":{"complete":true,"final":60,"notes":{"maturity":60,"alignment":60,"readiness":60},"status":"Converter"}}},{"id":"b","name":"Empresa B","state":"PUBLICADA","currentAnalysisState":"PUBLICADA","publicationStatus":"PUBLISHED","disecPublished":{"evaluationId":"b1","methodVersion":2,"publishedAt":"2026-11-12","currentAnalysis":false,"result":{"complete":true,"final":80,"notes":{"maturity":80,"alignment":80,"readiness":80},"status":"Converter"}}},{"id":"c","name":"Empresa C","state":"EM_TRIAGEM","currentAnalysisState":"EM_TRIAGEM","publicationStatus":"NOT_PUBLISHED","disecPublished":null}];
 const ranking=[{"startupId":"a","name":"Empresa A","evaluationId":"a1","resultStatus":"PUBLISHED","score":60,"route":"Converter","publicationAt":"2026-10-12","methodVersion":1,"position":1},{"startupId":"a","evaluationId":"a-old","resultStatus":"PUBLISHED","score":99,"route":"Converter","publicationAt":"2026-09-10","methodVersion":0,"position":1},{"startupId":"b","name":"Empresa B","evaluationId":"b1","resultStatus":"PUBLISHED","score":80,"route":"Converter","methodVersion":2,"position":1},{"startupId":"c","resultStatus":"INCOMPLETE","score":null}];
 const metrics={"published":2,"inProgress":2,"evaluation":{"average":99,"points":[{"index":99,"approvedAt":"2026-11-11"}],"dimensions":[{"name":"Maturidade","index":99}]}};
 const data=api.makeOverview(companies,metrics,ranking);
 assert.deepEqual(Array.from(data.ranking,r=>r.startupId),['a','b']);
 assert.deepEqual(Array.from(data.ranking,r=>r.position),[1,1]);
 assert.deepEqual(Array.from(data.ranking,r=>r.indice),[60,80]);
 assert.equal(api.overviewRanking(companies,[{...ranking[2],resultStatus:'IN_REVIEW'}]).length,0);
 assert.equal(data.indicadores.publicadas,2);assert.equal(data.indicadores.indiceMedio.valor,70);
 assert.deepEqual(Array.from(data.serie,r=>r.media),[60,80]);
 assert.deepEqual(Array.from(data.dimensoes,r=>r.valor),[70,70,70]);
 assert.equal(data.trilhaSerie.reduce((sum,row)=>sum+row.valores.converter,0),2);
 assert.equal(api.analysisProjection(companies[0],0).nota,60,'a publicação anterior permanece visível durante a reavaliação');
 assert.equal(api.analysisProjection(companies[1],1).nota,80);
 assert.equal(api.makeOverview([],null,[]).indicadores.indiceMedio.valor,null);
 const distinct=structuredClone(companies);distinct[0].disecPublished.result.notes.maturity=40;
 const corrected=api.makeOverview(distinct,metrics,ranking);
 assert.equal(corrected.indicadores.indiceMedio.valor,60);
 assert.equal(corrected.serie[0].media,40);
 assert.ok(corrected.serie.every(row=>row.anterior===null));
 assert.equal(api.makeOverview(companies,metrics,[ranking[0]]).ranking.length,1);
});

test('central de trabalho deriva pendências autorizadas, prioriza prazo e preserva escopo de navegação',()=>{
 const {api}=bridge();const companies=[{"id":"a","name":"Saúde A","pendingItems":[{"id":"1","type":"TASK","label":"2 tarefas em aberto","responsibleId":"u","dueAt":"2026-11-22T12:00:00Z","severity":"HIGH"},{"id":"2","type":"DOCUMENT","label":"Documento pendente","responsibleId":"v","dueAt":"2026-11-24T12:00:00Z","severity":"ATTENTION"},{"id":"3","type":"APPROVAL","label":"Aprovação pendente","responsibleId":null,"blocking":true}]},{"id":"b","name":"Outra empresa","pendingItems":[{"id":"4","type":"TASK","label":"Tarefa","responsibleId":"u","dueAt":"2026-11-30T12:00:00Z","severity":"NORMAL"}]}],session={"activeContext":{"type":"INTERNAL"},"actor":{"id":"u"},"capabilities":[{"action":"workflow.read","context":"INTERNAL","scope":{"type":"STARTUP","id":"a"}},{"action":"evaluation.read","context":"INTERNAL","scope":{"type":"STARTUP","id":"a"}}]};
 const q=api.workQueue(companies,session,Date.parse('2026-11-23T12:00:00Z'));
 assert.equal(q.length,4);assert.equal(q[0].id,'1');assert.equal(q[0].deadline,'OVERDUE');
 assert.equal(q.find(r=>r.id==='2').deadline,'UPCOMING');assert.equal(q.find(r=>r.id==='3').deadline,'NONE');
 assert.equal(q.find(r=>r.id==='4').href,null);assert.equal(q.find(r=>r.id==='1').href,'/pages/acompanhamento-360.html#empresa/CAD-a');
 assert.equal(q.find(r=>r.id==='3').href,'/pages/analises.html#empresa/a');
 assert.deepEqual(Array.from(api.filterWorkQueue(q,'mine','all','','u'),r=>r.id),['1','4']);
 assert.equal(api.filterWorkQueue(q,'unassigned','all','','u')[0].id,'3');
 assert.equal(api.filterWorkQueue(q,'all','UPCOMING','saude','u')[0].id,'2');assert.equal(api.workQueue([],session).length,0);
});

test('agenda e documentos mantêm escopo, datas, estados e revisões reais',()=>{
 const {api}=bridge();const snap={"activeContext":{"type":"INTERNAL"},"capabilities":[{"action":"workflow.read","context":"INTERNAL","scope":{"type":"STARTUP","id":"A"}},{"action":"document.read","context":"INTERNAL","scope":{"type":"STARTUP","id":"B"}}]},plans={"items":[{"id":"p","state":"ACTIVE","title":"Plano A","next_evaluation_at":"2026-11-24T13:00:00Z","meetings":[{"id":"m","kind":"MENTORING","title":"Mentoria","state":"SCHEDULED","starts_at":"2026-11-23T13:00:00Z","ends_at":"2026-11-23T14:00:00Z"},{"id":"c","kind":"MEETING","title":"Cancelada","state":"CANCELLED","starts_at":"2026-11-22T13:00:00Z"},{"id":"bad","starts_at":"invalid"}]},{"id":"old","state":"COMPLETED","next_evaluation_at":"2026-11-28T10:00:00Z","meetings":[]}]},docs={"items":[{"id":"d","title":"Contrato","state":"CORRECTION","due_at":"2026-11-22T13:00:00Z","revision":3,"evidence":[{"id":"11111111-1111-4111-8111-111111111111","name":"Contrato.pdf"}]},{"id":"ok","title":"Certificado","state":"APPROVED","due_at":"2026-11-22T13:00:00Z","revision":2},{"id":"none","title":"Termo","state":"REQUESTED","due_at":null,"revision":1}]},now=1795435200000;
 assert.equal(api.institutionalAccess(snap,'agenda','A'),true);assert.equal(api.institutionalAccess(snap,'documents','A'),false);assert.equal(api.institutionalAccess(snap,'documents','B'),true);assert.equal(api.institutionalAccess({...snap,activeContext:{type:'ENTERPRISE'}},'agenda','A'),false);
 const a=api.institutionalRecords('agenda',plans,now);assert.deepEqual(Array.from(a,r=>r.id),['meeting:c','meeting:m','plan:p']);assert.equal(a[0].overdue,false);assert.equal(a[1].kind,'Mentoria');assert.equal(a[2].kind,'Reavaliação');assert.equal(api.filterInstitutionalRecords(a,'2026-11','SCHEDULED','mentoria').length,1);assert.equal(api.filterInstitutionalRecords(a,'2026-12','all','').length,0);
 const d=api.institutionalRecords('documents',docs,now);assert.equal(d.find(x=>x.id==='d').overdue,true);assert.equal(d.find(x=>x.id==='d').revision,3);assert.equal(d.find(x=>x.id==='ok').overdue,false);assert.equal(d.find(x=>x.id==='none').overdue,false);assert.equal(d.find(x=>x.id==='d').files[0],'Contrato.pdf');assert.equal(api.filterInstitutionalRecords(d,'','CORRECTION','contrato').length,1);assert.equal(api.institutionalRecords('agenda',{items:[]},now).length,0);
});

test('diagnósticos vinculados exibem apenas respostas enviadas com filtros e evidências compartilhadas',()=>{
 const {api}=bridge();
 const submissions=[{id:'s',publication_id:'p',startup_id:'A',state:'SUBMITTED',triage_state:'RECEIVED',author_id:'u',revision:2,definition:{title:'Diagnóstico',sections:[{questions:[{id:'a',label:'Possui protótipo?'},{id:'b',label:'Nota'},{id:'file',label:'Anexo',type:'upload'}]}]},answers:{a:'Não',b:0,file:'opaque',unknown:'not shown'}},{id:'t',state:'DRAFT',definition:{sections:[{questions:[{id:'a',label:'Questão'}]}]},answers:{a:'rascunho'}}];
 const rows=api.diagnosticSubmissionRows(submissions);
 assert.equal(rows[0].answers.length,3);assert.equal(rows[0].answers[1].value,'0');
 assert.match(rows[0].answers[2].value,/gestão documental/);assert.equal(rows[1].answers.length,0);
 assert.equal(rows[0].status,'RECEIVED');assert.equal(rows[1].status,'DRAFT');
 assert.equal(api.filterDiagnosticSubmissions(rows,'RECEIVED','diagnostico').length,1);
 assert.equal(api.diagnosticSubmissionRows([]).length,0);
});

test('inteligência empresarial respeita publicações, escopo, pendências e dados ausentes',()=>{
 const {api}=bridge();const items=[{"id":"a","name":"Saúde A","city":"Fortaleza","sector":"Digital","disecPublished":{"evaluationId":"synthetic","publishedAt":"2026-10-12T12:00:00Z","methodVersion":2,"currentAnalysis":true,"result":{"complete":true,"final":65,"status":"Converter","notes":{"maturity":70,"alignment":70,"readiness":50}}},"pendingItems":[{"id":"p","label":"Documento pendente","blocking":true,"dueAt":"2026-11-20T12:00:00Z"},{"id":"p","label":"Duplicado","blocking":true}]},{"id":"b","name":"Empresa B","city":" fortaleza ","sector":"Digital","disecPublished":{"evaluationId":"synthetic","publishedAt":"2026-10-12T12:00:00Z","methodVersion":1,"currentAnalysis":true,"result":{"complete":true,"final":0,"status":"Nutrir","notes":{"maturity":70,"alignment":70,"readiness":50}}},"pendingItems":[]},{"id":"c","name":"Empresa C","city":"Sobral","sector":"Insumos","disecPublished":{"evaluationId":"synthetic","publishedAt":"2026-10-12T12:00:00Z","methodVersion":2,"currentAnalysis":true,"result":{"complete":true,"final":99,"status":"Converter","notes":{"maturity":70,"alignment":70,"readiness":50}}}},{"id":"d","name":"Empresa D","city":"","sector":"","disecPublished":null,"pendingItems":[]},{"id":"a","name":"Saúde A","city":"Fortaleza","sector":"Digital"}],snapshot={"activeContext":{"type":"INTERNAL"},"capabilities":[{"context":"INTERNAL","action":"startup.read","scope":{"type":"GLOBAL"}},{"context":"INTERNAL","action":"evaluation.read","scope":{"type":"STARTUP","id":"a"}},{"context":"INTERNAL","action":"ranking.read","scope":{"type":"STARTUP","id":"b"}}]},now=1795435200000;
 const rows=api.intelligenceRows(items,snapshot,now);assert.equal(rows.length,4);const a=rows.find(r=>r.id==='a'),b=rows.find(r=>r.id==='b'),c=rows.find(r=>r.id==='c'),d=rows.find(r=>r.id==='d');
 assert.equal(a.score,65);assert.equal(a.version,2);assert.equal(a.route,'Converter');assert.equal(a.overdue,1);assert.equal(a.blocking,1);assert.equal(a.alerts.length,1);assert.equal(a.candidate,false);
 assert.equal(b.score,0);assert.equal(b.alertState,'CLEAR');assert.equal(c.score,null);assert.equal(c.alertState,'UNKNOWN');assert.equal(c.candidate,false);assert.equal(d.city,'Não informado');
 assert.equal(api.intelligenceRows(items,{...snapshot,activeContext:{type:'ENTERPRISE'}},now).length,0);assert.equal(api.intelligenceRows(items,{...snapshot,capabilities:[{context:'INTERNAL',action:'startup.read',scope:{type:'STARTUP',id:'a'}}]},now).length,1);
 assert.equal(api.intelligenceFilter(rows,'attention','','','saude').length,1);const stats=api.intelligenceSummary(rows);assert.equal(stats.total,4);assert.equal(stats.published,2);assert.equal(stats.attention,1);assert.equal(stats.unknown,1);assert.equal(stats.cities.find(x=>x.label.toLowerCase()==='fortaleza').count,2);
 assert.equal(api.intelligenceRows([{...items[0],pendingItems:[]}],snapshot,now)[0].candidate,true);assert.equal(api.intelligenceRows([{...items[0],pendingItems:[],disecPublished:{...items[0].disecPublished,currentAnalysis:false}}],snapshot,now)[0].candidate,false);assert.equal(api.intelligenceSummary([]).total,0);
});

test('cadastro real encaminha declarações e bloqueia opções que não persistem',()=>{
 const {api}=bridge(),v={"nome":"Empresa sintética análise operacional","setor":"Teste","cidade":"Fortaleza","cnpj":"11222333000181","contato":"Responsável sintético","email":"fixture@example.invalid","estagio":"MVP","resumo":"","fundacao":"2022","modelo":"B2B — vende para empresas","publico":"Hospitais e serviços de saúde","problema":"Demora na triagem","cargo":"Diretora","canal":"E-mail","decisor":"Decisão compartilhada","periodoContato":"Manhã","piloto":"Sim, em andamento","prazo":"Em até 30 dias","necessidade":"Validação tecnológica","prioridade":"Alta","origem":"Indicação","objetivo":"Avaliação DISEC","observacoes":"Contexto sintético de triagem","postalCode":"60000-000","state":"CE","address":"Endereço sintético","analista":"","logoEscolha":"later"},expected={"foundationYear":"2022","businessModel":"B2B — vende para empresas","market":"Hospitais e serviços de saúde","problemStatement":"Demora na triagem","contactRole":"Diretora","preferredChannel":"E-mail","contactDecisionAuthority":"Decisão compartilhada","contactWindow":"Manhã","pilotStatus":"Sim, em andamento","followupTiming":"Em até 30 dias","primaryNeed":"Validação tecnológica","intakePriority":"Alta","intakeOrigin":"Indicação","intakeGoal":"Avaliação DISEC","intakeNotes":"Contexto sintético de triagem"};const payload=api.startupPayload(v);
 for(const [k,value] of Object.entries(expected))assert.equal(payload.profile[k],value);
 assert.equal(payload.profile.foundationDate,undefined);assert.equal(payload.profile.stage,'Validação');assert.equal(payload.profile.summaryMode,'OMITTED');
 for(const extra of [{analista:'AL'},{logo:'data:invalid'},{logoEscolha:'now'}])assert.throws(()=>api.startupPayload({...v,...extra}));
});

test('modo real sinaliza ações demonstrativas indisponíveis e distingue histórico indisponível',()=>{
 const {api}=bridge();((prepare,assert)=>{
 const ids=['downloadPeople','downloadAudit','requestNew','pgSave','makeInvite','teamNew'],els=Object.fromEntries(ids.map(id=>[id,{id,disabled:false,textContent:'original',attrs:{},setAttribute(k,v){this.attrs[k]=v}}]));
 const selectors=['#pageAudit .n-hero-panel p','#pageAudit .n-directory-heading .n-sub','.footer span:first-child','.footer span:last-child','#pageGrants .pg-savebox .pg-note','#pageGrants .pg-caption'];
 const text=Object.fromEntries(selectors.map(k=>[k,{textContent:'demonstração'}]));
 prepare({getElementById:id=>els[id]||null,querySelector:s=>text[s]||null},true);
 for(const id of ids.slice(0,4)){assert(els[id].disabled===true&&els[id].attrs['aria-disabled']==='true','unavailable control '+id);assert(els[id].textContent.includes('indisponível'),'visible reason '+id);}
 assert(!els.makeInvite.disabled&&!els.teamNew.disabled,'real actions preserved');
 assert(text['.footer span:last-child'].textContent.includes('servidor'),'real mode footer');
 assert(text['#pageAudit .n-directory-heading .n-sub'].textContent.includes('servidor'),'real audit source');
 prepare({getElementById:id=>els[id]||null,querySelector:s=>text[s]||null},false);
 assert(text['#pageAudit .n-directory-heading .n-sub'].textContent.includes('indisponível'),'audit denial not empty history');
})(api.preparePeopleControls,(ok,message)=>assert.ok(ok,message));
});

test('radar reutiliza métricas reais e diferencia dados indisponíveis de zero',()=>{
 const {api}=bridge();const fixture={"openTasks":1,"completedTasks":0,"overdueTasks":0,"messages30":4,"interactions30":2,"meetings30":0,"activeOpportunities":1},opps={"items":[{"id":"a","title":"Piloto sintético","stage":"NEGOTIATION","partner":"Parceiro sintético","due_on":"2026-12-01","revision":2},{"id":"b","title":"Encerrada","stage":"WON","revision":1},{"id":"a","title":"Duplicada","stage":"IDENTIFIED"}]};
 const ck=(ok,m)=>assert.ok(ok,m);
 (function verify(fn){ck(typeof fn==="function","missing relationship projection");const p=fn(fixture,opps);ck(p.metrics.completedTasks===0,"zero must remain zero");ck(p.metrics.messages30===4,"messages");ck(p.opportunities.length===2&&p.opportunities[0].title==="Piloto sintético","dedup");ck(p.opportunities[0].stage==="NEGOTIATION"&&p.opportunities[0].dueOn==="2026-12-01","stage date");ck(p.metrics.activeOpportunities===1,"aggregate not inferred from list");ck(fn(null,null).metrics===null&&fn(null,null).opportunities===null,"missing not empty");ck(fn({}, {items:[]}).metrics.openTasks===null&&fn({}, {items:[]}).opportunities.length===0,"partial data");ck(fn({openTasks:-1,messages30:"4"},{}).metrics.openTasks===null&&fn({messages30:"4"},{}).metrics.messages30===null,"invalid count");ck(fn(fixture,{items:[{id:"x",title:"A",stage:"FAKE",due_on:"2026-02-30"}]}).opportunities[0].stage===null,"unknown stage");ck(fn(fixture,{items:[{id:"x",title:"A",due_on:"2026-02-30"}]}).opportunities[0].dueOn===null,"invalid date");})(api.intelligenceRelationships);
});

test('operações de análise exigem contexto interno ativo e escopo válido',()=>{const {api}=bridge();const ck=(ok,msg)=>assert.ok(ok,msg);(can=>{
 const a={activeContext:{type:'INTERNAL'},capabilities:[{action:'evaluation.read',context:'INTERNAL',scope:{type:'STARTUP',id:'a'}}]};
 ck(can(a,'evaluation.read','a'),'analyst scope');
 ck(!can(a,'evaluation.read','b'),'other company');
 ck(!can({...a,activeContext:{type:'ENTERPRISE'}},'evaluation.read','a'),'enterprise context must not allow internal operations');
 ck(!can({...a,activeContext:null},'evaluation.read','a'),'no active context');
 ck(!can({...a,capabilities:[{...a.capabilities[0],context:'ENTERPRISE'}]},'evaluation.read','a'),'wrong capability context');
 ck(!can({...a,capabilities:[{...a.capabilities[0],scope:{type:'UNKNOWN',id:'a'}}]},'evaluation.read','a'),'unknown scope');
 ck(!can({...a,capabilities:[{...a.capabilities[0],scope:{type:'STARTUP'}}]},'evaluation.read',undefined),'missing company');
 ck(can({...a,capabilities:[{...a.capabilities[0],scope:{type:'GLOBAL'}}]},'evaluation.read','b'),'global capability');
 ck(!can(a,'evaluation.approve','a'),'no inferred approval');
})(api.analysisCan);});

test('captação oferece somente transições simples autorizadas da jornada real',()=>{const {api}=bridge();const ck=(ok,msg)=>assert.ok(ok,msg);(fn=>{ck(typeof fn==='function','missing capture transitions');const s={activeContext:{type:'INTERNAL'},capabilities:[{context:'INTERNAL',action:'captacao.triage',scope:{type:'GLOBAL'}}]},row={id:'a',linked:null,submitted:true};const p={process:{submission_id:'a',stage:'RECEIVED',revision:2},supplements:[]};const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);ck(same(fn(row,p,s),['IN_TRIAGE']),'received');ck(same(fn(row,{...p,process:{...p.process,stage:'IN_TRIAGE'}},s),['COMPLEMENT_REQUIRED','READY_FOR_INTERVIEW']),'triage');ck(same(fn(row,{...p,process:{...p.process,stage:'COMPLEMENT_REQUIRED'}},s),[]),'no supplement');ck(same(fn(row,{...p,process:{...p.process,stage:'COMPLEMENT_REQUIRED'},supplements:[{id:'s'}]},s),['IN_TRIAGE']),'supplement');ck(same(fn(row,{...p,process:{...p.process,stage:'INTERVIEW_DONE'}},s),['AWAITING_DECISION']),'interview');ck(!fn({...row,submitted:false},p,s).length,'draft');ck(!fn(row,p,{...s,activeContext:{type:'ENTERPRISE'}}).length,'context');ck(!fn(row,p,{...s,capabilities:[{...s.capabilities[0],scope:{type:'STARTUP',id:'b'}}]}).length,'unlinked scoped');ck(!fn(row,{...p,process:{...p.process,revision:0}},s).length,'invalid revision');ck(!fn(row,{...p,process:{...p.process,stage:'ADMITTED'}},s).length,'terminal');})(api.captureTransitions);});

test('entrevistas e admissão respeitam etapa, escopo, revisão e levantamento obrigatório',()=>{const {api}=bridge();const ck=(ok,msg)=>assert.ok(ok,msg);((ops,build,fields)=>{
 const row={id:'a',submitted:true,linked:null,revision:2}, s={activeContext:{type:'INTERNAL'},capabilities:['captacao.triage','captacao.decide','startup.analysis.create','startup.read'].map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))};
 const data=stage=>({process:{submission_id:'a',stage,revision:6},interviews:[{id:'i',submission_id:'a',completed_at:null}]});
 ck(typeof ops==='function'&&typeof build==='function','missing admission actions');
 ck(ops(row,data('READY_FOR_INTERVIEW'),s).includes('schedule'),'schedule');
 ck(ops(row,data('INTERVIEW_SCHEDULED'),s).includes('complete'),'complete');
 ck(ops(row,data('INTERVIEW_SCHEDULED'),s).includes('confirm'),'confirm');
 ck(ops(row,data('INTERVIEW_SCHEDULED'),s).includes('reschedule'),'reschedule');
 ck(ops(row,data('INTERVIEW_SCHEDULED'),s).includes('cancel'),'cancel');
 ck(!ops(row,{...data('INTERVIEW_SCHEDULED'),interviews:[{id:'i',submission_id:'a',booking_state:'CANCELLED'}]},s).length,'cancelled interview cannot be completed');
 ck(!ops(row,{...data('INTERVIEW_SCHEDULED'),interviews:[{id:'i',submission_id:'a',completed_at:'2026-01-01'}]},s).includes('complete'),'completed');
 ck(ops(row,data('AWAITING_DECISION'),s).includes('decision'),'decision');
 ck(!ops(row,data('AWAITING_DECISION'),{...s,capabilities:s.capabilities.filter(c=>c.action!=='captacao.decide')}).length,'no inferred decision');
 ck(ops(row,data('ADMITTED'),s).includes('convertNew')&&ops(row,data('ADMITTED'),s).includes('convertExisting'),'conversion');
 ck(!ops({...row,linked:'b'},data('ADMITTED'),s).length,'already linked');
 ck(!ops({...row,submitted:false},data('READY_FOR_INTERVIEW'),s).length,'draft');
 ck(!ops(row,data('READY_FOR_INTERVIEW'),{...s,activeContext:{type:'ENTERPRISE'}}).length,'context');
 const schedule=build('schedule',row,data('READY_FOR_INTERVIEW'),s,{startsAt:'2026-12-02T14:30',participants:'Analista e gestor',agenda:'Levantamento técnico'});
 ck(schedule.body.startsAt==='2026-12-02T17:30:00.000Z'&&schedule.body.revision===6,'Fortaleza timezone');
 const survey=Object.fromEntries(fields.map(([k])=>[k,'Evidência declarada']));
 const done=build('complete',row,data('INTERVIEW_SCHEDULED'),s,{minutes:'Ata de entrevista',opinion:'Parecer técnico',survey});
 ck(Object.keys(done.body.survey).length===14&&done.path==='/api/journey/interviews/i/complete','complete fields');
 let rejected=false;try{build('complete',row,data('INTERVIEW_SCHEDULED'),s,{minutes:'Ata de entrevista',opinion:'Parecer técnico',survey:{}})}catch{rejected=true}ck(rejected,'missing survey');
 const conv=build('convertNew',row,data('ADMITTED'),s,{name:'Empresa sintética',sector:'Saúde',city:'Fortaleza',documentType:'CNPJ',document:'11222333000181',reason:'Admissão registrada'});
 ck(conv.body.revision===2&&conv.body.grantManager===false&&conv.body.startup.documentType==='CNPJ','submission revision and no auto access');
 ck(build('decision',row,data('AWAITING_DECISION'),s,{outcome:'ADMIT',reason:'Decisão fundamentada'}).body.revision===6,'process revision');
})(api.captureAdmissionActions,api.captureAdmissionRequest,api.captureSurveyFields);});

test('central de trabalho projeta tarefas individuais e valida atribuição inicial',()=>{const {api}=bridge();const ck=(ok,msg)=>assert.ok(ok,msg);((project,create)=>{
 const data={items:[{id:'p',title:'Plano',state:'ACTIVE',tasks:[{id:'a',title:'A',state:'OPEN',assigned_to:'u',revision:1,due_at:'2026-11-20T12:00:00Z'},{id:'b',title:'B',state:'DONE',assigned_to:'u',revision:2,due_at:'2026-11-20T12:00:00Z'},{id:'a',title:'Duplicada',state:'OPEN'}]},{id:'q',title:'Finalizado',state:'COMPLETED',tasks:[]}]};
 const people={items:[{id:'u',name:'Pessoa autorizada'}]},s={activeContext:{type:'INTERNAL'},capabilities:[{action:'workflow.read',context:'INTERNAL',scope:{type:'STARTUP',id:'c'}},{action:'workflow.manage',context:'INTERNAL',scope:{type:'STARTUP',id:'c'}}]};
 ck(typeof project==='function'&&typeof create==='function','missing individual tasks');const p=project(data,people,Date.parse('2026-11-24T00:00:00Z'));
 ck(p.tasks.length===2,'dedup');ck(p.tasks[0].overdue&&!p.tasks[1].overdue,'terminal not overdue');ck(p.tasks[0].owner==='Pessoa autorizada','owner');ck(p.plans.length===1,'active plan');ck(project(null,people).tasks===null,'unknown not empty');ck(project({items:[]},null).people===null,'unknown people');
 const input={planId:'p',assignedTo:'u',title:'  Atividade  ',description:'Descrição',due:'2026-12-02',visibility:'INTERNAL',requiresEvidence:true};
 const req=create('c',p,s,input);ck(req.path==='/api/workflow/plans/p/tasks'&&req.body.assignedTo==='u'&&req.body.title==='Atividade','creation contract');ck(req.body.dueAt==='2026-12-03T02:59:59.000Z','Fortaleza deadline');ck(req.body.requiresEvidence===true,'evidence flag');
 for(const [id,model,session,change] of [['other',p,s,{}],['c',p,{...s,activeContext:{type:'ENTERPRISE'}},{}],['c',p,s,{planId:'q'}],['c',p,s,{assignedTo:'other'}],['c',p,s,{due:'2026-02-30'}],['c',p,s,{visibility:'PUBLIC'}]]){let fail=false;try{create(id,model,session,{...input,...change})}catch{fail=true}ck(fail,'invalid creation must fail');}
})(api.workTaskModel,api.workTaskCreate);});

test('registros internos exigem visibilidade explícita e plano autorizado',()=>{const {api}=bridge();const ck=(ok,msg)=>assert.ok(ok,msg);((project,build)=>{
 const s={activeContext:{type:'INTERNAL'},capabilities:[{context:'INTERNAL',action:'workflow.read',scope:{type:'STARTUP',id:'c'}},{context:'INTERNAL',action:'workflow.manage',scope:{type:'STARTUP',id:'c'}}]};
 const data={items:[{id:'p',title:'Plano',state:'ACTIVE',interactions:[{id:'n',kind:'NOTE',visibility:'INTERNAL',body:'Registro interno',actor_id:'u',created_at:'2026-11-24T11:00:00Z'},{id:'shared',kind:'NOTE',visibility:'ENTERPRISE',body:'Compartilhado'},{id:'unknown',kind:'NOTE',body:'Sem visibilidade'},{id:'n',kind:'NOTE',visibility:'INTERNAL',body:'Duplicado'}]},{id:'q',title:'Encerrado',state:'COMPLETED',interactions:[]}]};
 ck(typeof project==='function'&&typeof build==='function','missing internal records');const model=project(data);ck(model.notes.length===1&&model.notes[0].body==='Registro interno','only explicitly internal notes, dedup');ck(model.plans.length===1&&model.plans[0].id==='p','active plans');ck(project(null).notes===null,'unavailable not empty');
 const payload=build('c',model,s,{planId:'p',body:'  Registro da equipe  '});ck(payload.path==='/api/workflow/plans/p/interactions'&&payload.body.visibility==='INTERNAL'&&payload.body.kind==='NOTE'&&payload.body.body==='Registro da equipe','fixed internal visibility');
 for(const [id,session,input] of [['b',s,{planId:'p',body:'X'}],['c',{...s,activeContext:{type:'ENTERPRISE'}},{planId:'p',body:'X'}],['c',{...s,capabilities:s.capabilities.slice(0,1)},{planId:'p',body:'X'}],['c',s,{planId:'q',body:'X'}],['c',s,{planId:'p',body:' '}],['c',s,{planId:'p',body:'x'.repeat(2001)}]]){let denied=false;try{build(id,model,session,input)}catch{denied=true}ck(denied,'invalid action denied');}
})(api.internalNotesModel,api.internalNoteRequest);});

test('agenda mensal e operações validam datas, escopo, plano, mentor e revisão',()=>{const {api}=bridge();const ck=(ok,msg)=>assert.ok(ok,msg);((calendar,create,update)=>{
 const s={activeContext:{type:'INTERNAL'},capabilities:[{context:'INTERNAL',action:'workflow.manage',scope:{type:'STARTUP',id:'c'}}]},plans=[{id:'p',state:'ACTIVE'},{id:'q',state:'COMPLETED'}],mentors=[{id:'m',active:true},{id:'n',active:false}];
 const rows=[{when:'2026-12-01T02:30:00Z'},{when:'2026-12-01T03:00:00Z'},{when:'2026-12-01T15:00:00Z'}];
 ck(typeof calendar==='function'&&typeof create==='function'&&typeof update==='function','missing agenda operations');
 const cal=calendar('2026-12',rows);ck(cal.days.length===31&&cal.offset===2&&cal.days[0].count===2,'Fortaleza dates and weekday');ck(calendar('2028-02',[]).days.length===29,'leap year');ck(calendar('2026-13',[]).days.length===0,'invalid month');
 const input={planId:'p',mentorId:'m',title:' Mentoria ',startsAt:'2030-01-08T14:00',endsAt:'2030-01-08T15:00',objectives:'Revisar objetivos',participants:'Equipe'};
 const req=create('c',plans,mentors,s,input);ck(req.path==='/api/development/plans/p/meetings'&&req.body.mentorId==='m'&&req.body.startsAt==='2030-01-08T17:00:00.000Z','meeting contract');
 ck(!Object.hasOwn(create('c',plans,mentors,s,{...input,mentorId:''}).body,'mentorId'),'ordinary meeting');
 for(const [id,change] of [['other',{}],['c',{planId:'q'}],['c',{mentorId:'n'}],['c',{startsAt:'2030-02-30T10:00'}],['c',{endsAt:'2030-01-08T13:00'}]]){let fail=false;try{create(id,plans,mentors,s,{...input,...change})}catch{fail=true}ck(fail,'invalid schedule rejected');}
 const record={meetingId:'a',status:'SCHEDULED',revision:1};
 ck(update('c',record,s,{state:'COMPLETED',minutes:'Ata de reunião',recommendations:'Revisar evidências',deliverables:'Relatório'}).body.revision===1,'revision');
 ck(update('c',record,s,{state:'CANCELLED',minutes:'Cancelamento solicitado'}).body.state==='CANCELLED','cancel');
 for(const [rec,session,input] of [[{...record,status:'COMPLETED'},s,{state:'CANCELLED',minutes:'Cancelamento solicitado'}],[record,{...s,activeContext:{type:'ENTERPRISE'}},{state:'CANCELLED',minutes:'Cancelamento solicitado'}],[record,s,{state:'COMPLETED',minutes:'Ata'}]]){let fail=false;try{update('c',rec,session,input)}catch{fail=true}ck(fail,'invalid update rejected');}
})(api.agendaCalendar,api.agendaCreate,api.agendaUpdate);});

test('central documental solicita e revisa somente no escopo autorizado',()=>{const {api}=bridge();
 const s={activeContext:{type:'INTERNAL'},capabilities:['document.read','document.request','document.review'].map(action=>({action,context:'INTERNAL',scope:{type:'STARTUP',id:'c'}}))};
 const input={title:' Contrato ',reason:'Solicitação fundamentada',due:'2026-12-02'};
 assert.equal(typeof api.documentCreate,'function');assert.equal(typeof api.documentOperations,'function');assert.equal(typeof api.documentDecision,'function');
 const created=api.documentCreate('c',s,input);assert.equal(created.path,'/api/workflow/startups/c/documents');assert.equal(created.body.title,'Contrato');assert.equal(created.body.dueAt,'2026-12-03T02:59:59.000Z');assert.equal(api.documentCreate('c',s,{...input,due:''}).body.dueAt,null);
 for(const [id,session,change] of [['other',s,{}],['c',{...s,activeContext:{type:'ENTERPRISE'}},{}],['c',{...s,capabilities:s.capabilities.slice(0,1)},{}],['c',s,{due:'2026-02-30'}],['c',s,{title:' '}],['c',s,{reason:'curto'}]])assert.throws(()=>api.documentCreate(id,session,{...input,...change}));
 const r={id:'d',status:'SENT',revision:2};assert.equal(JSON.stringify(api.documentOperations('c',r,s)),'["REVIEWING"]');assert.equal(JSON.stringify(api.documentOperations('c',{...r,status:'REVIEWING'},s)),'["APPROVED","REJECTED","CORRECTION"]');assert.equal(api.documentOperations('other',r,s).length,0);assert.equal(api.documentOperations('c',{...r,revision:0},s).length,0);assert.equal(api.documentOperations('c',{...r,status:'APPROVED'},s).length,0);assert.equal(api.documentDecision('c',r,s,{state:'REVIEWING',reason:input.reason}).body.revision,2);assert.throws(()=>api.documentDecision('c',r,s,{state:'APPROVED',reason:input.reason}));
});

test('histórico documental ordena envios reais, ignora IDs inválidos e duplicados',()=>{const {api}=bridge();const input=[{"id":"11111111-1111-4111-8111-111111111111","name":"Antigo.pdf","created_at":"2026-11-23T10:00:00Z"},{"id":"22222222-2222-4222-8222-222222222222","name":"Novo.pdf","created_at":"2026-11-24T10:00:00Z"},{"id":"11111111-1111-4111-8111-111111111111","name":"Antigo.pdf","created_at":"2026-11-23T10:00:00Z"},{"id":"bad","name":"Invalido"}];const result=api.documentEvidenceHistory(input);assert.equal(result.length,2);assert.equal(result[0].name,'Novo.pdf');assert.equal(result[1].name,'Antigo.pdf');assert.equal(result[0].created_at,'2026-11-24T10:00:00Z');assert.equal(result[1].created_at,'2026-11-23T10:00:00Z');assert.equal(api.documentEvidenceHistory([{...input[0],created_at:'invalid'}])[0].created_at,null);});

test('validade documental é opcional e aceita somente datas reais',()=>{const {api}=bridge();assert.equal(api.documentValidityDate('2028-02-29'),'2028-02-29');assert.equal(api.documentValidityDate(''),null);assert.equal(api.documentValidityDate(null),null);for(const v of ['2026-02-30','0000-01-01','2026-13-01','2026-01-01T00:00:00Z',1])assert.throws(()=>api.documentValidityDate(v));const s={activeContext:{type:'INTERNAL'},capabilities:['document.read','document.review'].map(action=>({action,context:'INTERNAL',scope:{type:'STARTUP',id:'c'}}))};const r={id:'d',status:'REVIEWING',revision:2};assert.equal(api.documentDecision('c',r,s,{state:'APPROVED',reason:'Parecer fundamentado',validUntil:'2028-02-29'}).body.validUntil,'2028-02-29');assert.equal(Object.hasOwn(api.documentDecision('c',r,s,{state:'CORRECTION',reason:'Parecer fundamentado'}).body,'validUntil'),false);});

test('renovação documental exige escopo, versão aprovada e ausência de sucessora',()=>{const {api}=bridge();const s={activeContext:{type:'INTERNAL'},capabilities:['document.read','document.request'].map(action=>({action,context:'INTERNAL',scope:{type:'STARTUP',id:'c'}}))};const r={id:'d',title:'Certificado',status:'APPROVED',hasSuccessor:false,revision:3};assert.equal(api.canRenew('c',r,s),true);assert.equal(api.canRenew('other',r,s),false);assert.equal(api.canRenew('c',{...r,hasSuccessor:true},s),false);assert.equal(api.canRenew('c',{...r,status:'REQUESTED'},s),false);const req=api.documentRenew('c',r,s,{reason:'Renovação anual',due:'2027-01-01'});assert.equal(req.path,'/api/workflow/documents/d/renew');assert.equal(req.body.revision,3);assert.equal(req.body.dueAt,'2027-01-02T02:59:59.000Z');assert.throws(()=>api.documentRenew('other',r,s,{reason:'Renovação anual'}));});

test('orientações DISEC não tratam publicação antiga, ausência de pendências ou TRL como prova de prontidão',()=>{
 const {api}=bridge(),r={score:70,route:'Converter',current:true,alertState:'CLEAR'};
 assert.match(api.intelligenceRecommendation(r),/piloto/);
 assert.match(api.intelligenceRecommendation({...r,alertState:'ATTENTION'}),/pendências/);
 assert.match(api.intelligenceRecommendation({...r,alertState:'UNKNOWN'}),/pendências/);
 assert.match(api.intelligenceRecommendation({...r,current:false}),/atual/);
 assert.match(api.intelligenceRecommendation({...r,score:null}),/publicação/);
 assert.match(api.intelligenceRecommendation({...r,route:'Desenvolver'}),/mentoria/);
 assert.match(api.intelligenceRecommendation({...r,route:'Conectar'}),/parcerias/);
 assert.match(api.intelligenceRecommendation({...r,route:'Nutrir'}),/MVP/);
});

test('real registration cards preserve UUIDs and distinguish email verification from review', async () => {
  const code = await readFile(new URL('../frontend/src/panels/gestao-pessoas/scripts/script-15.js', import.meta.url), 'utf8');
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const pending = {id,person:'Cadastro sintético',email:'test@example.invalid',status:'Pendente',ask:'Solicitação de cadastro',reason:'Aguardando decisão administrativa',_real:true};
  const nodes = new Map(['requestStats','requestsList','reqCount'].map(key=>[key,{innerHTML:'',textContent:''}]));
  const state = {REQUESTS:[pending,{...pending,id:'223e4567-e89b-42d3-a456-426614174000',status:'E-mail pendente'}],reqShowResolved:true,window:{ADTIS_LIVE:true},document:{querySelector:()=>null,getElementById:key=>nodes.get(key)},safe:value=>String(value??'')};
  new Script(code).runInContext(createContext(state));
  const html=nodes.get('requestsList').innerHTML;
  assert.ok(html.includes('data-request="'+id+'"'));
  assert.ok(html.includes('data-request-id="'+id+'"'));
  assert.ok(html.includes(pending.email));
  assert.ok(html.includes('E-mail pendente'));
  assert.ok(!html.includes('data-request="NaN"'));
  assert.ok(!html.includes('data-request="223e4567-e89b-42d3-a456-426614174000"'));
});

test('shell synchronization rejects foreign messages and refreshes real panels without transferring records', async()=>{
 const code=await readFile(new URL('../frontend/src/shell/scripts/sincronizar-paineis.js',import.meta.url),'utf8');
 const ids=['adtis-ranking-frame','adtis-analises-frame','adtis-superadmin-frame'];
 const sent=[],refreshed=[],frames=new Map(ids.map(id=>[id,{contentWindow:{ADTIS_LIVE:true,ADTIS_BRIDGE_STATUS:'ready',adtisApiReal:{refresh:()=>refreshed.push(id)},postMessage:(m,o)=>sent.push([m,o])}}]));
 const listeners=new Map(),w={location:{origin:'https://adtis.invalid'},ADTIS_LIVE:true,ADTIS_BRIDGE_STATUS:'ready',addEventListener:(n,f)=>listeners.set(n,f)};
 const d={getElementById:id=>frames.get(id),addEventListener(){}};
 new Script(code).runInContext(createContext({window:w,document:d}));
 const source=frames.get('adtis-analises-frame').contentWindow;
 listeners.get('message')({origin:'https://foreign.invalid',source,data:{tipo:'adtis:ranking-startups',items:[{id:'foreign'}]}});
 assert.equal(sent.length,0);assert.equal(refreshed.length,0);
 listeners.get('message')({origin:w.location.origin,source,data:{tipo:'adtis:ranking-startups',items:[{id:'not-authoritative'}]}});
 assert.equal(sent.length,0);
 w.adtisAtualizarRanking();
 assert.deepEqual(refreshed,['adtis-ranking-frame']);
 w.adtisAtualizarAnalises();
 assert.deepEqual(refreshed,['adtis-ranking-frame','adtis-analises-frame']);
 w.adtisAtualizarPessoas();
 assert.deepEqual(refreshed,['adtis-ranking-frame','adtis-analises-frame','adtis-superadmin-frame']);
});

test('company navigation resolves only authorized records and handles old CAD identifiers and malformed hashes',()=>{
 const {api}=bridge();
 const rows=[{id:'a',name:'A'},{id:'b',name:'B'}];
 assert.equal(typeof api.companyFromHash,'function');
 assert.equal(api.companyFromHash(rows,'#empresa/a')?.id,'a');
 assert.equal(api.companyFromHash(rows,'#empresa/CAD-a')?.id,'a');
 assert.equal(api.companyFromHash(rows,'#empresa/unknown'),null);
 assert.equal(api.companyFromHash(rows,'#empresa/%ZZ'),null);
 assert.equal(api.companyFromHash(rows,'#other/a'),null);
});
test('portfolio refresh preserves selected authorized company and tab instead of returning to the general list',()=>{
 const {api,state}=bridge({pathname:'/pages/acompanhamento-360.html'});
 state.SEED={};state.companies=[];state.normalizeRecords=rows=>rows;
 state.state={selectedId:'CAD-a',view:'detail',tab:'documentos'};
 state.company=(id=state.state.selectedId)=>state.companies.find(c=>c.id===id);
 let detail=0,general=0,reset=0;
 state.renderDetail=()=>detail++;state.renderGeneral=()=>general++;
 state.goGeneral=()=>{reset++;state.state.selectedId=null;state.state.view='general';};
 api.applyPortfolio([{id:'a',name:'Empresa A'},{id:'b',name:'Empresa B'}]);
 assert.equal(detail,1);assert.equal(general,0);assert.equal(state.state.tab,'documentos');
 api.applyPortfolio([{id:'b',name:'Empresa B'}]);
 assert.equal(reset,1);assert.equal(state.state.selectedId,null);
});

test('portfolio bootstrap handles malformed deep links without aborting the initial screen',async()=>{
 const code=await readFile(new URL('../frontend/src/panels/acompanhamento-360/scripts/acompanhamento.js',import.meta.url),'utf8');
 const fragment=code.split('\n').find(line=>line.startsWith("if(location.hash.startsWith('#empresa/'))"));
 assert.ok(fragment);
 let general=0,opened=0;
 new Script(fragment).runInContext(createContext({location:{hash:'#empresa/%ZZ'},company:()=>null,openCompany:()=>opened++,renderGeneral:()=>general++}));
 assert.equal(general,1);assert.equal(opened,0);
});

test('committed business writes notify same-origin shell without transmitting records; rejected operations do not', async()=>{
 const {api,state}=bridge({pathname:'/pages/analises.html'});
 const sent=[];state.location.origin='https://adtis.invalid';state.window.parent={postMessage:(message,origin)=>sent.push({message,origin})};
 api.activateForMutationTest();
 await api.request('/api/startups');
 await api.request('/api/auth/reauthenticate',{method:'POST',body:{}});
 assert.equal(sent.length,0);
 await api.request('/api/disec/evaluations/123e4567-e89b-42d3-a456-426614174000/publish',{method:'POST',body:{}});
 assert.equal(sent.length,1);assert.equal(sent[0].message.tipo,'adtis:records-changed');assert.equal(sent[0].origin,state.location.origin);assert.deepEqual(Object.keys(sent[0].message),['tipo']);
 await api.request('/api/disec/simulate',{method:'POST',body:{}});assert.equal(sent.length,1);
 state.fetch=async()=>({ok:false,status:409,json:async()=>({code:'STALE_REVISION'})});
 await assert.rejects(api.request('/api/workflow/tasks/synthetic/transition',{method:'POST',body:{}}),{status:409});
 assert.equal(sent.length,1);
});
test('shell coalesces only same-origin messages from known live panels and revalidates other panels',async()=>{
 const code=await readFile(new URL('../frontend/src/shell/scripts/sincronizar-paineis.js',import.meta.url),'utf8');
 const ids=['adtis-ranking-frame','adtis-analises-frame','adtis-superadmin-frame'];
 const refreshed=[],timers=[],frames=new Map(ids.map(id=>[id,{contentWindow:{ADTIS_LIVE:true,ADTIS_BRIDGE_STATUS:'ready',adtisApiReal:{refresh:()=>refreshed.push(id)}}}]));
 const listeners={},w={location:{origin:'https://adtis.invalid'},ADTIS_LIVE:true,ADTIS_BRIDGE_STATUS:'ready',adtisApiReal:{refresh:()=>refreshed.push('root')},addEventListener:(n,f)=>listeners[n]=f};
 new Script(code).runInContext(createContext({window:w,document:{getElementById:id=>frames.get(id),addEventListener(){}},setTimeout:f=>{timers.push(f);return timers.length;}}));
 const source=frames.get(ids[1]).contentWindow,data={tipo:'adtis:records-changed'};
 listeners.message({origin:'https://foreign.invalid',source,data});
 listeners.message({origin:w.location.origin,source:{},data});
 assert.equal(timers.length,0);
 listeners.message({origin:w.location.origin,source,data});listeners.message({origin:w.location.origin,source,data});
 assert.equal(timers.length,1);timers.shift()();
 assert.deepEqual(refreshed,['root',ids[0],ids[2]]);
});

test('agenda projects real task and goal deadlines without considering completed or cancelled records overdue',()=>{
 const {api}=bridge();
 const data={items:[{id:'p',title:'Plano',state:'ACTIVE',tasks:[{id:'t',title:'Atividade',state:'DOING',due_at:'2026-11-21T12:00:00Z'},{id:'d',state:'DONE',due_at:'2026-11-21T12:00:00Z'}],goals:[{id:'g',title:'Meta',state:'ACTIVE',due_at:'2026-11-27T12:00:00Z'}],meetings:[{id:'m',state:'CANCELLED',starts_at:'2026-11-21T12:00:00Z'}]}]};
 const items=api.institutionalRecords('agenda',data,Date.parse('2026-11-24T12:00:00Z'));
 assert.equal(items.find(x=>x.id==='task:t').overdue,true);
 assert.equal(items.find(x=>x.id==='task:d').overdue,false);
 assert.equal(items.find(x=>x.id==='goal:g').status,'ACTIVE');
 assert.equal(items.find(x=>x.id==='meeting:m').overdue,false);
});
test('work queue deduplicates by source company, type and identifier',()=>{
 const {api}=bridge(),pending={id:'task',type:'TASK',label:'Atividade'};
 const rows=api.workQueue([{id:'a',pendingItems:[pending,pending]},{id:'b',pendingItems:[pending]}],{});
 assert.equal(rows.length,2);
});


test('perfil empresarial usa somente campos autorizados e não expõe CPF no campo CNPJ',()=>{
 const {api}=bridge();const {projectCompanyProfile}=api;
const c=projectCompanyProfile({data:{legalName:'Empresa Legal',contactName:'Pessoa autorizada',name:'Não substituir'},fields:{legalName:{read:true},contactName:{read:false}},identity:{type:'CPF',document:'12345678900'}});
assert.equal(c.legal,'Empresa Legal');assert.equal(c.rep,'Não informado');assert.equal(c.cnpj,'Não informado');
const full=projectCompanyProfile({data:{legalName:'Empresa Legal',contactName:'Representante'},fields:{legalName:{read:true},contactName:{read:true}},identity:{type:'CNPJ',document:'12345678000199'}});
assert.equal(full.rep,'Representante');assert.equal(full.cnpj,'12345678000199');

});

test('cadastro sem CNPJ usa CPF do responsável e descarta token de consulta cadastral',()=>{
 const {api}=bridge();
 const company={nome:'Empresa em formação',setor:'Saúde',cidade:'Fortaleza',contato:'Responsável',email:'contato@example.invalid',estagio:'MVP'};
 const cpf=api.startupPayload({...company,cpf:'529.982.247-25',lookupToken:'cnpj-only'});
 assert.equal(cpf.documentType,'CPF');
 assert.equal(cpf.document,'52998224725');
 assert.equal(cpf.lookupToken,undefined);
 assert.throws(()=>api.startupPayload(company),/CNPJ.*CPF/);
 const cnpj=api.startupPayload({...company,cnpj:'11.222.333/0001-81',cpf:'529.982.247-25',lookupToken:'cnpj-only'});
 assert.equal(cnpj.documentType,'CNPJ');
 assert.equal(cnpj.lookupToken,'cnpj-only');
});

test('Visão Geral deriva situação da carteira, média geral e faixas das notas publicadas',()=>{
 const {api}=bridge();
 const published=(id,score)=>({id,name:id,state:'PUBLICADA',publicationStatus:'PUBLISHED',vertical:'V4',disecPublished:{evaluationId:id,publishedAt:'2026-11-13',result:{complete:true,final:score,status:'Converter',notes:{maturity:70,alignment:60,readiness:50}}}});
 const companies=[published('a',75.5),published('b',0),{id:'c',state:'EM_TRIAGEM',currentAnalysisState:'EM_TRIAGEM'},{id:'d',state:'EM_AUDITORIA',currentAnalysisState:'EM_AUDITORIA',pendingItems:[{severity:'HIGH'}],activePlans:1}];
 const data=api.makeOverview(companies,{inProgress:2},[]);
 assert.equal(data.indicadores.indiceGeral,37.75);
 assert.equal(data.indicadores.triagem,1);
 assert.equal(data.indicadores.emAvaliacao,1);
 assert.equal(data.indicadores.comPendencias,1);
 assert.equal(data.indicadores.criticas,1);
 assert.equal(data.indicadores.emAcompanhamento,1);
 assert.deepEqual(Array.from(data.faixas[0].valores),[1,0,0,1]);
 assert.equal(api.makeOverview([],null,[]).indicadores.indiceGeral,null);
 // Funil real: quem está numa etapa passou pelas anteriores; o tempo por etapa não é estimado.
 assert.deepEqual(JSON.parse(JSON.stringify(data.etapas)),[
  {id:'triagem',nome:'Triagem',diasMedios:null,entraram:4,avancaram:3},
  {id:'auditoria',nome:'Auditoria',diasMedios:null,entraram:3,avancaram:2},
  {id:'disec',nome:'DISEC',diasMedios:null,entraram:2,avancaram:2}]);
 assert.equal(data.indicadores.emAnalise,2);
 assert.deepEqual(Array.from(api.makeOverview([],null,[]).etapas),[]);
});

test('Visão Geral e Central usam a mesma etapa operacional e os mesmos publicados',()=>{
 const {api}=bridge();
 const pub={complete:true,final:82,status:'Converter',notes:{}};
 const companies=[
  {id:'t',sector:'Saúde',currentAnalysisState:'EM_TRIAGEM',publicationStatus:'NOT_PUBLISHED',createdAt:'2026-11-30T12:00:00Z'},
  {id:'a',sector:'Saúde',currentAnalysisState:'EM_AUDITORIA',publicationStatus:'NOT_PUBLISHED'},
  {id:'r',sector:'Educação',currentAnalysisState:'EM_REVISAO',publicationStatus:'NOT_PUBLISHED'},
  // Aprovada sem publicação: continua em DISEC nas duas telas.
  {id:'c',sector:'Educação',currentAnalysisState:'CONCLUIDA',publicationStatus:'APPROVED_NOT_PUBLISHED'},
  {id:'p',sector:'Fintech',currentAnalysisState:'CONCLUIDA',publicationStatus:'PUBLISHED',disecPublished:{evaluationId:'e',publishedAt:'2026-12-01T10:00:00Z',result:pub}},
  // Reavaliação: a publicação anterior segue oficial, mas a etapa atual é Triagem.
  {id:'v',sector:'Fintech',currentAnalysisState:'EM_TRIAGEM',publicationStatus:'NOT_PUBLISHED',disecPublished:{evaluationId:'old',publishedAt:'2026-10-01T10:00:00Z',result:{...pub,final:0}}}];
 const stages=companies.map(c=>api.stageOf(c));
 assert.deepEqual(stages,[0,1,2,2,3,0]);
 assert.deepEqual(companies.map((c,i)=>api.analysisProjection(c,i).k),stages);
 const entries=Array.from(api.panoramaEntries(companies));
 assert.deepEqual(entries.map(e=>e.etapa),stages);
 assert.deepEqual(entries.filter(e=>e.nota!==null).map(e=>[e.id,e.nota]),[['p',82],['v',0]]);
 const data=api.makeOverview(companies,null,[]);
 assert.equal(data.indicadores.publicadas,entries.filter(e=>e.nota!==null).length);
 assert.equal(data.indicadores.emAnalise,stages.filter(k=>k<3).length);
 assert.deepEqual(JSON.parse(JSON.stringify(data.etapas)).map(e=>[e.id,e.entraram,e.avancaram]),[['triagem',6,4],['auditoria',4,3],['disec',3,1]]);
});

test('tempo por etapa vem do histórico real e alimenta a Central e o funil da Visão Geral',()=>{
 const {api}=bridge();
 const h=(...p)=>p.map(([state,at])=>({state,at}));
 const companies=[
  // Triagem 2 dias, Auditoria 4 dias, ainda em DISEC (EM_REVISAO → CONCLUIDA é a mesma etapa).
  {id:'x',currentAnalysisState:'CONCLUIDA',publicationStatus:'APPROVED_NOT_PUBLISHED',
   stageHistory:h(['EM_TRIAGEM','2026-11-01T00:00:00Z'],['EM_AUDITORIA','2026-11-03T00:00:00Z'],['EM_REVISAO','2026-11-07T00:00:00Z'],['CONCLUIDA','2026-11-09T00:00:00Z'])},
  // Triagem 1 dia, Auditoria 1 dia, DISEC 3 dias até a publicação do DISEC atual.
  {id:'y',currentAnalysisState:'CONCLUIDA',publicationStatus:'PUBLISHED',currentPublishedAt:'2026-11-05T00:00:00Z',
   stageHistory:h(['EM_TRIAGEM','2026-11-01T00:00:00Z'],['EM_AUDITORIA','2026-11-02T00:00:00Z'],['EM_REVISAO','2026-11-02T00:00:00Z'])},
  // Sem histórico (servidor antigo): nenhuma data inventada.
  {id:'z',currentAnalysisState:'EM_TRIAGEM',publicationStatus:'NOT_PUBLISHED'}];
 const t=companies.map(c=>JSON.parse(JSON.stringify(api.stageTiming(c))));
 assert.equal(t[0].desde,'2026-11-07T00:00:00.000Z','entrada em DISEC, não a troca para CONCLUIDA');
 assert.deepEqual(t[0].concluidas,[{etapa:0,dias:2},{etapa:1,dias:4}]);
 assert.equal(t[1].desde,'2026-11-05T00:00:00.000Z');
 assert.deepEqual(t[1].concluidas,[{etapa:0,dias:1},{etapa:1,dias:0},{etapa:2,dias:3}]);
 assert.deepEqual(t[2],{desde:null,concluidas:[]});
 // Histórico que não confirma a etapa atual não vira contador.
 assert.equal(api.stageTiming({currentAnalysisState:'EM_AUDITORIA',stageHistory:h(['EM_TRIAGEM','2026-11-01T00:00:00Z'])}).desde,null);
 assert.deepEqual(companies.map((c,i)=>api.analysisProjection(c,i).desde),t.map(x=>x.desde));
 assert.deepEqual(Array.from(api.panoramaEntries(companies),e=>e.desde),t.map(x=>x.desde));
 const etapas=JSON.parse(JSON.stringify(api.makeOverview(companies,null,[]).etapas));
 assert.deepEqual(etapas.map(e=>[e.id,e.diasMedios]),[['triagem',1.5],['auditoria',2],['disec',3]]);
 assert.deepEqual(JSON.parse(JSON.stringify(api.makeOverview(companies.slice(2),null,[]).etapas)).map(e=>e.diasMedios),[null,null,null]);
});

test('exportação binária usa a sessão selecionada e preserva erro JSON',async()=>{
 const {api,state}=bridge();
 const slot='1'.repeat(32);
 state.sessionStorage.getItem=()=>slot;
 const file={type:'text/csv'};
 state.fetch=async (path,options)=>{
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.headers['X-ADTIS-Account'],slot);
  return {ok:true,blob:async()=>file};
 };
 const path='/api/v2/ranking/export';
 assert.equal(await api.request(path,{responseType:'blob'}),file);
 state.fetch=async()=>({ok:false,status:403,json:async()=>({message:'Acesso recusado'})});
 await assert.rejects(api.request(path,{responseType:'blob'}),error=>error.status===403&&error.message==='Acesso recusado');
});

test('Visão Geral usa todas as publicações do período e datas reais de cadastro',()=>{
 const {api}=bridge();
 const companies=[{id:'a',name:'A',createdAt:'2026-10-04T12:01:01Z'},{id:'b',name:'B',createdAt:'2026-10-15T14:17:11Z'},{id:'c',name:'C',date:'2026-10-01'}];
 const publishedMonths=[{mes:'2026-09',media:30,p25:20,p75:40,total:3},{mes:'2026-10',media:80,p25:70,p75:90,total:2}];
 const overview=api.makeOverview(companies,{inProgress:0,publishedMonths},[]);
 assert.deepEqual(Array.from(overview.serie,row=>row.media),[30,80]);
 assert.deepEqual(Array.from(overview.cadastrosMensais,row=>[row.mes,row.total]),[['2026-10',2]]);
 assert.deepEqual(Array.from(overview.publicacoesMensais,row=>row.total),[3,2]);
});

test('Central oferece complemento documental apenas para a empresa autorizada',()=>{
 const {api}=bridge();
 const analysis={id:'analysis',startup_id:'company',state:'EM_TRIAGEM'};
 const session={activeContext:{type:'INTERNAL'},capabilities:['document.read','document.request'].map(action=>({action,context:'INTERNAL',scope:{type:'STARTUP',id:'company'}}))};
 assert.ok(api.analysisRecordActions(analysis,session).includes('documentRequest'));
 assert.ok(!api.analysisRecordActions({...analysis,startup_id:'other'},session).includes('documentRequest'));
 assert.ok(!api.analysisRecordActions({...analysis,state:'SUBSTITUIDA'},session).includes('documentRequest'));
});


test('detalhes distinguem aceite, entrega confirmada e rejeição do servidor',()=>{
 const {api}=bridge();
 const render=deliveryState=>api.registrationDetails({registration:{emailVerification:{deliveryState}}});
 assert.match(render('ACCEPTED'),/Aceita pelo transporte/);
 assert.match(render('DELIVERED'),/Entregue ao servidor destinatário/);
 assert.match(render('DEFERRED'),/Entrega adiada/);
 assert.match(render('BOUNCED'),/Devolvida pelo servidor destinatário/);
 assert.match(render('COMPLAINED'),/Reclamação registrada/);
 assert.match(render('SUPPRESSED'),/Envio suprimido/);
});

test('e-mail verificado informa a etapa de segurança pendente no cartão',()=>{
 const {api}=bridge();
 const [row]=api.projectRegistrations([{id:'one',state:'EMAIL_PENDING',emailVerification:{state:'VERIFIED'}}]);
 assert.equal(row.status,'Segurança pendente');
 assert.match(row.reason,/senha e consentimento/);
 assert.doesNotMatch(row.reason,/Aguardando verificação do e-mail/);
});

function pendingRegistrationDetails(onEvent){
 const b=bridge({onEvent,pathname:'/pages/gestao-pessoas.html'}), pending=[],opened=[];
 b.api.activateForMutationTest();
 const page={hidden:false,isConnected:true};b.children.set('pageRequests',page);
 b.state.REQUESTS.push({id:'one',_real:true},{id:'two',_real:true});
 b.state.modal=(title,html)=>opened.push(html);b.state.toast=()=>{};
 b.state.fetch=()=>new Promise(resolve=>pending.push(items=>resolve({ok:true,json:async()=>({items})})));
 const button=id=>({dataset:{registrationDetails:id},isConnected:true,closest(){return this;},hasAttribute:()=>true});
 const response=id=>[{id,state:'APPROVED',full_name:id}];
 return {...b,pending,opened,page,button,response};
}

test('resposta de detalhes não abre modal após sair da aba de solicitações',async()=>{
 const b=pendingRegistrationDetails();
 const operation=b.api.peopleLiveAction(b.button('one'));
 b.page.hidden=true;b.pending.shift()(b.response('one'));await operation;
 assert.equal(b.opened.length,0);
});

test('detalhes de outra solicitação prevalecem sobre resposta anterior atrasada',async()=>{
 const b=pendingRegistrationDetails();
 const first=b.api.peopleLiveAction(b.button('one')),second=b.api.peopleLiveAction(b.button('two'));
 b.pending[1](b.response('two'));await second;
 b.pending[0](b.response('one'));await first;
 assert.equal(b.opened.length,1);
 assert.match(b.opened[0],/>two</);
});

test('recriar o cartão na mesma aba mantém a consulta autorizada em andamento',async()=>{
 const b=pendingRegistrationDetails(),button=b.button('one');
 const operation=b.api.peopleLiveAction(button);
 button.isConnected=false; // renderer replaced its markup while the tab/account stayed active
 b.pending.shift()(b.response('one'));await operation;
 assert.equal(b.opened.length,1);
 assert.match(b.opened[0],/>one</);
});


test('voltar à mesma aba não revalida uma consulta cancelada por navegação',async()=>{
 let listener;
 const b=pendingRegistrationDetails((type,callback)=>{if(type==='click')listener=callback;});
 b.state.Element=class{constructor(){this.dataset={};}closest(selector){return selector.startsWith('button,')?this:null;}};
 b.api.blockSyntheticWrites();
 const operation=b.api.peopleLiveAction(b.button('one'));
 b.page.hidden=true;listener({target:new b.state.Element()});b.page.hidden=false;
 b.pending.shift()(b.response('one'));await operation;
 assert.equal(b.opened.length,0);
});


test('atualizar a mesma sessão autorizada não descarta os detalhes solicitados',async()=>{
 const b=pendingRegistrationDetails();
 const operation=b.api.peopleLiveAction(b.button('one'));
 b.api.activateForMutationTest();
 b.pending.shift()(b.response('one'));await operation;
 assert.equal(b.opened.length,1);
});

test('trocar de identidade impede a abertura de detalhes pendentes',async()=>{
 const b=pendingRegistrationDetails();
 const operation=b.api.peopleLiveAction(b.button('one'));
 b.api.activateForMutationTest('other');
 b.pending.shift()(b.response('one'));await operation;
 assert.equal(b.opened.length,0);
});

test('perder a permissão administrativa impede a abertura de detalhes pendentes',async()=>{
 const b=pendingRegistrationDetails();
 const operation=b.api.peopleLiveAction(b.button('one'));
 b.api.activateForMutationTest('synthetic',[]);
 b.pending.shift()(b.response('one'));await operation;
 assert.equal(b.opened.length,0);
});
