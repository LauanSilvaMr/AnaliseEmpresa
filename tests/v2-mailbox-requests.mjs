// Integration contract: a public operational request must never become an identity.
// Run only through the coordinator's disposable PostgreSQL runner.
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {testRuntime} from './v2-test-runtime.mjs';
import {chromium} from 'playwright';
import {artifactPath} from './artifacts.mjs';

const ctx=await testRuntime(process.argv[2]);
let browser;
const digest=token=>createHash('sha256').update(token).digest('hex');
const request=(path,options={})=>{ctx.tick();return ctx.request(path,options);};
const post=(path,body,expected=200,cookie='',key)=>request(path,{method:'POST',body,expected,cookie,...(key?{key}:{})});
const publicPath='/identity/mailbox-request';
const adminPath='/identity/mailbox-requests';
const profile={name:'Pessoa sintética de atendimento',organization:'Organização sintética',purpose:'Solicitar avaliação operacional de caixa institucional',requestedIdentity:'caixa.'+randomBytes(6).toString('hex')+'@adtis.org.br',externalContact:'contato.'+randomBytes(6).toString('hex')+'@example.test',requestConsent:true,contactConsent:true,noticeVersion:'2026-11-27'};
async function snapshot(){
 return (await ctx.root.query(`SELECT
  (SELECT count(*)::int FROM adtis.app_user) users,
  (SELECT count(*)::int FROM identity.principal) principals,
  (SELECT count(*)::int FROM identity.registration) registrations,
  (SELECT count(*)::int FROM identity.access_token) access_tokens,
  (SELECT count(*)::int FROM identity.assignment) assignments,
  (SELECT count(*)::int FROM identity.email_verification) verifications,
  (SELECT count(*)::int FROM identity.delivery_secret) deliveries,
  (SELECT count(*)::int FROM adtis.admin_credential) credentials`)).rows[0];
}
async function prepare(){
 const response=await post(publicPath+'/prepare',{},202);
 assert.match(response.json.token,/^[a-f0-9]{64}$/);
 assert.equal(response.json.expiresInSeconds,1800);
 assert.match(response.response.headers.get('cache-control'),/no-store/);
 return response.json.token;
}
const status=(token,expected=200)=>post(publicPath+'/status',{token},expected);
async function submit(token,changes={}){
 const value=(await post(publicPath+'/submit',{token,...profile,...changes},202)).json;
 assert.match(value.protocol,/^ADTIS-CAIXA-[a-f0-9]{32}$/);
 assert.equal(value.state,'RECEIVED');
 assert.ok(Date.parse(value.expiresAt)>Date.now());
 return value;
}
const detail=(rid,cookie,expected=200)=>request(adminPath+'/'+rid,{cookie,expected});
const action=(rid,body,cookie,expected=200,key)=>post(adminPath+'/'+rid+'/action',body,expected,cookie,key);
async function row(token){return (await ctx.root.query('SELECT * FROM identity.mailbox_request WHERE digest=$1',[digest(token)])).rows[0];}
async function begin(changes={}){const token=await prepare(),receipt=await submit(token,changes);return {token,receipt,row:await row(token)};}
try{
 const before=await snapshot();
 // First RED must be the absent public route, not a missing test import or relation.
 const token=await prepare();
 await status(token,422);
 const storedDraft=await row(token);
 assert.equal(storedDraft.state,'DRAFT');
 for(const column of ['name','organization','purpose','external_contact'])assert.equal(storedDraft[column],null);
 assert.equal(storedDraft.digest,digest(token));
 assert.equal(JSON.stringify(storedDraft).includes(token),false);
 await post(publicPath+'/submit',{token,...profile,requestConsent:false},422);
 await post(publicPath+'/submit',{token,...profile,contactConsent:false},422);
 await post(publicPath+'/submit',{token,...profile,principalId:'lsnADMIN'},422);
 await post(publicPath+'/submit',{token,...profile,externalContact:'victim@example.test\r\nBcc:other@example.test'},422);
 await post(publicPath+'/submit',{token,...profile,externalContact:'someone@adtis.org.br'},422);
 await post(publicPath+'/submit',{token,...profile,requestedIdentity:'admin@adtis.org.br'},422);
 await post(publicPath+'/submit',{token,...profile,noticeVersion:'obsolete'},422);
 const accepted=await submit(token);
 const own=await row(token);
 assert.equal(own.external_contact_verified_at,null);
 assert.ok(own.contact_consent_at&&own.consent_at);
 const replay=await submit(token);
 assert.deepEqual(replay,accepted);
 await post(publicPath+'/submit',{token,...profile,purpose:'A different operational request purpose'},409);
 const initial=(await status(token)).json;
 assert.equal(initial.protocol,accepted.protocol);
 assert.equal(initial.state,'RECEIVED');
 assert.equal(initial.canWithdraw,true);assert.equal(initial.canReply,false);
 assert.deepEqual(Object.keys(initial).sort(),['canReply','canWithdraw','complements','events','expiresAt','protocol','requestedAt','revision','state','updatedAt']);
 assert.doesNotMatch(JSON.stringify(initial),/Pessoa|example\.test|requestedIdentity|externalContact|digest|ciphertext|principal|capabilities|contactConsent/);
 assert.deepEqual(await snapshot(),before);

 // Independent submissions never inherit the first request's authority or history.
 const other=await begin();
 assert.notEqual(other.receipt.protocol,accepted.protocol);
 await post(publicPath+'/status',{token,requestId:other.row.id},422);
 await post(publicPath+'/status',{token:accepted.protocol},422);
 await post(publicPath+'/status',{token:profile.externalContact},422);
 const unknown=(await status(randomBytes(32).toString('hex'),422)).json;
 for(const invalid of ['',null,'a'.repeat(63),'A'.repeat(64),'x'.repeat(64)])assert.equal((await status(invalid,422)).json.code,unknown.code);
 assert.equal(unknown.code,'INVALID_TOKEN');
 const foreign=await fetch(ctx.origin+'/api'+publicPath+'/status',{method:'POST',headers:{origin:'https://foreign.invalid','content-type':'application/json'},body:JSON.stringify({token})});
 assert.equal(foreign.status,403);
 await request(publicPath+'/status',{expected:401});

 // A mailbox request has its own governance and cannot be activated as an account.
 const admin=await ctx.session('lsnADMIN');
 await request(adminPath,{expected:401});
 const listed=(await request(adminPath+'?limit=100',{cookie:admin.cookie,expected:200})).json;
 assert.ok(listed.items.some(item=>item.id===own.id));
 assert.equal(listed.items.some(item=>item.id===storedDraft.id&&item.state==='DRAFT'),false);
 for(const item of listed.items)assert.doesNotMatch(JSON.stringify(item),/externalContact|example\.test|digest|ciphertext/);
 const privateDetail=(await detail(own.id,admin.cookie)).json;
 assert.equal(privateDetail.externalContact,profile.externalContact);
 assert.equal(privateDetail.externalContactVerified,false);
 assert.doesNotMatch(JSON.stringify(privateDetail),/digest|ciphertext|token/);
 await action(own.id,{action:'START_REVIEW',revision:initial.revision},'',401);
 await action(own.id,{action:'START_REVIEW',revision:initial.revision-1},admin.cookie,409);
 await ctx.root.query("UPDATE identity.session_security SET recent_auth_at=now()-interval '10 minutes' WHERE token_hash=$1",[admin.digest]);
 await action(own.id,{action:'START_REVIEW',revision:initial.revision},admin.cookie,403);
 await ctx.root.query('UPDATE identity.session_security SET recent_auth_at=now() WHERE token_hash=$1',[admin.digest]);
 const key=randomUUID(),startBody={action:'START_REVIEW',revision:initial.revision};
 await action(own.id,startBody,admin.cookie,200,key);
 assert.equal((await action(own.id,startBody,admin.cookie,200,key)).response.headers.get('idempotency-replayed'),'true');
 await ctx.root.query("UPDATE identity.session_security SET recent_auth_at=now()-interval '10 minutes' WHERE token_hash=$1",[admin.digest]);
 await action(own.id,startBody,admin.cookie,403,key);
 await ctx.root.query('UPDATE identity.session_security SET recent_auth_at=now() WHERE token_hash=$1',[admin.digest]);
 let current=(await status(token)).json;
 assert.equal(current.state,'UNDER_REVIEW');
 const message='Informe sua relação com a organização. <img src=x onerror=alert(1)>';
 await action(own.id,{action:'REQUEST_COMPLEMENT',revision:current.revision,message,internalNote:'NOTA INTERNA QUE NÃO PODE VAZAR'},admin.cookie);
 current=(await status(token)).json;
 assert.equal(current.state,'COMPLEMENT_REQUIRED');assert.equal(current.canReply,true);
 assert.equal(current.complements.length,1);assert.equal(current.complements[0].message,message);
 assert.doesNotMatch(JSON.stringify(current),/NOTA INTERNA|lsnADMIN|requestedBy|internalNote/);
 const complement=current.complements[0];
 await action(own.id,{action:'FORWARD',revision:current.revision,responsibleId:'lsnADMIN',internalNote:'Responsável interno atribuído para análise',publicMessage:'Pedido encaminhado para análise operacional'},admin.cookie,409);
 const response={token,complementId:complement.id,revision:current.revision,response:'Represento a organização indicada no pedido. <script>alert(1)</script>'};
 await post(publicPath+'/reply',{...response,token:other.token},422);
 await post(publicPath+'/reply',{...response,response:'curto'},422);
 await post(publicPath+'/reply',{...response,revision:current.revision-1},409);
 const replies=await Promise.all([post(publicPath+'/reply',response),post(publicPath+'/reply',response)]);
 assert.deepEqual(replies[0].json,replies[1].json);
 await post(publicPath+'/reply',{...response,response:'Outra resposta depois de encerrada a rodada'},409);
 current=(await status(token)).json;
 assert.equal(current.state,'UNDER_REVIEW');assert.equal(current.canReply,false);
 assert.equal(current.complements[0].response,response.response);
 const notifications=(await ctx.root.query("SELECT * FROM workflow.notification WHERE kind='MAILBOX_REQUEST' AND target=$1",[own.id])).rows;
 assert.ok(notifications.length>=1);assert.equal(new Set(notifications.map(item=>item.dedupe)).size,notifications.length);
 assert.equal(notifications.some(item=>JSON.stringify(item).includes(profile.externalContact)),false);

 // Forwarding records an internal assignment, not a send or a provisioned mailbox.
 await action(own.id,{action:'FORWARD',revision:current.revision,responsibleId:'nonexistent',internalNote:'Encaminhar ao responsável interno autorizado',publicMessage:'Pedido encaminhado para análise operacional'},admin.cookie,422);
 await action(own.id,{action:'FORWARD',revision:current.revision,responsibleId:'lsnADMIN',internalNote:'Encaminhar ao responsável interno autorizado',publicMessage:'Pedido encaminhado para análise operacional'},admin.cookie);
 current=(await status(token)).json;
 assert.equal(current.state,'FORWARDED');
 assert.equal((await detail(own.id,admin.cookie)).json.responsibleId,'lsnADMIN');
 await action(own.id,{action:'RECORD_EXTERNAL_REPORT',revision:current.revision,occurredAt:'2999-01-01T00:00:00Z',reference:'Registro operacional sintético',internalNote:'Retorno manual ainda sem prova do provedor',publicMessage:'Foi registrado um retorno externo do atendimento'},admin.cookie,422);
 await action(own.id,{action:'RECORD_EXTERNAL_REPORT',revision:current.revision,occurredAt:new Date(Date.now()-60000).toISOString(),reference:'Registro operacional sintético',internalNote:'RETORNO INTERNO SEM PROVA AUTENTICADA',publicMessage:'Foi registrado um retorno externo do atendimento'},admin.cookie);
 const closed=(await status(token)).json;
 assert.equal(closed.state,'CLOSED_WITH_EXTERNAL_RECORD');assert.equal(closed.canReply,false);assert.equal(closed.canWithdraw,false);
 assert.doesNotMatch(JSON.stringify(closed),/RETORNO INTERNO|PROVISIONED|ACTIVE|externalContact|reference|lsnADMIN/);
 await post(publicPath+'/withdraw',{token,revision:closed.revision},409);
 assert.deepEqual(await snapshot(),before);

 // Withdrawal and expiration never open another identity authority.
 const withdrawn=await begin({externalContact:null,contactConsent:false,requestedIdentity:null});
 const withdrawStatus=(await status(withdrawn.token)).json;
 await post(publicPath+'/withdraw',{token:withdrawn.token,revision:withdrawStatus.revision});
 const withdrawnFinal=(await status(withdrawn.token)).json;
 assert.equal(withdrawnFinal.state,'WITHDRAWN');assert.equal(withdrawnFinal.canWithdraw,false);
 await post(publicPath+'/reply',{token:withdrawn.token,complementId:randomUUID(),revision:withdrawnFinal.revision,response:'Resposta sem complemento e depois de retirada'},422);
 for(const update of ["expires_at=now()-interval '1 second'","revoked_at=now()"]){
  await ctx.root.query('BEGIN');try{
   await ctx.root.query('UPDATE identity.mailbox_request SET '+update+' WHERE id=$1',[other.row.id]);
   assert.equal((await ctx.root.query('SELECT identity.own_mailbox_request($1) data',[digest(other.token)])).rows[0].data,null);
  }finally{await ctx.root.query('ROLLBACK');}
 }
 await ctx.root.query("UPDATE identity.mailbox_request SET expires_at=now()-interval '1 second' WHERE id=$1",[other.row.id]);
 assert.equal((await status(other.token,422)).json.code,unknown.code);

 // Scope closes at SQL too; grants cannot bypass own-only or admin checks.
 for(const table of ['mailbox_request','mailbox_request_event','mailbox_request_complement'])await assert.rejects(ctx.api.query('SELECT * FROM identity.'+table),/permission denied/);
 await assert.rejects(ctx.api.query('SELECT identity.mailbox_request_detail($1)',[own.id]),/FORBIDDEN/);
 for(const role of ['app_auth','app_worker'])assert.equal((await ctx.root.query("SELECT has_function_privilege($1,'identity.own_mailbox_request(text)','EXECUTE') allowed",[role])).rows[0].allowed,false);
 assert.equal((await ctx.root.query("SELECT EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='identity.own_mailbox_request(text)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE') allowed")).rows[0].allowed,false);
 assert.equal((await ctx.root.query("SELECT count(*)::int n FROM identity.mailbox_request WHERE digest=$1",[digest(token)])).rows[0].n,1);
 assert.deepEqual(await snapshot(),before);
 browser=await chromium.launch({headless:true});
 const formPage=await browser.newPage({viewport:{width:1440,height:1000}});
 await formPage.goto(ctx.origin+'/pages/caixa-institucional.html');
 await formPage.getByLabel('Nome completo',{exact:true}).fill('Pessoa sintética pelo navegador');
 await formPage.getByLabel('Instituição ou organização',{exact:true}).fill('Organização sintética de navegador');
 await formPage.getByLabel('Finalidade do pedido',{exact:true}).fill('Atendimento operacional solicitado pelo navegador');
 await formPage.locator('input[name=requestConsent]').check();
 await formPage.getByRole('button',{name:'Registrar pedido',exact:true}).click();
 await formPage.getByRole('heading',{name:'Pedido registrado',exact:true}).waitFor();
 const browserLink=await formPage.getByLabel('Copie e guarde seu link privado').inputValue(),browserToken=browserLink.split('#caixa/')[1],browserRow=await row(browserToken);
 assert.match(browserToken,/^[a-f0-9]{64}$/);
 await formPage.getByRole('link',{name:'Acompanhar pedido de caixa',exact:true}).click();
 await formPage.getByRole('heading',{name:'Recebimento registrado',exact:true}).waitFor();
 await action(browserRow.id,{action:'START_REVIEW',revision:Number(browserRow.revision)},admin.cookie);
 let browserCurrent=(await status(browserToken)).json;
 await action(browserRow.id,{action:'REQUEST_COMPLEMENT',revision:browserCurrent.revision,message:'Informe como representa a organização sintética.'},admin.cookie);
 await formPage.getByRole('button',{name:'Atualizar acompanhamento',exact:true}).click();
 await formPage.getByRole('heading',{name:'Informações adicionais solicitadas',exact:true}).waitFor();
 await formPage.getByLabel('Resposta ao complemento',{exact:true}).fill('Represento a organização sintética nesta solicitação operacional.');
 await formPage.getByRole('button',{name:'Enviar resposta',exact:true}).click();
 await formPage.getByRole('heading',{name:'Em análise operacional',exact:true}).waitFor();
 await formPage.locator('summary').filter({hasText:'Retirar este pedido'}).click();
 await formPage.locator('input[name=confirm]').check();
 await formPage.getByRole('button',{name:'Confirmar retirada',exact:true}).click();
 await formPage.getByRole('heading',{name:'Pedido retirado pelo solicitante',exact:true}).waitFor();
 assert.deepEqual(await snapshot(),before);
 await formPage.close();
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();
  await page.goto(ctx.origin+'/pages/caixa-institucional.html?mode=status#caixa/'+token);
  await page.getByRole('heading',{name:'Atendimento encerrado com registro externo',exact:true}).waitFor();
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.locator('#content img,#content script').count(),0);
  assert.ok((await page.locator('#content').innerText()).includes(message));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.evaluate(secret=>[localStorage,sessionStorage].some(storage=>Array.from({length:storage.length},(_,i)=>storage.getItem(storage.key(i))).some(value=>value.includes(secret))),token),false);
  await page.screenshot({path:artifactPath('mailbox-request-'+width+'.png'),fullPage:true});
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await page.locator('#content input,#content textarea,#content a').count(),0);
  assert.equal(await page.locator('#content').innerText(),'');
  await context.close();
 }
 const delayed=await browser.newPage();let started,release;
 const pending=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>release=resolve);
 await delayed.route('**/api/identity/mailbox-request/status',async route=>{const response=await route.fetch();assert.ok(response.ok());started();await gate;await route.fulfill({response});});
 await delayed.goto(ctx.origin+'/pages/caixa-institucional.html?mode=status#caixa/'+token);
 await pending;
 await delayed.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
 const finished=delayed.waitForResponse(response=>new URL(response.url()).pathname==='/api/identity/mailbox-request/status');release();await finished;
 await delayed.locator('body').evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await delayed.locator('#content').innerText(),'');assert.doesNotMatch(await delayed.locator('body').innerText(),new RegExp(token));
 await delayed.close();
 console.log('PASS MAILBOX_REQUESTS_BROWSER: 1440/390, escaped public messages, private fragment removed, no storage or overflow, pagehide and late-response disposal');
 console.log('PASS MAILBOX_REQUESTS: isolated operational requests, consent, own capability, replay, complement, governed forwarding, manual external record and no identity/email side effects');
}finally{await browser?.close();await ctx.close();}
