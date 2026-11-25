import test from 'node:test';
import assert from 'node:assert/strict';
import { evidenceCoverage } from '../shared/disec-evidence-coverage.mjs';

const method = {scale:[{value:0},{value:5}], criteria:[
 {id:'tech',pillar:'maturity',required:true}, {id:'market',pillar:'maturity',required:false},
 {id:'sus',pillar:'alignment',required:true}, {id:'intent',pillar:'readiness',required:true}
]};
const complete = id => ({id,value:0,justification:'justificativa',evidence:'referência'});
const payload = {scores:[complete('tech'),complete('sus'),complete('intent')],primaryVertical:'V4',verticalReason:'enquadramento',interviewDate:'2026-11-25',participants:'participante'};

test('zero confirmado conta como preenchido; opcional ausente não vira zero oficial',()=>{
 const r=evidenceCoverage(payload,method);
 assert.equal(r.coverage,75);assert.equal(r.requiredCoverage,100);assert.equal(r.status,'REQUIRED_COMPLETE');
 assert.equal(r.pillars.maturity.coverage,50);assert.deepEqual(r.gaps,[{id:'market',pillar:'maturity',required:false,missing:['score','justification','evidence']}]);
 assert.equal(r.verification,'NOT_ASSESSED');
});
test('faltas são explicáveis sem retornar textos nem inferir validação documental',()=>{
 const p={...payload,scores:[{id:'tech',value:5,justification:'private-secret',evidence:' '},complete('sus'),{...complete('intent'),value:3}]};
 const before=JSON.stringify(p);const r=evidenceCoverage(p,method);
 assert.equal(r.coverage,25);assert.equal(r.status,'REQUIRED_PENDING');
 assert.deepEqual(r.gaps.find(x=>x.id==='tech').missing,['evidence']);
 assert.deepEqual(r.gaps.find(x=>x.id==='intent').missing,['score']);
 assert.ok(!JSON.stringify(r).includes('private-secret'));assert.equal(JSON.stringify(p),before);
});
test('entrevista e vertical são requisitos separados de cobertura dos critérios',()=>{
 const r=evidenceCoverage({...payload,scores:method.criteria.map(c=>complete(c.id)),interviewDate:'2026-02-30',primaryVertical:'V99'},method);
 assert.equal(r.coverage,100);assert.equal(r.status,'REQUIRED_PENDING');assert.deepEqual(r.context,{vertical:false,interview:false});
});
test('snapshot inválido ou ausente não produz um indicador artificial',()=>{
 for(const [p,m] of [[null,method],[payload,null],[payload,{...method,criteria:[]}],[{...payload,scores:[complete('tech'),complete('tech')]},method],[{...payload,scores:[complete('other')]},method]]){
  assert.equal(evidenceCoverage(p,m).status,'UNAVAILABLE');assert.equal(evidenceCoverage(p,m).coverage,null);
 }
});
test('critério opcional preenchido e todos os requisitos completos',()=>{
 const r=evidenceCoverage({...payload,scores:method.criteria.map(c=>complete(c.id))},method);
 assert.equal(r.coverage,100);assert.equal(r.status,'COMPLETE');assert.equal(r.gaps.length,0);assert.equal(r.version,'coverage-v1');
});
test('um pilar sem critério utilizável impede sinalizar suficiência, mesmo sendo opcional',()=>{
 const optional={...method,criteria:method.criteria.map(c=>c.pillar==='readiness'?{...c,required:false}:c)};
 const r=evidenceCoverage({...payload,scores:payload.scores.filter(s=>s.id!=='intent')},optional);
 assert.equal(r.requiredCoverage,100);assert.equal(r.status,'REQUIRED_PENDING');assert.deepEqual(r.emptyPillars,['readiness']);
});
