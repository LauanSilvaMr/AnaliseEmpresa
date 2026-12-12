import test from 'node:test';import assert from 'node:assert/strict';import {hasGlobal,prepareMethod} from '../frontend/src/admin/admin.js';import {defaultMethod} from '../shared/disec-method.mjs';
test('admin capability requires internal global scope',()=>{const c={action:'methodology.manage',context:'INTERNAL',scope:{type:'GLOBAL'}};assert.equal(hasGlobal({activeContext:{type:'INTERNAL'},capabilities:[c]},c.action),true);assert.equal(hasGlobal({activeContext:{type:'ENTERPRISE'},capabilities:[c]},c.action),false);assert.equal(hasGlobal({activeContext:{type:'INTERNAL'},capabilities:[{...c,scope:{type:'STARTUP',id:'A'}}]},c.action),false);});
test('method draft accepts editable pillar weights summing 100 and valid per-pillar totals',()=>{assert.deepEqual(prepareMethod(defaultMethod),defaultMethod);const other=structuredClone(defaultMethod);other.weights={maturity:50,alignment:30,readiness:20};assert.deepEqual(prepareMethod(other).weights,other.weights);const wrong=structuredClone(defaultMethod);wrong.weights.maturity=50;assert.throws(()=>prepareMethod(wrong),/somar 100/);const bad=structuredClone(defaultMethod);bad.criteria[0].weight+=1;assert.throws(()=>prepareMethod(bad),/somar 100/);});

import {filterRanking} from '../shared/ranking-filters.mjs';
test('reports search honors accents, multiple terms and nullable city',()=>{const rows=[{name:'Saúde Digital',city:'Fortaleza'},{name:'Saúde Social',city:null}];assert.deepEqual(filterRanking(rows,{q:'saude fortaleza'}),[rows[0]]);assert.deepEqual(filterRanking(rows,{city:'fortaleza'}),[rows[0]]);assert.throws(()=>filterRanking(rows,{ids:'invalid'}));});

import {reportCompany} from '../frontend/src/admin/admin.js';
test('individual report links accept only a single valid company UUID',()=>{assert.equal(reportCompany('?empresa=00000000-0000-4000-8000-000000000001'),'00000000-0000-4000-8000-000000000001');assert.equal(reportCompany('?empresa=invalid'),null);assert.equal(reportCompany('?empresa=00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002'),null);});

import {historicalEvaluations,internalRanking} from '../shared/ranking.mjs';
test('historical report retains all snapshots and compares only published same-version company results',()=>{const source=[{evaluation_id:'e1',startup_id:'a',method_version:1,created_at:'2026-01-01',published_at:'2026-01-02',result:{complete:true,final:50}},{evaluation_id:'e2',startup_id:'a',method_version:1,created_at:'2026-02-01',published_at:'2026-02-02',result:{complete:true,final:60}},{evaluation_id:'draft',startup_id:'a',method_version:1,created_at:'2026-03-01',result:{complete:false}},{evaluation_id:'e3',startup_id:'a',method_version:2,created_at:'2026-04-01',published_at:'2026-04-02',result:{complete:true,final:70}},{evaluation_id:'e4',startup_id:'b',method_version:1,created_at:'2026-05-01',published_at:'2026-05-02',result:{complete:true,final:100}}];const all=historicalEvaluations(source);assert.equal(all.length,5);assert.equal(internalRanking(source).length,3);assert.equal(all.find(x=>x.evaluationId==='e2').scoreDelta,10);for(const id of ['e1','e3','e4','draft'])assert.equal(all.find(x=>x.evaluationId===id).scoreDelta,null);assert.equal(all.find(x=>x.evaluationId==='draft').score,null);assert.ok(all.every(x=>x.position===null));});

import {rankingSummary} from '../shared/ranking-filters.mjs';
test('historical dates use chronological ordering for PostgreSQL Date instances',()=>{const base={startup_id:'a',method_version:1};const source=[{...base,evaluation_id:'old',created_at:new Date('2026-01-05T00:00:00Z'),published_at:new Date('2026-01-05T00:00:00Z'),result:{complete:true,final:20}},{...base,evaluation_id:'new',created_at:new Date('2026-01-09T00:00:00Z'),published_at:new Date('2026-01-09T00:00:00Z'),result:{complete:true,final:80}}];const out=historicalEvaluations(source);assert.equal(out[0].evaluationId,'new');assert.equal(out[0].scoreDelta,60);});
test('report validates date ranges and UUIDs, aggregates null and zero separately',()=>{assert.throws(()=>filterRanking([],{since:'2026-11-23',until:'2026-11-22'}),/INVALID_DATE_RANGE/);assert.throws(()=>filterRanking([],{ids:'a'.repeat(36)}),/INVALID_IDS/);assert.deepEqual(rankingSummary([{methodVersion:1,score:null},{methodVersion:1,score:0},{methodVersion:1,score:80},{methodVersion:2,score:null}]),[{methodVersion:1,total:3,ranked:2,incomplete:1,average:40},{methodVersion:2,total:1,ranked:0,incomplete:1,average:null}]);});

import {createIntegrationMonitor} from '../server/integrations/status.mjs';
import {routeContract} from '../server/authorization.mjs';
test('monitor de integrações conta consultas e preserva dados privados e erros originais',async()=>{
 await (async(fn,assert)=>{
 assert(typeof fn==="function","missing integration monitor");
 let now=Date.parse("2026-11-23T12:00:00Z");
 const monitor=fn({clock:()=>now,environment:{EMAIL_PROVIDER:"resend",RESEND_API_KEY:"synthetic-key-not-returned",RESEND_FROM:"synthetic@example.invalid",ADTIS_DELIVERY_KEY:"synthetic-worker-value",APP_ORIGIN:"https://example.invalid"}});
 let s=monitor.snapshot();const find=(s,id)=>s.items.find(x=>x.id===id);
 assert(find(s,"cnpj").status==="UNVERIFIED"&&find(s,"cnpj").requests===0,"unverified availability");
 assert(find(s,"email").status==="CONFIG_PRESENT"&&find(s,"email").provider==="Resend","email config");
 assert(!JSON.stringify(s).includes("synthetic"),"configuration values leaked");
 assert(await monitor.observe("cep",async()=>({city:"fixture"})).then(x=>x.city)==="fixture","return value changed");
 now+=1000;
 for(const [status,code] of [[429,"CEP_RATE_LIMIT"],[503,"CEP_UNAVAILABLE"],[404,"CEP_NOT_FOUND"],[422,"INVALID_CEP"]]){
  const err=Object.assign(Error("synthetic provider body"),{status,code});let original=false;try{await monitor.observe("cep",async()=>{throw err})}catch(e){original=e===err}assert(original,"error changed");
 }
 s=monitor.snapshot();let c=find(s,"cep");
 assert(c.requests===5&&c.success===1&&c.rateLimited===1&&c.failures===1&&c.rejected===2,"classification");
 assert(c.status==="ERROR_OBSERVED"&&c.lastSuccessAt==="2026-11-23T12:00:00.000Z","latest provider signal");
 assert(!JSON.stringify(s).includes("synthetic provider body"),"raw error exposed");
 await monitor.observe("cep",async()=>({cached:true}));c=find(monitor.snapshot(),"cep");assert(c.status==="SUCCESS_OBSERVED"&&c.requests===6,"recovery");
 assert(find(monitor.snapshot(),"ai").status==="NOT_IMPLEMENTED","AI status");
 const no=fn({environment:{EMAIL_PROVIDER:"not-a-provider"},clock:()=>now}).snapshot();assert(find(no,"email").status==="CONFIG_INCOMPLETE"&&find(no,"email").provider==="Não reconhecido","unknown provider");
 assert(find(fn({environment:{EMAIL_PROVIDER:"resend",RESEND_API_KEY:"x"},clock:()=>now}).snapshot(),"email").status==="CONFIG_INCOMPLETE","incomplete config");
 assert(find(monitor.snapshot(),"cnpj").requests===0,"independent counters");
})(createIntegrationMonitor,(ok,message)=>assert.ok(ok,message));
});
test('diagnóstico de integrações exige permissão global de ambiente',()=>{assert.deepEqual(routeContract('GET /api/environment/integrations'),{action:'environment.read',startupId:null});});
test('alterar uma integração exige a permissão de Super Administrador',()=>{
 assert.deepEqual(routeContract('POST /api/environment/integrations'),{action:'superadmin.manage',startupId:null});
});
