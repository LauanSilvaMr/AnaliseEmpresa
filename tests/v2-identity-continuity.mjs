// Disposable-only contract journey. The integrator owns execution and route/grant wiring.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {testRuntime} from './v2-test-runtime.mjs';
import {revealVerificationCode} from '../server/delivery-secrets.mjs';
import {hashPassword} from '../server/password.mjs';
import {chromium} from 'playwright';
import {artifactPath} from './artifacts.mjs';

const ctx=await testRuntime(process.argv[2]);
let browser;
const digest=value=>createHash('sha256').update(value).digest('hex');
const random=()=>randomBytes(32).toString('hex');
const suffix=()=>randomBytes(8).toString('hex');
const password='Synthetic-continuity-password-12345';
const profile={name:'Pessoa continuidade sintética',phone:'85999990000',organization:'Instituição sintética',purpose:'Verificar continuidade segura da solicitação'};
const renewPath='/identity/registration/tracking/renew';
const changePath='/identity/principal/transition';
const post=(path,body,expected=200,cookie='')=>{ctx.tick();return ctx.request(path,{method:'POST',body,cookie,...(expected===null?{}:{expected})});};
const status=(token,expected=200)=>post('/identity/registration/status',{token},expected);
async function challenge(token){return(await ctx.root.query('SELECT * FROM identity.continuity_challenge WHERE digest=$1',[digest(token)])).rows[0];}
async function codeFor(token){
 const ch=await challenge(token);
 assert.ok(ch,'real/decoy challenge must be independently addressable by digest');
 const item=(await ctx.root.query('SELECT kind,dedupe,secret_ciphertext,recipient,metadata FROM identity.communication WHERE reference_id=$1',[ch.id])).rows[0];
 assert.ok(item,'real admitted challenge must enqueue atomically');
 const {openCommunicationSecret}=await import('../server/communication-secrets.mjs');
 const secret=openCommunicationSecret(item.kind,item.dedupe,item.secret_ciphertext,process.env.ADTIS_DELIVERY_KEY);
 assert.match(secret.code,/^\d{8}$/);
 assert.ok(secret.urlPath.includes('#'));
 assert.equal(secret.urlPath.includes(secret.code),false);
 assert.equal(secret.urlPath.includes(item.recipient),false);
 assert.deepEqual(Object.keys(item.metadata).sort(),item.kind==='TRACKING_RENEWAL_CODE'?['expiresAt','protocol']:['expiresAt']);
 return {code:secret.code,challenge:ch,item};
}
async function registration({expired=true,complete=true,domain='adtis.org.br'}={}){
 const email='continuity.'+suffix()+'@'+domain;
 const token=(await post('/identity/registration/start',{...profile,email},202)).json.continuationToken;
 if(!complete)return {email,token};
 const row=(await ctx.root.query('SELECT * FROM identity.delivery_secret WHERE digest=$1',[digest(token)])).rows[0];
 const code=revealVerificationCode({digest:row.digest,verificationCiphertext:row.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);
 await post('/identity/verify-email',{token,email,code});
 const accepted=(await post('/identity/accept',{token,name:profile.name,password,passwordConfirmation:password,termsAccepted:true,privacyAcknowledged:true},201)).json;
 const reg=(await ctx.root.query('SELECT * FROM identity.registration WHERE user_id=$1',[accepted.id])).rows[0];
 if(expired){
  // Preserve chronological historical proof; never make consumption occur after expiry.
  await ctx.root.query("UPDATE identity.access_token SET created_at=created_at-interval '3 days',expires_at=expires_at-interval '3 days',consumed_at=consumed_at-interval '3 days' WHERE digest=$1",[digest(token)]);
  await ctx.root.query("UPDATE identity.email_verification SET created_at=created_at-interval '3 days',expires_at=expires_at-interval '3 days',verified_at=verified_at-interval '3 days',used_at=used_at-interval '3 days' WHERE access_digest=$1",[digest(token)]);
  await ctx.root.query("UPDATE identity.registration SET requested_at=requested_at-interval '3 days',verified_at=verified_at-interval '3 days',consent_at=consent_at-interval '3 days' WHERE id=$1",[reg.id]);
 }
 return {email,token,uid:accepted.id,registration:reg,protocol:accepted.protocol};
}
async function beginRenew(own){return(await post(renewPath,{email:own.email,protocol:own.protocol},202)).json;}
async function renew(own){
 const started=await beginRenew(own),proof=await codeFor(started.challengeToken);
 const body={challengeToken:started.challengeToken,email:own.email,protocol:own.protocol,code:proof.code};
 const confirmed=(await post(renewPath+'/confirm',body)).json;
 return {...started,...confirmed,proof,body};
}
async function legacy({mfa=false}={}){
 const uid='u_'+randomUUID(),login='legacy.'+suffix()+'@example.invalid';
 await ctx.root.query('BEGIN');
 try{
  // Simulate a row predating066, without disabling any global trigger.
  await ctx.root.query('SET LOCAL session_replication_role=replica');
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Titular legado sintético','USUARIO',true)",[uid]);
  await ctx.root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)',[uid,login]);
  await ctx.root.query('INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)',[uid,await hashPassword(password)]);
  await ctx.root.query('COMMIT');
 }catch(e){await ctx.root.query('ROLLBACK');throw e;}
 if(mfa){
  await ctx.root.query('INSERT INTO identity.auth_requirement(user_id,mfa_required) VALUES($1,true)',[uid]);
  await ctx.root.query("INSERT INTO identity.mfa_device(user_id,proof_verifier,secret_ciphertext,confirmed_at) VALUES($1,$2,$3,now())",[uid,random(),'A'.repeat(80)]);
 }
 const session=await ctx.session(uid);
 await ctx.root.query('UPDATE identity.session_security SET password_verified_at=now(),recent_auth_at=now() WHERE token_hash=$1',[session.digest]);
 return {uid,login,...session,newLogin:'migrated.'+suffix()+'@adtis.org.br'};
}
const startChange=own=>post(changePath,{newLogin:own.newLogin,password},202,own.cookie);
const finishChange=(own,token,code,expected=200)=>post(changePath+'/confirm',{challengeToken:token,newLogin:own.newLogin,code},expected,own.cookie);

try{
 const own=await registration();
 const expiredOriginal=(await ctx.root.query('SELECT expires_at FROM identity.access_token WHERE digest=$1',[digest(own.token)])).rows[0].expires_at;
 await status(own.token,422);
 const renewed=await renew(own);
 assert.equal(renewed.verified,true);
 assert.equal(renewed.expiresInSeconds,172800);
 assert.match(renewed.trackingToken,/^[a-f0-9]{64}$/);
 assert.notEqual(renewed.trackingToken,own.token);
 const view=(await status(renewed.trackingToken)).json;
 assert.equal(view.protocol,own.protocol);
 assert.equal(view.state,'PENDING_REVIEW');
 assert.ok(Date.parse(view.expiresAt)>Date.now()+47*60*60*1000);
 assert.deepEqual(Object.keys(view).sort(),['expiresAt','protocol','requestedAt','reviewedAt','state','verifiedAt']);
 assert.equal((await ctx.root.query('SELECT expires_at FROM identity.access_token WHERE digest=$1',[digest(own.token)])).rows[0].expires_at.toISOString(),expiredOriginal.toISOString());
 await status(own.token,422);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.access_token WHERE digest=$1',[digest(renewed.trackingToken)])).rows[0].n,0);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM adtis.admin_session WHERE user_id=$1',[own.uid])).rows[0].n,0);
 for(const token of [renewed.trackingToken,renewed.challengeToken]){
  await post('/identity/access-info',{token},422);
  await post('/identity/accept',{token,password,passwordConfirmation:password},422);
  await post('/identity/verify-email',{token,email:own.email,code:renewed.proof.code},422);
 }
 await post(renewPath+'/confirm',renewed.body,422);
 assert.equal((await ctx.root.query('SELECT identity.continuity_delivery_valid($1,$2) valid',['TRACKING_RENEWAL_CODE',renewed.proof.challenge.id])).rows[0].valid,false);
 // Renewal restores the ability to request and answer a complement, without a new registration.
 const admin=await ctx.session('lsnADMIN');
 await post('/identity/registrations/'+own.registration.id+'/complements',{revision:Number(own.registration.revision),message:'Confirme sua relação institucional para concluir a análise.'},200,admin.cookie);
 const complement=(await post('/identity/registration/complement',{token:renewed.trackingToken})).json;
 assert.equal(complement.canReply,true);
 assert.equal(complement.expiresAt,view.expiresAt);
 await post('/identity/registration/complement/reply',{token:renewed.trackingToken,complementId:complement.items[0].id,revision:complement.revision,response:'Atuo como representante institucional da organização informada.'});
 assert.equal((await status(renewed.trackingToken)).json.state,'PENDING_REVIEW');
 assert.equal((await ctx.root.query('SELECT active FROM adtis.app_user WHERE id=$1',[own.uid])).rows[0].active,false);
 // Nonexistent, incomplete and mismatched protocol pairs get an indistinguishable202 decoy.
 const incomplete=await registration({complete:false});
 for(const input of [
  {email:'unknown.'+suffix()+'@adtis.org.br',protocol:'ADTIS-'+randomUUID().replaceAll('-','')},
  {email:own.email,protocol:'ADTIS-'+randomUUID().replaceAll('-','')},
  {email:incomplete.email,protocol:'ADTIS-'+randomUUID().replaceAll('-','')},
 ]){
  const decoy=(await post(renewPath,input,202)).json;
  assert.deepEqual(Object.keys(decoy).sort(),['challengeToken','expiresInSeconds','queued','resendAfterSeconds']);
  assert.equal(decoy.queued,true);assert.equal(decoy.expiresInSeconds,600);assert.equal(decoy.resendAfterSeconds,60);
  const ch=await challenge(decoy.challengeToken);assert.equal(ch.decoy,true);
  assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.communication WHERE reference_id=$1',[ch.id])).rows[0].n,0);
  await post(renewPath+'/confirm',{...input,challengeToken:decoy.challengeToken,code:'00000000'},422);
 }
 // Migration 080 admits complete external addresses for self-registration.
 // A syntactically valid external lookalike must not be treated as the
 // institutional account or enqueue anything for another person's protocol.
 for(const domain of ['adtis.org.br.evil','sub.adtis.org.br']){
  const email=own.email.split('@')[0]+'@'+domain;
  const decoy=(await post(renewPath,{email,protocol:own.protocol},202)).json;
  assert.deepEqual(Object.keys(decoy).sort(),['challengeToken','expiresInSeconds','queued','resendAfterSeconds']);
  assert.equal(decoy.queued,true);
  const ch=await challenge(decoy.challengeToken);
  assert.equal(ch.decoy,true);assert.equal(ch.user_id,null);assert.equal(ch.recipient,null);
  assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.communication WHERE reference_id=$1',[ch.id])).rows[0].n,0);
  await post(renewPath+'/confirm',{email,protocol:own.protocol,challengeToken:decoy.challengeToken,code:'00000000'},422);
 }
 for(const email of ['pessoa','pessоa@adtis.org.br','pessoa@@example.invalid','pessoa@invalid'])
  await post(renewPath,{email,protocol:own.protocol},422);
 const external=await registration({domain:'empresa.example'});
 const externalRenewal=await renew(external);
 assert.equal(externalRenewal.verified,true);
 assert.equal(externalRenewal.proof.item.recipient,external.email);
 assert.equal((await status(externalRenewal.trackingToken)).json.protocol,external.protocol);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM adtis.admin_session WHERE user_id=$1',[external.uid])).rows[0].n,0);
 await post(renewPath+'/confirm',externalRenewal.body,422);

 await post(renewPath,{email:own.email,protocol:own.protocol,userId:own.uid},422);
 // Failed attempts persist despite HTTP422; exhaustion rejects even the formerly right code.
 const limited=await registration(),limitedStart=await beginRenew(limited),limitedProof=await codeFor(limitedStart.challengeToken);
 const wrong=limitedProof.code==='00000000'?'00000001':'00000000';
 for(let i=0;i<5;i++)await post(renewPath+'/confirm',{challengeToken:limitedStart.challengeToken,email:limited.email,protocol:limited.protocol,code:wrong},422);
 assert.equal((await challenge(limitedStart.challengeToken)).attempts,5);
 await post(renewPath+'/confirm',{challengeToken:limitedStart.challengeToken,email:limited.email,protocol:limited.protocol,code:limitedProof.code},422);
 // Cooldown cannot invalidate an admitted legitimate OTP.
 const cooled=await registration(),cooledStart=await beginRenew(cooled),cooledProof=await codeFor(cooledStart.challengeToken);
 const cooldown=(await beginRenew(cooled));assert.equal((await challenge(cooldown.challengeToken)).decoy,true);
 await post(renewPath+'/confirm',{challengeToken:cooledStart.challengeToken,email:cooled.email,protocol:cooled.protocol,code:cooledProof.code});
 // OTP TTL is authoritative even when the browser still holds a challenge token.
 const timed=await registration(),timedStart=await beginRenew(timed),timedProof=await codeFor(timedStart.challengeToken);
 await ctx.root.query("UPDATE identity.continuity_challenge SET created_at=created_at-interval '11 minutes',expires_at=expires_at-interval '11 minutes' WHERE id=$1",[timedProof.challenge.id]);
 await post(renewPath+'/confirm',{challengeToken:timedStart.challengeToken,email:timed.email,protocol:timed.protocol,code:timedProof.code},422);
 // Separate connections race on the same challenge: one winner and one grant.
 const raced=await registration(),raceStart=await beginRenew(raced),raceProof=await codeFor(raceStart.challengeToken);
 const raceBody={challengeToken:raceStart.challengeToken,email:raced.email,protocol:raced.protocol,code:raceProof.code};
 const raceResults=await Promise.all([post(renewPath+'/confirm',raceBody,null),post(renewPath+'/confirm',raceBody,null)]);
 assert.deepEqual(raceResults.map(r=>r.response.status).sort(),[200,422]);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.registration_tracking_grant WHERE challenge_id=$1',[raceProof.challenge.id])).rows[0].n,1);
 // Revocation and identity/proof mutations must invalidate renewal authority.
 for(const mutation of [
  'UPDATE identity.access_token SET revoked_at=now() WHERE user_id=$1',
  'UPDATE identity.email_verification SET revoked_at=now() WHERE access_digest IN (SELECT digest FROM identity.access_token WHERE user_id=$1)',
  'UPDATE identity.registration SET consent_at=NULL WHERE user_id=$1',
 ]){
  const changed=await registration(),started=await beginRenew(changed),proof=await codeFor(started.challengeToken);
  await ctx.root.query(mutation,[changed.uid]);
  await post(renewPath+'/confirm',{challengeToken:started.challengeToken,email:changed.email,protocol:changed.protocol,code:proof.code},422);
 }
 // A legacy transition changes only the login, keeps history and revokes this user's sessions.
 const old=await legacy(),second=await ctx.session(old.uid),unrelated=await legacy(),oldSnapshot=(await ctx.root.query('SELECT to_jsonb(u) u,to_jsonb(c) c FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id WHERE u.id=$1',[old.uid])).rows[0];
 const oldRecovery=random();
 await ctx.root.query("INSERT INTO identity.access_token(digest,purpose,login,user_id,template,expires_at) VALUES($1,'RECOVERY',$2,$3,'{}',now()+interval '1 hour')",[digest(oldRecovery),old.login,old.uid]);
 const oldInvite=random();
 await ctx.root.query("INSERT INTO identity.access_token(digest,purpose,login,user_id,template,expires_at) VALUES($1,'INVITE',$2,$3,'{}',now()+interval '1 hour')",[digest(oldInvite),old.login,old.uid]);
 await post(changePath,{newLogin:old.newLogin,password},401);
 await post(changePath,{newLogin:old.newLogin,password:'incorrect'},403,old.cookie);
 const transition=(await startChange(old)).json,transitionProof=await codeFor(transition.challengeToken);
 assert.equal(transitionProof.item.recipient,old.newLogin);
 assert.equal(transitionProof.item.kind,'IDENTITY_CHANGE_CODE');
 // A second session, even of the same user, cannot consume ownership proof bound to the first.
 await finishChange({...old,cookie:second.cookie},transition.challengeToken,transitionProof.code,422);
 await finishChange(old,transition.challengeToken,transitionProof.code);
 assert.equal((await ctx.root.query('SELECT login FROM identity.principal WHERE user_id=$1',[old.uid])).rows[0].login,old.newLogin);
 assert.deepEqual((await ctx.root.query('SELECT to_jsonb(u) u,to_jsonb(c) c FROM adtis.app_user u JOIN adtis.admin_credential c ON c.user_id=u.id WHERE u.id=$1',[old.uid])).rows[0],oldSnapshot);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM adtis.admin_session WHERE user_id=$1 AND revoked_at IS NULL',[old.uid])).rows[0].n,0);
 assert.equal((await ctx.root.query('SELECT revoked_at IS NULL active FROM adtis.admin_session WHERE token_hash=$1',[unrelated.digest])).rows[0].active,true);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.access_token WHERE digest=ANY($1) AND revoked_at IS NOT NULL',[[digest(oldInvite),digest(oldRecovery)]])).rows[0].n,2);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.principal_transition WHERE user_id=$1',[old.uid])).rows[0].n,1);
 await post('/auth/login',{username:old.login,password},401);
 await post('/auth/login',{username:old.newLogin,password});
 // SQL enforces fresh password/MFA at commit; no boolean request can substitute.
 for(const mutation of [
  "UPDATE identity.session_security SET password_verified_at=now()-interval '6 minutes' WHERE token_hash=$1",
  "UPDATE identity.session_security SET mfa_verified_at=now()-interval '6 minutes' WHERE token_hash=$1",
  "UPDATE identity.session_security SET factor_level=1 WHERE token_hash=$1",
 ]){
  const stale=await legacy({mfa:true}),started=(await startChange(stale)).json,proof=await codeFor(started.challengeToken);
  await ctx.root.query(mutation,[stale.digest]);
  const response=await finishChange(stale,started.challengeToken,proof.code,null);
  assert.ok([401,403,422].includes(response.response.status));
  assert.equal((await ctx.root.query('SELECT login FROM identity.principal WHERE user_id=$1',[stale.uid])).rows[0].login,stale.login);
  assert.equal((await ctx.root.query('SELECT identity.continuity_delivery_valid($1,$2) valid',['IDENTITY_CHANGE_CODE',proof.challenge.id])).rows[0].valid,false);
 }
 const changedPassword=await legacy(),cpStart=(await startChange(changedPassword)).json,cpProof=await codeFor(cpStart.challengeToken);
 await ctx.root.query('UPDATE adtis.admin_credential SET password_hash=$2 WHERE user_id=$1',[changedPassword.uid,await hashPassword('Another-synthetic-password-12345')]);
 await finishChange(changedPassword,cpStart.challengeToken,cpProof.code,422);
 // Two proved legacy owners racing for one target login must have exactly one winner.
 const contenderA=await legacy(),contenderB=await legacy();contenderB.newLogin=contenderA.newLogin;
 const contenderStartA=(await startChange(contenderA)).json,contenderStartB=(await startChange(contenderB)).json;
 const contenderProofA=await codeFor(contenderStartA.challengeToken),contenderProofB=await codeFor(contenderStartB.challengeToken);
 const contenders=await Promise.all([
  finishChange(contenderA,contenderStartA.challengeToken,contenderProofA.code,null),
  finishChange(contenderB,contenderStartB.challengeToken,contenderProofB.code,null),
 ]);
 assert.deepEqual(contenders.map(r=>r.response.status).sort(),[200,422]);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.principal WHERE login=$1',[contenderA.newLogin])).rows[0].n,1);
 // Original lsnADMIN must fail through the SQL façade as well as HTTP.
 await post(changePath,{newLogin:'original.'+suffix()+'@adtis.org.br',password:'Synthetic-only-password-12345'},403,admin.cookie);
 await assert.rejects(ctx.sql('lsnADMIN',admin.digest,c=>c.query('SELECT identity.start_principal_transition($1,$2,$3,$4,$5,$6,$7,$8)',[
  'original.'+suffix()+'@adtis.org.br',random(),random(),random(),random(),'sealed',random(),randomUUID(),
 ])),/TRANSITION_DENIED|FORBIDDEN/);
 for(const table of ['continuity_challenge','registration_tracking_grant','principal_transition'])await assert.rejects(ctx.api.query('SELECT * FROM identity.'+table),/permission denied/);
 for(const role of ['app_api','app_auth','app_worker'])assert.equal((await ctx.root.query("SELECT has_function_privilege($1,'identity.prune_identity_continuity(integer)','EXECUTE') allowed",[role])).rows[0].allowed,false);
 const activeGrant=(await ctx.root.query('SELECT id FROM identity.registration_tracking_grant WHERE digest=$1',[digest(renewed.trackingToken)])).rows[0].id;
 await ctx.root.query("UPDATE identity.continuity_challenge SET created_at=created_at-interval '10 days',expires_at=expires_at-interval '10 days' WHERE decoy");
 const beforePrune=(await ctx.root.query('SELECT count(*)::int n FROM identity.continuity_challenge')).rows[0].n;
 await ctx.root.query('SELECT identity.prune_identity_continuity(2)');
 const afterPrune=(await ctx.root.query('SELECT count(*)::int n FROM identity.continuity_challenge')).rows[0].n;
 assert.ok(beforePrune-afterPrune>=1&&beforePrune-afterPrune<=2);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.registration_tracking_grant WHERE id=$1',[activeGrant])).rows[0].n,1);
 assert.equal((await ctx.root.query('SELECT count(*)::int n FROM identity.principal_transition WHERE user_id=$1',[old.uid])).rows[0].n,1);
 console.log('PASS IDENTITY_CONTINUITY: isolated OTP renewal, expired original preserved, complement, decoys, persistent failures, single consumption, legacy ownership, reauth/MFA, sessions and bounded retention');
 browser=await chromium.launch({headless:true});
 const browserErrors=[];
 async function assertBrowserSecrets(page,secrets){
  assert.equal(await page.evaluate(values=>[localStorage,sessionStorage].some(storage=>Array.from({length:storage.length},(_,i)=>storage.getItem(storage.key(i))).some(value=>values.some(secret=>secret&&value.includes(secret)))),secrets),false);
  const url=new URL(page.url());assert.equal(url.hash,'');
  for(const secret of secrets)if(secret)assert.equal(url.search.includes(secret),false);
 }
 async function assertNoOverflow(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 async function screenshotWithoutInputs(page,name){await assertNoOverflow(page);await page.screenshot({path:artifactPath(name),fullPage:true,mask:[page.locator('input,textarea')]});}
 async function closeLifecycle(page,secrets){
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await page.locator('#content').innerText(),'');
  assert.equal(await page.locator('#content input,#content textarea,#content a').count(),0);
  await assertBrowserSecrets(page,secrets);
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await page.getByRole('heading',{name:'Página encerrada',exact:true}).waitFor();
  assert.equal(await page.locator('#content').innerText(),'');
 }
 // Each width uses an independent mailbox proof and legacy owner; no real credentials or transport.
 for(const width of [1440,390]){
  const browserRegistration=await registration();ctx.tick();
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();page.on('pageerror',e=>browserErrors.push(e.message));
  const requestedUrls=[];page.on('request',request=>requestedUrls.push(request.url()));
  await page.goto(ctx.origin+'/pages/identity-continuity.html?mode=renew');
  await page.getByRole('heading',{name:'Renove seu acompanhamento',exact:true}).waitFor();
  await page.getByLabel('E-mail completo',{exact:true}).fill(browserRegistration.email);
  await page.getByLabel('Protocolo da solicitação',{exact:true}).fill(browserRegistration.protocol);
  const renewalResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api'+renewPath&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Solicitar código',exact:true}).click();
  const browserChallenge=(await (await renewalResponse).json()).challengeToken;
  const browserProof=await codeFor(browserChallenge);
  await page.getByRole('heading',{name:'Confirme o acompanhamento',exact:true}).waitFor();
  // The delivered link resumes OTP entry after losing the initial form's in-memory fields.
  await page.goto(ctx.origin+'/pages/identity-continuity.html#renew/'+browserChallenge);
  await page.getByRole('heading',{name:'Confirme o acompanhamento',exact:true}).waitFor();
  await assertBrowserSecrets(page,[browserChallenge,browserProof.code,password]);
  assert.equal(await page.getByLabel('E-mail completo',{exact:true}).inputValue(),'');
  await page.getByLabel('E-mail completo',{exact:true}).fill(browserRegistration.email);
  await page.getByLabel('Protocolo da solicitação',{exact:true}).fill(browserRegistration.protocol);
  await page.getByLabel('Código recebido por e-mail',{exact:true}).fill(browserProof.code);
  await screenshotWithoutInputs(page,'identity-continuity-renew-otp-'+width+'.png');
  const verifiedResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api'+renewPath+'/confirm');
  await page.getByRole('button',{name:'Confirmar e acompanhar',exact:true}).click();
  const browserTracking=(await (await verifiedResponse).json()).trackingToken;
  await page.getByRole('heading',{name:'Acompanhamento renovado',exact:true}).waitFor();
  await assertBrowserSecrets(page,[browserChallenge,browserProof.code,browserTracking,password]);
  assert.equal(await page.locator('input').count(),0);
  await screenshotWithoutInputs(page,'identity-continuity-renew-complete-'+width+'.png');
  assert.equal(requestedUrls.some(url=>url.includes(browserChallenge)||url.includes(browserProof.code)||url.includes(browserTracking)),false);
  await page.getByRole('link',{name:'Acompanhar minha solicitação',exact:true}).click();
  await page.getByRole('heading',{name:'Acompanhe sua solicitação',exact:true}).waitFor();
  assert.equal(await page.locator('#tracking-state').getAttribute('data-state'),'PENDING_REVIEW');
  assert.ok((await page.locator('#content').innerText()).includes(browserRegistration.protocol));
  await assertBrowserSecrets(page,[browserChallenge,browserProof.code,browserTracking,password]);await assertNoOverflow(page);
  // Existing access-page lifecycle also disposes the newly granted capability.
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await page.getByRole('heading',{name:'Acesso protegido',exact:true}).waitFor();
  assert.equal(await page.locator('a[href*="#solicitacao/"]').count(),0);
  await context.close();

  const owner=await legacy(),independent=await legacy(),otherSlot=randomBytes(16).toString('hex');ctx.tick();
  const transitionContext=await browser.newContext({viewport:{width,height:1000}});
  await transitionContext.addCookies([
   {name:'adtis_session',value:owner.cookie.split('=')[1],url:ctx.origin},
   {name:'adtis_session_s'+otherSlot,value:independent.cookie.split('=')[1],url:ctx.origin},
  ]);
  const transitionPage=await transitionContext.newPage();transitionPage.on('pageerror',e=>browserErrors.push(e.message));
  const reauthRequests=[];transitionPage.on('request',request=>{if(new URL(request.url()).pathname==='/api/auth/reauthenticate')reauthRequests.push(request);});
  await transitionPage.goto(ctx.origin+'/pages/identity-continuity.html?mode=transition');
  await transitionPage.getByRole('heading',{name:'Escolha sua conta',exact:true}).waitFor();
  await transitionPage.getByLabel('Conta',{exact:true}).selectOption('legacy');
  await transitionPage.getByRole('button',{name:'Continuar com esta conta',exact:true}).click();
  await transitionPage.getByRole('heading',{name:'Use sua identidade institucional',exact:true}).waitFor();
  await transitionPage.getByLabel('Nova identidade institucional',{exact:true}).fill(owner.newLogin);
  await transitionPage.getByLabel('Senha atual',{exact:true}).fill(password);
  const transitionResponse=transitionPage.waitForResponse(response=>new URL(response.url()).pathname==='/api'+changePath);
  await transitionPage.getByRole('button',{name:'Solicitar confirmação da nova identidade',exact:true}).click();
  const transitionChallenge=(await (await transitionResponse).json()).challengeToken,transitionProof=await codeFor(transitionChallenge);
  await transitionPage.getByRole('heading',{name:'Confirme a nova identidade',exact:true}).waitFor();
  // Reopen the fragment and select its original session among independent account slots.
  await transitionPage.goto(ctx.origin+'/pages/identity-continuity.html#transition/'+transitionChallenge);
  await transitionPage.getByRole('heading',{name:'Escolha sua conta',exact:true}).waitFor();
  await transitionPage.getByLabel('Conta',{exact:true}).selectOption('legacy');
  await transitionPage.getByRole('button',{name:'Continuar com esta conta',exact:true}).click();
  await transitionPage.getByRole('heading',{name:'Confirme a nova identidade',exact:true}).waitFor();
  await assertBrowserSecrets(transitionPage,[transitionChallenge,transitionProof.code,password]);
  await transitionPage.getByLabel('Nova identidade institucional',{exact:true}).fill(owner.newLogin);
  await transitionPage.getByLabel('Código recebido por e-mail',{exact:true}).fill(transitionProof.code);
  await transitionPage.getByLabel('Senha atual',{exact:true}).fill(password);
  // Force stale password proof: only the UI's real reauthentication can refresh it.
  await ctx.root.query("UPDATE identity.session_security SET password_verified_at=now()-interval '6 minutes',recent_auth_at=now()-interval '6 minutes' WHERE token_hash=$1",[owner.digest]);
  await screenshotWithoutInputs(transitionPage,'identity-continuity-transition-otp-'+width+'.png');
  const committedResponse=transitionPage.waitForResponse(response=>new URL(response.url()).pathname==='/api'+changePath+'/confirm');
  await transitionPage.getByRole('button',{name:'Concluir alteração e encerrar sessões',exact:true}).click();
  assert.equal((await committedResponse).status(),200);
  await transitionPage.getByRole('heading',{name:'Identidade institucional confirmada',exact:true}).waitFor();
  assert.equal(reauthRequests.length,1);assert.equal(reauthRequests[0].headers()['x-adtis-account'],'legacy');
  assert.equal(await transitionPage.locator('input').count(),0);
  assert.equal((await ctx.root.query('SELECT login FROM identity.principal WHERE user_id=$1',[owner.uid])).rows[0].login,owner.newLogin);
  assert.equal((await ctx.root.query('SELECT revoked_at IS NOT NULL gone FROM adtis.admin_session WHERE token_hash=$1',[owner.digest])).rows[0].gone,true);
  assert.equal((await ctx.root.query('SELECT revoked_at IS NULL retained FROM adtis.admin_session WHERE token_hash=$1',[independent.digest])).rows[0].retained,true);
  const retainedCookies=await transitionContext.cookies(ctx.origin);
  assert.equal(retainedCookies.some(cookie=>cookie.name==='adtis_session'&&cookie.value),false);
  assert.equal(retainedCookies.some(cookie=>cookie.name==='adtis_session_s'+otherSlot&&cookie.value),true);
  await assertBrowserSecrets(transitionPage,[transitionChallenge,transitionProof.code,password]);
  await screenshotWithoutInputs(transitionPage,'identity-continuity-transition-complete-'+width+'.png');
  await closeLifecycle(transitionPage,[transitionChallenge,transitionProof.code,password]);
  await transitionContext.close();
 }
 // A successful response arriving after pagehide must not reveal its newly minted capability.
 async function delayedConfirmation({mode,own,started,proof,endpoint,cookie}){
  ctx.tick();const context=await browser.newContext({viewport:{width:390,height:1000}});
  if(cookie)await context.addCookies([{name:'adtis_session',value:cookie.split('=')[1],url:ctx.origin}]);
  const page=await context.newPage();page.on('pageerror',e=>browserErrors.push(e.message));
  let ready,rejectReached,release,finished,responseBody,routeError;
  const reached=new Promise((resolve,reject)=>{ready=resolve;rejectReached=reject;}),gate=new Promise(resolve=>release=resolve),disposed=new Promise(resolve=>finished=resolve);
  await page.route('**/api'+endpoint,async route=>{
   try{const response=await route.fetch();assert.equal(response.status(),200);responseBody=await response.json();ready();await gate;
    // AbortController cancellation may prevent fulfillment; lifecycle assertions below remain required.
    try{await route.fulfill({response});}catch(error){assert.match(error.message,/closed|aborted|canceled|cancelled|handled|Target|Invalid Interception/i);}
   }catch(error){routeError=error;rejectReached(error);}finally{finished();}
  });
  await page.goto(ctx.origin+'/pages/identity-continuity.html#'+mode+'/'+started.challengeToken);
  await page.getByRole('heading',{name:mode==='renew'?'Confirme o acompanhamento':'Confirme a nova identidade',exact:true}).waitFor();
  if(mode==='renew'){
   await page.getByLabel('E-mail completo',{exact:true}).fill(own.email);
   await page.getByLabel('Protocolo da solicitação',{exact:true}).fill(own.protocol);
  }else{
   await page.getByLabel('Nova identidade institucional',{exact:true}).fill(own.newLogin);
   await page.getByLabel('Senha atual',{exact:true}).fill(password);
  }
  await page.getByLabel('Código recebido por e-mail',{exact:true}).fill(proof.code);
  await page.getByRole('button',{name:mode==='renew'?'Confirmar e acompanhar':'Concluir alteração e encerrar sessões',exact:true}).click();
  await reached;
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await page.locator('#content').innerText(),'');
  release();await disposed;if(routeError)throw routeError;
  await page.locator('body').evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#content').innerText(),'');assert.equal(await page.locator('#content input,#content a').count(),0);
  const secrets=[started.challengeToken,proof.code,password,responseBody.trackingToken].filter(Boolean);
  for(const secret of secrets)assert.equal((await page.locator('body').innerText()).includes(secret),false);
  await assertBrowserSecrets(page,secrets);
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await page.getByRole('heading',{name:'Página encerrada',exact:true}).waitFor();
  assert.equal(await page.locator('#content').innerText(),'');
  await context.close();
 }
 const lateRenewOwner=await registration(),lateRenewStart=await beginRenew(lateRenewOwner),lateRenewProof=await codeFor(lateRenewStart.challengeToken);
 await delayedConfirmation({mode:'renew',own:lateRenewOwner,started:lateRenewStart,proof:lateRenewProof,endpoint:renewPath+'/confirm'});
 const lateTransitionOwner=await legacy(),lateTransitionStart=(await startChange(lateTransitionOwner)).json,lateTransitionProof=await codeFor(lateTransitionStart.challengeToken);
 await delayedConfirmation({mode:'transition',own:lateTransitionOwner,started:lateTransitionStart,proof:lateTransitionProof,endpoint:changePath+'/confirm',cookie:lateTransitionOwner.cookie});
 assert.deepEqual(browserErrors,[]);
 console.log('PASS IDENTITY_CONTINUITY_BROWSER: 1440/390, renewal OTP through status, legacy OTP with real reauth, independent slots, private fragments removed, no browser storage/overflow, masked screenshots and pagehide/BFCache/late response disposal');
}finally{await browser?.close();await ctx.close();}
