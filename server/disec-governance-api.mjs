import { createHash } from 'node:crypto';
import { transaction,mutation,shape,text,event } from './repository.mjs';
import { insist } from './domain.mjs';
import { canonicalJSON,stageSnapshot,validateCatalog,validateFollowup,validScheduleDate } from '../shared/disec-governance.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hash = snapshot=>createHash('sha256').update(canonicalJSON(snapshot)).digest('hex');
export const hashSnapshot=hash;
const valid=(fn)=>{try{return fn();}catch(e){insist(false,422,'INVALID_GOVERNANCE',e.message);}};
async function allowed(c,sql,args=[]) { insist((await c.query(sql,args)).rows[0]?.ok===true,403,'FORBIDDEN','Sem permissão para esta operação.'); }
export async function loadGovernanceSnapshot(c,analysisId,stage) {
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['analysis-flow:'+analysisId]);
 const f=(await c.query('SELECT * FROM adtis.analysis_flow WHERE analysis_id=$1',[analysisId])).rows[0];
 insist(f,404,'NOT_FOUND','Fluxo não encontrado.');
 insist(f.stage===stage,409,'INVALID_STAGE','A fase mudou. Atualize a página.');
 const e=(await c.query('SELECT id,method_version AS "methodVersion",payload,result,completed_at AS "completedAt" FROM adtis.disec_evaluation WHERE analysis_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[analysisId])).rows[0];
 return stageSnapshot(stage,{data:f.data,evaluation:e||null});
}
export async function assertSignedStage(c,analysisId,stage,snapshot) {
 const term=(await c.query('SELECT snapshot_hash FROM adtis.disec_phase_term WHERE analysis_id=$1 AND stage=$2 AND revoked_at IS NULL',[analysisId,stage])).rows[0];
 insist(term && term.snapshot_hash===hash(snapshot),409,'PHASE_TERM_REQUIRED','Salve o rascunho e assine o retrato atual desta fase antes de avançar; alterações exigem reabertura.');
 return true;
}
export async function assertScheduleAcceptance(c,{analysisId,startupId,acceptanceId,date}) {
 insist(UUID.test(acceptanceId||'')&&validScheduleDate(date),422,'SCHEDULE_ACCEPTANCE_REQUIRED','Informe o aceite da data.');
 const r=(await c.query('SELECT id FROM adtis.disec_schedule_acceptance WHERE id=$1 AND analysis_id=$2 AND startup_id=$3 AND scheduled_date=$4::date',[acceptanceId,analysisId,startupId,date])).rows[0];
 insist(r,409,'SCHEDULE_ACCEPTANCE_REQUIRED','A data exige aceite autenticado da empresa para esta análise.');return true;
}
export async function assertStageEditable(c,analysisId,stage,snapshot) {
 const term=(await c.query('SELECT snapshot_hash FROM adtis.disec_phase_term WHERE analysis_id=$1 AND stage=$2 AND revoked_at IS NULL',[analysisId,stage])).rows[0];
 insist(!term || (snapshot && term.snapshot_hash===hash(snapshot)),409,'PHASE_SIGNED','Reabra a fase com motivo antes de alterar o retrato assinado.');return true;
}
export async function hasSignedStage(c,analysisId,stage) {
 return !!(await c.query('SELECT id FROM adtis.disec_phase_term WHERE analysis_id=$1 AND stage=$2 AND revoked_at IS NULL',[analysisId,stage])).rows[0];
}
export async function loadMeetingContext(c,{analysisId,startupId,acceptanceId,date}) {
 const catalogs=(await c.query('SELECT id,kind,name,area,description,active,revision FROM adtis.disec_catalog WHERE active ORDER BY kind,name,id LIMIT 1000')).rows;
 const acceptanceValid=!!(UUID.test(acceptanceId||'')&&validScheduleDate(date)&&(await c.query('SELECT id FROM adtis.disec_schedule_acceptance WHERE id=$1 AND analysis_id=$2 AND startup_id=$3 AND scheduled_date=$4::date',[acceptanceId,analysisId,startupId,date])).rows[0]);
 return {catalogs,acceptanceValid};
}
// A compact valid PDF; each snapshot line is preserved, with xref offsets measured in bytes.
export function termPDF(term) {
 const raw=[`Termo interno DISEC - fase ${term.stage}`,`ID: ${term.id}`,`Ator: ${term.signed_by}`,`Data: ${term.signed_at}`,`SHA256: ${term.snapshot_hash}`,`Revogado: ${term.revoked_at||'nao'}`,'Aceite interno. Sem certificacao gov.br.',...canonicalJSON(term.snapshot).match(/.{1,90}/g)||[]];
 const escape=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,'?').replace(/([\\()])/g,'\\$1');
 const pages=[];for(let i=0;i<raw.length;i+=48) pages.push(raw.slice(i,i+48));
 const objects=['','<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
 const ids=[];
 for(const lines of pages){const p=objects.length, content=p+1;ids.push(p); const stream='BT /F1 9 Tf 35 800 Td 12 TL '+lines.map((line,i)=>(i?'T* ':'')+'('+escape(line)+') Tj').join('\n')+' ET';objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`,`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);}
 objects[2]=`<< /Type /Pages /Count ${ids.length} /Kids [${ids.map(id=>id+' 0 R').join(' ')}] >>`;
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objects.length;i++){offsets.push(Buffer.byteLength(pdf));pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(pdf);
}
export async function handleDisecGovernance({path,req,res,actor,reply,bodyOf,requestId}) {
 const catalog=path==='/api/disec/catalogs';
 const terms=path.match(/^\/api\/analysis-flow\/([a-f0-9-]{36})\/terms(?:\/(reopen|[a-f0-9-]{36}\.pdf))?$/);
 const company=path.match(/^\/api\/startups\/([a-f0-9-]{36})\/disec-(schedule-acceptances|followup)$/);
 if(!catalog&&!terms&&!company)return false;
 insist(actor.v2,401,'SESSION_REQUIRED','Entre com uma sessão autenticada.');
 insist(['GET','POST'].includes(req.method),405,'METHOD_NOT_ALLOWED','Método não permitido.');
 if(terms?.[2]?.endsWith('.pdf')) {
 insist(req.method==='GET',405,'METHOD_NOT_ALLOWED','Método não permitido.');
 const term=await transaction(actor,async c=>{await allowed(c,"SELECT identity.can_analysis('evaluation.read',$1) AS ok",[terms[1]]);return (await c.query('SELECT * FROM adtis.disec_phase_term WHERE analysis_id=$1 AND id=$2',[terms[1],terms[2].slice(0,-4)])).rows[0];});
 insist(term,404,'NOT_FOUND','Termo não encontrado.');const bytes=termPDF(term);res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':bytes.length,'Content-Disposition':`attachment; filename="termo-${term.id}.pdf"`,'Cache-Control':'no-store'});res.end(bytes);return true;
 }
 if(req.method==='GET') {
 insist(!terms?.[2],405,'METHOD_NOT_ALLOWED','Método não permitido.');
 const data=await transaction(actor,async c=>{
 if(catalog){await allowed(c,"SELECT identity.can('methodology.read') OR identity.can('methodology.manage') AS ok");return {items:(await c.query('SELECT id,kind,name,area,description,active,revision::integer AS revision FROM adtis.disec_catalog ORDER BY active DESC,kind,name,id LIMIT 1000')).rows};}
 if(terms){
   const id=terms[1];
   await allowed(c,"SELECT identity.can_analysis('evaluation.read',$1) AS ok",[id]);
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['analysis-flow:'+id]);
   const flow=(await c.query('SELECT stage,revision FROM adtis.analysis_flow WHERE analysis_id=$1',[id])).rows[0];
   insist(flow,404,'NOT_FOUND','Fluxo não encontrado.');
   const snapshot=await loadGovernanceSnapshot(c,id,flow.stage);
   const items=(await c.query('SELECT id,stage,signed_by,signed_at,snapshot_hash,revoked_at,revoke_reason FROM adtis.disec_phase_term WHERE analysis_id=$1 ORDER BY revoked_at IS NULL DESC,signed_at DESC LIMIT 100',[id])).rows;
   return {items,preview:{snapshot,stage:flow.stage,revision:Number(flow.revision),snapshotHash:hash(snapshot)}};
  }
 await allowed(c,"SELECT identity.can_startup('evaluation.read',$1) OR adtis.disec_company_actor($1) AS ok",[company[1]]);
 if(company[2]==='schedule-acceptances') return {analysisId:(await c.query('SELECT adtis.disec_company_meeting($1) AS id',[company[1]])).rows[0].id,items:(await c.query('SELECT id,analysis_id AS "analysisId",scheduled_date::text AS date,accepted_by AS "acceptedBy",accepted_at AS "acceptedAt" FROM adtis.disec_schedule_acceptance WHERE startup_id=$1 ORDER BY accepted_at DESC LIMIT 100',[company[1]])).rows};
 const result=(await c.query('SELECT id,published_at FROM adtis.disec_published_result($1)',[company[1]])).rows[0];
 return {result:result??null,items:result?(await c.query('SELECT * FROM adtis.disec_followup WHERE startup_id=$1 AND evaluation_id=$2 ORDER BY created_at DESC LIMIT 200',[company[1],result.id])).rows:[]};
 });reply(res,200,data);return true;
 }
 const body=await bodyOf(req);
 const result=await mutation(actor,`POST ${path}`,req.headers['idempotency-key'],body,requestId,async c=>{
 let saved,action,target;
 if(catalog){
 shape(body,['id','kind','name','area','description','active','revision']);await allowed(c,"SELECT identity.can('methodology.manage') AS ok");const p=valid(()=>validateCatalog(body));
 if(body.id!==undefined){insist(UUID.test(body.id)&&Number.isInteger(body.revision),422,'INVALID_CATALOG','ID/revisão inválidos.');saved=(await c.query('UPDATE adtis.disec_catalog SET kind=$2,name=$3,area=$4,description=$5,active=$6,revision=revision+1,updated_by=identity.actor(),updated_at=now() WHERE id=$1 AND revision=$7 RETURNING *',[body.id,p.kind,p.name,p.area,p.description,p.active,body.revision])).rows[0];insist(saved,409,'STALE_REVISION','Atualize o catálogo antes de editar.');}
 else saved=(await c.query('INSERT INTO adtis.disec_catalog(kind,name,area,description,active,updated_by) VALUES($1,$2,$3,$4,$5,identity.actor()) RETURNING *',[p.kind,p.name,p.area,p.description,p.active])).rows[0];action='DISEC_CATALOG_SAVED';target=saved.id;
 } else if(terms){
 const analysisId=terms[1];target=analysisId;
 if(terms[2]==='reopen'){
 shape(body,['stage','termId','reason']);insist(UUID.test(body.termId??''),422,'INVALID_TERM','Selecione o termo vigente.');insist(Number.isInteger(body.stage)&&body.stage>=1&&body.stage<=8,422,'INVALID_STAGE','Fase inválida.');const reason=text(body.reason,'Motivo',2000,20).trim();insist(reason.length>=20,422,'INVALID_REASON','Informe pelo menos 20 caracteres.');
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['analysis-flow:'+analysisId]);
 await allowed(c,"SELECT identity.can_analysis('evaluation.read',$1) AND (identity.can('superadmin.manage') OR identity.can('evaluation.reopen',(SELECT startup_id FROM adtis.analysis WHERE id=$1))) AS ok",[analysisId]);
 const completed=(await c.query('SELECT completed_at FROM adtis.disec_evaluation WHERE analysis_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[analysisId])).rows[0];
 // Depois da N2 a avaliação fica congelada: só as fases que não a alteram (Revisão em diante) podem ser reabertas.
 insist(!completed?.completed_at||body.stage>=5,409,'EVALUATION_COMPLETED','A avaliação concluída requer uma análise sucessora; o termo é preservado.');
 saved=(await c.query('UPDATE adtis.disec_phase_term SET revoked_at=now(),revoked_by=identity.actor(),revoke_reason=$3 WHERE analysis_id=$1 AND stage=$2 AND revoked_at IS NULL AND id=$4 RETURNING *',[analysisId,body.stage,reason,body.termId])).rows[0];insist(saved,409,'NO_ACTIVE_TERM','Não há termo vigente para reabrir.');action='DISEC_TERM_REOPENED';
 }else{
 shape(body,['stage','revision','snapshotHash','acknowledged']);insist(body.acknowledged===true,422,'ACKNOWLEDGMENT_REQUIRED','Confirme a assinatura interna.');
 insist(Number.isInteger(body.stage)&&body.stage>=1&&body.stage<=8,422,'INVALID_STAGE','Fase inválida.');await allowed(c,'SELECT adtis.disec_term_operator($1,$2) AS ok',[analysisId,body.stage]);
 const snapshot=await loadGovernanceSnapshot(c,analysisId,body.stage);const f=(await c.query('SELECT revision FROM adtis.analysis_flow WHERE analysis_id=$1',[analysisId])).rows[0];insist(Number(f.revision)===body.revision,409,'STALE_REVISION','Salve e atualize o rascunho antes de assinar.');
 insist(body.snapshotHash===hash(snapshot),409,'STALE_SNAPSHOT','O conteúdo mudou. Atualize e confira novamente antes de assinar.');
 insist(body.stage!==4 || snapshot.data.n2?.termino,422,'N2_END_REQUIRED','Salve o horário de término antes de assinar.');
 const existing=(await c.query('SELECT id FROM adtis.disec_phase_term WHERE analysis_id=$1 AND stage=$2 AND revoked_at IS NULL',[analysisId,body.stage])).rows[0];insist(!existing,409,'PHASE_ALREADY_SIGNED','Reabra a fase antes de assinar novamente.');
 saved=(await c.query('INSERT INTO adtis.disec_phase_term(analysis_id,stage,snapshot,snapshot_hash,signed_by) VALUES($1,$2,$3,$4,identity.actor()) RETURNING *',[analysisId,body.stage,snapshot,hash(snapshot)])).rows[0];action='DISEC_TERM_SIGNED';
 }
 }else{
 const sid=company[1];target=sid;
 if(company[2]==='schedule-acceptances'){
 shape(body,['analysisId','date']);insist(UUID.test(body.analysisId||'')&&validScheduleDate(body.date),422,'INVALID_SCHEDULE','Análise e data válidas são obrigatórias.');await allowed(c,'SELECT adtis.disec_company_actor($1) AS ok',[sid]);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['analysis-flow:'+body.analysisId]);
 insist((await c.query('SELECT adtis.disec_company_meeting($1) AS id',[sid])).rows[0].id===body.analysisId,409,'STALE_MEETING','Atualize a reunião antes de confirmar a data.');
 saved=(await c.query('INSERT INTO adtis.disec_schedule_acceptance(startup_id,analysis_id,scheduled_date,accepted_by) VALUES($1,$2,$3,identity.actor()) RETURNING id,analysis_id AS "analysisId",scheduled_date::text AS date,accepted_by AS "acceptedBy",accepted_at AS "acceptedAt"',[sid,body.analysisId,body.date])).rows[0];action='DISEC_SCHEDULE_ACCEPTED';
 }else{
 shape(body,['kind','summary','evidence','month','evaluationId']);await allowed(c,"SELECT adtis.disec_company_actor($1) OR identity.can_startup('evaluation.triage',$1) AS ok",[sid]);
 const e=(await c.query(`SELECT * FROM adtis.disec_published_result($1)`,[sid])).rows[0];
 insist(e,409,'RESULT_REQUIRED','É necessário resultado publicado.');insist(e.id===body.evaluationId,409,'STALE_RESULT','O resultado mudou. Atualize o acompanhamento.');insist(!e.evaluator_self,403,'INDEPENDENT_REVIEW_REQUIRED','O acompanhamento deve ser registrado por outra pessoa que o avaliador.');
 const days=e.config?.workflowPolicy?.contestDays??e.config?.workflowPolicy?.appealDays??15;const p=valid(()=>validateFollowup(body,{releasedAt:e.published_at,appealDays:Number.isInteger(days)&&days>=1&&days<=365?days:15}));
 saved=(await c.query('INSERT INTO adtis.disec_followup(startup_id,evaluation_id,kind,summary,evidence,month,created_by) VALUES($1,$2,$3,$4,$5,$6,identity.actor()) RETURNING *',[sid,e.id,p.kind,p.summary,p.evidence,p.month])).rows[0];action='DISEC_FOLLOWUP_RECORDED';
 }
 }
 await event(c,actor,action,target,requestId,null,{id:saved.id,stage:saved.stage??null,hash:saved.snapshot_hash??null});return {status:201,data:saved};
 });reply(res,result.status,result.data,result.replayed?{'Idempotency-Replayed':'true'}:{});return true;
}
