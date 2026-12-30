import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { captureProcessIdentity, matchesProcessIdentity, stopOwnedProcess } from '../scripts/process-ownership.mjs';

const root=process.cwd();
const argv=[process.execPath,'-e','setInterval(()=>{},1000)'];
async function launch(instance,cwd=root){
 const child=spawn(argv[0],argv.slice(1),{cwd,env:{...process.env,ADTIS_RUNTIME_INSTANCE:instance},stdio:'ignore'});
 await once(child,'spawn');return child;
}
test('reload stops only its registered process and preserves an external Node process',async()=>{
 const instance=randomUUID(),owned=await launch(instance),external=await launch(randomUUID());
 try{
  const record=captureProcessIdentity(owned.pid,{root,argv,instance});
  assert.ok(record);
  assert.equal(matchesProcessIdentity(record,{root,argv}),true);
  assert.equal(await stopOwnedProcess({...record,pid:external.pid},{root,argv}),false);
  process.kill(external.pid,0);
  assert.equal(await stopOwnedProcess(record,{root,argv}),true);
  process.kill(external.pid,0);
 }finally{owned.kill();external.kill();}
});
test('reused PID, changed instance, legacy PID file and foreign workspace fail closed',async()=>{
 const instance=randomUUID(),child=await launch(instance);
 try{
  const expected={root,argv},record=captureProcessIdentity(child.pid,{...expected,instance});
  for(const invalid of [child.pid,{...record,startTicks:'0'},{...record,instance:randomUUID()},{...record,bootId:randomUUID()},{...record,root:'/tmp'}]){
   assert.equal(await stopOwnedProcess(invalid,expected),false);
   process.kill(child.pid,0);
  }
  assert.equal(captureProcessIdentity(child.pid,{root:'/tmp',argv,instance}),null);
 }finally{child.kill();}
});
