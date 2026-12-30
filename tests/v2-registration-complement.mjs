import assert from 'node:assert/strict';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {artifactPath} from './artifacts.mjs';
import {testRuntime} from './v2-test-runtime.mjs';
import {revealVerificationCode} from '../server/delivery-secrets.mjs';
const ctx=await testRuntime(process.argv[2]);
let browser;
const digest=token=>createHash('sha256').update(token).digest('hex');
const request=(path,options={})=>{ctx.tick();return ctx.request(path,options);};
const post=(path,body,expected=200,cookie='')=>request(path,{method:'POST',body,expected,cookie});
const profile={name:'Pessoa complemento sintética',phone:'85999990000',organization:'Instituição sintética',purpose:'Solicitação institucional de teste'};
const password='Synthetic-complement-password-12345';
async function begin(){
 const email='complement.'+randomBytes(8).toString('hex')+'@adtis.org.br';
 const token=(await post('/identity/registration/start',{...profile,email},202)).json.continuationToken;
 const row=(await ctx.root.query('SELECT * FROM identity.delivery_secret WHERE digest=$1',[digest(token)])).rows[0];
 const code=revealVerificationCode({digest:row.digest,verificationCiphertext:row.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);
 await post('/identity/verify-email',{token,email,code});
 const accepted=(await post('/identity/accept',{token,name:profile.name,password,passwordConfirmation:password,termsAccepted:true,privacyAcknowledged:true},201)).json;
 const registration=(await ctx.root.query('SELECT * FROM identity.registration WHERE user_id=$1',[accepted.id])).rows[0];
 return {token,email,uid:accepted.id,registration};
}
try{
 const sa=await ctx.session('lsnADMIN'),own=await begin(),other=await begin();
 const history=token=>post('/identity/registration/complement',{token});
 assert.deepEqual((await history(own.token)).json.items,[]);
 const path='/identity/registrations/'+own.registration.id+'/complements';
 const message='Informe sua relação com a organização. <img src=x onerror=alert(1)>';
 await post(path,{revision:Number(own.registration.revision),message},401);
 await post(path,{revision:Number(own.registration.revision)-1,message},409,sa.cookie);
 await post(path,{revision:Number(own.registration.revision),message:'curto'},422,sa.cookie);
 await ctx.root.query("UPDATE identity.session_security SET recent_auth_at=now()-interval '10 minutes' WHERE token_hash=$1",[sa.digest]);
 await post(path,{revision:Number(own.registration.revision),message},403,sa.cookie);
 await ctx.root.query('UPDATE identity.session_security SET recent_auth_at=now() WHERE token_hash=$1',[sa.digest]);
 const before=(await ctx.root.query('SELECT count(*)::int n FROM identity.assignment WHERE user_id=$1',[own.uid])).rows[0].n;
 const requestKey=randomUUID(),requestBody={revision:Number(own.registration.revision),message};
 await request(path,{method:'POST',body:requestBody,key:requestKey,cookie:sa.cookie,expected:200});
 assert.equal((await request(path,{method:'POST',body:requestBody,key:requestKey,cookie:sa.cookie,expected:200})).response.headers.get('idempotency-replayed'),'true');
 let current=(await history(own.token)).json;
 assert.equal(current.state,'COMPLEMENT_REQUIRED');assert.equal(current.items.length,1);assert.equal(current.items[0].message,message);
 assert.equal((await request('/identity/registration-metrics',{cookie:sa.cookie,expected:200})).json.pendingReview,2);
 const filtered=(await request('/identity/registrations?state=COMPLEMENT_REQUIRED',{cookie:sa.cookie,expected:200})).json.items;assert.equal(filtered.length,1);assert.equal(filtered[0].id,own.registration.id);
 assert.equal(current.canReply,true);assert.equal(current.items[0].response,null);
 assert.deepEqual(Object.keys(current.items[0]).sort(),['cancelledAt','id','message','requestedAt','respondedAt','response']);
 assert.doesNotMatch(JSON.stringify(current),/issued_by|requestedBy|lsnADMIN|reason|password|digest|ciphertext/);
 assert.equal((await post('/identity/registration/status',{token:own.token})).json.state,'COMPLEMENT_REQUIRED');
 assert.equal((await history(other.token)).json.items.length,0);
 await post(path,{revision:current.revision,message},422,sa.cookie);
 await post('/identity/registrations/'+own.registration.id+'/review',{revision:current.revision,decision:'APPROVED',reason:'Justificativa administrativa privada'},422,sa.cookie);
 const state=(await ctx.root.query('SELECT * FROM identity.account_state WHERE user_id=$1',[own.uid])).rows[0];
 await post('/identity/accounts/'+own.uid+'/state',{state:'ACTIVE',revision:Number(state.revision),reason:'Ativação antecipada indevida'},409,sa.cookie);
 const answer={token:own.token,complementId:current.items[0].id,revision:current.revision,response:'Sou representante da organização. <script>alert(1)</script>'};
 await post('/identity/registration/complement/reply',{...answer,token:other.token},422);
 await post('/identity/registration/complement/reply',{...answer,registrationId:other.registration.id},422);
 await post('/identity/registration/complement/reply',{...answer,revision:current.revision-1},409);
 await post('/identity/registration/complement/reply',{...answer,response:'curto'},422);
 const [a,b]=await Promise.all([post('/identity/registration/complement/reply',answer),post('/identity/registration/complement/reply',answer)]);assert.deepEqual(a.json,b.json);
 await post('/identity/registration/complement/reply',{...answer,response:'Tentativa de mudar resposta já registrada'},409);
 current=(await history(own.token)).json;assert.equal(current.state,'PENDING_REVIEW');assert.equal(current.canReply,false);assert.equal(current.items[0].response,answer.response);assert.ok(current.items[0].respondedAt);
 const notifications=(await ctx.root.query("SELECT count(*)::int n FROM workflow.notification WHERE dedupe LIKE $1",['registration-complement:'+answer.complementId+':%'])).rows[0].n;assert.equal(notifications,1);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.assignment WHERE user_id=$1',[own.uid])).rows[0].n,before);
 assert.equal((await ctx.root.query('SELECT active FROM adtis.app_user WHERE id=$1',[own.uid])).rows[0].active,false);
 await post('/identity/registrations/'+own.registration.id+'/review',{revision:current.revision,decision:'APPROVED',reason:'Justificativa administrativa privada'},200,sa.cookie);
 const final=(await history(own.token)).json;assert.equal(final.state,'APPROVED');assert.equal(final.items.length,1);assert.doesNotMatch(JSON.stringify(final),/Justificativa administrativa privada/);
 const admin=(await request('/identity/registrations',{cookie:sa.cookie,expected:200})).json.items.find(r=>r.id===own.registration.id);assert.equal(admin.complements[0].response,answer.response);
 for(const sql of [
  "UPDATE identity.access_token SET revoked_at=now() WHERE digest=$1",
  "UPDATE identity.access_token SET expires_at=now()-interval '1 second' WHERE digest=$1",
  "UPDATE identity.email_verification SET revoked_at=now() WHERE access_digest=$1",
  "UPDATE identity.registration SET consent_at=NULL WHERE access_id=(SELECT id FROM identity.access_token WHERE digest=$1)",
 ]){
  await ctx.root.query('BEGIN');try{await ctx.root.query(sql,[digest(other.token)]);assert.equal((await ctx.root.query('SELECT identity.registration_complement_view($1) data',[digest(other.token)])).rows[0].data,null);}finally{await ctx.root.query('ROLLBACK');}
 }
 await ctx.root.query("UPDATE identity.access_token SET expires_at=now()-interval '1 second' WHERE digest=$1",[digest(other.token)]);
 await post('/identity/registration/complement',{token:other.token},422);
 await post('/identity/registrations/'+other.registration.id+'/complements',{revision:Number(other.registration.revision),message},409,sa.cookie);
 await assert.rejects(ctx.api.query('SELECT * FROM identity.registration_complement'),/permission denied/);
 for(const role of ['app_auth','app_worker'])assert.equal((await ctx.root.query("SELECT has_function_privilege($1,'identity.registration_complement_view(text)','EXECUTE') allowed",[role])).rows[0].allowed,false);
 assert.equal((await ctx.root.query("SELECT has_function_privilege('app_api','identity.own_registration_id(text)','EXECUTE') allowed")).rows[0].allowed,false);
 const cancelled=await begin();
 await post('/identity/registrations/'+cancelled.registration.id+'/complements',{revision:Number(cancelled.registration.revision),message},200,sa.cookie);
 const pendingCancel=(await history(cancelled.token)).json;
 await ctx.root.query("UPDATE identity.access_token SET expires_at=now()-interval '1 second' WHERE digest=$1",[digest(cancelled.token)]);
 await post('/identity/registration/complement/reply',{token:cancelled.token,complementId:pendingCancel.items[0].id,revision:pendingCancel.revision,response:answer.response},422);
 await post('/identity/registrations/'+cancelled.registration.id+'/complements/cancel',{revision:pendingCancel.revision,reason:'Pedido encerrado após expiração do link'},200,sa.cookie);
 const afterCancel=(await ctx.root.query('SELECT state,revision FROM identity.registration WHERE id=$1',[cancelled.registration.id])).rows[0];assert.equal(afterCancel.state,'PENDING_REVIEW');
 await post('/identity/registrations/'+cancelled.registration.id+'/review',{revision:Number(afterCancel.revision),decision:'REJECTED',reason:'Análise administrativa após encerramento'},200,sa.cookie);
 const rollback=await begin();
 await post('/identity/registrations/'+rollback.registration.id+'/complements',{revision:Number(rollback.registration.revision),message},200,sa.cookie);
 const rb=(await history(rollback.token)).json,rbId=rb.items[0].id;
 await ctx.root.query("ALTER TABLE workflow.notification ADD CONSTRAINT synthetic_complement_rollback CHECK(dedupe NOT LIKE 'registration-complement:"+rbId+":%')");
 await post('/identity/registration/complement/reply',{token:rollback.token,complementId:rbId,revision:rb.revision,response:answer.response},409);
 const unchanged=(await history(rollback.token)).json;assert.equal(unchanged.state,'COMPLEMENT_REQUIRED');assert.equal(unchanged.revision,rb.revision);assert.equal(unchanged.items[0].response,null);
 await ctx.root.query('ALTER TABLE workflow.notification DROP CONSTRAINT synthetic_complement_rollback');
 await post('/identity/registration/complement/reply',{token:rollback.token,complementId:rbId,revision:rb.revision,response:answer.response});
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM adtis.admin_session WHERE user_id=$1',[rollback.uid])).rows[0].n,0);
 console.log('PASS REGISTRATION_COMPLEMENT_HTTP_SQL: scoped proof, public/internal separation, guarded state, revision, concurrent replay, notifications and final approval');
 browser=await chromium.launch({headless:true});
 const adminContext=await browser.newContext();await adminContext.addCookies([{name:'adtis_session',value:sa.cookie.split('=')[1],url:ctx.origin}]);
 const adminPage=await adminContext.newPage();const pageErrors=[];adminPage.on('pageerror',e=>pageErrors.push(e.message));
 const ui=await begin();
 await adminPage.goto(ctx.origin,{waitUntil:'networkidle'});
 await adminPage.getByRole('link',{name:'Gestão de Pessoas',exact:true}).click();
 const people=adminPage.frameLocator('#adtis-superadmin-frame');
 await people.getByRole('tab',{name:/Solicitações/}).click();
 const card=people.locator('.request-person-card').filter({hasText:ui.email});
 await card.getByRole('button',{name:'Solicitar complemento',exact:true}).click({timeout:5000});
 const dialog=people.getByRole('dialog',{name:'Solicitar complemento cadastral',exact:true});
 await dialog.locator('[name=message]').fill(message);await dialog.locator('[name=password]').fill('Synthetic-only-password-12345');
 await dialog.getByRole('button',{name:'Solicitar complemento',exact:true}).click();
 await card.getByText('Complemento pendente',{exact:true}).waitFor();
 assert.equal(await card.getByRole('button',{name:/^(Analisar|Recusar)$/}).count(),0);
 for(const width of [1440,390]){
  const item=width===1440?ui:await begin();
  if(width!==1440)await post('/identity/registrations/'+item.registration.id+'/complements',{revision:Number(item.registration.revision),message},200,sa.cookie);
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));
  await page.goto(ctx.origin+'/pages/acesso.html?mode=status#solicitacao/'+item.token,{waitUntil:'networkidle'});
  await page.getByLabel('Resposta ao complemento',{exact:true}).fill(answer.response);
  assert.equal(await page.locator('img[src=x],script:not([src])').count(),0);
  await page.screenshot({path:artifactPath('registration-complement-'+width+'.png'),fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'Enviar complemento',exact:true}).click();
  await page.locator('#tracking-state[data-state=PENDING_REVIEW]').waitFor();
  assert.equal(await page.getByLabel('Resposta ao complemento',{exact:true}).count(),0);
  assert.equal(await page.locator('script:not([src]),img[src=x]').count(),0);
  const stored=await page.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)].join(' '));assert.equal(stored.includes(item.token),false);
  await context.close();
 }
 const refreshed=adminPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/identity/registrations');
 await people.getByRole('button',{name:'Atualizar solicitações',exact:true}).click();await refreshed;
 await adminPage.waitForFunction(()=>document.getElementById('adtis-superadmin-frame')?.contentWindow?.ADTIS_BRIDGE_STATUS==='ready');
 await card.getByRole('button',{name:'Detalhes do cadastro',exact:true}).click();
 const details=people.getByRole('dialog',{name:'Detalhes do cadastro',exact:true});
 try{await details.getByText(answer.response,{exact:false}).waitFor({timeout:5000});}catch(error){
  const frame=adminPage.frames().find(f=>f.url().includes('/pages/gestao-pessoas.html'));
  console.log('COMPLEMENT_DETAILS_DIAGNOSTIC',await frame.evaluate(()=>({status:window.ADTIS_BRIDGE_STATUS,open:document.getElementById('editModal')?.open,title:document.getElementById('editTitle')?.textContent,body:document.getElementById('editBody')?.textContent})));
  await adminPage.screenshot({path:artifactPath('registration-complement-details-failure.png'),fullPage:true});throw error;
 }
assert.equal(await details.locator('img[src=x]').count(),0);
 for(const kind of ['history','reply']){
  const late=await begin();await post('/identity/registrations/'+late.registration.id+'/complements',{revision:Number(late.registration.revision),message},200,sa.cookie);
  const context=await browser.newContext(),page=await context.newPage();let release,arrive;
  const gate=new Promise(r=>release=r),started=new Promise(r=>arrive=r);
  const hold=async route=>{const response=await route.fetch();assert.equal(response.status(),200);arrive();await gate;await route.fulfill({response});};
  if(kind==='history')await page.route('**/api/identity/registration/complement',hold);
  await page.goto(ctx.origin+'/pages/acesso.html?mode=status#solicitacao/'+late.token,{waitUntil:'domcontentloaded'});
  if(kind==='reply'){
   await page.getByLabel('Resposta ao complemento',{exact:true}).fill(answer.response);await page.route('**/api/identity/registration/complement/reply',hold);await page.getByRole('button',{name:'Enviar complemento',exact:true}).click();
  }
  await started;await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));release();
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await page.locator('body').getAttribute('data-access-stage'),'closed');assert.equal(await page.getByLabel('Resposta ao complemento',{exact:true}).count(),0);assert.equal((await page.locator('body').textContent()).includes(message),false);await context.close();
 }
 console.log('PASS REGISTRATION_COMPLEMENT_LIFECYCLE: late real history and reply responses cannot restore private content after pagehide');
 assert.deepEqual(pageErrors,[]);console.log('PASS REGISTRATION_COMPLEMENT_BROWSER: governed admin request, pending list, owner reply, escaped history, desktop/mobile and no secret storage');
 await adminContext.close();
}finally{await browser?.close();await ctx.close();}
