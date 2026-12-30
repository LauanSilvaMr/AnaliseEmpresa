import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {artifactPath} from './artifacts.mjs';
import {randomUUID,randomBytes} from 'node:crypto';
import {communicationCatalog} from '../server/communication-message.mjs';
import {persistentCommunicationWorker} from '../server/communication-worker.mjs';
import {createResendTransport} from '../server/integrations/resend.mjs';
import {providerHttpError} from '../server/delivery-diagnostics.mjs';
import {testRuntime} from './v2-test-runtime.mjs';
const ctx=await testRuntime(process.argv[2]);
try{
 const sa=await ctx.session('lsnADMIN');
 const own=(await ctx.request('/communication/preferences',{cookie:sa.cookie,expected:200})).json;
 assert.equal(own.items.find(p=>p.category==='SECURITY').email,true);
 assert.equal(own.items.find(p=>p.category==='BUSINESS').email,false);
 await ctx.request('/communication/preferences',{method:'POST',cookie:sa.cookie,body:{category:'SECURITY',email:false,inbox:false,revision:own.revision},expected:422});
 await ctx.request('/communication/preferences',{method:'POST',cookie:sa.cookie,body:{category:'BUSINESS',email:true,inbox:true,revision:own.revision,userId:'other'},expected:422});
 await ctx.request('/communication/preferences',{method:'POST',cookie:sa.cookie,body:{category:'BUSINESS',email:true,inbox:true,revision:own.revision},expected:200});
 const after=(await ctx.request('/communication/preferences',{cookie:sa.cookie,expected:200})).json;assert.equal(after.items.find(p=>p.category==='BUSINESS').email,true);
 await ctx.request('/communication/preferences',{method:'POST',cookie:sa.cookie,body:{category:'BUSINESS',email:false,inbox:false,revision:own.revision},expected:409});
 const catalog=(await ctx.request('/communication/catalog',{cookie:sa.cookie,expected:200})).json.items;assert.ok(catalog.length>=25);assert.ok(catalog.every(e=>e.version===1));assert.deepEqual([...catalog].sort((a,b)=>a.kind.localeCompare(b.kind)),communicationCatalog.map(e=>({kind:e.kind,category:e.category,title:e.title,version:e.version,required:e.critical})).sort((a,b)=>a.kind.localeCompare(b.kind)));
 await ctx.request('/communication/preferences',{expected:401});
 await assert.rejects(ctx.api.query('SELECT * FROM identity.communication'),/permission denied/);
 const uid='u_'+randomUUID(),email='communication.'+randomBytes(6).toString('hex')+'@adtis.org.br';
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Pessoa comunicação sintética','USUARIO',true)",[uid]);
 await ctx.root.query('INSERT INTO identity.principal(user_id,login,verified_at) VALUES($1,$2,now())',[uid,email]);
 const worker=await ctx.target.client('app_worker');
 try{
  await assert.rejects(ctx.api.query("SELECT identity.enqueue_communication('PASSWORD_CHANGED',$1,$2,NULL,'{}',NULL,$3,now()+interval '7 days')",[uid,email,'a'.repeat(64)]),/permission denied/);
  await assert.rejects(worker.query('SELECT * FROM identity.communication'),/permission denied/);
  await assert.rejects(ctx.api.query("SELECT identity.security_event('ROLE_GRANTED',$1,$2)",[uid,randomUUID()]),/permission denied/);
  const enqueue=async(kind='PASSWORD_CHANGED')=>{
   const key=randomBytes(32).toString('hex');const args=[kind,uid,email,key];
   const sql="SELECT identity.enqueue_communication($1,$2,$3,NULL,'{}',NULL,$4,now()+interval '7 days') id";
   const id=(await ctx.root.query(sql,args)).rows[0].id;assert.equal((await ctx.root.query(sql,args)).rows[0].id,null);return id;
  };
  const get=async id=>(await ctx.root.query('SELECT * FROM identity.communication WHERE id=$1',[id])).rows[0];
  const query=(sql,args)=>worker.query(sql,args);
  const first=await enqueue(),messageId=randomUUID();let sent=0;
  const transport=createResendTransport({apiKey:'re_synthetic_only',from:'sender@adtis.com.br',fetchImpl:async(url,opts)=>{
   sent++;assert.match(JSON.parse(opts.body).text,/Senha alterada/);
   await ctx.root.query('SELECT identity.record_resend_event($1,$2,$3,$4,now())',['evt_early_'+randomBytes(8).toString('hex'),'1'.repeat(64),messageId,'DELIVERED']);
   return {ok:true,json:async()=>({id:messageId})};
  }});
  const deliver=persistentCommunicationWorker({query,key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport});
  assert.equal(await deliver(),true);assert.equal(sent,1);assert.equal((await get(first)).state,'DELIVERED');assert.equal((await get(first)).lease_id,null);
  assert.equal(await deliver(),false);
  const eid='evt_late_'+randomBytes(8).toString('hex'),args=[eid,'2'.repeat(64),messageId,'DEFERRED',new Date()];
  await ctx.root.query('SELECT identity.record_resend_event($1,$2,$3,$4,$5)',args);await ctx.root.query('SELECT identity.record_resend_event($1,$2,$3,$4,$5)',args);
  assert.equal((await get(first)).state,'DELIVERED');
  await assert.rejects(ctx.root.query('SELECT identity.record_resend_event($1,$2,$3,$4,$5)',[eid,'3'.repeat(64),...args.slice(2)]),/WEBHOOK_EVENT_CONFLICT/);
  const retry=await enqueue();
  const throttled=persistentCommunicationWorker({query,key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport:async()=>{throw providerHttpError('raw provider body',429,'120');}});
  await assert.rejects(throttled(),/DELIVERY_FAILED/);const retried=await get(retry);assert.equal(retried.state,'QUEUED');assert.equal(retried.last_error_code,'HTTP_429');assert.ok(new Date(retried.next_attempt_at)>Date.now()+110000);
  await ctx.root.query("UPDATE identity.communication SET next_attempt_at=now() WHERE id=$1",[retry]);
  const claim=(await worker.query("SELECT identity.claim_communication('resend') item")).rows[0].item;assert.equal(claim.id,retry);
  assert.equal((await worker.query('SELECT identity.settle_communication($1,$2,$3) ok',[retry,randomUUID(),randomUUID()])).rows[0].ok,false);
  await ctx.root.query("UPDATE identity.communication SET lease_until=now()-interval '1 second' WHERE id=$1",[retry]);
  assert.equal((await worker.query("SELECT identity.claim_communication('smtp') item")).rows[0].item,null);assert.equal((await get(retry)).last_error_code,'ACCEPTANCE_UNCERTAIN');
  const uncertain=await enqueue();const smtpClaim=(await worker.query("SELECT identity.claim_communication('smtp') item")).rows[0].item;
  assert.equal(smtpClaim.id,uncertain);
  await worker.query("SELECT identity.fail_communication($1,$2,'TIMEOUT',true,true,0)",[uncertain,smtpClaim.leaseId]);assert.equal((await get(uncertain)).state,'FAILED');
  const permanent=await enqueue();const bad=persistentCommunicationWorker({query,key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport:async()=>{throw providerHttpError('never persist',403);}});
  await assert.rejects(bad(),/DELIVERY_FAILED/);assert.equal((await get(permanent)).state,'FAILED');assert.equal((await get(permanent)).last_error_code,'HTTP_403');
  const window=await enqueue();await ctx.root.query("UPDATE identity.communication SET first_attempt_at=now()-interval '24 hours',provider='resend',attempts=1 WHERE id=$1",[window]);
  assert.equal((await worker.query("SELECT identity.claim_communication('resend') item")).rows[0].item,null);assert.equal((await get(window)).state,'FAILED');
  // Relevance uses current portfolio rather than the current interactive actor.
  const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  const analyst='u_'+randomUUID(),analystEmail='analyst.'+randomBytes(6).toString('hex')+'@adtis.org.br';
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role) VALUES($1,'Analista sintético','ANALISTA')",[analyst]);
  await ctx.root.query('INSERT INTO identity.principal(user_id,login,verified_at) VALUES($1,$2,now())',[analyst,analystEmail]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,'ANALISTA',ARRAY['evaluation.read','workflow.read','document.read'],'INTERNAL','GLOBAL',$2,'lsnADMIN')",[analyst,parent]);
  await ctx.root.query("INSERT INTO identity.communication_preference(user_id,category,email,inbox) VALUES($1,'DISEC',true,true)",[analyst]);
  const company=randomUUID();await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Empresa sintética','Tecnologia','Fortaleza')",[company]);
  await ctx.root.query("INSERT INTO identity.portfolio(startup_reference,startup_id,analyst_id,assigned_by,reason) VALUES($1,$1,$2,'lsnADMIN','Carteira de teste isolado')",[company,analyst]);
  await ctx.root.query("SELECT identity.emit_domain_communication('DISEC_STARTED',$1,$2,$3)",[company,randomUUID(),'synthetic:'+randomUUID()]);
  const scoped=(await ctx.root.query("SELECT id FROM identity.communication WHERE user_id=$1 AND kind='DISEC_STARTED'",[analyst])).rows[0].id;
  assert.equal((await ctx.root.query('SELECT identity.communication_valid($1) ok',[scoped])).rows[0].ok,true);
  await ctx.root.query('DELETE FROM identity.portfolio WHERE startup_id=$1',[company]);
  assert.equal((await ctx.root.query('SELECT identity.communication_valid($1) ok',[scoped])).rows[0].ok,false);
  assert.equal((await worker.query("SELECT identity.claim_communication('resend') item")).rows[0].item,null);assert.equal((await get(scoped)).state,'SUPPRESSED');
  const before=(await ctx.root.query("SELECT count(*)::int n FROM identity.communication WHERE kind='SESSION_SUSPICIOUS' AND user_id=$1",[uid])).rows[0].n;
  for(let i=0;i<5;i++)await ctx.auth.query('SELECT adtis.auth_record_login_result($1,false)',[email]);
  const after=(await ctx.root.query("SELECT count(*)::int n FROM identity.communication WHERE kind='SESSION_SUSPICIOUS' AND user_id=$1",[uid])).rows[0].n;assert.equal(after,before+1,'entering a blocked login window must notify exactly once');
  const activation=await enqueue('ACCESS_ACTIVATED');assert.equal((await ctx.root.query('SELECT identity.communication_valid($1) ok',[activation])).rows[0].ok,true,'activation for a verified invited identity must not require self-registration');
 }finally{await worker.end();}
 await ctx.request('/notifications',{cookie:sa.cookie,expected:200});
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:1000}});await context.addCookies([{name:'adtis_session',value:sa.cookie.split('=')[1],url:ctx.origin}]);
   const page=await context.newPage();await page.goto(ctx.origin+'/');
   await page.waitForFunction(()=>document.querySelector('button[aria-label="Notificações"]')?.dataset.realNotifications==='true');
   await page.getByRole('button',{name:'Notificações',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Notificações',exact:true});
   await dialog.locator('summary').filter({hasText:'Preferências de comunicação'}).click();
   const security=dialog.locator('fieldset').filter({has:page.locator('legend',{hasText:'Segurança da conta'})});await security.getByRole('checkbox').first().waitFor();assert.equal(await security.getByRole('checkbox').first().isDisabled(),true);
   const business=dialog.locator('form').filter({has:page.locator('legend',{hasText:'Empresas e acompanhamento'})});await business.getByRole('checkbox',{name:'E-mail',exact:true}).setChecked(width===390);
   await business.getByRole('button',{name:'Salvar Empresas e acompanhamento',exact:true}).click();await dialog.getByRole('status').filter({hasText:'Preferências salvas.'}).waitFor();
   assert.equal(await dialog.evaluate(element=>element.scrollWidth>element.clientWidth),false);await dialog.screenshot({path:artifactPath('communication-preferences-'+width+'.png')});
   await dialog.getByRole('button',{name:'Fechar',exact:true}).click();await page.locator('#adtis-notification-dialog').waitFor({state:'detached'});assert.equal(await page.locator('#adtis-notification-dialog').count(),0);await context.close();
  }
 }finally{await browser.close();}
 console.log('PASS COMMUNICATION_QUEUE: dedupe, lease CAS, Retry-After, permanent failure, receipt-before-settle, monotonic webhook, provider fencing, 23h, portfolio revocation and login-block warning');
 console.log('PASS COMMUNICATION_BROWSER: own preferences 1440/390, critical channel locked and no dialog overflow');
 console.log('PASS COMMUNICATION_PREFERENCES: own revision, closed body, immutable security and catalog');
}finally{await ctx.close();}
