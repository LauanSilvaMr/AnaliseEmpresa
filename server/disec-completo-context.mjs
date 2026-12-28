/** Contexto confiável da versão completa. Nada vindo do cliente atesta catálogo, aceite ou N1. */
import {isMetodoCompleto,validarMaturidadeN2,pendenciasReuniao} from '../shared/disec-completo.mjs';
import {stageSnapshot} from '../shared/disec-governance.mjs';
import {loadMeetingContext,assertStageEditable,assertSignedStage} from './disec-governance-api.mjs';
import {insist} from './domain.mjs';

export async function completeEvaluationContext(c,analysis,payload,method,{concluding=false,now=new Date().toISOString(),evaluation=null}={}){
 if(!isMetodoCompleto(method))return payload;
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['analysis-flow:'+analysis.id]);
 const flow=(await c.query('SELECT stage,data FROM adtis.analysis_flow WHERE analysis_id=$1',[analysis.id])).rows[0];
 insist(flow&&[2,4].includes(flow.stage),409,'INVALID_STAGE','A versão completa é preenchida na N1 ou na única reunião N2.');
 const p=structuredClone(payload);
 p.pesquisa??={};delete p.pesquisa.snapshot;delete p.pesquisa.adminReview;
 // As notas e fontes da N1 ficam congeladas no registro de conclusão, não no payload enviado.
 if(flow.stage===2){
  insist(!concluding,409,'N1_ONLY','Conclua a pesquisa pela ação N1; a avaliação oficial é concluída na N2.');
  insist(p.phase==='desk',422,'INVALID_PHASE','Na N1 registre somente a pesquisa de Maturidade.');
  insist(p.scores.every(s=>method.phases.desk.includes(s.id)||s.value==null),422,'N1_SCOPE','Alinhamento e Prontidão oficiais pertencem à N2.');
  insist(Array.isArray(p.pesquisa.riscos??[]) && Array.isArray(p.pesquisa.indicios?.scores??[]),422,'INVALID_RESEARCH','Pesquisa inválida.');
  const situation=flow.data?.dados?.campos?.situacao;
  if(situation&&situation.toLowerCase()!=='ativa')p.pesquisa.riscos=[...(p.pesquisa.riscos??[]).filter(r=>r.code!=='cadastro'),{code:'cadastro',status:'blocked',detail:'Situação cadastral conferida: '+situation}];
 }else{
  const n1=flow.data?.n1?.pesquisa;
  insist(n1,409,'N1_REQUIRED','Conclua a pesquisa da N1 nesta versão antes da reunião.');
  p.phase='interview';p.pesquisa={...(flow.data.n1.inputs??{}),snapshot:n1};
  p.reuniao??={};
  const context=await loadMeetingContext(c,{analysisId:analysis.id,startupId:analysis.startup_id,acceptanceId:p.reuniao.schedule?.acceptanceId,date:p.reuniao.schedule?.date});
  const refs=p.reuniao.catalogRefs;
  p.reuniao.catalogs=context.catalogs.filter(item=>item.id===refs?.[item.kind]);
  // A marca declarada pelo cliente nunca substitui o aceite autenticado da empresa.
  if(!context.acceptanceValid&&p.reuniao.schedule)p.reuniao.schedule.acceptanceId='';
  const changes=validarMaturidadeN2(p,n1,method);
  insist(!changes.length,422,'N1_FROZEN',changes.join(' '));
  if(concluding){
   const pending=pendenciasReuniao(p,method,{n1,catalogs:context.catalogs,now});
   insist(!pending.length,422,'MEETING_INCOMPLETE',pending.join(' '));
  }
 }
 for(const s of [...p.scores,...(p.pesquisa.indicios?.scores??[])]){
  insist(s && Array.isArray(s.consultas??[]),422,'INVALID_CONSULTAS','Consultas inválidas.');
  for(const source of s.consultas??[])insist(typeof source?.em==='string'&&source.em.slice(0,10)<=now.slice(0,10),422,'FUTURE_EVIDENCE','A consulta não pode estar no futuro.');
 }
 if(evaluation){
  // A gravação normaliza validações ausentes para uma lista vazia.
  p.evidenceValidations ??= [];
  const snapshot=stageSnapshot(flow.stage,{data:flow.data,evaluation:{...evaluation,payload:p}});
  if(concluding) await assertSignedStage(c,analysis.id,flow.stage,snapshot);
  else await assertStageEditable(c,analysis.id,flow.stage,snapshot);
 }
 return p;
}
