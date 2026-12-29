// Fluxo da Central de Análises no banco descartável: migração 095, RLS, rotas HTTP reais e as
// operações oficiais (documento, triagem, DISEC, transições, aprovação e publicação).
// Dados 100% sintéticos; o container é descartado ao final.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testRuntime} from './v2-test-runtime.mjs';
import {defaultMethod} from '../shared/disec-method.mjs';
import {perguntasAprofundamento} from '../shared/disec-aprofundamento.mjs';
const respostasRoteiro=fase=>Object.fromEntries(defaultMethod.criteria.flatMap(c=>{
 const perguntas=perguntasAprofundamento(c.id,fase);
 return perguntas.length?[[c.id,perguntas.map(()=> 'Conclusão sintética com fonte ou limitação.')]]:[];
}));
import {roleActions} from '../shared/permissions.mjs';
import {COLETA, SITUACOES, VERTICAIS} from '../shared/analysis-flow.mjs';
const ctx=await testRuntime(process.argv[2]);
const pass=m=>console.log('PASS',m);

// CNPJ sintético com dígitos verificadores válidos.
function cnpj(){
 const n=Array.from({length:12},(_,i)=>i<8?Math.floor(Math.random()*10):[0,0,0,1][i-8]);
 const dv=b=>{const p=b.length===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];const r=b.reduce((s,d,i)=>s+d*p[i],0)%11;return r<2?0:11-r;};
 n.push(dv(n));n.push(dv(n));return n.join('');
}
// Próximo dia útil (Fortaleza, UTC−3) a partir de amanhã.
function proximoDiaUtil(){
 const t=new Date(Date.now()-3*3600e3);
 do t.setUTCDate(t.getUTCDate()+1); while([0,6].includes(t.getUTCDay()));
 return t.toISOString().slice(0,10);
}

try {
 const {root}=ctx;
 assert.equal((await root.query("SELECT count(*)::int n FROM adtis.schema_migration WHERE version='095_analysis_flow'")).rows[0].n,1);
 const parent=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL LIMIT 1")).rows[0].id;
 const ev='flow_ev_'+randomUUID().slice(0,8),reader='flow_rd_'+randomUUID().slice(0,8);
 for(const [id,actions] of [[ev,[...roleActions.ANALISTA,'evaluation.review']],[reader,['evaluation.read']]]){
  await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$1,'ANALISTA',true)",[id]);
  await root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')",[id,actions,parent]);
 }
 const sid=randomUUID(),aid=randomUUID();
 await root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Fluxo sintético','Saúde','Fortaleza')",[sid]);
 await root.query("INSERT INTO adtis.analysis(id,startup_id,assigned_to) VALUES($1,$2,$3)",[aid,sid,ev]);
 // Startup cadastrada com CNPJ (cadastro manual): o documento já está registrado.
 const doc=cnpj();
 await root.query("INSERT INTO adtis.startup_legal_identity(startup_id,document_type,document_value,created_by) VALUES($1,'CNPJ',$2,'lsnADMIN')",[sid,doc]);
 // Liberada para a triagem no Dash Empresas: só assim a empresa entra na Central de Análises.
 await root.query("INSERT INTO adtis.startup_stage_entry(startup_id,analysis_reference,stage,protocol,reason,created_by) VALUES($1,$2,'TRIAGEM','ADTIS-TRI-2026-900001','Liberação sintética para o fluxo da Central.','lsnADMIN')",[sid,aid]);
 await root.query("INSERT INTO adtis.disec_method(version,config,reason,created_by) VALUES(900002,$1,'Metodologia sintética do fluxo','lsnADMIN') ON CONFLICT DO NOTHING",[defaultMethod]);
 const gestor='flow_gs_'+randomUUID().slice(0,8);
 await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$1,'USUARIO',true)",[gestor]);
 await root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ADMIN_DELEGADO',ARRAY['evaluation.read'],'INTERNAL','GLOBAL',$2,'lsnADMIN')",[gestor,parent]);
 const adm=await ctx.session('lsnADMIN'),sev=await ctx.session(ev),srd=await ctx.session(reader),sgs=await ctx.session(gestor);
 let f=null;
 const rev=()=>f?f.revision:null;
 const flow=async(s,body,expected=200)=>{const j=(await ctx.request('/analysis-flow/'+aid,{cookie:s.cookie,method:'POST',body:{revision:rev(),...body},expected})).json;if(expected===200)f=j;return j;};
 const list=async s=>(await ctx.request('/analysis-flow',{cookie:s.cookie,expected:200})).json;
 const analise=async s=>(await ctx.request('/analyses/'+aid,{cookie:s.cookie,expected:200})).json;

 // Leitura: analistas vêm da função SECURITY DEFINER (ADMIN/ANALISTA ativos). Escrita só pelo próprio ator.
 let l=await list(sev);
 assert.equal(l.actorId,ev);
 assert.ok(l.analysts.some(p=>p.id==='lsnADMIN'&&p.role==='ADMIN'));
 assert.ok(l.analysts.some(p=>p.id===ev&&p.role==='ANALISTA'));
 assert.equal(l.items.find(i=>i.analysisId===aid),undefined);
 await assert.rejects(ctx.sql(ev,sev.digest,c=>c.query("INSERT INTO adtis.analysis_flow(analysis_id,startup_id,stage,updated_by) VALUES($1,$2,4,'lsnADMIN')",[aid,sid])));
 pass('migração 095, lista de analistas e RLS de escrita');

 // 1 Dados: rascunho sem analista é permitido; concluir exige analista e campos válidos.
 const campos={cnpj:doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'),nome:'Fluxo sintético',responsavel:'Pessoa sintética',data_dados:'01/12/2026',razao:'Fluxo Sintético Ltda',
  contato:'contato@exemplo.test',doc:'Contrato social',data_abertura:'10/03/2020',situacao:SITUACOES[0],score:'72',just:'Cadastro sintético conferido.',setor:'Saúde',
  segmento:'Telessaúde e telemedicina',vert1:VERTICAIS[0],cep:'60000-000',endereco:'Rua Sintética, 100',porte:'Microempresa (ME)',natureza:'Sociedade empresária limitada',municipio:'Fortaleza',uf:'CE',lgpd:'sim'};
 await flow(srd,{action:'dados',campos,recebidos:[],conferidos:[],concluir:false},403);
 await flow(sev,{action:'dados',campos,recebidos:['cnpj'],conferidos:[],concluir:true},422);
 await flow(sev,{action:'dados',campos,recebidos:['cnpj'],conferidos:['cnpj'],concluir:true});
 assert.equal(f.stage,2);assert.deepEqual(f.analysts,[ev]);
 // Ação desconhecida: o contrato exige a permissão mais alta (role.grant); com ela, a regra recusa.
 await flow(sev,{action:'xpto'},403);
 assert.equal((await flow(adm,{action:'xpto'},422)).code,'INVALID_ACTION');
 assert.equal((await ctx.request('/analysis-flow/'+aid,{cookie:sev.cookie,method:'POST',body:{action:'n1',revision:f.revision-1},expected:409})).json.code,'STALE_REVISION');
 pass('Dados com analista obrigatório, permissão e revisão desatualizada');

 // 2 N1: a triagem oficial (transição com dados da triagem) precisa estar aprovada.
 assert.equal((await flow(sev,{action:'n1'},409)).code,'TRIAGE_REQUIRED');
 let a=await analise(sev);
 await ctx.request('/analyses/'+aid+'/transition',{cookie:sev.cookie,method:'POST',body:{revision:a.revision,state:'EM_AUDITORIA',justification:'Triagem sintética aprovada',triage:{companyStatus:'ATIVA',legalName:'Fluxo Sintético Ltda',cnae:'Desenvolvimento de software'}},expected:200});
 // N1 = triagem de mesa Meta 4: sem rascunho DISEC com B1, B3, B5 e vertical, a Agenda não libera.
 assert.equal((await flow(sev,{action:'n1'},409)).code,'DESK_TRIAGE_REQUIRED');
 const dpath='/disec/analyses/'+aid;
 let av=(await ctx.request(dpath,{cookie:sev.cookie,method:'POST',body:{action:'create',methodVersion:900002},expected:200})).json.items[0];
 const mesa={B1:5,B3:4,B5:3};
 const desk={...av.payload,phase:'desk',primaryVertical:'V2',verticalFit:'direct',secondaryVerticals:[],verticalReason:'Telessaúde sintética na APS.',
  scores:av.payload.scores.map(s=>{const code=defaultMethod.criteria.find(c=>c.id===s.id).code;const v=mesa[code]??null;return {...s,value:v,filledBy:v?'analyst':null,evidence:v>3?'Site e deck sintéticos.':''};})};
 av=(await ctx.request(dpath,{cookie:sev.cookie,method:'POST',body:{action:'save',id:av.id,revision:av.revision,payload:{...desk,scores:desk.scores.map(s=>defaultMethod.criteria.find(c=>c.id===s.id).code==='B5'?{...s,value:null,filledBy:null}:s)}},expected:200})).json.items[0];
 assert.equal((await flow(sev,{action:'n1'},422)).code,'DESK_TRIAGE_INCOMPLETE');
 av=(await ctx.request(dpath,{cookie:sev.cookie,method:'POST',body:{action:'save',id:av.id,revision:av.revision,payload:desk},expected:200})).json.items[0];
 assert.equal((await flow(sev,{action:'n1',perguntas:{technology:['x'.repeat(1001)]}},422)).code,'INVALID_QUESTIONS');
 await flow(sev,{action:'n1',concluir:false,perguntas:{technology:['Pesquisa parcial salva.']}});
 assert.equal(f.stage,2);
 assert.deepEqual((await list(sev)).items.find(i=>i.analysisId===aid).data.perguntasN1,{technology:['Pesquisa parcial salva.']});
 await flow(sev,{action:'n1'}); // Roteiro orientativo na triagem de mesa.
 assert.equal(f.stage,3);
 assert.equal(f.data.n1.avaliacao,av.id);
 assert.equal(f.data.n1.preliminar.maturidade,null,'sem A1–A5 a maturidade preliminar fica em branco');
 assert.ok(f.data.n1.preliminar.alinhamento>0);
 pass('N1 = triagem de mesa Meta 4 presa à triagem oficial');

 // 3 Agenda: N2 só 1 h antes da reunião.
 const dia=proximoDiaUtil();
 await flow(sev,{action:'agenda',data:dia,hora:'10:00'});
 assert.deepEqual(f.data.reuniao,{data:dia,hora:'10:00'});
 assert.equal((await flow(sev,{action:'iniciar-n2'},409)).code,'N2_LOCKED');
 // Passagem do tempo simulada no banco descartável: a reunião passa a ser no passado.
 await root.query("UPDATE adtis.analysis_flow SET data=jsonb_set(data,'{reuniao}','{\"data\":\"2026-01-05\",\"hora\":\"10:00\"}') WHERE analysis_id=$1",[aid]);
 await flow(sev,{action:'iniciar-n2'});
 assert.equal(f.stage,4);
 pass('Agenda e liberação da N2');

 // 4 N2: concluir exige a avaliação DISEC oficial concluída (a análise segue em EM_AUDITORIA).
 const coleta=Object.fromEntries(COLETA.map(([k])=>[k,{st:'ok',tags:[],obs:''}]));
 const n2={passo:3,convidados:[ev],time:'Time sintético',inicio:'09:00',termino:'10:00',coleta,notas:{[ev]:8},justificativa:'Justificativa sintética da N2 completa.',enquadramento:'Enquadramento sintético.',vertical:''};
 n2.pontos=Object.fromEntries(f.data.n1.pontos.map(p=>[p.id,'confirmado']));n2.decisor=true;
 await flow(srd,{action:'n2',n2,concluir:false},403);
 await flow(sev,{action:'n2',n2,concluir:false});
 assert.equal((await flow(sev,{action:'n2',n2,concluir:true},409)).code,'N2B_PENDING');
 await flow(sev,{action:'n2a'});
 if(f.data.n2b.necessaria) await flow(sev,{action:'n2b',realizada:{resumo:'Gatilhos conferidos na segunda reunião sintética.'}});
 assert.equal((await flow(sev,{action:'n2',n2,concluir:true},409)).code,'DISEC_REQUIRED');
 // A N2 completa a mesma avaliação da triagem de mesa (entrevista + confirmação da N1).
 const payload={...av.payload,phase:'interview',scores:av.payload.scores.map(s=>({...s,value:s.value??3,filledBy:s.filledBy??'startup',justification:'Critério sintético justificado.',evidence:'Evidência sintética registrada.'})),
  interviewDate:'2026-12-01',participants:'Analista sintético'};
 av=(await ctx.request(dpath,{cookie:sev.cookie,method:'POST',body:{action:'complete',id:av.id,revision:av.revision,payload},expected:200})).json.items[0];
 assert.equal((await flow(sev,{action:'n2',n2,concluir:true},422)).code,'N2_QUESTIONS_INCOMPLETE');
 n2.perguntas=respostasRoteiro('interview');
 await flow(sev,{action:'n2',n2,concluir:false});
 assert.deepEqual((await list(sev)).items.find(i=>i.analysisId===aid).data.n2.perguntas,n2.perguntas);
 await flow(sev,{action:'n2',n2,concluir:true});
 assert.equal(f.stage,5);
 assert.equal(f.data.n2.avaliacao,av.id);
 assert.equal(f.data.n2.nota,(await root.query('SELECT result FROM adtis.disec_evaluation WHERE id=$1',[av.id])).rows[0].result.final,'nota oficial do DISEC');
 pass('N2 concluída com a nota oficial do DISEC');

 // 5 Revisão: 7 blocos; revisores saem da lista.
 const blocos=n=>Object.fromEntries(Array.from({length:n},(_,i)=>[i,{st:'ok',obs:''}]));
 await flow(sev,{action:'revisao',passo:7,blocos:blocos(6),parecer:'',concluir:true},422);
 await flow(sev,{action:'revisao',passo:7,blocos:blocos(7),parecer:'Revisão sintética',segundoOlhar:true,concluir:true});
 assert.equal(f.stage,6);assert.deepEqual(f.analysts,[]);assert.deepEqual(f.data.revisao.analistas,[ev]);
 pass('Revisão em 7 blocos');

 // 6 Validação: analista obrigatório; quem revisou não valida.
 const validar={action:'validacao',passo:9,blocos:blocos(9),parecer:'Validação independente sintética.',ciente:true,concluir:true};
 assert.equal((await flow(adm,validar,422)).code,'ANALYST_REQUIRED');
 assert.equal((await flow(adm,{action:'analistas',analysts:[ev]},422)).code,'REVIEWER_CANNOT_VALIDATE');
 await flow(adm,{action:'analistas',analysts:['lsnADMIN']});
 await flow(adm,validar);
 assert.equal(f.stage,7);
 pass('Validação por outro analista, com analista obrigatório');

 // 7 Confirmação: só admin. "Não publicar" volta para a Validação.
 assert.equal((await flow(adm,{action:'analistas',analysts:[ev]},422)).code,'ADMIN_REQUIRED');
 await flow(adm,{action:'analistas',analysts:['lsnADMIN']});
 await flow(sev,{action:'nao-publicar',motivo:'Motivo sintético da recusa.'},403);
 await flow(adm,{action:'nao-publicar',motivo:'Faltam evidências sintéticas.'});
 assert.equal(f.stage,6);assert.equal(f.data.validacao,undefined);assert.equal(f.data.recusas.length,1);assert.deepEqual(f.analysts,[]);
 await flow(adm,{action:'analistas',analysts:['lsnADMIN']});
 await flow(adm,validar);
 await flow(adm,{action:'analistas',analysts:['lsnADMIN']});
 assert.equal(f.stage,7);
 assert.equal((await flow(adm,{action:'confirmar',ciente:true},409)).code,'PUBLICATION_REQUIRED');
 pass('Não publicar volta para a Validação e a confirmação exige admin');

 // Aprovação (outra pessoa, autenticação recente) e publicação oficiais; então a confirmação fecha o fluxo.
 await root.query("UPDATE identity.session_security SET recent_auth_at=now() WHERE token_hash=$1",[adm.digest]);
 av=(await ctx.request(dpath,{cookie:adm.cookie,expected:200})).json.items[0];
 await ctx.request('/disec/evaluations/'+av.id+'/approve',{cookie:sev.cookie,method:'POST',body:{revision:av.revision,justification:'Autoaprovação sintética recusada'},expected:403});
 await ctx.request('/disec/evaluations/'+av.id+'/approve',{cookie:adm.cookie,method:'POST',body:{revision:av.revision,justification:'Aprovação sintética independente'},expected:201});
 await ctx.request('/disec/evaluations/'+av.id+'/publish',{cookie:adm.cookie,method:'POST',body:{},expected:201});
 await flow(adm,{action:'confirmar',ciente:true});
 assert.equal(f.stage,8);assert.equal(f.data.confirmacao.ok,true);
 assert.deepEqual(Object.keys(f.stageLog).sort(),['1','2','3','4','5','6','7']);
 assert.equal((await flow(adm,{action:'analistas',analysts:['lsnADMIN']},409)).code,'INVALID_STAGE');
 assert.equal((await list(sgs)).items.find(i=>i.analysisId===aid).stage,8,'leitura liberada a quem lê avaliações globalmente');
 assert.equal((await list(srd)).items.find(i=>i.analysisId===aid),undefined,'analista fora da carteira não vê (db/024)');
 const eventos=(await root.query("SELECT event_type FROM adtis.outbox_event WHERE target=$1 AND event_type LIKE 'ANALYSIS_FLOW_%'",[aid])).rows.map(r=>r.event_type);
 assert.ok(eventos.includes('ANALYSIS_FLOW_NAO_PUBLICAR')&&eventos.includes('ANALYSIS_FLOW_CONFIRMAR'),JSON.stringify(eventos));
 assert.equal((await analise(adm)).state,'EM_AUDITORIA','estados legados da nota por critérios não são usados');
 pass('Aprovação, publicação e Confirmação → Publicação, com auditoria');
} finally {await ctx.close();}
