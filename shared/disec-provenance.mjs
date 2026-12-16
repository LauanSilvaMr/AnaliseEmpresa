import {evidenceCoverage} from "./disec-evidence-coverage.mjs";
import { decisionPending } from './disec-decision-policy.mjs';
// References identify the source revision frozen when this evaluation was created.
export function evidenceSources(context) {
 if(context?.version!==1)return [];
 const items=[];
 for(const child of context.childEvidence||[])for(const question of child.questions||[])items.push({sourceRef:`child:${child.instanceId}:${child.personId}:${child.revision}:${question.indice}`,type:'CHILD',data:{...question,instanceId:child.instanceId,personId:child.personId,revision:child.revision,formVersion:child.formVersion}});
 for(const submission of context.submissions||[])for(const [questionId,value] of Object.entries(submission.answers||{}))items.push({sourceRef:`submission:${submission.id}:${submission.revision}:${questionId}`,type:'SUBMISSION',data:{submissionId:submission.id,revision:submission.revision,versionId:submission.version_id,questionId,value}});
 for(const interview of context.interviews||[])items.push({sourceRef:`interview:${interview.id}`,type:'INTERVIEW',data:interview});
 for(const attachment of context.attachments||[])items.push({sourceRef:`attachment:${attachment.id}`,type:'ATTACHMENT',data:attachment});
 return items;
}
export function validateEvidenceValidations(input,context,method){
 const values=input===undefined?[]:input;
 if(!Array.isArray(values)||values.length>1000)throw Error('Validações de evidências inválidas.');
 const sources=new Set(evidenceSources(context).map(s=>s.sourceRef)),seen=new Set();
 for(const value of values){
  if(!value||Object.keys(value).sort().join(',')!=='criterionId,notes,sourceRef,state'||!method.criteria.some(c=>c.id===value.criterionId)||!sources.has(value.sourceRef)||!['CONFIRMED','CONTESTED','COMPLEMENTED'].includes(value.state)||typeof value.notes!=='string'||value.notes.length>2000||(value.state!=='CONFIRMED'&&!value.notes.trim()))throw Error('Revise a origem, o critério, o estado e a justificativa da validação de evidência.');
  const source=evidenceSources(context).find(s=>s.sourceRef===value.sourceRef);
  if(source.type==='ATTACHMENT'&&value.state==='CONFIRMED'&&source.data.state!=='CLEAN')throw Error('Somente anexo validado como limpo pode ser confirmado.');
  const key=JSON.stringify([value.criterionId,value.sourceRef]);
  if(seen.has(key))throw Error('Validação de evidência repetida.');
  seen.add(key);
 }
 return values;
}

// Captured source contents retain the same permission boundary as the originals.
export function publicEvaluationEvidence(row){
 const {source_access,...evaluation}=row;
 const allowed=source_access===true;
 return {...evaluation,evidenceAccess:allowed,evidence_context:allowed?row.evidence_context:null,evidenceSources:allowed?evidenceSources(row.evidence_context):[]};
}

export function pendingAssessmentMessage(payload,method){
 const missing=[];
 missing.push(...decisionPending(payload,method));
 const coverage=evidenceCoverage(payload,method);
 for(const criterion of method.criteria){
  const score=payload.scores.find(s=>s.id===criterion.id),fields=[];
  if(score?.value==null)fields.push('nota de 1 a 5');
  else if(score.value>(method.evidenceAboveScore??3)&&!score?.evidence?.trim())fields.push('evidência (nota acima de '+(method.evidenceAboveScore??3)+')');
  for(const question of criterion.questions||[])if(question.required&&!(score?.answers||[]).some(a=>a.id===question.id&&a.text?.trim()))fields.push('resposta a '+(question.text||question.label||question.id));
  if((payload.evidenceValidations||[]).some(v=>v.criterionId===criterion.id&&v.state==='CONTESTED'))fields.push('resolução da evidência contestada');
  if(fields.length&&criterion.required)missing.push(`${criterion.code||criterion.id} ${criterion.name||criterion.id}: ${fields.join(', ')}`);
 }
 if(!payload.primaryVertical)missing.push('vertical principal');
 if(!payload.verticalReason?.trim())missing.push('justificativa de enquadramento nas verticais');
 if(/^V[1-6]$/.test(payload.primaryVertical||'')&&!payload.verticalFit)missing.push('tipo de encaixe na vertical');
 if(!payload.interviewDate)missing.push('data da entrevista');
 if(!payload.participants?.trim())missing.push('participantes da entrevista');
 const pillarNames={maturity:'Maturidade',alignment:'Alinhamento ao DISEC',readiness:'Prontidão'};
 for(const pillar of coverage.emptyPillars||[])if(!method.criteria.some(c=>c.pillar===pillar&&c.required))missing.push(`pilar ${pillarNames[pillar]} sem critério utilizável: dê nota a ao menos um entre ${method.criteria.filter(c=>c.pillar===pillar).map(c=>c.name||c.id).join(', ')}`);
 if(!missing.length)missing.push('revise os requisitos obrigatórios da metodologia');
 return 'Pendências para concluir: '+missing.join('; ')+'.';
}
