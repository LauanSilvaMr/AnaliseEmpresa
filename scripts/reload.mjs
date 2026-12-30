#!/usr/bin/env node
/** Linux local: restart ADTIS V4, without touching another checkout. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { parseEnv } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { validateSecretEntropy } from '../server/analytics/goEngineClient.mjs';
import { inspectEmailConfiguration } from '../server/integrations/email-preflight.mjs';
import { validateMailOrigin } from '../server/email-origin.mjs';
import { captureProcessIdentity, matchesProcessIdentity } from './process-ownership.mjs';
import { migrationNames } from './migration-catalog.mjs';
import { analyticsMigrations } from './migrate-analytics.mjs';
import { processIdentity, sameProcess, assertPortFree, waitForReady, isFreshHeartbeat, resolveDbEnv } from './reload-runtime.mjs';

const ROOT=fs.realpathSync(path.resolve(import.meta.dirname,'..'));
const RUNTIME_DIR=path.join(ROOT,'.local','runtime');
const GO_BIN=path.join(ROOT,'services','analytics-go','bin','analytics-go');
const WORKER_STATUS=path.join(RUNTIME_DIR,'worker-status.json');
const specs={go:{cmd:GO_BIN,args:[]},node:{cmd:process.execPath,args:[path.join(ROOT,'server/start.mjs')]},worker:{cmd:process.execPath,args:[path.join(ROOT,'scripts/delivery-worker.mjs')]}};
const pidFile=name=>path.join(RUNTIME_DIR,`${name}.pid`);
const logFile=name=>path.join(RUNTIME_DIR,`${name}.log`);
const flags=new Set(process.argv.slice(2));
const starting=[];
let lockRecord;

function readJson(file) { try {return JSON.parse(fs.readFileSync(file,'utf8'));} catch {return null;} }
function safeCode(err) { return /^[A-Z0-9_]+$/.test(err?.code || '') ? err.code : (err?.name || 'ERROR'); }
function envConfig() {
  const file=path.join(ROOT,'.env.local');
  const env=resolveDbEnv({... (fs.existsSync(file)?parseEnv(fs.readFileSync(file,'utf8')):{}),...process.env},ROOT);
  env.ANALYTICS_GO_HOST ||= '127.0.0.1';
  env.ANALYTICS_GO_PORT ||= '3105';
  env.PORT ||= '3000';
  env.HOST ||= '127.0.0.1';
  env.APP_ORIGIN ||= `http://localhost:${env.PORT}`;
  const probeHost=env.ANALYTICS_GO_HOST==='0.0.0.0'?'127.0.0.1':env.ANALYTICS_GO_HOST;
  env.ANALYTICS_GO_URL ||= `http://${probeHost}:${env.ANALYTICS_GO_PORT}`;
  env.ANALYTICS_GO_REQUIRE_DB ||= '1';
  return env;
}
function ensureConfig(env) {
  validateMailOrigin(env.APP_ORIGIN, env);
  if (env.NODE_ENV==='production' || env.VERCEL==='1' || env.RAILWAY_ENVIRONMENT_ID) throw new Error('RELOAD_LOCAL_ONLY: use o supervisor de produção.');
  if (!['127.0.0.1','localhost','0.0.0.0'].includes(env.HOST)) throw new Error('NODE_LOCAL_HOST_REQUIRED');
  if (!['127.0.0.1','localhost','0.0.0.0'].includes(env.ANALYTICS_GO_HOST)) throw new Error('GO_LOCAL_HOST_REQUIRED');
  const expected=`http://${env.ANALYTICS_GO_HOST==='0.0.0.0'?'127.0.0.1':env.ANALYTICS_GO_HOST}:${env.ANALYTICS_GO_PORT}`;
  if (env.ANALYTICS_GO_URL.replace(/\/$/,'')!==expected) throw new Error('GO_URL_MISMATCH: reload local exige URL do processo iniciado.');
  if (env.ANALYTICS_GO_DATABASE_URL) throw new Error('GO_DATABASE_URL_OVERRIDE: reload local usa DB_* para garantir o mesmo banco do Node.');
  if (env.ANALYTICS_GO_REQUIRE_DB!=='1' || env.ANALYTICS_GO_DB_SSL_DISABLE==='1') throw new Error('GO_DATABASE_TLS_REQUIRED');
  if (env.DB_APP_USER!=='app_api') throw new Error('GO_DB_ROLE_MISMATCH: Node usa app_api.');
  for (const key of ['DB_APP_PASSWORD','DB_AUTH_PASSWORD']) if (!env[key]) throw new Error(`${key}_REQUIRED`);
  if (!env.DB_CA_CERT && !fs.existsSync(env.DB_CA_PATH)) throw new Error('DB_CA_PATH_NOT_FOUND: configure a CA do PostgreSQL desta instalação.');
  const secretFile=path.join(RUNTIME_DIR,'go-hmac.secret');
  if (env.ANALYTICS_GO_SECRET===undefined || env.ANALYTICS_GO_SECRET==='') {
    // A first local boot may provision its own key; existing keys are never rotated.
    if (fs.existsSync(secretFile)) env.ANALYTICS_GO_SECRET=fs.readFileSync(secretFile,'utf8').trim();
    else {
      const secret=crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretFile,secret+'\n',{flag:'wx',mode:0o600});
      env.ANALYTICS_GO_SECRET=secret;
    }
  }
  if (!validateSecretEntropy(env.ANALYTICS_GO_SECRET)) throw new Error('STRONG_HMAC_SECRET_REQUIRED: segredo existente inválido; não foi substituído.');
}
function connection(env,user,password) {
  const ca=env.DB_CA_CERT?.replaceAll('\\n','\n')||fs.readFileSync(env.DB_CA_PATH,'utf8');
  return {host:env.DB_HOST,port:Number(env.DB_PORT),database:env.DB_NAME,user,password,
    ssl:{ca,rejectUnauthorized:true,...(env.DB_TLS_SERVERNAME?{servername:env.DB_TLS_SERVERNAME}:{})},
    connectionTimeoutMillis:4000,statement_timeout:4000,query_timeout:5000};
}
async function withDb(env,user,password,fn) {
  let client;
  try { client=new pg.Client(connection(env,user,password)); await client.connect(); return await fn(client); }
  catch (err) { if (err?.message?.startsWith('ADTIS_')) throw err; throw new Error(`POSTGRES_${safeCode(err)} (role=${user})`); }
  finally { if(client) await client.end().catch(()=>{}); }
}
async function inspectDb(env,{catalog=false}={}) {
  const result=await withDb(env,'app_api',env.DB_APP_PASSWORD,async client=>{
    const {rows:[info]}=await client.query(`SELECT current_database() AS db, version() AS version, coalesce((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false) AS tls`);
    if (!info.tls) throw new Error('ADTIS_POSTGRES_TLS_REQUIRED');
    if (catalog) {
      const {rows}=await client.query('SELECT version FROM adtis.schema_migration');
      const missing=migrationNames.filter(v=>!rows.some(r=>r.version===v));
      if(missing.length) throw new Error(`ADTIS_MAIN_MIGRATIONS_PENDING (${missing.join(', ')}); execute npm run db:migrate após conferir o destino.`);
      await client.query('SELECT seq FROM analytics.events LIMIT 1');
    }
    return info;
  });
  if (catalog) {
    await withDb(env,'app_auth',env.DB_AUTH_PASSWORD,c=>c.query('SELECT 1'));
    const getCatalog=async c=>{
      const {rows}=await c.query('SELECT version FROM analytics.schema_migrations');
      const missing=analyticsMigrations.filter(v=>!rows.some(r=>r.version===v));
      if(missing.length) throw new Error(`ADTIS_ANALYTICS_MIGRATIONS_PENDING (${missing.join(', ')}); execute npm run db:migrate:analytics após conferir o destino.`);
    };
    if(env.DB_ADMIN_USER&&env.DB_ADMIN_PASSWORD) await withDb(env,env.DB_ADMIN_USER,env.DB_ADMIN_PASSWORD,getCatalog);
    else {
      try {await withDb(env,'app_api',env.DB_APP_PASSWORD,getCatalog);}
      catch(err){if(err.message.startsWith('ADTIS_'))throw err;throw new Error('ADTIS_ANALYTICS_CATALOG_UNVERIFIED: informe credenciais administrativas locais ou conceda leitura autorizada do catálogo.');}
    }
  }
  return result;
}
function readRecord(name){return readJson(pidFile(name));}
function expectedProcess(name) { const spec=specs[name]; return {root:ROOT,argv:[spec.cmd,...spec.args]}; }
function owned(name) {return matchesProcessIdentity(readRecord(name),expectedProcess(name));}
async function stopOne(name) {
  const record=readRecord(name);
  if(typeof record==='number'&&processIdentity(record)) throw new Error(`LEGACY_PID_UNVERIFIED ${name} PID=${record}: confira o processo e encerre-o manualmente.`);
  const expected=expectedProcess(name);
  if(matchesProcessIdentity(record,expected)){
    process.kill(record.pid,'SIGTERM');
    const until=Date.now()+12000;
    while(matchesProcessIdentity(record,expected)&&Date.now()<until) await sleep(100);
    if(matchesProcessIdentity(record,expected)) throw new Error(`STOP_TIMEOUT ${name} PID=${record.pid}: não foi forçado SIGKILL.`);
  } else if(processIdentity(record?.pid)) {
    throw new Error(`PROCESS_OWNERSHIP_UNCONFIRMED ${name} PID=${record.pid}: confira manualmente.`);
  }
  fs.rmSync(pidFile(name),{force:true});
}
async function stopAll(){for(const name of ['worker','node','go']) await stopOne(name);}
function acquireLock(){
  const file=path.join(RUNTIME_DIR,'reload.lock');
  lockRecord=processIdentity(process.pid);
  if(!lockRecord)throw new Error('PROCESS_IDENTITY_UNAVAILABLE');
  try{fs.writeFileSync(file,JSON.stringify(lockRecord),{flag:'wx',mode:0o600});}
  catch(err){if(err.code!=='EEXIST')throw err;throw new Error('RELOAD_LOCKED: outra operação em andamento ou lock residual; confira .local/runtime/reload.lock antes de removê-lo.');}
}
async function launch(name,env){
  const spec=specs[name];
  const fd=fs.openSync(logFile(name),'w',0o600);
  let child;
  const instance=crypto.randomUUID();
  try{child=spawn(spec.cmd,spec.args,{cwd:ROOT,env:{...env,ADTIS_RUNTIME_INSTANCE:instance},detached:true,stdio:['ignore',fd,fd]});await once(child,'spawn');}
  finally{fs.closeSync(fd);}
  let record;
  for(let i=0;i<20;i++){
    record=captureProcessIdentity(child.pid,{...expectedProcess(name),instance});
    if(record)break;
    if(child.exitCode!==null||child.signalCode!==null)break;
    await sleep(25);
  }
  if(!record){child.kill();throw new Error(`${name} PROCESS_OWNERSHIP_UNCONFIRMED. ${logFile(name)}`);}
  fs.writeFileSync(pidFile(name),JSON.stringify(record)+'\n',{mode:0o600});
  starting.push(name);child.unref();return record.pid;
}
async function fetchStatus(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(2000)});const data=await r.json().catch(()=>null);return {ok:r.ok,status:r.status,data};}catch{return {ok:false,status:0,data:null};}}
const goAccept=s=>s.ok&&s.data?.ready===true&&s.data?.storage_mode==='postgres';
const nodeAccept=s=>s.ok&&s.data?.status==='ok'&&s.data?.tlsVerified===true;
async function nodeProbe(env){const host=env.HOST==='0.0.0.0'?'127.0.0.1':env.HOST;const health=await fetchStatus(`http://${host}:${env.PORT}/api/health`);const ready=await fetchStatus(`http://${host}:${env.PORT}/api/readiness`);return {...health,ok:nodeAccept(health)&&ready.ok&&ready.data?.ready===true};}
function logHint(name){
  // Do not echo log lines (which may contain DB addresses or credentials).
  const allowed=['adtis_analytics_go_security_config_error','adtis_analytics_go_postgres_init_failed','adtis_analytics_go_recovery_warning','adtis_analytics_go_recovery_failed','adtis_analytics_go_fatal','DELIVERY_QUEUE_UNAVAILABLE','DELIVERY_WORKER_STATUS_UNAVAILABLE'];
  let found=[];try{const raw=fs.readFileSync(logFile(name),'utf8');found=allowed.filter(v=>raw.includes(v));}catch{}
  return `Eventos: ${found.join(', ')||'não classificados'}. Log: ${logFile(name)}`;
}
function timeout(env){const n=Number(env.ADTIS_RELOAD_TIMEOUT_MS||15000);if(!Number.isSafeInteger(n)||n<1000||n>120000)throw new Error('INVALID_RELOAD_TIMEOUT');return n;}
async function ready(name,url,accept,env){return waitForReady({label:name,timeoutMs:timeout(env),alive:()=>owned(name),probe:()=>fetchStatus(url),accept,detail:()=>logHint(name)});}
function workerExpected(env){return env.DISABLE_EMAIL_WORKER!=='1'&&inspectEmailConfiguration(env).status==='CONFIGURED';}
async function status(env){
  const [g,n,db]=await Promise.all([fetchStatus(`${env.ANALYTICS_GO_URL}/v1/ready`),nodeProbe(env),inspectDb(env,{catalog:true}).catch(e=>({error:e.message}))]);
  const w=readJson(WORKER_STATUS);const expected=workerExpected(env);const workerOk=owned('worker')&&isFreshHeartbeat(w);
  console.log(`GO: ${owned('go')?(goAccept(g)?'READY':'DEGRADED'):'STOPPED/EXTERNAL'} HTTP=${g.status}`);
  console.log(`NODE: ${owned('node')?(nodeAccept(n)?'READY':'DEGRADED'):'STOPPED/EXTERNAL'} HTTP=${n.status}`);
  console.log(`POSTGRESQL: ${db.error?'UNAVAILABLE: '+db.error:'READY (TLS e catálogos conferidos)'}`);
  console.log(`WORKER: ${workerOk?'READY':expected?'UNAVAILABLE':owned('worker')?'DEGRADED':'STOPPED (não configurado/desabilitado)'} | preflight=${inspectEmailConfiguration(env).status}`);
  return owned('go')&&goAccept(g)&&owned('node')&&nodeAccept(n)&&!db.error&&(!expected||workerOk)&&(env.DISABLE_EMAIL_WORKER==='1'||!['CONFIG_INVALID','CONFIG_INCOMPLETE'].includes(inspectEmailConfiguration(env).status));
}
async function main(){
  const env=envConfig();
  if(flags.has('--status')){process.exitCode=await status(env)?0:1;return;}
  fs.mkdirSync(RUNTIME_DIR,{recursive:true,mode:0o700});acquireLock();
  try{
    if(flags.has('--stop')){await stopAll();console.log('ADTIS V4: processos desta instalação encerrados.');return;}
    ensureConfig(env);timeout(env);
    const email=inspectEmailConfiguration(env);
    if(env.DISABLE_EMAIL_WORKER!=='1'&&['CONFIG_INVALID','CONFIG_INCOMPLETE'].includes(email.status))throw new Error(`EMAIL_${email.status}: execute npm run email:preflight.`);
    await inspectDb(env,{catalog:!flags.has('--migrate')});
    await stopAll();
    if(flags.has('--build')||!fs.existsSync(GO_BIN))execFileSync('npm',['run','go:build'],{cwd:ROOT,env,stdio:'inherit'});
    if(flags.has('--build')||!fs.existsSync(path.join(ROOT,'dist','index.html')))execFileSync('npm',['run','build'],{cwd:ROOT,env,stdio:'inherit'});
    await assertPortFree(env.ANALYTICS_GO_HOST,env.ANALYTICS_GO_PORT);
    await assertPortFree(env.HOST,env.PORT);
    if(flags.has('--migrate')){
      if(!env.DB_ADMIN_USER||!env.DB_ADMIN_PASSWORD)throw new Error('DB_ADMIN_CREDENTIALS_REQUIRED_FOR_MIGRATION');
      execFileSync(process.execPath,['scripts/migrate-all.mjs'],{cwd:ROOT,env,stdio:'inherit'});
      await inspectDb(env,{catalog:true});
    }
    const go=await launch('go',env);await ready('go',`${env.ANALYTICS_GO_URL}/v1/ready`,goAccept,env);
    const node=await launch('node',{...env,ADTIS_EMBEDDED_EMAIL_WORKER:'0'});await waitForReady({label:'node',timeoutMs:timeout(env),alive:()=>owned('node'),probe:()=>nodeProbe(env),accept:nodeAccept,detail:()=>logHint('node')});
    if(workerExpected(env)){
      fs.rmSync(WORKER_STATUS,{force:true});await launch('worker',{...env,ADTIS_WORKER_STATUS_FILE:WORKER_STATUS});
      await waitForReady({label:'worker',timeoutMs:timeout(env),alive:()=>owned('worker'),probe:async()=>({ok:isFreshHeartbeat(readJson(WORKER_STATUS)),status:0}),detail:()=>logHint('worker')});
    }else console.log(`WORKER NÃO ATIVADO: ${inspectEmailConfiguration(env).status}`);
    console.log(`ADTIS V4: Go PID=${go}, Node PID=${node}, painel ${env.APP_ORIGIN}`);
    if(!await status(env))throw new Error('FINAL_STATUS_NOT_READY');
  }catch(err){for(const name of [...starting].reverse())await stopOne(name).catch(()=>{});throw err;}
  finally{const file=path.join(RUNTIME_DIR,'reload.lock');if(sameProcess(readJson(file),ROOT)&&readJson(file)?.pid===process.pid)fs.rmSync(file,{force:true});}
}
main().catch(err=>{console.error('RELOAD_ERROR:',err.message);process.exitCode=1;});
