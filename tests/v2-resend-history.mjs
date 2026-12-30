// Real signed HTTP requests + worker + database; never sends external mail.
import assert from 'node:assert/strict';
import { createHash,createHmac,randomBytes,randomUUID } from 'node:crypto';
import { testRuntime } from './v2-test-runtime.mjs';
import { persistentDeliveryWorker } from '../server/delivery-worker.mjs';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
const signingKey=randomBytes(32);
process.env.RESEND_WEBHOOK_SECRET='whsec_'+signingKey.toString('base64');
const ctx=await testRuntime(process.argv[2],{}, {realtime:true});
const worker=await ctx.target.client('app_worker');
let browser;
const event=(message,type='email.delivered',createdAt=new Date().toISOString())=>JSON.stringify({type,created_at:createdAt,data:{email_id:message,tags:{adtis_transactional:'1'},to:['private@example.invalid']}})+'\n';
async function notify(body,{id='msg_'+randomUUID(),offset=0,alter=false}={}){
 const timestamp=String(Math.floor(Date.now()/1000)+offset);
 const signature=createHmac('sha256',signingKey).update(id+'.'+timestamp+'.'+body).digest('base64');
 const response=await fetch(ctx.origin+'/api/webhooks/resend',{method:'POST',body:alter?body+' ':body,headers:{'content-type':'application/json','svix-id':id,'svix-timestamp':timestamp,'svix-signature':'v1,'+signature}});
 return {response,id,body};
}
try{
 const email='history.'+randomUUID().replaceAll('-','')+'@adtis.org.br';
 await ctx.request('/identity/register',{method:'POST',body:{email,name:'Histórico sintético',phone:'85999990000',organization:'Instituição sintética',purpose:'Homologar recibos'},expected:202});
 const digest=(await ctx.root.query('SELECT digest FROM identity.access_token WHERE login=$1',[email])).rows[0].digest;
 const message=randomUUID(),earlyId='msg_'+randomUUID(),earlyBody=event(message);
 let earlyStatus,earlyOutcome;
 const delivery=persistentDeliveryWorker({query:(...args)=>worker.query(...args),key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport:async()=>{
  const {response}=await notify(earlyBody,{id:earlyId});
  earlyStatus=response.status;
  if(earlyStatus===200)earlyOutcome=(await ctx.root.query('SELECT outcome FROM identity.resend_webhook_event WHERE event_id=$1',[earlyId])).rows[0]?.outcome;
  return {accepted:true,providerMessageId:message};
 }});
 assert.equal(await delivery(),true);
 assert.equal(earlyStatus,200,'signed receipt arriving before worker acceptance must persist and acknowledge');
 assert.equal(earlyOutcome,'PENDING');
 const state=async()=>(await ctx.root.query('SELECT state,event_at FROM identity.resend_delivery_receipt WHERE message_id=$1',[message])).rows[0];
 assert.equal((await state()).state,'DELIVERED');
 assert.equal((await ctx.root.query('SELECT delivery_state FROM identity.email_verification WHERE access_digest=$1',[digest])).rows[0].delivery_state,'DELIVERED');
 const row=(await ctx.root.query('SELECT * FROM identity.resend_webhook_event WHERE event_id=$1',[earlyId])).rows[0];
 assert.equal(row.outcome,'APPLIED');assert.equal(row.payload_hash,createHash('sha256').update(earlyBody).digest('hex'));
 assert.ok(!JSON.stringify(row).includes('private@example.invalid'),'history must not retain recipients or payload');
 const replies=await Promise.all(Array.from({length:8},()=>notify(earlyBody,{id:earlyId})));
 assert.ok(replies.every(r=>r.response.status===200));
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.resend_webhook_event WHERE event_id=$1',[earlyId])).rows[0].n,1);
 assert.equal((await notify(event(message,'email.complained'),{id:earlyId})).response.status,409,'same signed ID with another body is a conflict');
 assert.equal((await state()).state,'DELIVERED');
 const bounce=await notify(event(message,'email.bounced',new Date(Date.now()-3600000).toISOString()));assert.equal(bounce.response.status,200);
 assert.equal((await state()).state,'BOUNCED','older bounce must survive out-of-order arrival');
 const lower=await notify(event(message,'email.failed'));assert.equal(lower.response.status,200);
 assert.equal((await state()).state,'BOUNCED');
 assert.equal((await ctx.root.query('SELECT outcome FROM identity.resend_webhook_event WHERE event_id=$1',[lower.id])).rows[0].outcome,'IGNORED');
 assert.equal((await notify(event(message,'email.complained',new Date(Date.now()-7200000).toISOString()))).response.status,200);
 assert.equal((await state()).state,'COMPLAINED');
 const before=(await ctx.root.query('SELECT count(*)::int n FROM identity.resend_webhook_event')).rows[0].n;
 assert.equal((await notify(event(message),{alter:true})).response.status,401);
 assert.equal((await notify(event(message),{offset:-301})).response.status,401);
 assert.equal((await notify(event(message,'email.opened'))).response.status,200);
 assert.equal((await notify(event(message,'email.delivered',new Date(Date.now()-31*86400000).toISOString()))).response.status,200);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.resend_webhook_event')).rows[0].n,before);
 const unknown=await notify(event(randomUUID()));assert.equal(unknown.response.status,200);
 assert.equal((await ctx.root.query('SELECT outcome FROM identity.resend_webhook_event WHERE event_id=$1',[unknown.id])).rows[0].outcome,'PENDING');
 const admin=await ctx.session('lsnADMIN');
 const report=(await ctx.request('/environment/integrations',{cookie:admin.cookie,expected:200})).json.management;
 assert.equal(report.delivery.webhookHistory.pending,1);assert.ok(report.delivery.webhookHistory.applied>=3);assert.ok(report.delivery.webhookHistory.ignored>=1);
 assert.ok(!JSON.stringify(report.delivery.webhookHistory).includes(message));
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const browserContext=await browser.newContext();
 await browserContext.addCookies([{name:'adtis_session',value:admin.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
 const page=await browserContext.newPage();await page.goto(ctx.origin+'/pages/administracao-avancada.html');
 await page.waitForFunction(()=>document.body?.dataset.adminState==='ready');
 await page.getByRole('button',{name:'APIs e integrações',exact:true}).click();
 const history=page.getByRole('region',{name:'Histórico de eventos Resend',exact:true});
 await history.waitFor({timeout:3000});
 assert.equal(await history.getByText('Aguardando registro do transporte',{exact:true}).locator('..').locator('dd').textContent(),'1');
 assert.ok(!String(await history.textContent()).includes(message));
 await page.screenshot({path:artifactPath('resend-history-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'integration monitor fits mobile');
 await page.screenshot({path:artifactPath('resend-history-mobile.png'),fullPage:true});
 // Worker has inserted a receipt but not committed it. Ingress must wait,
 // then see that committed receipt rather than leave an orphaned PENDING event.
 const raceEmail='race.'+randomUUID().replaceAll('-','')+'@adtis.org.br';
 await ctx.request('/identity/register',{method:'POST',body:{email:raceEmail,name:'Corrida sintética',phone:'85999990000',organization:'Instituição sintética',purpose:'Homologar concorrência'},expected:202});
 const claimed=(await worker.query("SELECT identity.claim_delivery('resend') item")).rows[0].item;
 const raceMessage=randomUUID();
 await worker.query('BEGIN');
 let waiting;
 try{
  await worker.query('SELECT identity.settle_delivery($1,$2,true,$3)',[claimed.digest,claimed.leaseId,raceMessage]);
  waiting=notify(event(raceMessage));
  let locked=false;
  for(let attempt=0;attempt<100&&!locked;attempt++){
   locked=(await ctx.root.query("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename='app_api' AND wait_event='advisory' AND query LIKE '%record_resend_event%') ok")).rows[0].ok;
   if(!locked)await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(locked,true,'ingress serializes behind uncommitted worker receipt');
  await worker.query('COMMIT');
 }catch(error){await worker.query('ROLLBACK');await waiting;throw error;}
 const raced=await waiting;assert.equal(raced.response.status,200);
 assert.equal((await ctx.root.query('SELECT outcome FROM identity.resend_webhook_event WHERE event_id=$1',[raced.id])).rows[0].outcome,'APPLIED');
 // Inverse order: ingress is uncommitted when the worker inserts its receipt.
 const reverseEmail='reverse.'+randomUUID().replaceAll('-','')+'@adtis.org.br';
 await ctx.request('/identity/register',{method:'POST',body:{email:reverseEmail,name:'Corrida inversa sintética',phone:'85999990000',organization:'Instituição sintética',purpose:'Homologar concorrência inversa'},expected:202});
 const reverseClaim=(await worker.query("SELECT identity.claim_delivery('resend') item")).rows[0].item;
 const reverseMessage=randomUUID(),reverseId='msg_'+randomUUID(),reverseBody=event(reverseMessage),reverseTime=JSON.parse(reverseBody).created_at;
 await ctx.api.query('BEGIN');
 let settlement;
 try{
  await ctx.api.query('SELECT identity.record_resend_event($1,$2,$3,$4,$5)',[reverseId,createHash('sha256').update(reverseBody).digest('hex'),reverseMessage,'DELIVERED',reverseTime]);
  settlement=worker.query('SELECT identity.settle_delivery($1,$2,true,$3) ok',[reverseClaim.digest,reverseClaim.leaseId,reverseMessage]);
  let locked=false;
  for(let attempt=0;attempt<100&&!locked;attempt++){
   locked=(await ctx.root.query("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename='app_worker' AND wait_event='advisory' AND query LIKE '%settle_delivery%') ok")).rows[0].ok;
   if(!locked)await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(locked,true,'worker serializes behind uncommitted ingress');
  await ctx.api.query('COMMIT');
 }catch(error){await ctx.api.query('ROLLBACK');await settlement;throw error;}
 assert.equal((await settlement).rows[0].ok,true);
 assert.equal((await ctx.root.query('SELECT outcome FROM identity.resend_webhook_event WHERE event_id=$1',[reverseId])).rows[0].outcome,'APPLIED');
 const grants=(await ctx.root.query("SELECT has_table_privilege('app_api','identity.resend_webhook_event','SELECT') api,has_table_privilege('app_worker','identity.resend_webhook_event','SELECT') worker,has_function_privilege('app_auth','identity.record_resend_event(text,text,uuid,text,timestamptz)','EXECUTE') auth,has_function_privilege('app_api','identity.record_resend_receipt(uuid,text,timestamptz)','EXECUTE') old_api")).rows[0];
 assert.deepEqual(grants,{api:false,worker:false,auth:false,old_api:false});
 await ctx.root.query("UPDATE identity.resend_webhook_event SET received_at=now()-interval '31 days' WHERE event_id=$1",[unknown.id]);
 await ctx.root.query("INSERT INTO identity.resend_webhook_event(event_id,payload_hash,message_id,state,occurred_at,received_at) SELECT 'old_'||n,repeat('a',64),$1,'ACCEPTED',now()-interval '31 days',now()-interval '31 days' FROM generate_series(1,201) n",[message]);
 await worker.query("SELECT identity.record_delivery_worker('resend','idle')");
 assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.resend_webhook_event WHERE received_at<now()-interval '30 days'")).rows[0].n,2,'heartbeat removes at most 200 old events');
 await worker.query("SELECT identity.record_delivery_worker('resend','idle')");
 assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.resend_webhook_event WHERE received_at<now()-interval '30 days'")).rows[0].n,0);
 console.log('PASS RESEND HISTORY: early receipt applied atomically, concurrent dedupe, conflicting ID, out-of-order severity, raw signature, two uncommitted transaction orders, private grants, aggregate Chromium monitor and bounded retention');
}finally{await browser?.close();await worker.end();await ctx.close();}
