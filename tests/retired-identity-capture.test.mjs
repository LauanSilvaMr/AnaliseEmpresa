import test from 'node:test';
import assert from 'node:assert/strict';
import {routeContract} from '../server/authorization.mjs';
import {handleV2} from '../server/v2.mjs';
import {pool} from '../server/repository.mjs';

const id='11111111-1111-4111-8111-111111111111';
const retired=[
 ['GET','/api/captacao/questionnaires'],['POST','/api/captacao/questionnaires'],
 ['GET',`/api/captacao/questionnaires/${id}/versions`],
 ['GET','/api/captacao/library'],['POST','/api/captacao/library'],
 ...['save','review','publish','duplicate'].map(action=>['POST',`/api/captacao/versions/${id}/${action}`]),
 ...['suspend','close','archive','invite'].map(action=>['POST',`/api/captacao/publications/${id}/${action}`]),
 ['GET','/api/v2/campaigns'],['POST','/api/v2/campaigns'],
];
test('retired capture administration has no route contract or handler',async()=>{
 const original=pool.connect;
 pool.connect=()=>{throw Error('retired routes must never access the database');};
 try{
  for(const [method,path] of retired){
   assert.equal(routeContract(`${method} ${path}`),null,`${method} ${path}`);
   assert.equal(await handleV2({path,req:{method,url:path,headers:{}},actor:{v2:true},bodyOf:()=>{throw Error('retired handler read body');},reply:()=>{throw Error('retired handler replied');}}),false,`${method} ${path}`);
  }
 }finally{pool.connect=original;}
});
test('shared child questions, linked journeys, submissions and documents retain authorization',()=>{
 assert.equal(routeContract('GET /api/analytics/child-questions').action,'questionnaire.read');
 assert.equal(routeContract('POST /api/analytics/child-questions').action,'questionnaire.manage');
 assert.equal(routeContract('GET /api/captacao/submissions').action,'captacao.read');
 assert.equal(routeContract(`POST /api/journey/submissions/${id}/decision`).action,'captacao.decide');
 assert.equal(routeContract(`POST /api/journey/interviews/${id}/complete`).action,'captacao.triage');
});
test('linked submission query binds its company filter under the existing authorization transaction',async()=>{
 const original=pool.connect,queries=[];
 pool.connect=async()=>({
  async query(sql,args){
   queries.push({sql,args});
   if(sql==='SELECT identity.actor() AS id')return {rows:[{id:'analyst'}]};
   return {rows:[]};
  },release(){},
 });
 try{
  let result;
  assert.equal(await handleV2({path:'/api/captacao/submissions',req:{method:'GET',url:'/api/captacao/submissions?startupId='+id,headers:{}},actor:{id:'analyst',v2:true,sessionHash:'test'},reply:(_res,status,data)=>{result={status,data};}}),true);
  assert.equal(result.status,200);
  assert.ok(queries.some(query=>query.sql.includes("require_any_permission('captacao.read')")));
  const read=queries.find(query=>query.sql.includes('FROM captacao.submission s'));
  assert.match(read.sql,/s\.startup_id=\$1/);
  assert.deepEqual(read.args,[id]);
  for(const query of ['startupId=bad','startupId='+id+'&startupId='+id,'unexpected=true']){
   await assert.rejects(handleV2({path:'/api/captacao/submissions',req:{method:'GET',url:'/api/captacao/submissions?'+query,headers:{}},actor:{v2:true}}),error=>error.code==='INVALID_FILTER');
  }
 }finally{pool.connect=original;}
});
