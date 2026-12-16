import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';

const source=resolve(import.meta.dirname,'../scripts/dev-db.mjs');
function run(scenario){
 const root=mkdtempSync(join(tmpdir(),'adtis-local-db-guard-'));
 try{
  mkdirSync(join(root,'scripts'));mkdirSync(join(root,'bin'));
  copyFileSync(source,join(root,'scripts/dev-db.mjs'));
  copyFileSync(resolve(import.meta.dirname,'../scripts/local-db-profile.mjs'),join(root,'scripts/local-db-profile.mjs'));
  const docker=join(root,'bin','docker');
  writeFileSync(docker,'#!/usr/bin/env node\n'+
   'const a=process.argv.slice(3),s=process.env.SCENARIO;'+
   'if(a[0]==="container"&&a[1]==="ls"){if(s!=="orphan")console.log("adtis-postgres");}'+
   'else if(a[0]==="container"&&a[1]==="inspect"){console.log(JSON.stringify([{Name:"/adtis-postgres",Config:{Image:"postgres:16-bookworm"},HostConfig:{PortBindings:{"5432/tcp":[{HostIp:"127.0.0.1",HostPort:"55432"}]}},Mounts:[{Type:"bind",Source:s==="foreign"?"/other/certs":process.env.TEST_ROOT+"/.local/certs",Destination:"/run/dev-certs"},{Type:"volume",Name:"adtis_pgdata",Destination:"/var/lib/postgresql/data"}]}]));}'+
   'else if(a[0]==="volume"&&a[1]==="ls")console.log("adtis_pgdata");'+
   'else{console.error("unexpected mutation");process.exit(99)}',{mode:0o700});
  const result=spawnSync(process.execPath,[join(root,'scripts/dev-db.mjs')],{encoding:'utf8',env:{...process.env,SCENARIO:scenario,TEST_ROOT:root,PATH:join(root,'bin')+':'+dirname(process.execPath)+':'+process.env.PATH}});
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/LOCAL_DB_REFUSED/);
  assert.equal(existsSync(join(root,'.env.local')),false);
  assert.equal(existsSync(join(root,'.local')),false);
 }finally{rmSync(root,{recursive:true,force:true})}
}
test('local provisioning refuses container from another checkout before writing credentials',()=>run('foreign'));
test('local provisioning refuses an existing container with missing credentials',()=>run('missing'));
test('local provisioning refuses an orphaned data volume before writing credentials',()=>run('orphan'));
