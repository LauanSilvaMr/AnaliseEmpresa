import {artifactPath} from './artifacts.mjs';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID,createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { disposableTarget } from './disposable-target.mjs';
import { internalRanking } from '../shared/ranking.mjs';
const target=disposableTarget(process.argv[2]);
target.inspect();
Object.assign(process.env,{NODE_ENV:'test',AUTH_MODE:'admin',ADTIS_V2_ENABLED:'true',DB_HOST:'never-connect.invalid',DB_NAME:'never_connect',DB_APP_PASSWORD:randomBytes(32).toString('hex'),DB_AUTH_PASSWORD:randomBytes(32).toString('hex'),APP_ORIGIN:'http://127.0.0.1'});
const {useDisposableDatabaseForTests}=await import('../server/repository.mjs');
const {createApp}=await import('../server/app.mjs');
const runtime=target.pool();
useDisposableDatabaseForTests(runtime);
const root=await target.client(), api=await target.client('app_api'),auth=await target.client('app_auth');
const results=[];
await root.query('SET search_path=adtis,pg_catalog,pg_temp');
let server;
const record=(id,status,evidence)=>{ results.push({id,status,evidence});console.log('AUDIT',id,status,JSON.stringify(evidence)); };
async function asActor(uid,digest,fn){
  await api.query('BEGIN');
  try {
    await api.query("SELECT set_config('adtis.actor_id',$1,true),set_config('adtis.session_hash',$2,true)",[uid,digest]);
    const r=await fn(api); await api.query('COMMIT');return r;
  } catch(e){ await api.query('ROLLBACK');throw e; }
}
async function session(uid,context='INTERNAL'){
  const token=randomBytes(32).toString('hex'), digest=createHash('sha256').update(token).digest('hex');
  await root.query("INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[digest,uid]);
  // Fully authenticated synthetic sessions isolate authorization/projection checks from MFA admission.
  await root.query('INSERT INTO identity.session_security(token_hash,active_context,recent_auth_at,password_verified_at,factor_level,mfa_verified_at) VALUES($1,$2,now(),now(),CASE WHEN identity.mfa_needed($3) THEN 2 ELSE 1 END,CASE WHEN identity.mfa_needed($3) THEN now() END)',[digest,context,uid]);
  return {cookie:'adtis_session='+token,digest};
}
try {
  const dates=(await root.query("SELECT timestamptz '2026-01-07 12:00:00+00' older,timestamptz '2026-01-13 12:00:00+00' newer")).rows[0];
  assert.ok(dates.older instanceof Date && dates.newer instanceof Date);
  const row=(id,date,score)=>({evaluation_id:id,startup_id:'audit-company',method_version:1,created_at:date,result:{complete:true,final:score}});
  const selected=internalRanking([row('older',dates.older,20),row('newer',dates.newer,80)])[0];
  assert.equal(selected.evaluationId,'newer');
  record('A01_RANKING_POSTGRES_DATES','FIX_VALIDATED',{expected:'newer/80',actual:selected.evaluationId+'/'+selected.score,dateType:'pg timestamptz -> Date'});

  const key=randomUUID();
  await root.query("INSERT INTO adtis.idempotency_record(actor_id,route,key,request_hash,response,status,authorization_context) VALUES('limited','POST /api/startups',$1,$2,$3,201,$4)",[key,'0'.repeat(64),{privateMarker:'synthetic-revoked-content'},{type:'INTERNAL'}]);
  const cache=await asActor('limited','c'.repeat(64),async c=>({allowed:(await c.query("SELECT identity.can('evaluation.read') allowed")).rows[0].allowed,rows:(await c.query('SELECT response FROM adtis.idempotency_record WHERE actor_id=$1 AND key=$2',['limited',key])).rows}));
  assert.equal(cache.allowed,false);assert.equal(cache.rows.length,0);
  await assert.rejects(asActor('limited','c'.repeat(64),c=>c.query("SELECT * FROM identity.cached_response('POST /api/startups',$1)",[key])),{code:'42501'});
  record('A02_SQL_IDEMPOTENCY_REVOKED','FIX_VALIDATED',{evaluationReadAllowed:false,privateCachedRowsReadable:cache.rows.length,boundary:'SQL app_api; HTTP replay guard separately tested'});

  const sa=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  const rootSession=await session('lsnADMIN');
  const uid='u_'+randomUUID();
  await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Audit projection fixture','USUARIO',true)",[uid]);
  await root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)',[uid,'projection.'+randomUUID().replaceAll('-','')+'@adtis.org.br']);
  const grant=async(role,actions,parent=sa)=>(await asActor('lsnADMIN',rootSession.digest,c=>c.query("SELECT identity.grant_role($1,$2,$3,'INTERNAL',NULL,$4,'infinity',$5) id",[uid,role,actions,parent,randomUUID()]))).rows[0].id;
  const firstSA=await grant('SUPERADMIN',['superadmin.manage']);
  await grant('ANALISTA',['startup.read','evaluation.read']);
  const projection1=(await root.query('SELECT role FROM adtis.app_user WHERE id=$1',[uid])).rows[0].role;
  assert.equal(projection1,'ADMIN');
  record('A03_SUPERADMIN_PROJECTION_ON_GRANT','FIX_VALIDATED',{expected:'ADMIN while SUPERADMIN active',actual:projection1});
  const secondSA=await grant('SUPERADMIN',['superadmin.manage']);
  for(const id of [firstSA,secondSA]) await asActor('lsnADMIN',rootSession.digest,c=>c.query('SELECT identity.revoke_assignment($1,$2)',[id,randomUUID()]));
  const userSession=await session(uid);
  const projection2=await asActor(uid,userSession.digest,async c=>({legacy:(await c.query('SELECT role FROM adtis.app_user WHERE id=$1',[uid])).rows[0].role,effective:(await c.query('SELECT adtis.actor_role() role')).rows[0].role}));
  assert.deepEqual(projection2,{legacy:'ANALISTA',effective:'ANALISTA'});
  let auditError;
  try {await asActor(uid,userSession.digest,c=>c.query("INSERT INTO adtis.audit_event(actor_id,role,action,target,request_id) VALUES($1,'ANALISTA','AUDIT_PROJECTION_TEST','synthetic',$2)",[uid,randomUUID()]));} catch(e){auditError=e.code;}
  assert.equal(auditError,undefined);
  record('A04_REVOKE_PROJECTION_AND_AUDIT','FIX_VALIDATED',{...projection2,auditInsertError:auditError});

  let q=Promise.resolve();
  server=createApp({authQuery:(...args)=>{const r=q.then(()=>auth.query(...args));q=r.catch(()=>{});return r;}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  process.env.APP_ORIGIN=origin;
  const request=async(path,cookie)=>{const r=await fetch(origin+path,{headers:{cookie}});return {status:r.status,body:await r.json()};};
  const analyst=(await root.query("SELECT id FROM adtis.app_user WHERE id LIKE 'analyst_%' LIMIT 1")).rows[0].id;
  const analystSession=await session(analyst);
  const cap=await asActor(analyst,analystSession.digest,async c=>(await c.query("SELECT identity.can('evaluation.read') allowed")).rows[0].allowed);
  assert.equal(cap,true);
  const assigned=(await root.query("SELECT id FROM adtis.analysis WHERE state='EM_TRIAGEM' LIMIT 1")).rows[0].id;
  await root.query('UPDATE adtis.analysis SET assigned_to=$1 WHERE id=$2',[analyst,assigned]);
  const analysisList=await request('/api/analyses',analystSession.cookie);
  assert.equal(analysisList.status,200);assert.ok(analysisList.body.items.some(a=>a.id===assigned));
  record('A05_ANALYST_HTTP_ADMIN_ONLY','FIX_VALIDATED',{capabilityGranted:true,http:analysisList});
  const startup=(await root.query('SELECT id FROM adtis.startup WHERE archived_at IS NULL LIMIT 1')).rows[0].id;
  const workflow=await request('/api/workflow/startups/'+startup+'/plans',rootSession.cookie);
  assert.equal(workflow.status,200);
  record('A06_WORKFLOW_GET_ROUTE','FIX_VALIDATED',{expected:200,actual:workflow});

  await root.query("UPDATE identity.authorization_mode SET mode='LEGACY_ADMIN_ONLY'");
  const legacy=await asActor('lsnADMIN','',async c=>(await c.query("SELECT identity.actor() actor,identity.can('criteria.manage') can_manage,identity.recent() recent")).rows[0]);
  assert.deepEqual(legacy,{actor:'lsnADMIN',can_manage:true,recent:true});
  let denied;
  try {await asActor('lsnADMIN','',c=>c.query("SELECT identity.require_permission('criteria.manage')"));}catch(e){denied={code:e.code,message:e.message};}
  assert.equal(denied,undefined);
  record('A07_LEGACY_LSN_CRITICAL_GUARD','FIX_VALIDATED',{legacy,denied,reason:'old server supplies actor_id only; INSERT RLS also requires recent'});
  await root.query("UPDATE identity.authorization_mode SET mode='ENFORCED_V2'");

  const privilege=(await root.query("SELECT has_table_privilege('app_api','workflow.document_request','UPDATE') document_update,has_table_privilege('app_api','workflow.evaluation_revision','UPDATE') revision_update,has_table_privilege('app_api','workflow.task','UPDATE') task_update")).rows[0];
  assert.deepEqual(privilege,{document_update:false,revision_update:false,task_update:false});
  record('A08_WORKFLOW_STATES_CLOSED','DOMAIN_WRITERS_ONLY',privilege);
} finally {
  if(server) await new Promise(r=>server.close(r));
  await Promise.all([runtime.end(),api.end(),auth.end(),root.end()]);
  await writeFile(artifactPath('ADTIS-2.0-CORRECOES-SEGURANCA.json'),JSON.stringify({proof:target.inspect(),results},null,2)+'\n');
}
