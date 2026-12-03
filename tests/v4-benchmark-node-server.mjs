// Private benchmark harness; only launched by the disposable runner.
import http from 'node:http';
import pg from 'pg';
import assert from 'node:assert/strict';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {bodySha256Hex,canonicalV2String} from '../server/analytics/goEngineClient.mjs';
const secret=process.env.ADTIS_BENCH_SECRET;
assert.equal(process.env.ADTIS_BENCH_ISOLATED,'1');
const ca=process.env.ADTIS_BENCH_CA;
assert.match(ca||'',/-----BEGIN CERTIFICATE-----/);
const pool=new pg.Pool({host:'127.0.0.1',port:Number(process.env.ADTIS_BENCH_DB_PORT),user:'app_api',database:'adtis_v2_test',max:10,connectionTimeoutMillis:5000,application_name:'adtis-v4-durable-node',ssl:{ca,servername:'localhost',rejectUnauthorized:true}});
assert.equal((await pool.query('SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()')).rows[0]?.ssl,true);
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
let dbWriteDurationMs=0;
let inFlight=0,tail=Promise.resolve();const replay=new Set(),ring=[];
 const nodeServer=http.createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const raw=Buffer.concat(chunks).toString();
   const timestamp=String(req.headers['x-adtis-internal-ts'] || ''),nonce=String(req.headers['x-adtis-request-id'] || '');
   const canonical=canonicalV2String({method:req.method,path:req.url,rawQuery:'',timestampSec:timestamp,serviceId:req.headers['x-adtis-service'],requestId:nonce,actorId:req.headers['x-adtis-actor'],context:req.headers['x-adtis-context'],caps:req.headers['x-adtis-caps'],bodySha256:bodySha256Hex(raw)});
   const expected=createHmac('sha256',secret).update(canonical).digest(),actual=Buffer.from(String(req.headers['x-adtis-internal-sig'] || ''),'hex');
   if(actual.length!==expected.length || !timingSafeEqual(actual,expected) || Math.abs(Date.now()/1000-Number(timestamp))>60 || replay.has(nonce))return json(res,401,{});
   replay.add(nonce);
   if(req.method==='GET' && req.url==='/v1/metrics')return json(res,200,{db_write_duration_ms:dbWriteDurationMs,db_connections:pool.totalCount});
   if(req.method!=='POST' || req.url!=='/v1/events/ingest')return json(res,404,{});
   if(inFlight>=4)return json(res,429,{});
   const events=JSON.parse(raw).events;assert.equal(events.length,1);const event=events[0];
   inFlight++; const prior=tail;let release;tail=new Promise(r=>release=r);
   try{
    await prior;const started=performance.now();const c=await pool.connect();try{
     await c.query('BEGIN');
     const result=await c.query(`INSERT INTO analytics.events(event_id,event_name,schema_version,occurred_at,system,service,environment,session_id,user_id,page_id,trace_id,origin,properties) VALUES($1,$2,'1.0',$3,'adtis_principal','benchmark','staging',$4,'benchmark',$5,$1,'go_engine',$6::jsonb) ON CONFLICT(event_id) DO NOTHING`,[event.event_id,event.name,event.timestamp,event.session_id,event.route,JSON.stringify({category:event.category,module:event.module,duration_ms:0,status_code:0,metadata:null})]);
     await c.query('COMMIT');if(result.rowCount){ring.push(event);if(ring.length>200000)ring.shift();}return json(res,202,{accepted:result.rowCount,durability:'postgres_confirmed'});
    }catch(error){await c.query('ROLLBACK');throw error;}finally{dbWriteDurationMs+=performance.now()-started;c.release();}
   }finally{inFlight--;release();}
  }catch{json(res,503,{error:'PERSISTENCE_UNAVAILABLE'});}
 });
 await new Promise(r=>nodeServer.listen(0,'127.0.0.1',r));
process.send({url:`http://127.0.0.1:${nodeServer.address().port}`});
process.once('SIGTERM',async()=>{nodeServer.closeAllConnections();await new Promise(r=>nodeServer.close(r));await pool.end();process.exit(0);});
