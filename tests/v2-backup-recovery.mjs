// Synthetic recovery rehearsal. Never connects to a configured or external DB.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {disposableTarget} from './disposable-target.mjs';
const id=process.argv[2],target=disposableTarget(id);
const source='adtis_v2_test',suffix=randomUUID().replaceAll('-',''),destination='adtis_restore_'+suffix;
const dump='/tmp/adtis-rehearsal-'+suffix+'.dump';
function exec(...args){
 target.inspect();
 return execFileSync('docker',['exec',id,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:4*1024*1024,timeout:180000}).trim();
}
function sql(database,statement){return exec('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d',database,'-c',statement);}
const tables=['adtis.startup','adtis.analysis','adtis.disec_method','adtis.disec_evaluation','adtis.schema_migration','identity.principal','identity.assignment','workflow.document_request','workflow.task','captacao.attachment','captacao.submission','identity.portfolio','workflow.company_message','workflow.company_opportunity',
 'captacao.child_form','captacao.child_diagnostic','captacao.child_diagnostic_revision','captacao.child_visitor',
 'captacao.child_session','captacao.child_signal','captacao.child_opportunity','captacao.child_opportunity_event'];
function fingerprint(db){
 const result={};
 for(const name of tables){
  // Hash synthetic data in the DB; never print record contents or password hashes.
  const [count,digest]=sql(db,"SELECT count(*)||'|'||md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) FROM "+name+" t").split('|');
  result[name]={count:Number(count),digest};
 }
 // Compare actual ACL entries, not their storage order or implicit default representation.
 result.relations=JSON.parse(sql(db,`SELECT coalesce(jsonb_agg(jsonb_build_object(
 'schema',n.nspname,'table',c.relname,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,
 'owner',pg_get_userbyid(c.relowner),'acl',coalesce((
 SELECT jsonb_agg(jsonb_build_array(pg_get_userbyid(a.grantor),
 CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
 a.privilege_type,a.is_grantable) ORDER BY a.grantor,a.grantee,a.privilege_type,a.is_grantable)
 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a),'[]'::jsonb))
 ORDER BY n.nspname,c.relname),'[]'::jsonb)::text
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('adtis','identity','workflow','captacao') AND c.relkind IN ('r','p')`));
 result.policies=sql(db,"SELECT md5(coalesce(string_agg(to_jsonb(p)::text,';' ORDER BY schemaname,tablename,policyname),'')) FROM pg_policies p WHERE schemaname IN ('adtis','identity','workflow','captacao')");
 result.definers=sql(db,"SELECT md5(coalesce(string_agg(concat_ws('|',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig::text,p.proacl::text),';' ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),'')) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','workflow','captacao') AND p.prosecdef");
 // Compare constraint definitions (including foreign keys), validity and indexes.
 result.constraints=sql(db,"SELECT md5(coalesce(string_agg(concat_ws('|',n.nspname,c.relname,k.conname,k.contype,k.convalidated,pg_get_constraintdef(k.oid,true)),';' ORDER BY n.nspname,c.relname,k.conname),'')) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('adtis','identity','workflow','captacao')");
 result.indexes=sql(db,"SELECT md5(coalesce(string_agg(concat_ws('|',n.nspname,c.relname,i.relname,x.indisvalid,x.indisready,pg_get_indexdef(i.oid)),';' ORDER BY n.nspname,c.relname,i.relname),'')) FROM pg_index x JOIN pg_class c ON c.oid=x.indrelid JOIN pg_class i ON i.oid=x.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('adtis','identity','workflow','captacao')");
 return result;
}
let created=false;
try{
 assert.equal(sql(source,'SELECT current_database()'),source);
 const before=fingerprint(source);
 if(process.argv.includes('--child-records')){
  for(const name of tables.filter(name=>name.startsWith('captacao.child_'))){
   assert.ok(before[name].count>0,'recovery must include populated child table '+name);
  }
 }else assert.ok(before['captacao.attachment'].count>0,'recovery must include attachment metadata from the browser upload');
 assert.ok(before['adtis.schema_migration'].count>=41);
 exec('pg_dump','-U','postgres','--format=custom','--file='+dump,'--dbname='+source);
 exec('createdb','-U','postgres','--template=template0',destination);
 created=true;
 assert.equal(sql(destination,'SELECT current_database()'),destination);
 exec('pg_restore','-U','postgres','--exit-on-error','--single-transaction','--dbname='+destination,dump);
 const restored=fingerprint(destination);
 for(const name of tables){
  assert.ok(restored[name].count===before[name].count&&restored[name].digest===before[name].digest,'restored table differs: '+name);
 }
 assert.deepEqual(restored.relations,before.relations,'restored relation RLS, ownership or ACL entries differ');
 for(const key of ['policies','definers','constraints','indexes']) assert.ok(restored[key]===before[key],'restored security metadata differs: '+key);
 const unchanged=fingerprint(source);
 assert.ok(JSON.stringify(unchanged)===JSON.stringify(before),'backup rehearsal changed source database');
 console.log('PASS_BACKUP_RESTORE: '+tables.length+' tables, migration history, RLS, policies, security-definer metadata, constraints and indexes match; synthetic database only');
}finally{
 // Drop only the random database created above, on the immutable verified target.
 try{if(created)exec('dropdb','-U','postgres',destination);}finally{exec('rm','-f',dump);}
}
