import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { checkMfaActivation } from '../scripts/mfa-activation-preflight.mjs';
import { disposableTarget } from './disposable-target.mjs';
const target=disposableTarget(process.argv[2]);target.inspect();
const root=await target.client(),auth=await target.client('app_auth');
try{
 const preflight=await checkMfaActivation(root);
 assert.equal(preflight.ready,false);
 assert.equal(preflight.enrolled,false);
 assert.ok(preflight.blockers.includes('ROOT_ENROLLMENT_REQUIRED'));
 const parent=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
 for(const [action,expected] of [['superadmin.manage',true],['criteria.manage',false],['startup.read',false]]){
  const uid='u_'+randomUUID(),digest=randomBytes(32).toString('hex');
  await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Analista sintético de política MFA','USUARIO',true)",[uid]);
  await root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',ARRAY[$2::text],'INTERNAL','GLOBAL',$3,'lsnADMIN')",[uid,action,parent]);
  assert.equal((await root.query('SELECT identity.mfa_needed($1) required',[uid])).rows[0].required,expected,'superadmin capability must require MFA independently of the role label');
  await root.query("INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[digest,uid]);
  await root.query("INSERT INTO identity.session_security(token_hash,active_context) VALUES($1,'INTERNAL')",[digest]);
  assert.equal((await auth.query('SELECT * FROM adtis.auth_session($1)',[digest])).rowCount,expected?0:1);
 }
 console.log('PASS MFA policy: superadmin permission requires enrollment and blocks password-only session; ordinary analyst remains available; root activation preflight blocks unconfirmed enrollment');
}finally{await auth.end();await root.end();}
