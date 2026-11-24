import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { cpus,totalmem,platform,release } from 'node:os';
import { writeFileSync } from 'node:fs';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2]);
const report={environment:{node:process.version,os:platform(),kernel:release(),cpus:cpus().length,cpu:cpus()[0]?.model,memoryBytes:totalmem(),postgres:(await ctx.root.query('SHOW server_version')).rows[0].server_version},method:'Banco descartável, dados sintéticos, HTTP autenticado, 1 aquecimento + 12 amostras por endpoint, 4 concorrentes; percentis nearest-rank descritivos, sem SLA de produção.',scenarios:[]};
const save=()=>writeFileSync(artifactPath('intelligence-benchmark.json'),JSON.stringify(report,null,2));
const stats=values=>{const s=[...values].sort((a,b)=>a-b),p=q=>Math.round(s[Math.ceil(q*s.length)-1]*100)/100;return {samples:s.length,p50:p(.5),p95:p(.95),p99:p(.99),min:s[0],max:s.at(-1)};};
try{
 const {cookie}=await ctx.session('lsnADMIN');
 for(const count of [100,1000,10000]){
  const seed=performance.now();
  await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) SELECT gen_random_uuid(),'bench-intel-'||i,'Empresa sintética '||i,'Benchmark','Município sintético' FROM generate_series(1,$1::int) i ON CONFLICT(external_id) DO NOTHING",[count]);
  await ctx.root.query("INSERT INTO workflow.company_opportunity(startup_id,title,created_by,owner_id,stage,priority) SELECT s.id,'Oportunidade benchmark '||i,'lsnADMIN','lsnADMIN',CASE WHEN i%2=0 THEN 'CONTACT' ELSE 'IDENTIFIED' END,'NORMAL' FROM adtis.startup s CROSS JOIN generate_series(1,5) i WHERE s.external_id LIKE 'bench-intel-%' AND NOT EXISTS(SELECT 1 FROM workflow.company_opportunity o WHERE o.startup_id=s.id)");
  await ctx.root.query("INSERT INTO workflow.company_intelligence_record(startup_id,kind,category,title,source,priority,state,assessment,owner_id) SELECT s.id,k,'Validação tecnológica',k||' benchmark','Dados sintéticos','NORMAL','OPEN','DECLARED','lsnADMIN' FROM adtis.startup s CROSS JOIN unnest(ARRAY['NEED','PARTNER']) k WHERE s.external_id LIKE 'bench-intel-%' AND NOT EXISTS(SELECT 1 FROM workflow.company_intelligence_record p WHERE p.startup_id=s.id AND p.kind=k)");
  await ctx.root.query("INSERT INTO workflow.opportunity_event(opportunity_id,before_stage,after_stage,reason,actor_id) SELECT o.id,'IDENTIFIED','CONTACT','Encaminhamento sintético de benchmark','lsnADMIN' FROM workflow.company_opportunity o JOIN adtis.startup s ON s.id=o.startup_id WHERE s.external_id LIKE 'bench-intel-%' AND o.stage='CONTACT' AND NOT EXISTS(SELECT 1 FROM workflow.opportunity_event e WHERE e.opportunity_id=o.id)");
  await ctx.root.query("INSERT INTO workflow.company_intelligence_event(record_id,after_value,reason,actor_id) SELECT p.id,to_jsonb(p),'Registro sintético de benchmark','lsnADMIN' FROM workflow.company_intelligence_record p JOIN adtis.startup s ON s.id=p.startup_id WHERE s.external_id LIKE 'bench-intel-%' AND NOT EXISTS(SELECT 1 FROM workflow.company_intelligence_event e WHERE e.record_id=p.id)");
  const sid=(await ctx.root.query("SELECT id FROM adtis.startup WHERE external_id='bench-intel-1'")).rows[0].id;
  const endpoints=[['portfolio','/workflow/intelligence?sector=Benchmark',x=>{assert.equal(x.companies,count);assert.equal(x.opportunities.total,count*5);assert.equal(x.strategic.openNeeds,count);assert.equal(x.strategic.potentialPartners,count);}],['insights','/workflow/startups/'+sid+'/insights',x=>assert.equal(x.openNeeds,1)],['csv','/workflow/startups/'+sid+'/intelligence-export?kind=OPPORTUNITIES',x=>assert.equal(x.count,5)]];
  const row={companies:count,opportunities:count*5,needs:count,partnerRelationships:count,seedMs:Math.round(performance.now()-seed),endpoints:{}};
  report.scenarios.push(row);
  for(const [name,path,check] of endpoints){
   const hit=async()=>{const t=performance.now();const r=await ctx.request(path,{cookie,expected:200});check(r.json);return performance.now()-t;};
   await hit();const values=[],cpu=process.cpuUsage(),mem=process.memoryUsage();
   for(let j=0;j<3;j++)values.push(...await Promise.all(Array.from({length:4},hit)));
   row.endpoints[name]={...stats(values),errorCount:0,nodeCpuMicros:process.cpuUsage(cpu),rssBefore:mem.rss,rssAfter:process.memoryUsage().rss};save();
  }
  const plan=await ctx.root.query("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT id,stage FROM workflow.company_opportunity WHERE startup_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100",[sid]);row.exampleQueryPlan=plan.rows[0]['QUERY PLAN'];save();
  console.log('INTELLIGENCE_BENCHMARK',JSON.stringify({companies:count,endpoints:row.endpoints}));
 }
 console.log('PASS_INTELLIGENCE_BENCHMARK: 100, 1000, 10000 companies and 50000 opportunities');
}catch(e){report.error=e.message;save();throw e;}finally{save();await ctx.close();}
