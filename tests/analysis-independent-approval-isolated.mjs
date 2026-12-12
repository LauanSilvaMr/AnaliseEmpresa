import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testRuntime} from './v2-test-runtime.mjs';
import {defaultMethod} from '../shared/disec-method.mjs';
const ctx=await testRuntime(process.argv[2]);
try {
 const session=await ctx.session('lsnADMIN'),sid=randomUUID(),aid=randomUUID(),eid=randomUUID(),reviewer='reviewer_'+randomUUID();
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Revisor sintético','USUARIO',true)",[reviewer]);
 await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ADMIN_DELEGADO',ARRAY['startup.read','evaluation.read','evaluation.approve'],'INTERNAL','GLOBAL',(SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL LIMIT 1),'lsnADMIN')",[reviewer]);
 await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Independent synthetic','Saúde','Fortaleza')",[sid]);
 await ctx.root.query("INSERT INTO adtis.analysis(id,startup_id,assigned_to) VALUES($1,$2,'lsnADMIN')",[aid,sid]);
 await ctx.root.query("INSERT INTO adtis.disec_method(version,config,reason,created_by) VALUES(900001,$1,'Metodologia sintética para isolamento','lsnADMIN') ON CONFLICT DO NOTHING",[defaultMethod]);
 await ctx.root.query("INSERT INTO adtis.disec_evaluation(id,startup_id,analysis_id,method_version,evaluator,payload,result,completed_at) VALUES($1,$2,$3,900001,'lsnADMIN','{}','{\"complete\":true,\"final\":50,\"route\":\"Desenvolver\"}',now())",[eid,sid,aid]);
 const approve=(user,digest)=>ctx.sql(user,digest,c=>c.query("INSERT INTO adtis.disec_approval(evaluation_id,approved_by,justification) VALUES($1,$2,'Revisão independente sintética documentada')",[eid,user]));
 await assert.rejects(approve('lsnADMIN',session.digest),{message:'SELF_APPROVAL_FORBIDDEN'});
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM adtis.disec_approval WHERE evaluation_id=$1',[eid])).rows[0].n,0);
 await ctx.request('/disec/evaluations/'+eid+'/approve',{cookie:session.cookie,method:'POST',body:{revision:1,justification:'Autoaprovação sintética deve ser rejeitada'},expected:403});
 const independent=await ctx.session(reviewer);
 await approve(reviewer,independent.digest);
 assert.equal((await ctx.root.query('SELECT approved_by FROM adtis.disec_approval WHERE evaluation_id=$1',[eid])).rows[0].approved_by,reviewer);
 console.log('PASS own DISEC approval denied in SQL and HTTP, independent approval accepted');
} finally {await ctx.close();}
