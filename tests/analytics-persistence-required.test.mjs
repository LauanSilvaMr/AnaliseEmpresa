import test from 'node:test';
import assert from 'node:assert/strict';
import { EmailCenterService, ChildAlertsService, ClientPortalService, HourlySchedulerService } from '../server/analytics/bundle.mjs';
const missing=()=>Object.assign(new Error('schema unavailable'),{code:'42P01'});
const unavailablePool={query:async()=>{throw missing();},connect:async()=>{throw missing();}};
test('email settings cannot report a successful save when PostgreSQL schema is missing',async()=>{
 const service=new EmailCenterService(unavailablePool);
 await assert.rejects(service.updateSettings({brand_name:'ADTIS persistente'},'admin'),{code:'42P01'});
});
test('child alert cannot fall back to volatile memory when configured persistence fails',async()=>{
 const service=new ChildAlertsService(unavailablePool);
 await assert.rejects(service.createAlert({alertType:'DIAGNOSTICO_CONCLUIDO',instanceId:'isolated',dedupKey:'persist-required'}),{code:'42P01'});
});
for (const code of ['42P01', '08006']) {
 test(`child alert synchronization propagates configured persistence failure ${code}`,async()=>{
  const service=new ChildAlertsService({query:async()=>{throw Object.assign(new Error('isolated persistence failure'),{code});}});
  await assert.rejects(service.syncFromCaptacao(),{code});
 });
}
test('child alert synchronization propagates an insert failure after source read',async()=>{
 let calls=0;
 const service=new ChildAlertsService({query:async()=>{
  if(++calls===1)return {rows:[{event_id:'synthetic-sync-event',event_name:'company_registration_submitted',page_id:'/isolated'}]};
  throw Object.assign(new Error('isolated insert failure'),{code:'08006'});
 }});
 await assert.rejects(service.syncFromCaptacao(),{code:'08006'});
});
test('client portal snapshot propagates configured schema failure',async()=>{
 const service=new ClientPortalService(unavailablePool);
 await assert.rejects(service.fetchLiveStartupSnapshot('11111111-1111-4111-8111-111111111111'),{code:'42P01'});
});

const emptyPool={query:async()=>({rows:[]})};
test('configured empty portal catalog must not expose default or stale memory records',async()=>{
 assert.deepEqual(await new ClientPortalService(emptyPool).listPortals(),[]);
});
test('configured empty template catalog must not expose volatile templates',async()=>{
 assert.deepEqual(await new EmailCenterService(emptyPool).listTemplates(),[]);
});
test('configured empty schedule must not expose or execute volatile jobs',async()=>{
 assert.deepEqual((await new HourlySchedulerService({pool:emptyPool}).listJobs()).jobs,[]);
});
