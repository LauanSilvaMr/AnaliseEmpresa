import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewMethodImpact } from '../frontend/src/admin/methodology-impact.js';
const base={name:'DISEC',weights:{maturity:40,alignment:40,readiness:20},aggregation:{maturity:'weighted',alignment:'weighted',readiness:'weighted'},thresholds:{maturity:60,alignment:60},scale:[{value:0,label:'Inexistente'},{value:5,label:'Comprovado'}],criteria:['maturity','alignment','readiness'].map(p=>({id:p,pillar:p,name:p,guidance:'Evidência',weight:100,required:true})),routes:{Converter:'Contato',Desenvolver:'Mentoria',Conectar:'Parceria',Nutrir:'Nutrição'},decimals:2,order:[{field:'readiness',direction:'desc'},{field:'final',direction:'desc'},{field:'completedAt',direction:'asc'}]};
const change=fn=>{const p=structuredClone(base);fn(p);return reviewMethodImpact(base,p);};
test('cutoff-only changes allow comparison using consolidated pillar scores',()=>{
 const r=change(p=>p.thresholds.maturity=70);
 assert.deepEqual(r.categories,['CUTOFFS']);assert.equal(r.cohortMode,'CUTOFF_COMPARISON');assert.equal(r.requiresEvidenceReview,false);
});
test('criterion changes require recalculation or semantic review rather than false equivalence',()=>{
 const r=change(p=>{p.criteria[0].weight=60;p.criteria[0].guidance='Nova prova';});
 assert.deepEqual(r.categories,['CALCULATION','EVIDENCE_SEMANTICS']);assert.equal(r.cohortMode,'CUTOFF_ONLY_PARTIAL');assert.equal(r.requiresEvidenceReview,true);
 assert.deepEqual(r.affectedCriteria,['maturity']);
});
test('semantic edits without arithmetic changes do not imply historical evidence is still equivalent',()=>{
 const r=change(p=>p.scale[1].label='Protótipo');assert.deepEqual(r.categories,['EVIDENCE_SEMANTICS']);assert.equal(r.cohortMode,'CUTOFF_COMPARISON_WITH_SEMANTIC_WARNING');assert.equal(r.requiresEvidenceReview,true);
});
test('order, rounding, and routing changes are explicitly differentiated',()=>{
 const r=change(p=>{p.order.reverse();p.decimals=0;p.routes.Converter='Novo encaminhamento';});
 assert.deepEqual(r.categories,['RANKING_ORDER','DISPLAY','ROUTING']);assert.equal(r.cohortMode,'CUTOFF_COMPARISON');
});
test('criterion addition, removal, moving and reordering are visible',()=>{
 const r=change(p=>{p.criteria[0].pillar='alignment';p.criteria.pop();p.criteria.unshift({id:'new',pillar:'readiness',name:'Nova',weight:100,required:true,guidance:''});});
 assert.deepEqual(r.categories,['CALCULATION','EVIDENCE_SEMANTICS']);assert.deepEqual(r.affectedCriteria,['maturity','new','readiness']);
 assert.equal(change(p=>p.criteria.reverse()).categories.includes('CALCULATION'),true);
});
test('does not mutate methods or classify unchanged and naming-only proposals as recalculation',()=>{
 const before=JSON.stringify(base);const r=reviewMethodImpact(base,base);assert.deepEqual(r.categories,[]);assert.equal(r.cohortMode,'CUTOFF_COMPARISON');
 assert.deepEqual(change(p=>p.name='Outra versão').categories,['METADATA']);assert.equal(JSON.stringify(base),before);
});
