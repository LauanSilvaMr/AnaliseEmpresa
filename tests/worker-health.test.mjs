import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workerIsReady } from '../scripts/worker-health.mjs';
test('worker readiness requires fresh database heartbeat and a live process',()=>{
 const dir=mkdtempSync(join(tmpdir(),'adtis-health-')),file=join(dir,'heartbeat.json'),now=Date.now();
 try{
  assert.equal(workerIsReady(file,now),false);
  for(const [state,want] of [[{pid:process.pid,outcome:'idle',checkedAt:new Date(now).toISOString()},true],[{pid:process.pid,outcome:'failed',checkedAt:new Date(now-46000).toISOString()},false],[{pid:process.pid,outcome:'unavailable',checkedAt:new Date(now).toISOString()},false],[{pid:process.pid,outcome:'idle',checkedAt:new Date(now+1).toISOString()},false]]){
   writeFileSync(file,JSON.stringify(state));assert.equal(workerIsReady(file,now),want);
  }
 }finally{rmSync(dir,{recursive:true});}
});
