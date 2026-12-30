import test from "node:test";
import assert from "node:assert/strict";
import {configureIntegratedMode} from "../server/integrated-mode.mjs";
import {publishedCompanyRanking,internalRanking,historicalEvaluations} from "../shared/ranking.mjs";

test("integrated start selects real v2 even with stale local demo configuration", () => {
  const env={AUTH_MODE:"legacy",ADTIS_V2_ENABLED:"false",DEMO_MODE:"true",DB_HOST:"local"};
  configureIntegratedMode(env);
  assert.deepEqual(env,{AUTH_MODE:"admin",ADTIS_V2_ENABLED:"true",DEMO_MODE:"false",DB_HOST:"local"});
  const empty={};configureIntegratedMode(empty);
  assert.deepEqual(empty,{AUTH_MODE:"admin",ADTIS_V2_ENABLED:"true",DEMO_MODE:"false"});
});

const record=(startup_id,evaluation_id,final,extra={})=>({
  startup_id,evaluation_id,name:startup_id,method_version:1,created_at:"2026-01-01",
  approved_at:null,published_at:null,result:{complete:true,final,notes:{maturity:final},status:"Converter"},...extra
});
const published=(startup_id,evaluation_id,final,extra={})=>record(startup_id,evaluation_id,final,{
  approved_at:"2026-01-02",published_at:"2026-01-03",...extra
});
test("official rank excludes drafts and approved but unpublished results, retaining legitimate zero",()=>{
  const rows=publishedCompanyRanking([
    published("a","a1",70),record("a","a2",99,{created_at:"2026-02-01",in_review:true}),
    record("b","b1",95,{approved_at:"2026-01-02"}),published("c","c1",0),
    record("d",null,null,{method_version:null,result:{}})
  ]);
  assert.equal(rows.length,4);
  const get=id=>rows.find(r=>r.startupId===id);
  assert.equal(get("a").evaluationId,"a1");assert.equal(get("a").score,70);
  assert.equal(get("a").currentEvaluationId,"a2");assert.equal(get("a").currentEvaluationStatus,"IN_REVIEW");
  assert.equal(get("a").position,1);
  assert.equal(get("c").score,0);assert.equal(get("c").position,2);
  assert.equal(get("b").resultStatus,"OFFICIAL");
  for(const id of ["b","d"]){assert.equal(get(id).score,null);assert.equal(get(id).position,null);assert.equal(get(id).route,null);}
  assert.equal(get("d").resultStatus,"NOT_EVALUATED");
});
test("latest publication wins across versions, with ranks scoped by methodology",()=>{
  const old=published("a","a1",99);
  const newRow=published("a","a2",55,{method_version:2,created_at:"2026-02-01",approved_at:"2026-02-02",published_at:"2026-02-03",in_review:true});
  const source=[old,newRow,published("b","b1",80),published("c","c1",65,{method_version:2})];
  const rows=publishedCompanyRanking(source);
  assert.equal(rows.length,3);
  assert.equal(rows.find(r=>r.startupId==="a").evaluationId,"a2");
  assert.equal(rows.find(r=>r.startupId==="a").position,2);
  assert.equal(rows.find(r=>r.startupId==="b").position,1);
  assert.equal(rows.find(r=>r.startupId==="c").position,1);
  assert.equal(historicalEvaluations(source).length,4);
  assert.equal(internalRanking(source).length,4);
  assert.equal(newRow.in_review,true);
});
test("publication ties are deterministic, independent of input order",()=>{
  const source=[published("b","b1",60),published("a","a1",60)];
  assert.deepEqual(publishedCompanyRanking(source),publishedCompanyRanking([...source].reverse()));
  assert.equal(publishedCompanyRanking(source)[0].startupId,"a");
});

test("ranking compares consecutive publications only within the current methodology",()=>{
  const rows=publishedCompanyRanking([
    published("a","a-old",90,{method_version:1}),
    published("a","a2",64,{method_version:2,published_at:"2026-02-03"}),
    published("a","a3",69,{method_version:2,published_at:"2026-03-03"}),
    record("a","a4",99,{method_version:2,created_at:"2026-04-01",in_review:true}),
    published("b","b1",70)
  ]);
  const company=rows.find(row=>row.startupId==="a");
  assert.equal(company.currentEvaluationStatus,"IN_REVIEW");
  assert.equal(company.previousPublishedScore,64);
  assert.equal(company.scoreDelta,5);
  assert.equal(rows.find(row=>row.startupId==="b").scoreDelta,null);
});

test("position history uses the latest release of each visible company at each publication date",async()=>{
  const {publishedPositionHistory}=await import("../shared/ranking.mjs");
  assert.equal(typeof publishedPositionHistory,"function");
  const source=[
    published("a","a1",60),
    published("b","b1",70,{published_at:"2026-01-04"}),
    record("c","c1",99,{approved_at:"2026-01-02"}),
    published("b","b2",80,{method_version:2,published_at:"2026-01-05"}),
    published("a","a2",0,{method_version:2,published_at:"2026-01-06"}),
    published("c","c2",0,{method_version:2,published_at:"2026-01-06",created_at:"2025-12-31"}),
  ];
  const results=publishedPositionHistory(source,"a");
  assert.deepEqual(results.map(({date,evaluationId,position,score})=>[date,evaluationId,position,score]),[
    ["2026-01-06","a2",3,0],
    ["2026-01-05","a1",1,60],
    ["2026-01-04","a1",2,60],
    ["2026-01-03","a1",1,60],
  ]);
  assert.deepEqual(publishedPositionHistory([...source].reverse(),"a"),results);
  assert.deepEqual(publishedPositionHistory(source,"fora-da-carteira"),[]);
});

test("publication positions preserve PostgreSQL timestamps within a millisecond",async()=>{
  const {publishedPositionHistory}=await import("../shared/ranking.mjs");
  const source=[
    published("a","a",50,{published_at:"2026-01-03T19:25:00.123100+00:00"}),
    published("b","b",60,{published_at:"2026-01-03T19:25:00.123200+00:00"}),
  ];
  assert.deepEqual(publishedPositionHistory(source,"a").map(row=>row.position),[2,1]);
});

test('current evaluation retains PostgreSQL microsecond creation order',()=>{
 const source=[published('a','official',70),
  record('a','z-earlier',80,{created_at:'2026-02-01T00:00:00.123001Z'}),
  record('a','a-later',90,{created_at:'2026-02-01T00:00:00.123999Z',in_review:true})];
 for(const input of [source,[...source].reverse()]){
  const row=publishedCompanyRanking(input)[0];
  assert.equal(row.evaluationId,'official');
  assert.equal(row.currentEvaluationId,'a-later');
  assert.equal(row.currentEvaluationStatus,'IN_REVIEW');
 }
});
