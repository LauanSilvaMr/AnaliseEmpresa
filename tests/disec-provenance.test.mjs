import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidenceSources, validateEvidenceValidations} from '../shared/disec-provenance.mjs';
const context={version:1,childEvidence:[{instanceId:'i',personId:'p',revision:2,questions:[{indice:0,values:['x']}]}],submissions:[{id:'s',revision:3,answers:{q:'a'}}],interviews:[{id:'v'}],attachments:[{id:'a',state:'CLEAN'}]};
const method={criteria:[{id:'c'}]};
test('immutable context exposes revision-qualified source references without guessing legacy provenance',()=>{
 assert.deepEqual(evidenceSources(null),[]);
 assert.deepEqual(evidenceSources(context).map(s=>s.sourceRef),['child:i:p:2:0','submission:s:3:q','interview:v','attachment:a']);
});
test('analyst validation accepts zero-index child references and retains explicit decisions',()=>{
 const values=[{criterionId:'c',sourceRef:'child:i:p:2:0',state:'CONTESTED',notes:'Documento diverge da resposta.'}];
 assert.deepEqual(validateEvidenceValidations(values,context,method),values);
});
test('forged refs, unknown criteria, repeated decisions and unsupported states fail',()=>{
 const base={criterionId:'c',sourceRef:'interview:v',state:'CONFIRMED',notes:''};
 for(const values of [[{...base,sourceRef:'interview:other'}],[{...base,criterionId:'other'}],[base,base],[{...base,state:'VALIDATED'}],[{...base,state:'COMPLEMENTED'}]])assert.throws(()=>validateEvidenceValidations(values,context,method));
 assert.throws(()=>validateEvidenceValidations([base],null,method));
 assert.deepEqual(validateEvidenceValidations(undefined,null,method),[]);
});
test('confirmed attachments must have passed the recorded malware validation',()=>{
 const value={criterionId:'c',sourceRef:'attachment:a',state:'CONFIRMED',notes:''};
 assert.throws(()=>validateEvidenceValidations([value],{...context,attachments:[{id:'a',state:'QUARANTINE'}]},method));
 assert.deepEqual(validateEvidenceValidations([value],context,method),[value]);
});
import {calculateAssessment,defaultMethod} from '../shared/disec-method.mjs';
test('contested required evidence remains pending instead of becoming official zero',()=>{
 const required=defaultMethod.criteria.find(c=>c.required);
 const payload={scores:defaultMethod.criteria.map(c=>({id:c.id,value:3,filledBy:'analyst',justification:'Verificado',evidence:'Ata de entrevista'})),primaryVertical:'V1',verticalFit:'direct',secondaryVerticals:[],verticalReason:'Enquadramento justificado',interviewDate:'2026-12-01',participants:'Equipe e decisor',evidenceValidations:[{criterionId:required.id,sourceRef:'interview:abc',state:'CONTESTED',notes:'Informação divergente'}]};
 const result=calculateAssessment(payload,defaultMethod);
 assert.equal(result.complete,false);assert.equal(result.final,null);assert.ok(result.requiredPending.includes(required.id));
 payload.evidenceValidations[0].state='COMPLEMENTED';
 assert.equal(calculateAssessment(payload,defaultMethod).complete,true);
});
import {evidenceCoverage} from '../shared/disec-evidence-coverage.mjs';
test('descriptive coverage names contested evidence as a gap',()=>{
 const criterion=defaultMethod.criteria[0];
 const payload={scores:defaultMethod.criteria.map(c=>({id:c.id,value:3,filledBy:'analyst',justification:'Verificado',evidence:'Ata'})),primaryVertical:'V1',verticalFit:'direct',verticalReason:'Enquadrado',interviewDate:'2026-12-01',participants:'Decisor',evidenceValidations:[{criterionId:criterion.id,state:'CONTESTED'}]};
 assert.ok(evidenceCoverage(payload,defaultMethod).gaps.find(g=>g.id===criterion.id)?.missing.includes('contestedEvidence'));
});
import {publicEvaluationEvidence, pendingAssessmentMessage} from '../shared/disec-provenance.mjs';
test('restricted evaluator cannot receive frozen original capture answers',()=>{
 const row={id:'e',payload:{scores:[]},evidence_context:context,source_access:false};
 const visible=publicEvaluationEvidence(row);
 assert.equal(visible.evidence_context,null);assert.deepEqual(visible.evidenceSources,[]);assert.equal(visible.evidenceAccess,false);
 assert.ok(!JSON.stringify(visible).includes('child:i:p'));
 const allowed=publicEvaluationEvidence({...row,source_access:true});
 assert.equal(allowed.evidence_context,context);assert.equal(allowed.evidenceSources.length,4);
});
test('pending completion message names exact criterion fields and context',()=>{
 const method={criteria:[{id:'traction',name:'Tração comercial',required:true,questions:[{id:'clients',label:'Clientes ativos',required:true}]}]};
 const message=pendingAssessmentMessage({scores:[{id:'traction',value:null,justification:'',evidence:'',answers:[]}],primaryVertical:'',verticalReason:'',interviewDate:'',participants:''},method);
 for(const expected of ['Tração comercial','nota de 1 a 5','Clientes ativos','vertical principal','data da entrevista','participantes'])assert.ok(message.includes(expected),expected);
 // Meta 4: evidência só é exigida quando a nota passa do limite (3).
 const above=pendingAssessmentMessage({scores:[{id:'traction',value:4,evidence:'',answers:[{id:'clients',text:'12'}]}],primaryVertical:'V2',verticalFit:'direct',verticalReason:'ok',interviewDate:'2026-12-01',participants:'Decisor'},method);
 assert.ok(above.includes('evidência (nota acima de 3)'),above);
 const atLimit=pendingAssessmentMessage({scores:[{id:'traction',value:3,evidence:'',answers:[{id:'clients',text:'12'}]}],primaryVertical:'V2',verticalFit:'direct',verticalReason:'ok',interviewDate:'2026-12-01',participants:'Decisor'},method);
 assert.ok(!atLimit.includes('Tração comercial'),atLimit);
});
