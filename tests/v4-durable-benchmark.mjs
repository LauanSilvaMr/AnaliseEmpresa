// Controlled reference benchmark: both paths verify HMAC and acknowledge only a committed INSERT.
// Node is a comparison harness; Go uses the production binary. This is not production capacity testing.
import assert from 'node:assert/strict';
import {createServer as tcpServer} from 'node:net';
import http from 'node:http';
import {spawn,fork,execFileSync} from 'node:child_process';
import {randomBytes,randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import pg from 'pg';
import {disposableTarget} from './disposable-target.mjs';
import {artifactPath} from './artifacts.mjs';
import {signInternalHeaders,bodySha256Hex,canonicalV2String} from '../server/analytics/goEngineClient.mjs';
const target=disposableTarget(process.argv[2]); target.inspect();
const secret=randomBytes(32).toString('hex');
const sockets=new Set(),tunnels=new Set();
const proxy=tcpServer(socket=>{
 target.inspect(); sockets.add(socket);
 const tunnel=spawn('docker',['exec','-i',process.argv[2],'bash','-c','exec 3<>/dev/tcp/127.0.0.1/5432; cat <&3 & reader=$!; cat >&3; kill "$reader" 2>/dev/null; wait "$reader" 2>/dev/null'],{stdio:['pipe','pipe','ignore']});
 tunnels.add(tunnel); socket.pipe(tunnel.stdin);tunnel.stdout.pipe(socket);
 socket.on('error',()=>{});tunnel.stdin.on('error',()=>socket.destroy());
 socket.on('close',()=>{sockets.delete(socket);tunnel.kill();});
 tunnel.on('close',()=>{tunnels.delete(tunnel);socket.destroy();});
});
await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
const dbPort=proxy.address().port;
let pool,go,nodeServer,goPort,tlsDir;
const results=[];
const unsigned=http.createServer();await new Promise(r=>unsigned.listen(0,'127.0.0.1',r));goPort=unsigned.address().port;await new Promise(r=>unsigned.close(r));
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
const metrics=async(base)=>{const h=signInternalHeaders({secret,keyId:'default',serviceId:'adtis-bench',method:'GET',path:'/v1/metrics',actorId:'benchmark',context:'INTERNAL',caps:'superadmin.manage'});const r=await fetch(base+'/v1/metrics',{headers:h});return r.json();};
async function rss(pid){const raw=await readFile(`/proc/${pid}/status`,'utf8');return Number(raw.match(/^VmRSS:\s+(\d+)/m)?.[1] || 0)/1024;}
const cpuTicks=async(pid)=>{const stat=await readFile(`/proc/${pid}/stat`,'utf8');const v=stat.slice(stat.lastIndexOf(')')+2).split(' ');return Number(v[11])+Number(v[12]);};
const hz=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}).trim());
try{
 tlsDir=await mkdtemp(join(tmpdir(),'adtis-durable-tls-'));
 const cert=join(tlsDir,'server.crt'),key=join(tlsDir,'server.key');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
 const containerDir='/tmp/adtis-durable-tls';
 const docker=(...args)=>{target.inspect();return execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});};
 docker('exec',process.argv[2],'install','-d','-m','0700','-o','postgres','-g','postgres',containerDir);
 docker('cp',cert,process.argv[2]+':'+containerDir+'/server.crt');
 docker('cp',key,process.argv[2]+':'+containerDir+'/server.key');
 docker('exec',process.argv[2],'chown','postgres:postgres',containerDir+'/server.crt',containerDir+'/server.key');
 docker('exec',process.argv[2],'chmod','0600',containerDir+'/server.key');
 const sql=(...statements)=>docker('exec','-u','postgres',process.argv[2],'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','adtis_v2_test','-At',...statements.flatMap(s=>['-c',s])).trim();
 sql("ALTER SYSTEM SET ssl_cert_file TO '/tmp/adtis-durable-tls/server.crt'","ALTER SYSTEM SET ssl_key_file TO '/tmp/adtis-durable-tls/server.key'","ALTER SYSTEM SET ssl TO 'on'","SELECT pg_reload_conf()");
 let sslReady=false;
 for(let i=0;i<40;i++){if(sql('SHOW ssl')==='on'){sslReady=true;break;}await new Promise(r=>setTimeout(r,100));}
 assert.ok(sslReady,'disposable PostgreSQL TLS must be enabled');
 const ca=await readFile(cert,'utf8');
 pool=new pg.Pool({host:'127.0.0.1',port:dbPort,user:'app_api',database:'adtis_v2_test',max:10,connectionTimeoutMillis:5000,application_name:'adtis-v4-durable-verifier',ssl:{ca,servername:'localhost',rejectUnauthorized:true}});
 assert.equal((await pool.query('SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()')).rows[0]?.ssl,true);
 const binary=join(tlsDir,'go-benchmark');
 execFileSync('go',['build','-o',binary,'./cmd/server'],{cwd:'services/analytics-go',env:{...process.env,PATH:process.env.HOME+'/.local/go/bin:'+process.env.PATH},stdio:'inherit'});
 go=spawn(binary,[],{env:{PATH:process.env.PATH,NODE_ENV:'test',ANALYTICS_GO_PORT:String(goPort),ANALYTICS_GO_HOST:'127.0.0.1',ANALYTICS_GO_SECRET:secret,ANALYTICS_GO_REQUIRE_DB:'1',DB_CA_CERT:ca,DB_TLS_SERVERNAME:'localhost',ANALYTICS_GO_DATABASE_URL:`postgres://app_api@127.0.0.1:${dbPort}/adtis_v2_test?sslmode=verify-full&application_name=adtis-v4-durable-go`},stdio:['ignore','ignore','inherit']});
 const goUrl=`http://127.0.0.1:${goPort}`;
 let ready=false;
 for(let attempt=0;attempt<80;attempt++){try{const r=await fetch(goUrl+'/v1/ready',{signal:AbortSignal.timeout(500)});if(r.ok){const data=await r.json();if(data.ready===true&&data.storage_mode==='postgres'){ready=true;break;}}}catch{} if(go.exitCode!==null)throw Error('Go exited before benchmark');await new Promise(r=>setTimeout(r,100));}
 assert.ok(ready,'Go readiness');
 nodeServer=fork('tests/v4-benchmark-node-server.mjs',[],{env:{PATH:process.env.PATH,ADTIS_BENCH_ISOLATED:'1',ADTIS_BENCH_DB_PORT:String(dbPort),ADTIS_BENCH_SECRET:secret,ADTIS_BENCH_CA:ca},stdio:['ignore','ignore','inherit','ipc']});
 const nodeUrl=await new Promise((resolve,reject)=>{nodeServer.once('message',message=>resolve(message.url));nodeServer.once('exit',()=>reject(Error('Node harness exited before readiness')));nodeServer.once('error',reject);});
 const tlsProof=await pool.query("SELECT a.application_name,bool_and(s.ssl) AS tls,count(*)::int AS connections FROM pg_stat_activity a JOIN pg_stat_ssl s USING(pid) WHERE a.application_name IN ('adtis-v4-durable-go','adtis-v4-durable-node') GROUP BY a.application_name");
 assert.equal(tlsProof.rows.length,2,'both engines must connect through verified TLS');
 assert.ok(tlsProof.rows.every(row=>row.tls===true&&row.connections>0));
 console.log('DURABLE_BENCHMARK_TLS',JSON.stringify(tlsProof.rows));
 for(const concurrency of [1,4]){
  for(const [engine,base,pid] of [['Node reference',nodeUrl,nodeServer.pid],['Go production',goUrl,go.pid]]){
   const prefix=`bench-${engine.startsWith('Go')?'go':'node'}-${concurrency}-${randomUUID()}`;
   const send=async(index)=>{const bodyString=JSON.stringify({events:[{event_id:`${prefix}-${index}`,name:'benchmark_saved',category:'business',module:'benchmark',timestamp:new Date().toISOString(),session_id:'benchmark-session',actor_id:'benchmark',route:'/benchmark'}]});
    const headers=signInternalHeaders({secret,keyId:'default',serviceId:'adtis-bench',method:'POST',path:'/v1/events/ingest',actorId:'benchmark',context:'INTERNAL',caps:'superadmin.manage',bodyString});
    const start=performance.now();const r=await fetch(base+'/v1/events/ingest',{method:'POST',headers:{...headers,'content-type':'application/json'},body:bodyString,signal:AbortSignal.timeout(15000)});await r.arrayBuffer();return{ms:performance.now()-start,status:r.status};};
   for(let i=0;i<10;i++)assert.equal((await send('warmup-'+i)).status,202);
   const dbBefore=await metrics(base);
   const cpuBefore=await cpuTicks(pid),memBefore=await rss(pid),started=performance.now();let next=0;const samples=[];
   await Promise.all(Array.from({length:concurrency},async()=>{for(;;){const i=next++;if(i>=200)return;samples.push(await send(i));}}));
   const elapsed=(performance.now()-started)/1000,cpuSeconds=((await cpuTicks(pid))-cpuBefore)/hz;
   const latencies=samples.map(s=>s.ms).sort((a,b)=>a-b),quantile=q=>Number(latencies[Math.ceil(q*latencies.length)-1].toFixed(2));
   const committed=Number((await pool.query('SELECT count(*) FROM analytics.events WHERE event_id LIKE $1',[prefix+'-%'])).rows[0].count);
   assert.equal(committed,210,'every acknowledged event must survive in PostgreSQL');assert.ok(samples.every(s=>s.status===202));
   const dbAfter=await metrics(base);
   results.push({db_commit_round_trip_total_ms:Number((dbAfter.db_write_duration_ms-dbBefore.db_write_duration_ms).toFixed(2)),db_connections:dbAfter.db_connections,engine,concurrency,requests:200,p50_ms:quantile(.5),p95_ms:quantile(.95),p99_ms:quantile(.99),rps:Number((200/elapsed).toFixed(2)),cpu_seconds:cpuSeconds,cpu_percent:Number((cpuSeconds/elapsed*100).toFixed(2)),rss_before_mb:memBefore,rss_after_mb:await rss(pid),errors:samples.filter(s=>s.status!==202).length,persisted_including_warmup:committed});
   console.log('DURABLE_BENCHMARK',JSON.stringify(results.at(-1)));
  }
 }
 const report={tlsVerified:tlsProof.rows,scope:'Isolated loopback HTTP HMAC + one event + committed PostgreSQL transaction over certificate-verified TLS; Node reference harness vs production Go; 10 warmup + 200 measured per wave; concurrency 1 and 4; same Docker-exec database tunnel and pool max 10. CPU/RSS are measured in separate engine processes; generator and shared PostgreSQL tunnel are excluded from both. No capacity or production winner claim.',limitations:['short controlled lab run','Docker-exec tunnel affects absolute latency','SQL execution duration is not separately instrumented; latency includes SQL commit','no sustained load or SSE benchmark'],results,go_metrics:await metrics(goUrl)};
 await writeFile(artifactPath('durable-benchmark.json'),JSON.stringify(report,null,2));
 console.log('PASS DURABLE_BENCHMARK: four waves, all acknowledgements verified in isolated PostgreSQL');
}finally{
 if(go && go.exitCode===null){go.kill('SIGTERM');await new Promise(r=>go.once('exit',r));}
 if(nodeServer && nodeServer.exitCode===null){nodeServer.kill('SIGTERM');await new Promise(r=>nodeServer.once('exit',r));}
 try{await pool?.end();}finally{for(const socket of sockets)socket.destroy();for(const child of tunnels)child.kill();await new Promise(r=>proxy.close(r));if(tlsDir)await rm(tlsDir,{recursive:true,force:true});}
}
