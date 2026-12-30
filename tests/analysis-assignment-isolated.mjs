import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testRuntime} from './v2-test-runtime.mjs';
const ctx=await testRuntime(process.argv[2]);
try {
 const session=await ctx.session('lsnADMIN');
 const sid=randomUUID(),aid=randomUUID();
 const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL LIMIT 1")).rows[0].id;
 const reader='reader_'+randomUUID(),writer='writer_'+randomUUID(),writer2='writer_'+randomUUID();
 for(const [id,actions] of [[reader,['evaluation.read']],[writer,['evaluation.read','evaluation.edit','evaluation.disec.edit']],[writer2,['evaluation.read','evaluation.edit','evaluation.disec.edit']]]){
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$1,'ANALISTA',true)",[id]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN')",[id,actions,parent]);
 }
 await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Assignment synthetic','Saúde','Fortaleza')",[sid]);
 await ctx.root.query("INSERT INTO adtis.analysis(id,startup_id,assigned_to) VALUES($1,$2,'lsnADMIN')",[aid,sid]);
 const hardened=(await ctx.root.query("SELECT to_regprocedure('identity.assign_evaluator(uuid,text,text,uuid,integer)') IS NOT NULL ok")).rows[0].ok;
 const assign=(user,reason,revision=1)=>ctx.sql('lsnADMIN',session.digest,c=>c.query(hardened?'SELECT identity.assign_evaluator($1,$2,$3,$4,$5)':'SELECT identity.assign_evaluator($1,$2,$3,$4)',hardened?[aid,user,reason,randomUUID(),revision]:[aid,user,reason,randomUUID()]));
 await assert.rejects(assign(reader,'Distribuição sintética validada'),{message:'INVALID_ASSIGNMENT'});
 await assert.rejects(assign(writer,null),{message:'INVALID_ASSIGNMENT'});
 await assert.rejects(assign(writer,'Distribuição sintética validada',null),{message:'REVISION_CONFLICT'});
 await assign(writer,'Distribuição sintética validada');
 await assert.rejects(assign(writer2,'Segunda distribuição concorrente',1),{message:'REVISION_CONFLICT'});
 const row=(await ctx.root.query('SELECT assigned_to,revision FROM adtis.analysis WHERE id=$1',[aid])).rows[0];
 assert.equal(row.assigned_to,writer);assert.equal(row.revision,2);
 const contenders=await Promise.all([ctx.target.client('app_api'),ctx.target.client('app_api')]);
 try {
  const attempts=await Promise.allSettled(contenders.map(async(c,index)=>{
   await c.query('BEGIN');
   try {
    await c.query("SELECT set_config('adtis.actor_id','lsnADMIN',true),set_config('adtis.session_hash',$1,true)",[session.digest]);
    await c.query('SELECT identity.assign_evaluator($1,$2,$3,$4,$5)',[aid,index?writer:writer2,'Distribuição simultânea sintética',randomUUID(),2]);
    await c.query('COMMIT');
   } catch(error) {await c.query('ROLLBACK');throw error;}
  }));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(attempts.find(r=>r.status==='rejected')?.reason.message,'REVISION_CONFLICT');
  assert.equal((await ctx.root.query('SELECT revision FROM adtis.analysis WHERE id=$1',[aid])).rows[0].revision,3);
 } finally {await Promise.all(contenders.map(c=>c.end()));}
 const people=await ctx.sql('lsnADMIN',session.digest,c=>c.query('SELECT identity.company_people($1) people',[sid]));
 assert.equal(people.rows[0].people.find(p=>p.id===reader)?.canEvaluate,false);
 assert.equal(people.rows[0].people.find(p=>p.id===writer)?.canEvaluate,true);
 const path='/identity/analyses/'+aid+'/assign';
 await ctx.request(path,{cookie:session.cookie,method:'POST',body:{userId:writer,reason:'Atribuição HTTP sem revisão'},expected:422});
 await ctx.request(path,{cookie:session.cookie,method:'POST',body:{userId:writer,reason:'Atribuição HTTP desatualizada',revision:2},expected:409});
 const key=randomUUID(),body={userId:writer,reason:'Atribuição HTTP com revisão atual',revision:3};
 await ctx.request(path,{cookie:session.cookie,method:'POST',body,key,expected:200});
 await ctx.request(path,{cookie:session.cookie,method:'POST',body,key,expected:200});
 assert.equal((await ctx.root.query('SELECT revision FROM adtis.analysis WHERE id=$1',[aid])).rows[0].revision,4);
 console.log('PASS assignment eligibility, null input, stale revision and people projection');
} finally {await ctx.close();}
