import test from 'node:test';
import assert from 'node:assert/strict';
import { simulatePublishedPortfolio, PortfolioImpactError } from '../server/disec-portfolio-api.mjs';

const config = {weights:{maturity:40,alignment:40,readiness:20}};
const actor = {id:'synthetic',v2:true};
const body = {baseVersion:3,config,filters:{sector:'Saúde',since:'2026-11-01',until:'2026-11-30'}};
const data = [
 {evaluationId:'a',methodVersion:3,resultStatus:'PUBLISHED',sector:'Saúde',publicationAt:'2026-11-30T23:59:59Z',route:'Converter',pillars:{maturity:65,alignment:80}},
 {evaluationId:'b',methodVersion:3,resultStatus:'PUBLISHED',sector:'Saúde',publicationAt:'2026-10-31T23:59:59Z'},
 {evaluationId:'c',methodVersion:4,resultStatus:'PUBLISHED',sector:'Saúde',publicationAt:'2026-11-01T00:00:00Z'},
 {evaluationId:'d',methodVersion:3,resultStatus:'IN_REVIEW',sector:'Saúde',publicationAt:null},
 {evaluationId:'e',methodVersion:3,resultStatus:'PUBLISHED',sector:'Outro',publicationAt:'2026-11-15T00:00:00Z'},
];
const harness = ({deny=false, missing=false}={}) => {
 const calls=[], engines=[];
 return {calls,engines,dependencies:{
  validateMethod:v=>v,project:rows=>rows,filter:(rows,filters)=>rows.filter(r=>!filters.sector||r.sector===filters.sector),
  transaction:async (who,fn)=>{assert.equal(who,actor);return fn({query:async (sql,args)=>{
   calls.push([sql,args]);
   if(sql.includes('require_permission')){if(deny)throw Error('FORBIDDEN');return {rows:[]};}
   if(sql.includes('disec_method'))return {rows:missing?[]:[{config}]};
   if(sql.includes('ranking_source'))return {rows:[{items:data}]};
   throw Error('unexpected SQL');
  }});},
  engine:async input=>{engines.push(input);return {registros_lidos:input.rows.length};}
 }};
};

test('loads authoritative reference and authorized publications, filters on UTC publication date',async()=>{
 const h=harness();const result=await simulatePublishedPortfolio(actor,body,h.dependencies);
 assert.deepEqual(h.calls.slice(0,3).map(c=>c[1][0]),['methodology.simulate','methodology.read','reports.read']);
 assert.deepEqual(h.calls[3][1],[3]);assert.deepEqual(h.calls[4][1],['reports.read']);
 assert.equal(h.engines[0].baseline,config);
 assert.deepEqual(h.engines[0].rows.map(r=>r.evaluationId),['a','c']);
 assert.equal(result.source,'CURRENT_AUTHORIZED_PORTFOLIO');assert.equal(result.engine,'PYTHON');
 assert.ok(h.calls.every(([sql])=>/^SELECT /i.test(sql)));
});

test('forbids legacy contexts, invalid dates, client-supplied snapshots and unapproved pillar weights before accessing data',async()=>{
 const h=harness();
 for(const [a,b] of [[{v2:false},body],[actor,{...body,rows:[]}],[actor,{...body,filters:{since:'2026-02-30'}}],[actor,{...body,filters:{since:'2026-12-01',until:'2026-11-01'}}],[actor,{...body,config:{weights:{maturity:20,alignment:60,readiness:20}}}]]){
  await assert.rejects(simulatePublishedPortfolio(a,b,h.dependencies),PortfolioImpactError);
 }
 assert.equal(h.calls.length,0);assert.equal(h.engines.length,0);
});

test('authorization errors and missing institutional reference never invoke the engine',async()=>{
 const denied=harness({deny:true});await assert.rejects(simulatePublishedPortfolio(actor,body,denied.dependencies),/FORBIDDEN/);assert.equal(denied.engines.length,0);
 const missing=harness({missing:true});await assert.rejects(simulatePublishedPortfolio(actor,body,missing.dependencies),e=>e.code==='IMPACT_REFERENCE_NOT_FOUND');assert.equal(missing.engines.length,0);
});

test('engine errors map to safe HTTP messages without subprocess output',async()=>{
 const h=harness();h.dependencies.engine=async()=>{throw Error('secret-private-process-output');};
 await assert.rejects(simulatePublishedPortfolio(actor,body,h.dependencies),e=>e.status===503&&e.code==='IMPACT_EXECUTION_FAILED'&&!e.message.includes('secret'));
});
