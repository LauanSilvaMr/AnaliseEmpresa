import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { checkMfaActivation } from '../scripts/mfa-activation-preflight.mjs';
import { religarMfa } from './mfa-enforce-fixture.mjs';
import { disposableTarget } from './disposable-target.mjs';
const target=disposableTarget(process.argv[2]);target.inspect();
const root=await target.client(),auth=await target.client('app_auth');
try{
 const preflight=await checkMfaActivation(root);
 assert.equal(preflight.ready,false);
 assert.equal(preflight.enrolled,false);
 assert.ok(preflight.blockers.includes('ROOT_ENROLLMENT_REQUIRED'));
 // 115 · login só com senha: nem perfis críticos nem um autenticador já confirmado exigem segundo fator.
 {
  const raiz=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  const uid='u_'+randomUUID(),digest=randomBytes(32).toString('hex');
  await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Superadmin sintético sem MFA','USUARIO',true)",[uid]);
  await root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'SUPERADMIN',ARRAY['superadmin.manage','evaluation.disec.edit'],'INTERNAL','GLOBAL',$2,'lsnADMIN')",[uid,raiz]);
  await root.query("INSERT INTO identity.mfa_device(user_id,secret_ciphertext,proof_verifier,confirmed_at) VALUES($1,$2,$3,now())",[uid,'A'.repeat(92),'a'.repeat(64)]);
  assert.equal((await root.query('SELECT identity.mfa_needed($1) r',[uid])).rows[0].r,false);
  assert.equal((await root.query('SELECT count(*)::int n FROM identity.auth_requirement WHERE mfa_required')).rows[0].n,0);
  await root.query("INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[digest,uid]);
  await root.query("INSERT INTO identity.session_security(token_hash,active_context) VALUES($1,'INTERNAL')",[digest]);
  assert.equal((await auth.query('SELECT * FROM adtis.auth_session($1)',[digest])).rowCount,1,'sessão só com senha vale');
  console.log('PASS 115: nenhuma conta exige autenticador');
 }
 // O mecanismo desligado continua coberto: religado só neste banco descartável.
 await religarMfa(root);
 const parent=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
 for(const [action,expected] of [['superadmin.manage',true],['evaluation.disec.edit',true],['criteria.manage',false],['startup.read',false]]){
  const uid='u_'+randomUUID(),digest=randomBytes(32).toString('hex');
  await root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Analista sintético de política MFA','USUARIO',true)",[uid]);
  await root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',ARRAY[$2::text],'INTERNAL','GLOBAL',$3,'lsnADMIN')",[uid,action,parent]);
  assert.equal((await root.query('SELECT identity.mfa_needed($1) required',[uid])).rows[0].required,expected,'superadmin capability must require MFA independently of the role label');
  await root.query("INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[digest,uid]);
  await root.query("INSERT INTO identity.session_security(token_hash,active_context) VALUES($1,'INTERNAL')",[digest]);
  assert.equal((await auth.query('SELECT * FROM adtis.auth_session($1)',[digest])).rowCount,expected?0:1);
 }
 // 107 · relatório de quem precisa cadastrar o autenticador; lsnADMIN continua fora da exigência.
 const pendentes=(await root.query('SELECT user_id FROM identity.mfa_enrollment_pending()')).rows.map(r=>r.user_id);
 assert.equal(pendentes.length,2,'superadmin.manage e evaluation.disec.edit sem autenticador aparecem no relatório');
 assert.equal(pendentes.includes('lsnADMIN'),false);
 await root.query("UPDATE identity.assignment SET actions=array_append(actions,'evaluation.disec.edit') WHERE id=$1",[parent]);
 assert.equal((await root.query("SELECT identity.mfa_needed('lsnADMIN') r")).rows[0].r,false,'lsnADMIN segue docs/MFA-ATIVACAO-PENDENTE.md');
 console.log('PASS MFA policy: superadmin and DISEC edit permissions require enrollment and blocks password-only session; ordinary analyst remains available; root activation preflight blocks unconfirmed enrollment');
}finally{await auth.end();await root.end();}
