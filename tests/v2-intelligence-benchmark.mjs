import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { cpus,totalmem,platform,release } from 'node:os';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { testRuntime } from './v2-test-runtime.mjs';
import { artifactPath } from './artifacts.mjs';
const ctx=await testRuntime(process.argv[2]);
const report={environment:{node:process.version,os:platform(),kernel:release(),cpus:cpus().length,cpu:cpus()[0]?.model,memoryBytes:totalmem(),postgres:(await ctx.root.query('SHOW server_version')).rows[0].server_version},method:'Banco descartável, dados sintéticos, HTTP autenticado, 1 aquecimento + 12 amostras por endpoint, 4 concorrentes; percentis nearest-rank descritivos, sem SLA de produção. 100/1.000/10.000 obrigatórios; 25.000/50.000 exploratórios, falhas registradas sem mascarar limitações.',scenarios:[]};
const save=()=>writeFileSync(artifactPath('intelligence-benchmark.json'),JSON.stringify(report,null,2));
async function storageSnapshot(){
 const result={};
 // This executor has no authority over the operational database.
 ctx.target.inspect();
 try{
  const raw=execFileSync('docker',['exec',process.argv[2],'df','-Pk','/var/lib/postgresql'],{encoding:'utf8'}).trim().split('\n').at(-1).trim().split(/\s+/);
  result.filesystem={sizeKiB:Number(raw[1]),usedKiB:Number(raw[2]),availableKiB:Number(raw[3])};
 }catch(e){result.filesystemUnavailable=e.code||'DF_FAILED';}
 try{result.database=(await ctx.root.query("SELECT pg_database_size(current_database())::text AS database_bytes,temp_files::text,temp_bytes::text FROM pg_stat_database WHERE datname=current_database()")).rows[0];}
 catch(e){result.databaseUnavailable=e.code||'PG_STATS_FAILED';}
 return result;
}
const stats=values=>{const s=[...values].sort((a,b)=>a-b),p=q=>Math.round(s[Math.ceil(q*s.length)-1]*100)/100;return {samples:s.length,p50:p(.5),p95:p(.95),p99:p(.99),min:s[0],max:s.at(-1)};};
try{
 const {cookie,digest}=await ctx.session('lsnADMIN');
 const config=(await ctx.root.query("SELECT proconfig FROM pg_proc WHERE oid='workflow.intelligence_portfolio(jsonb)'::regprocedure")).rows[0].proconfig;
 assert.ok(config.includes('plan_cache_mode=force_custom_plan'),'portfolio must preserve parameter-sensitive plans across repeated calls');
 report.functionConfig=config;
 for(const count of [100,1000,10000,25000,50000]){
  const row={companies:count,required:count<=10000,endpoints:{},status:'RUNNING'};report.scenarios.push(row);save();
  try{
  row.storageBefore=await storageSnapshot();save();
  const seed=performance.now();
  await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) SELECT gen_random_uuid(),'bench-intel-'||i,'Empresa sintética '||i,'Benchmark','Município sintético' FROM generate_series(1,$1::int) i ON CONFLICT(external_id) DO NOTHING",[count]);
  await ctx.root.query("INSERT INTO workflow.company_opportunity(startup_id,title,created_by,owner_id,stage,priority) SELECT s.id,'Oportunidade benchmark '||i,'lsnADMIN','lsnADMIN',CASE WHEN i%2=0 THEN 'CONTACT' ELSE 'IDENTIFIED' END,'NORMAL' FROM adtis.startup s CROSS JOIN generate_series(1,5) i WHERE s.external_id LIKE 'bench-intel-%' AND NOT EXISTS(SELECT 1 FROM workflow.company_opportunity o WHERE o.startup_id=s.id)");
  await ctx.root.query("INSERT INTO workflow.company_intelligence_record(startup_id,kind,category,title,source,priority,state,assessment,owner_id) SELECT s.id,k,'Validação tecnológica',k||' benchmark','Dados sintéticos','NORMAL','OPEN','DECLARED','lsnADMIN' FROM adtis.startup s CROSS JOIN unnest(ARRAY['NEED','PARTNER']) k WHERE s.external_id LIKE 'bench-intel-%' AND NOT EXISTS(SELECT 1 FROM workflow.company_intelligence_record p WHERE p.startup_id=s.id AND p.kind=k)");
  await ctx.root.query("INSERT INTO workflow.opportunity_event(opportunity_id,before_stage,after_stage,reason,actor_id) SELECT o.id,'IDENTIFIED','CONTACT','Encaminhamento sintético de benchmark','lsnADMIN' FROM workflow.company_opportunity o JOIN adtis.startup s ON s.id=o.startup_id WHERE s.external_id LIKE 'bench-intel-%' AND o.stage='CONTACT' AND NOT EXISTS(SELECT 1 FROM workflow.opportunity_event e WHERE e.opportunity_id=o.id)");
  await ctx.root.query("INSERT INTO workflow.company_intelligence_event(record_id,after_value,reason,actor_id) SELECT p.id,to_jsonb(p),'Registro sintético de benchmark','lsnADMIN' FROM workflow.company_intelligence_record p JOIN adtis.startup s ON s.id=p.startup_id WHERE s.external_id LIKE 'bench-intel-%' AND NOT EXISTS(SELECT 1 FROM workflow.company_intelligence_event e WHERE e.record_id=p.id)");
  row.storageAfterSeed=await storageSnapshot();save();
  const sid=(await ctx.root.query("SELECT id FROM adtis.startup WHERE external_id='bench-intel-1'")).rows[0].id;
  const endpoints=[['portfolio','/workflow/intelligence?sector=Benchmark',x=>{assert.equal(x.companies,count);assert.equal(x.opportunities.total,count*5);assert.equal(x.strategic.openNeeds,count);assert.equal(x.strategic.potentialPartners,count);}],['insights','/workflow/startups/'+sid+'/insights',x=>assert.equal(x.openNeeds,1)],['csv','/workflow/startups/'+sid+'/intelligence-export?kind=OPPORTUNITIES',x=>assert.equal(x.count,5)]];
  Object.assign(row,{opportunities:count*5,needs:count,partnerRelationships:count,seedMs:Math.round(performance.now()-seed)});
  // Capture the actual inner query, not only the opaque function call plan.
  // These substitutions are fixed synthetic benchmark constants, never request data.
  const definition=(await ctx.root.query("SELECT pg_get_functiondef('workflow.intelligence_portfolio(jsonb)'::regprocedure) def")).rows[0].def;
  const start=definition.indexOf('RETURN (WITH base AS MATERIALIZED('),end=definition.indexOf(';\nEND',start);
  assert.ok(start>=0&&end>start,'portfolio plan extraction');
  const variables={today:"(now() AT TIME ZONE 'America/Fortaleza')::date",filters:"'{\"sector\":\"Benchmark\"}'::jsonb",sector_filter:"'Benchmark'::text",city_filter:"''::text",vertical_filter:"''::text",route_filter:"''::text",trl_filter:"''::text",category_filter:"''::text",priority_filter:"''::text",owner_filter:"''::text",stage_filter:"''::text",from_date:"NULL::date",to_date:"NULL::date",global_startup:"true",global_workflow:"true",global_eval:"true",global_doc:"true"};
  const inner=definition.slice(start+'RETURN ('.length,end).slice(0,-1).replace(/'(?:''|[^'])*'|\b[a-z_][a-z_0-9]*\b/g,token=>Object.hasOwn(variables,token)?variables[token]:token);
  const inspectPlan=async(jit,analyze)=>{
   await ctx.root.query('BEGIN');
   try{
    await ctx.root.query('SET LOCAL ROLE app_migrator');
    await ctx.root.query("SET LOCAL statement_timeout='5s'");
    await ctx.root.query('SET LOCAL jit='+jit);
    await ctx.root.query("SELECT set_config('adtis.actor_id','lsnADMIN',true),set_config('adtis.session_hash',$1,true)",[digest]);
    const x=await ctx.root.query('EXPLAIN ('+(analyze?'ANALYZE,BUFFERS,':'')+'SETTINGS,FORMAT JSON) '+inner);
    return x.rows[0]['QUERY PLAN'];
   }catch(e){return {code:e.code,error:e.message};}finally{await ctx.root.query('ROLLBACK');}
  };
  row.plans={jitOn:await inspectPlan('on',false),jitOff:await inspectPlan('off',true)};
  row.direct={};for(const jit of ['on','off']){
   const start=performance.now();
   try{await ctx.sql('lsnADMIN',digest,async c=>{await c.query('SET LOCAL jit='+jit);const x=await c.query("SELECT workflow.intelligence_portfolio($1::jsonb) data",[JSON.stringify({sector:'Benchmark'})]);assert.equal(x.rows[0].data.companies,count);});row.direct[jit]={ms:performance.now()-start};}catch(e){row.direct[jit]={ms:performance.now()-start,code:e.code,error:e.message};}
  }
  console.log('INTELLIGENCE_QUERY_DIAGNOSTICS',JSON.stringify({companies:count,direct:row.direct,planOn:row.plans.jitOn?.[0]?.JIT,planOff:row.plans.jitOff?.[0]?.['Execution Time'],planError:row.plans.jitOff?.error}));save();
  for(const [name,path,check] of endpoints){
   const hit=async()=>{const t=performance.now();const r=await ctx.request(path,{cookie,expected:200});check(r.json);return performance.now()-t;};
   const values=[],failures=[],cpu=process.cpuUsage(),mem=process.memoryUsage(),started=performance.now();
   try{await hit();}catch(e){failures.push({phase:'warmup',message:e.message});}
   if(!failures.length)for(let j=0;j<3;j++){const batch=await Promise.allSettled(Array.from({length:4},hit));for(const x of batch)if(x.status==='fulfilled')values.push(x.value);else failures.push({phase:'measured',message:x.reason.message});}
   row.endpoints[name]={...(values.length?stats(values):{samples:0}),errorCount:failures.length,failures,throughputPerSecond:values.length/((performance.now()-started)/1000),nodeCpuMicros:process.cpuUsage(cpu),rssBefore:mem.rss,rssAfter:process.memoryUsage().rss};save();
   console.log('INTELLIGENCE_ENDPOINT',JSON.stringify({companies:count,name,...row.endpoints[name]}));
   if(row.required)assert.equal(failures.length,0,'benchmark '+name+' / '+count+' falhou');
  }
  // Additional sequential and two-client measurements; keep the original 12 / 4-client gate.
  row.additionalConcurrency={};
  for(const concurrency of (row.required?[1,2]:[])){
   const started=performance.now(),values=[];for(let j=0;j<4;j++){const batch=await Promise.all(Array.from({length:concurrency},async()=>{const t=performance.now();const result=await ctx.request('/workflow/intelligence?sector=Benchmark',{cookie,expected:200});assert.equal(result.json.companies,count);return performance.now()-t;}));values.push(...batch);}
   row.additionalConcurrency[concurrency]={...stats(values),throughputPerSecond:values.length/((performance.now()-started)/1000),errorCount:0};save();
  }
  const plan=await ctx.root.query("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT id,stage FROM workflow.company_opportunity WHERE startup_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100",[sid]);row.exampleQueryPlan=plan.rows[0]['QUERY PLAN'];save();
  row.storageAfterLoad=await storageSnapshot();
  row.status=Object.values(row.endpoints).some(x=>x.errorCount)?'LIMITATION':'PASS';save();
  console.log('INTELLIGENCE_BENCHMARK',JSON.stringify({companies:count,status:row.status,endpoints:row.endpoints}));
  }catch(e){row.status='FAILED';row.error=e.message;row.storageAtFailure=await storageSnapshot().catch(()=>({unavailable:true}));save();if(row.required)throw e;console.log('INTELLIGENCE_OPTIONAL_LIMITATION',JSON.stringify({companies:count,error:e.message}));}
 }
 console.log('PASS_INTELLIGENCE_BENCHMARK: required scenarios 100, 1000, 10000 companies and 50000 opportunities');
 console.log('INTELLIGENCE_CAPACITY_SUMMARY',JSON.stringify(report.scenarios.map(({companies,status,required})=>({companies,status,required}))));
}catch(e){report.error=e.message;save();throw e;}finally{save();await ctx.close();}
