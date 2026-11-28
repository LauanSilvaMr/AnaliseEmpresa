import {artifactPath} from './artifacts.mjs';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {writeFile,mkdtemp,rm,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import net from 'node:net';
import {testRuntime} from './v2-test-runtime.mjs';
import {createPrivateStorage} from '../server/private-storage.mjs';
import {createSmtpTransport} from '../server/smtp.mjs';
import {persistentDeliveryWorker} from '../server/delivery-worker.mjs';
import {hashPassword} from '../server/password.mjs';
import {roleActions} from '../shared/permissions.mjs';
import {revealVerificationCode} from '../server/delivery-secrets.mjs';
import {finishSyntheticMfa} from './mfa-fixtures.mjs';

await mkdir(resolve(".local"),{recursive:true});
const directory=await mkdtemp(resolve('.local/adtis-disposable-files-'));
const storage=createPrivateStorage({root:directory,scan:async path=>(await import('node:fs/promises')).readFile(path,'utf8').then(s=>s.includes('SYNTHETIC-INFECTED')?'REJECTED':'CLEAN')});
const ctx=await testRuntime(process.argv[2],{storage});
const {root,request,session}=ctx,results=[];
await root.query("ALTER ROLE app_worker LOGIN");
const workerPool=ctx.target.pool("app_worker");
const check=async(id,fn)=>{ctx.tick();await fn();results.push({id,result:'PASS'});console.log('PASS',id);};
const rootSession=await session('lsnADMIN');
const sa=(await root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
const company=(await root.query('SELECT id FROM adtis.startup WHERE archived_at IS NULL ORDER BY id LIMIT 1')).rows[0].id;
const password='Synthetic-journey-password-12345';
const profile={};let mailServer;
async function user(role,actions,scope=null) {
 const id='u_'+randomUUID(),login='journey.'+randomUUID().replaceAll('-','')+'@adtis.org.br';
 await root.query('INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$2,$3,true)',[id,role,role==='ANALISTA'?'ANALISTA':'USUARIO']);
 await root.query('INSERT INTO identity.principal(user_id,login) VALUES($1,$2)',[id,login]);
 await root.query('INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)',[id,await hashPassword(password)]);
 const enterprise=['GESTOR_STARTUP','COLABORADOR'].includes(role);
 if(enterprise)await root.query('INSERT INTO identity.membership(user_id,startup_id,reference) VALUES($1,$2,$2)',[id,scope]);
 await root.query('INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES($1,$2,$3,$4,$5,$6,$6,$7,\'lsnADMIN\')',[id,role,actions,enterprise?'ENTERPRISE':'INTERNAL',scope?'STARTUP':'GLOBAL',scope,sa]);
 return {id,login,role,...await session(id,enterprise?'ENTERPRISE':'INTERNAL',enterprise?scope:null)};
}
try {
 profile.analyst=await user('ANALISTA',roleActions.ANALISTA);
 profile.delegate=await user('ADMIN_DELEGADO',['startup.read','evaluation.read','workflow.read','document.read','ranking.read','reports.read'],company);
 profile.manager=await user('GESTOR_STARTUP',roleActions.GESTOR_STARTUP,company);
 profile.collaborator=await user('COLABORADOR',['enterprise.workflow.read','enterprise.workflow.write'],company);
 const analysis=(await root.query("SELECT id FROM adtis.analysis WHERE startup_id=$1 AND state='EM_TRIAGEM' LIMIT 1",[company])).rows[0].id;
 await root.query('UPDATE adtis.analysis SET assigned_to=$1 WHERE id=$2',[profile.analyst.id,analysis]);
 await check('F01_FIVE_PROFILE_HTTP_READS',async()=>{
  for(const u of [profile.analyst,profile.delegate])await request('/analyses',{cookie:u.cookie,expected:200});
  for(const u of [profile.manager,profile.collaborator]){
   const portal=await request('/portal',{cookie:u.cookie,expected:200});assert.equal(portal.json.company.id,company);
   if(u===profile.collaborator)assert.deepEqual(Object.keys(portal.json.company),['id']);
   await request('/analyses',{cookie:u.cookie,expected:403});
  }
 });
 let document,plan,task;
 await check('F06_DOCUMENT_FULL_CYCLE_AND_PRIVATE_UPLOAD',async()=>{
  document=(await request('/workflow/startups/'+company+'/documents',{cookie:rootSession.cookie,method:'POST',body:{title:'Documento sintético',reason:'Verificação sintética de documentos'},expected:201})).json;
  const upload=await request('/files',{cookie:profile.manager.cookie,method:'POST',body:{documentId:document.id,name:'evidencia.pdf',mime:'application/pdf',data:Buffer.from('%PDF-1.7\nSynthetic evidence only').toString('base64')},expected:201});
  const download=await fetch(ctx.origin+'/api/files/'+upload.json.id,{headers:{cookie:profile.manager.cookie}});assert.equal(download.status,200);assert.ok((await download.text()).startsWith('%PDF-'));
  for(const [state,revision,cookie] of [['SENT',1,profile.manager.cookie],['REVIEWING',2,rootSession.cookie],['APPROVED',3,rootSession.cookie]])
   await request('/workflow/documents/'+document.id+'/transition',{cookie,method:'POST',body:{state,revision,reason:'Transição sintética autorizada'},expected:200});
  const docs=await request('/workflow/startups/'+company+'/documents',{cookie:rootSession.cookie,expected:200});assert.equal(docs.json.items.find(d=>d.id===document.id).state,'APPROVED');
  const notifications=await request('/notifications',{cookie:profile.manager.cookie,expected:200});assert.ok(notifications.json.items.some(n=>n.target===document.id));
 });
 await check('F06_WORKFLOW_FULL_CYCLE',async()=>{
  plan=(await request('/workflow/startups/'+company+'/plans',{cookie:rootSession.cookie,method:'POST',body:{title:'Plano sintético',route:'Nutrir',reason:'Plano com tarefas e revisão'},expected:201})).json;
  task=(await request('/workflow/plans/'+plan.id+'/tasks',{cookie:rootSession.cookie,method:'POST',body:{title:'Preparar documentação',assignedTo:profile.collaborator.id,visibility:'ENTERPRISE'},expected:201})).json;
  await request('/workflow/tasks/'+task.id+'/transition',{cookie:profile.collaborator.cookie,method:'POST',body:{state:'DONE',revision:1,reason:'Documentação concluída no teste'},expected:200});
  await request('/workflow/plans/'+plan.id+'/route',{cookie:rootSession.cookie,method:'POST',body:{route:'Desenvolver',revision:1,reason:'Nova trilha validada na reunião'},expected:200});
  await request('/workflow/plans/'+plan.id+'/transition',{cookie:rootSession.cookie,method:'POST',body:{state:'COMPLETED',revision:2,reason:'Todas as tarefas concluídas'},expected:200});
 });
 const captured=[];
 mailServer=net.createServer(socket=>{socket.write('220 synthetic.local SMTP\r\n');let buffer='',dataMode=false,content='';socket.on('data',chunk=>{buffer+=chunk.toString();let i;while((i=buffer.indexOf('\r\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+2);if(dataMode){if(line==='.') {captured.push(content);content='';dataMode=false;socket.write('250 accepted\r\n');}else content+=line+'\n';continue;}if(line.startsWith('EHLO'))socket.write('250 synthetic.local\r\n');else if(line==='DATA'){dataMode=true;socket.write('354 send\r\n');}else if(line==='QUIT'){socket.end('221 bye\r\n');}else socket.write('250 ok\r\n');}});});
 await new Promise(r=>mailServer.listen(0,'127.0.0.1',r));
 const delivery=persistentDeliveryWorker({query:(...args)=>workerPool.query(...args),key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,
  transport:createSmtpTransport({host:'127.0.0.1',port:mailServer.address().port,secure:false,from:'adtis@example.invalid'})});
 await check('F07_SMTP_CAPTURE_REGISTRATION_AND_NEW_STARTUP',async()=>{
  const definition={title:'Captação sintética',sections:[{id:'intro',title:'Empresa',questions:[{id:'solution',label:'Descrição da solução',type:'long',required:true}]}]};
  const q=(await request('/captacao/questionnaires',{cookie:rootSession.cookie,method:'POST',body:{definition},expected:201})).json;
  await request('/captacao/versions/'+q.versionId+'/review',{cookie:rootSession.cookie,method:'POST',body:{revision:1},expected:200});
  const pub=(await request('/captacao/versions/'+q.versionId+'/publish',{cookie:rootSession.cookie,method:'POST',body:{revision:2,audience:'PUBLIC'},expected:201})).json;
  await request('/captacao/forms/'+pub.slug,{expected:200});
  const email='prospect.'+randomUUID().replaceAll('-','')+'@adtis.org.br';
  const registered=await request('/captacao/register',{method:'POST',body:{slug:pub.slug,email,name:'Prospect sintético',phone:'85999990000',organization:'Instituição sintética da jornada',purpose:'Avaliação institucional de candidatura sintética'},expected:202});
  const token=registered.json.continuationToken;
  assert.match(token,/^[a-f0-9]{64}$/);
  const verification=(await root.query('SELECT digest,verification_ciphertext FROM identity.delivery_secret WHERE digest=$1',[createHash('sha256').update(token).digest('hex')])).rows[0];
  const code=revealVerificationCode({digest:verification.digest,verificationCiphertext:verification.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);
  assert.equal(await delivery(),true);assert.equal(captured.length,1);assert.ok(captured[0].includes('To: '+email));
  const plainPart=captured[0].match(/Content-Type: text\/plain;[^\n]*\nContent-Transfer-Encoding: base64\n\n([\s\S]*?)\n--/);
  assert.ok(plainPart,'SMTP must carry the accessible text alternative');
  const mailText=Buffer.from(plainPart[1].replace(/\s/g,''),'base64').toString('utf8');
  assert.equal(mailText.match(/#acesso\/invite\/([a-f0-9]{64})/)[1],token);
  assert.ok(mailText.includes('Código de verificação: '+code));
  await request('/identity/verify-email',{method:'POST',body:{token,email,code},expected:200});
  await request('/identity/accept',{method:'POST',body:{token,password,passwordConfirmation:password,name:'Prospect sintético'},expected:422});
  const acceptance={token,password,passwordConfirmation:password,name:'Prospect sintético',termsAccepted:true,privacyAcknowledged:true};
  const accepted=await request('/identity/accept',{method:'POST',body:acceptance,expected:201});
  assert.equal(accepted.json.activationStatus,'PENDING_APPROVAL');
  await request('/identity/accept',{method:'POST',body:{...acceptance,name:'Repetido'},expected:409});
  // Mailbox proof and consent do not activate a public applicant. Review through
  // the real administrative facade before exercising the original capture journey.
  await request('/auth/login',{method:'POST',body:{username:email,password},expected:401});
  const registration=(await root.query('SELECT id,revision FROM identity.registration WHERE user_id=$1',[accepted.json.id])).rows[0];
  await request('/identity/registrations/'+registration.id+'/review',{cookie:rootSession.cookie,method:'POST',body:{revision:Number(registration.revision),decision:'APPROVED',reason:'Cadastro institucional validado para a jornada sintética'},expected:200});
  const login=await request('/auth/login',{method:'POST',body:{username:email,password},expected:200});const cookie=login.response.headers.get('set-cookie').split(';')[0];
  const snapshot=await request('/session',{cookie,expected:200});assert.equal(snapshot.json.capabilities.length,0);
  const draft=(await request('/captacao/forms/'+pub.slug+'/draft',{cookie,method:'POST',body:{},expected:201})).json;
  await request('/captacao/drafts/'+draft.id+'/save',{cookie,method:'POST',body:{revision:1,answers:{solution:'Solução sintética com informações suficientes para avaliação humana.'}},expected:200});
  await request('/captacao/drafts/'+draft.id+'/submit',{cookie,method:'POST',body:{revision:2,answers:{solution:'Solução sintética com informações suficientes para avaliação humana.'}},expected:200});
  await request('/captacao/submissions/'+draft.id+'/triage',{cookie:rootSession.cookie,method:'POST',body:{revision:3,state:'VALIDATED',reason:'Documentos sintéticos completos'},expected:200});
  const journeyPath='/journey/submissions/'+draft.id;
  await request(journeyPath+'/advance',{cookie:rootSession.cookie,method:'POST',body:{revision:1,stage:'IN_TRIAGE',reason:'Triagem inicial da candidatura'},expected:200});
  await request(journeyPath+'/advance',{cookie:rootSession.cookie,method:'POST',body:{revision:2,stage:'READY_FOR_INTERVIEW',reason:'Dados conferidos para entrevista'},expected:200});
  const interview=(await request(journeyPath+'/interviews',{cookie:rootSession.cookie,method:'POST',body:{revision:3,startsAt:new Date().toISOString(),participants:'Equipe de avaliação e proponente',agenda:'Levantamento técnico e institucional'},expected:200})).json;
  const survey=Object.fromEntries(['technology','traction','team','capital','regulatory','ip','vertical','synergy','susImpact','persona','territory','intention','agenda','decisionMaker'].map(k=>[k,'Informação sintética de '+k]));
  await request('/journey/interviews/'+interview.id+'/complete',{cookie:rootSession.cookie,method:'POST',body:{revision:4,minutes:'Ata sintética da reunião de avaliação',survey,opinion:'Parecer técnico favorável à avaliação administrativa'},expected:200});
  await request(journeyPath+'/advance',{cookie:rootSession.cookie,method:'POST',body:{revision:5,stage:'AWAITING_DECISION',reason:'Parecer técnico encaminhado à autoridade'},expected:200});
  await request(journeyPath+'/decision',{cookie:rootSession.cookie,method:'POST',body:{revision:6,outcome:'ADMIT',reason:'Admissão institucional aprovada no teste'},expected:200});
  const converted=await request('/captacao/submissions/'+draft.id+'/convert',{cookie:rootSession.cookie,method:'POST',body:{revision:4,startup:{name:'Nova empresa sintética',city:'Fortaleza, CE',sector:'Saúde digital',documentType:'CPF',document:'52998224725'},grantManager:true,reason:'Cadastro inicial aprovado pela equipe'},expected:201});
  assert.ok(converted.json.startupId);
  // Granting GESTOR_STARTUP includes critical enterprise.collaborator.manage,
  // invalidating the prior factor-1 session until MFA enrollment and login.
  await request('/session',{cookie,expected:401});
  const promotedLogin=await request('/auth/login',{method:'POST',body:{username:email,password},expected:200});
  assert.equal(promotedLogin.json.mfaRequired,true);
  await finishSyntheticMfa(ctx,promotedLogin,email);
  const managerCookie=promotedLogin.response.headers.get('set-cookie').split(';')[0];
  const identity=await request('/session',{cookie:managerCookie,expected:200});
  assert.ok(identity.json.contexts.some(c=>c.startupId===converted.json.startupId));
  await request('/identity/context',{cookie:managerCookie,method:'POST',body:{type:'ENTERPRISE',startupId:converted.json.startupId},expected:200});
  const portal=await request('/portal',{cookie:managerCookie,expected:200});assert.equal(portal.json.company.name,'Nova empresa sintética');
  assert.equal((await root.query('SELECT answers FROM captacao.submission WHERE id=$1',[draft.id])).rows[0].answers.solution,'Solução sintética com informações suficientes para avaliação humana.');
  assert.equal(accepted.json.publicationSlug,pub.slug);
 });
}finally {
 if(mailServer)await new Promise(r=>mailServer.close(r));
 await workerPool.end();await ctx.close();await rm(directory,{recursive:true,force:true});
 await writeFile(artifactPath('ADTIS-2.0-JORNADAS.json'),JSON.stringify({proof:ctx.target.inspect(),results},null,2)+'\n');
}
