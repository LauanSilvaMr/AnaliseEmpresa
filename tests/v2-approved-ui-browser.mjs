// Validate that the real ZIP UI executes in a browser, not just that its routes exist.
// Uses an isolated PostgreSQL container and an explicitly synthetic authenticated session.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import {mkdir,mkdtemp,rm,copyFile,chmod,lstat,writeFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve} from 'node:path';
import {createPrivateStorage} from '../server/private-storage.mjs';
import { revealSecret, revealVerificationCode } from '../server/delivery-secrets.mjs';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
await mkdir('.local',{recursive:true});
const directory=await mkdtemp(resolve('.local/ui-evidence-'));
const storage=createPrivateStorage({root:directory,scan:async()=> 'CLEAN'});
const ctx=await testRuntime(process.argv[2],{storage}, { realtime:true });
let browser;
try {
  const {cookie}=await ctx.session('lsnADMIN');
  const token=cookie.split('=')[1];
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  await context.addCookies([{name:'adtis_session',value:token,url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const errors=[];
  const paths=[
   '/', '/pages/analises.html', '/pages/ranking-geral.html',
   '/pages/gestao-pessoas.html', '/pages/acompanhamento-360.html'
  ];
  for(const path of paths){
   const page=await context.newPage();
   page.on('pageerror',error=>errors.push({page:path,error:String(error.message).slice(0,250)}));
   await page.goto(ctx.origin+path,{waitUntil:'domcontentloaded'});
   // Session establishment is NOT the same as completion of real data hydration.
   // Previously the test passed while makeOverview() failed asynchronously, and
   // the UI then showed "Dados reais indisponíveis".
   await page.waitForFunction(
     ()=>['ready','error','login','preview'].includes(window.ADTIS_BRIDGE_STATUS),
     null,
     {timeout:12000}
   );
   const bridgeState=await page.evaluate(()=>window.ADTIS_BRIDGE_STATUS);
   const failure=await page.locator('#adtis-live-veil').count()
     ? await page.locator('#adtis-live-veil').textContent()
     : null;
   assert.equal(bridgeState,'ready',path+' real-data hydration failed: '+(failure||bridgeState));
   assert.equal(await page.locator('#adtis-live-veil').count(),0,path+' should not display connection failure');
   if(path==='/'){
     const real=await page.evaluate(()=>window.DISEC_DADOS);
     assert.ok(real,'overview requires a real DISEC data projection');
     assert.ok(Array.isArray(real.dimensoes),'overview requires a DISEC dimensions array, including on empty databases');
     assert.equal(real.indicadores.startups.valor,0,'synthetic test database contains no real startups');
     await page.getByRole('link',{name:'Central de Trabalho',exact:true}).click();
     const work=page.getByRole('dialog',{name:'Central de Trabalho',exact:true});
     await work.getByText('Nenhuma pendência corresponde aos filtros selecionados.').waitFor();
     await work.getByLabel('Responsável',{exact:true}).selectOption('all');
     await work.getByRole('button',{name:'Atualizar',exact:true}).click();
     await work.getByText('Nenhuma pendência corresponde aos filtros selecionados.').waitFor();
     await work.getByRole('button',{name:'Fechar',exact:true}).click();
     await page.getByRole('link',{name:'Comunicação',exact:true}).click();
     const chat=page.getByRole('dialog',{name:'Comunicação empresarial',exact:true});
     await chat.getByText('Nenhuma empresa com comunicação autorizada.').waitFor();
     await chat.getByRole('button',{name:'Fechar',exact:true}).click();
     await page.getByRole('link',{name:'Agenda e Documentos',exact:true}).click();
     const records=page.getByRole('dialog',{name:'Agenda e Documentos',exact:true});
     await records.getByText('Nenhuma empresa autorizada nesta área.').waitFor();
     await records.getByLabel('Área',{exact:true}).selectOption('documents');
     await records.getByText('Nenhuma empresa autorizada nesta área.').waitFor();
     await records.getByRole('button',{name:'Fechar',exact:true}).click();
     await page.getByRole('link',{name:'Captação e Questionários',exact:true}).click();
     const capture=page.getByRole('dialog',{name:'Captação e Questionários',exact:true});
     await capture.getByRole('status').filter({hasText:'registro(s) visível(is)'}).waitFor();
     await capture.getByLabel('Área',{exact:true}).selectOption('submissions');
     await capture.getByText('Nenhum registro corresponde aos filtros selecionados.').waitFor();
     await capture.getByRole('button',{name:'Fechar',exact:true}).click();
     await page.getByRole('link',{name:'Inteligência Empresarial',exact:true}).click();
     const intel=page.getByRole('dialog',{name:'Inteligência Empresarial',exact:true});
     await intel.getByText('Nenhuma empresa corresponde aos filtros selecionados.').waitFor();
     await intel.getByLabel('Visualização',{exact:true}).selectOption('attention');
     await intel.getByText('Nenhuma empresa corresponde aos filtros selecionados.').waitFor();
     await intel.getByRole('button',{name:'Fechar',exact:true}).click();
   }
   if(path.includes('gestao-pessoas')){
     const result=await page.evaluate(()=>{
       const key='adtis-2-superadmin-v13-demo-session';
       sessionStorage.removeItem(key);
       window.dispatchEvent(new Event('pagehide'));
       return sessionStorage.getItem(key);
     });
     assert.equal(result,null,'authenticated directory must not persist to sessionStorage');
     await page.locator('#tabPeople').click();
     for(const id of ['downloadPeople','downloadAudit','requestNew','pgSave']){
       assert.equal(await page.locator('#'+id).getAttribute('aria-disabled'),'true',id+' must not imply a real operation');
       assert.match(await page.locator('#'+id).textContent(),/indisponível/);
     }
     assert.equal(await page.locator('#downloadPeople').isDisabled(),true);
     assert.match(await page.locator('.footer span:last-child').textContent(),/servidor/);
     await page.locator('[data-detail-user="lsnADMIN"]').click();
     assert.equal(await page.locator('[data-identity-account="state"]').count(),0,'original administrator protected');
     await page.locator('[data-identity-account="sessions"]').click();
     await page.waitForFunction(()=>document.getElementById('editTitle')?.textContent.includes('Sessões da conta'));
     assert.match(await page.locator('#editBody').innerText(),/Contexto|Nenhum registro/);
     await page.locator('#closeDialog').click();
   }
   assert.ok((await page.locator('body').innerText()).length>60);
   console.log('PASS_BROWSER_LIVE',path);
   await page.close();
  }
  assert.deepEqual(errors,[],'No uncaught exceptions in authenticated ZIP pages');
  const adminPage=await context.newPage();
  await adminPage.goto(ctx.origin+'/pages/administracao-avancada.html');
  await adminPage.waitForFunction(()=>document.body.dataset.adminState==='ready');
  await adminPage.getByText('Versão ativa: 1.',{exact:false}).waitFor();
  await adminPage.getByRole('button',{name:'Simular',exact:true}).click();
  await adminPage.getByText('Nota final: 60', {exact:false}).waitFor();
  await adminPage.getByLabel('Nome da metodologia',{exact:true}).fill('DISEC sintético versão 2');
  await adminPage.getByLabel('Justificativa da alteração (mínimo 10 caracteres)').fill('Homologação sintética do editor administrativo');
  await adminPage.getByLabel('Confirme sua senha').fill('Synthetic-only-password-12345');
  await adminPage.getByRole('button',{name:'Ativar nova versão'}).click();
  await adminPage.getByText('Versão ativa: 2.',{exact:false}).waitFor();
  const versions=(await ctx.root.query("SELECT version,config->>'name' name FROM adtis.disec_method ORDER BY version")).rows;
  assert.equal(versions.length,2);
  assert.equal(versions[1].name,'DISEC sintético versão 2');
  assert.notEqual(versions[0].name,versions[1].name);
  console.log('PASS_BROWSER_ADMIN: simulation, reauthentication, new version, history retained');
  await adminPage.getByRole('button',{name:'Diagnóstico',exact:true}).click();
  await adminPage.getByRole('heading',{name:'Integrações e IA',exact:true}).waitFor();
  await adminPage.getByRole('heading',{name:'ViaCEP',exact:true}).waitFor();
  await adminPage.getByRole('heading',{name:'Assistente de IA',exact:true}).waitFor();
  await adminPage.close();
  await context.close();
  const anonymous=await browser.newContext({viewport:{width:390,height:844}});
  const access=await anonymous.newPage();
  const email='browser-'+randomUUID()+'@example.invalid';
  await access.goto(ctx.origin+'/pages/acesso.html?mode=register');
  await access.locator('[name=name]').fill('Cadastro sintético de navegador');
  await access.locator('[name=email]').fill(email);
  await access.getByRole('button',{name:'Solicitar cadastro'}).click();
  await access.waitForFunction(()=>document.body.dataset.accessStage==='complete');
  const row=(await ctx.root.query("SELECT a.digest,s.ciphertext,s.verification_ciphertext FROM identity.access_token a JOIN identity.delivery_secret s ON s.digest=a.digest WHERE a.login=$1",[email])).rows[0];
  assert.ok(row,'registro real na fila isolada');
  const code=revealVerificationCode({digest:row.digest,verificationCiphertext:row.verification_ciphertext},process.env.ADTIS_DELIVERY_KEY);
  const raw=revealSecret({purpose:'INVITE',digest:row.digest,ciphertext:row.ciphertext},process.env.ADTIS_DELIVERY_KEY);
  await access.goto(ctx.origin+'/#acesso/invite/'+raw);
  await access.waitForURL('**/pages/acesso.html');
  await access.waitForFunction(()=>document.body.dataset.accessStage==='email');
  assert.equal(new URL(access.url()).hash,'','token removed from visible URL');
  await access.locator('[name=email]').fill(email);
  await access.locator('[name=code]').fill(code);
  await access.getByRole('button',{name:'Verificar código'}).click();
  await access.waitForFunction(()=>document.body.dataset.accessStage==='password');
  await access.locator('[name=password]').fill('Synthetic-browser-password-8491');
  await access.locator('[name=passwordConfirmation]').fill('Synthetic-browser-password-8491');
  await access.getByRole('button',{name:'Confirmar senha'}).click();
  await access.waitForFunction(()=>document.body.dataset.accessStage==='complete');
  assert.match(await access.locator('#detail').innerText(),/aprovação administrativa/);
  const principal=(await ctx.root.query("SELECT u.active, st.state FROM identity.principal p JOIN adtis.app_user u ON u.id=p.user_id JOIN identity.account_state st ON st.user_id=u.id WHERE p.login=$1",[email])).rows[0];
  assert.deepEqual(principal,{active:false,state:'SUSPENDED'});
  assert.equal(await access.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile page fits viewport');
  await anonymous.close();
  // Synthetic enterprise context is created only after the empty dashboards and registration tests.
  const companyA=randomUUID(),companyB=randomUUID();
  await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Empresa sintética portal','Teste','Fortaleza'),($2,'Empresa não autorizada','Teste','Fortaleza')",[companyA,companyB]);
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('portal-browser-test','Gestor sintético','USUARIO',true)");
  const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  await ctx.root.query("INSERT INTO identity.membership(user_id,startup_id,reference) VALUES('portal-browser-test',$1,$1)",[companyA]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES('portal-browser-test','GESTOR_STARTUP',ARRAY['enterprise.workflow.read','enterprise.workflow.write','enterprise.profile.read','enterprise.profile.write','enterprise.document.read','enterprise.document.write','enterprise.collaborator.manage','enterprise.fields.read','enterprise.fields.write'],'ENTERPRISE','STARTUP',$1,$1,$2,'lsnADMIN')",[companyA,parent]);
  const managerGrant=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='portal-browser-test'")).rows[0].id;
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('portal-collaborator-test','Colaborador sintético','USUARIO',true)");
  await ctx.root.query("INSERT INTO identity.membership(user_id,startup_id,reference) VALUES('portal-collaborator-test',$1,$1)",[companyA]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES('portal-collaborator-test','COLABORADOR',ARRAY['enterprise.fields.read','enterprise.fields.write'],'ENTERPRISE','STARTUP',$1,$1,$2,'portal-browser-test')",[companyA,managerGrant]);
  // Four product profiles: SUPERADMIN, delegated ADMIN, ANALYST, enterprise user.
  // Explicit synthetic grants; production role templates and permissions are unchanged.
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('profile-admin-test','Administrador sintético','USUARIO',true),('profile-analyst-test','Analista sintético','ANALISTA',true)");
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES('profile-admin-test','ADMIN_DELEGADO',ARRAY['account.read'],'INTERNAL','GLOBAL',$1,'lsnADMIN')",[parent]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES('profile-analyst-test','ANALISTA',ARRAY['startup.read','evaluation.read','workflow.read'],'INTERNAL','STARTUP',$1,$1,$2,'lsnADMIN')",[companyA,parent]);
  const profileAdmin=await ctx.session('profile-admin-test'),profileAnalyst=await ctx.session('profile-analyst-test');
  await ctx.request('/identity/accounts',{cookie:profileAdmin.cookie,expected:200});
  for(const [profile,path] of [[profileAdmin,'/environment/integrations'],[profileAnalyst,'/identity/accounts'],[profileAnalyst,'/environment/integrations'],[profileAnalyst,'/workflow/startups/'+companyB+'/engagement']]){
   const denied=await ctx.request(path,{cookie:profile.cookie});assert.ok([403,404].includes(denied.response.status),path+' must deny ungranted access');
  }
  // A scoped ANALISTA capability is necessary but not sufficient: the current
  // portfolio/reviewer relationship must also authorize access.
  const beforePortfolio=await ctx.request('/workflow/startups/'+companyA+'/engagement',{cookie:profileAnalyst.cookie});
  assert.ok([403,404].includes(beforePortfolio.response.status),'analyst without portfolio must be denied');
  await ctx.root.query("INSERT INTO identity.portfolio(startup_reference,startup_id,analyst_id,assigned_by,reason) VALUES($1,$1,'profile-analyst-test','lsnADMIN','Vínculo sintético de homologação')",[companyA]);
  await ctx.request('/workflow/startups/'+companyA+'/engagement',{cookie:profileAnalyst.cookie,expected:200});
  const deniedWrite=await ctx.request('/workflow/startups/'+companyA+'/opportunities',{cookie:profileAnalyst.cookie,method:'POST',body:{title:'Operação sintética sem permissão'}});
  assert.ok([403,404].includes(deniedWrite.response.status));
  console.log('PASS_PROFILE_SCOPE: delegated account read, analyst company read and denied elevation');
  const docId=randomUUID(),planId=randomUUID(),taskId=randomUUID();
  await ctx.root.query("INSERT INTO workflow.document_request(id,startup_id,startup_reference,title,reason,state,requested_by) VALUES($1,$2,$2,'Documento sintético','Comprovação solicitada','CORRECTION','lsnADMIN')",[docId,companyA]);
  await ctx.root.query("INSERT INTO workflow.plan(id,startup_id,startup_reference,title,route,reason,owner_id) VALUES($1,$2,$2,'Plano sintético','Desenvolver','Plano de teste isolado','lsnADMIN')",[planId,companyA]);
  await ctx.root.query("INSERT INTO workflow.task(id,plan_id,title,assigned_to,visibility,requires_evidence) VALUES($1,$2,'Atividade sem evidência','portal-browser-test','ENTERPRISE',false)",[taskId,planId]);
  const recordsContext=await browser.newContext({viewport:{width:1440,height:900}});
  const recordsSession=await ctx.session('lsnADMIN');
  await recordsContext.addCookies([{name:'adtis_session',value:recordsSession.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const recordsPage=await recordsContext.newPage();
  await recordsPage.goto(ctx.origin+'/');
  await recordsPage.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  await recordsPage.getByRole('link',{name:'Agenda e Documentos',exact:true}).click();
  const recordsDialog=recordsPage.getByRole('dialog',{name:'Agenda e Documentos',exact:true});
  await recordsDialog.getByLabel('Área',{exact:true}).selectOption('documents');
  await recordsDialog.getByLabel('Empresa',{exact:true}).selectOption(companyA);
  await recordsDialog.getByText('Documento sintético',{exact:true}).waitFor();
  await recordsDialog.getByLabel('Situação',{exact:true}).selectOption('APPROVED');
  await recordsDialog.getByText('Nenhum registro corresponde aos filtros selecionados.').waitFor();
  await recordsDialog.getByRole('button',{name:'Fechar',exact:true}).click();
  await recordsDialog.waitFor({state:'hidden'});
  assert.equal(await recordsPage.locator('dialog[open]').count(),0,'Agenda deve encerrar antes de navegar');
  await ctx.request('/workflow/startups/'+companyA+'/opportunities',{cookie:recordsSession.cookie,method:'POST',expected:201,body:{title:'Oportunidade sintética de integração',partner:'Parceiro sintético'}});
  await recordsPage.getByRole('link',{name:'Inteligência Empresarial',exact:true}).click();
  const intelligence=recordsPage.getByRole('dialog',{name:'Inteligência Empresarial',exact:true});
  await intelligence.getByText('Empresa sintética portal',{exact:true}).waitFor();
  const intelCompany=intelligence.locator('section').filter({has:recordsPage.getByRole('heading',{name:'Empresa sintética portal',exact:true})});
  await intelCompany.getByRole('button',{name:'Consultar relacionamento',exact:true}).click();
  await intelCompany.getByRole('heading',{name:'Engajamento registrado',exact:true}).waitFor();
  await intelCompany.getByText(/Oportunidade sintética de integração/).waitFor();
  assert.equal(await intelCompany.locator('dd').nth(0).textContent(),'1');
  console.log('PASS_BROWSER_INTELLIGENCE_RELATIONSHIP: real engagement and opportunity linked to radar');
  await intelligence.getByLabel('Pesquisar',{exact:true}).fill('Empresa sintética portal');
  await intelligence.getByRole('status').filter({hasText:'1 empresa(s)'}).waitFor();
  await intelligence.getByRole('button',{name:'Fechar',exact:true}).click();
  await intelligence.waitFor({state:'hidden'});
  console.log('PASS_BROWSER_INSTITUTIONAL_NAVIGATION: documents and intelligence with native dialog dismissal');
  // Keep the independent internal session for the bidirectional communication scenario below.
  const enterprise=await ctx.session('portal-browser-test','ENTERPRISE',companyA);
  const external=await browser.newContext({viewport:{width:390,height:844}});
  await external.addCookies([{name:'adtis_session',value:enterprise.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const ep=await external.newPage();
  await ep.goto(ctx.origin+'/pages/gestao-pessoas.html');
  await ep.waitForURL('**/pages/portal-empresa.html');
  await ep.waitForFunction(()=>document.body.dataset.portalState==='ready');
  assert.equal(await ep.locator('#company').innerText(),'Empresa sintética portal');
  const integrationDenied=await ep.evaluate(async()=> (await fetch('/api/environment/integrations',{credentials:'same-origin'})).status);
  assert.equal(integrationDenied,403,'diagnóstico de integrações restrito ao contexto interno autorizado');
  assert.ok(!(await ep.locator('body').innerText()).includes('Empresa não autorizada'));
  await ep.getByRole('button',{name:'Perfil empresarial',exact:true}).click();
  await ep.getByLabel('Nome da empresa',{exact:true}).fill('Empresa sintética perfil atualizado');
  await ep.getByRole('button',{name:'Salvar alterações'}).click();
  await ep.getByRole('heading',{name:'Empresa sintética perfil atualizado',exact:true}).waitFor();
  const saved=(await ctx.root.query("SELECT name FROM adtis.startup WHERE id=$1",[companyA])).rows[0];
  assert.equal(saved.name,'Empresa sintética perfil atualizado');
  await ep.waitForFunction(()=>document.body.dataset.portalState==='ready'&&!document.querySelector('[data-tab=messages]').disabled);
  await ep.getByRole('button',{name:'Mensagens',exact:true}).click();
  await ep.getByRole('textbox',{name:'Mensagem',exact:true}).fill('Mensagem sintética pelo portal');
  await ep.getByRole('button',{name:'Enviar mensagem'}).click();
  await ep.getByText('Mensagem sintética pelo portal',{exact:true}).waitFor();
  const stored=await ctx.request('/workflow/startups/'+companyA+'/messages',{cookie,expected:200});
  assert.equal(stored.json.items[0].body,'Mensagem sintética pelo portal');
  await recordsPage.bringToFront();
  await recordsPage.getByRole('link',{name:'Comunicação',exact:true}).click();
  const internalChat=recordsPage.getByRole('dialog',{name:'Comunicação empresarial',exact:true});
  const companySelect=internalChat.getByLabel('Empresa',{exact:true});
  await companySelect.locator('option').filter({hasText:'Empresa sintética perfil atualizado'}).waitFor({state:'attached'});
  await companySelect.selectOption(companyA);
  await internalChat.getByRole('log',{name:'Histórico de mensagens'}).getByText('Mensagem sintética pelo portal',{exact:true}).waitFor();
  const responseText='Resposta sintética da equipe ADTIS';
  await internalChat.getByRole('textbox',{name:'Mensagem',exact:true}).fill(responseText);
  await internalChat.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await internalChat.getByRole('log',{name:'Histórico de mensagens'}).getByText(responseText,{exact:true}).waitFor();
  await internalChat.getByRole('button',{name:'Fechar',exact:true}).click();
  await internalChat.waitFor({state:'hidden'});
  await ep.bringToFront();
  // No reload or forced refresh: the authorized portal must receive the reply through polling.
  await ep.getByRole('log',{name:'Histórico de mensagens'}).getByText(responseText,{exact:true}).waitFor({timeout:20000});
  const both=await ctx.request('/workflow/startups/'+companyA+'/messages',{cookie:enterprise.cookie,expected:200});
  assert.ok(both.json.items.some(m=>m.body===responseText),'internal reply persists in company channel');
  await recordsContext.close();
  console.log('PASS_BROWSER_BIDIRECTIONAL_CHAT: internal reply persists and reaches portal without reload');
  const denied=await ctx.request('/workflow/startups/'+companyB+'/messages',{cookie:enterprise.cookie});
  assert.ok([403,404].includes(denied.response.status));
  assert.equal(await ep.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'portal fits mobile');
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=documents]').disabled);
  await ep.getByRole('button',{name:'Documentos',exact:true}).click();
  await ep.getByLabel('Selecionar evidência').setInputFiles({name:'comprovante.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nSynthetic document')});
  await ep.getByRole('button',{name:'Enviar arquivo',exact:true}).click();
  await ep.getByRole('link',{name:'comprovante.pdf'}).waitFor();
  await ep.getByLabel('Justificativa',{exact:true}).fill('Documento corrigido e pronto para análise');
  await ep.getByRole('button',{name:'Enviar documento para análise'}).click();
  await ep.getByText('Enviado',{exact:true}).waitFor();
  assert.equal((await ctx.root.query('SELECT state FROM workflow.document_request WHERE id=$1',[docId])).rows[0].state,'SENT');
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=plans]').disabled);
  await ep.getByRole('button',{name:'Desenvolvimento',exact:true}).click();
  await ep.locator('article').filter({has:ep.getByRole('heading',{name:'Atividade sem evidência',exact:true})}).last().getByLabel('Justificativa',{exact:true}).last().fill('Atividade realizada conforme solicitado');
  await ep.getByRole('button',{name:'Concluir atividade',exact:true}).click();
  await ep.getByText('Concluída',{exact:true}).waitFor();
  assert.equal((await ctx.root.query('SELECT state FROM workflow.task WHERE id=$1',[taskId])).rows[0].state,'DONE');
  console.log('PASS_BROWSER_DOCUMENT_TASK: correction upload, submit and task completion');
  // Recovery rehearsal of a real synthetic upload, before the disposable storage is removed.
  const attachments=(await ctx.root.query("SELECT object_key,size,sha256,state FROM captacao.attachment WHERE document_request_id=$1",[docId])).rows;
  assert.equal(attachments.length,1);
  const attachment=attachments[0];
  assert.equal(attachment.state,'CLEAN');
  assert.match(attachment.object_key,/^[a-f0-9]{64}$/);
  assert.match(attachment.sha256,/^[a-f0-9]{64}$/);
  const recoveryDirectory=await mkdtemp(resolve('.local/ui-recovery-'));
  try{
   const backupDirectory=resolve(recoveryDirectory,'backup'),restoredDirectory=resolve(recoveryDirectory,'restored');
   await mkdir(backupDirectory,{mode:0o700});await mkdir(restoredDirectory,{mode:0o700});
   const sourceFile=resolve(directory,attachment.object_key),backupFile=resolve(backupDirectory,attachment.object_key),restoredFile=resolve(restoredDirectory,attachment.object_key);
   const verifyObject=bytes=>{assert.equal(bytes.length,Number(attachment.size),'attachment size differs');assert.equal(createHash('sha256').update(bytes).digest('hex'),attachment.sha256,'attachment hash differs');};
   const original=await storage.get(attachment.object_key);verifyObject(original);
   await copyFile(sourceFile,backupFile,constants.COPYFILE_EXCL);await chmod(backupFile,0o600);
   await copyFile(backupFile,restoredFile,constants.COPYFILE_EXCL);await chmod(restoredFile,0o600);
   const restoredStorage=createPrivateStorage({root:restoredDirectory});
   const restored=await restoredStorage.get(attachment.object_key);verifyObject(restored);assert.deepEqual(restored,original);
   for(const path of [backupDirectory,restoredDirectory,backupFile,restoredFile])assert.equal((await lstat(path)).mode&0o077,0,'rehearsal copy is not private');
   const corrupted=Buffer.from(restored);corrupted[0]^=1;await writeFile(restoredFile,corrupted);
   assert.throws(()=>verifyObject(corrupted),/attachment hash differs/);
   assert.throws(()=>verifyObject(Buffer.alloc(0)),/attachment size differs/);
   verifyObject(await storage.get(attachment.object_key));
   console.log('PASS_PRIVATE_FILE_RECOVERY: synthetic object backup and restore, size, SHA-256, private modes and corruption detection');
  }finally{await rm(recoveryDirectory,{recursive:true,force:true});}
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=members]').disabled);
  await ep.getByRole('button',{name:'Colaboradores',exact:true}).click();
  await ep.getByLabel('Nome da empresa',{exact:true}).check();
  await ep.getByLabel('Validade (horário local)').fill(new Date(Date.now()+86400000).toISOString().slice(0,16));
  await ep.getByRole('button',{name:'Conceder autorização'}).click();
  await ep.getByRole('button',{name:'Revogar autorização'}).waitFor();
  const collaborator=await ctx.session('portal-collaborator-test','ENTERPRISE',companyA);
  const allowed=await ctx.request('/enterprise/startups/'+companyA+'/profile',{cookie:collaborator.cookie,expected:200});
  assert.deepEqual(Object.keys(allowed.json.data),['name']);
  await ep.getByRole('button',{name:'Revogar autorização'}).click();
  await ep.getByText('Revogada',{exact:true}).waitFor();
  const revoked=await ctx.request('/enterprise/startups/'+companyA+'/profile',{cookie:collaborator.cookie});
  assert.ok([403,404].includes(revoked.response.status));
  console.log('PASS_BROWSER_FIELD_DELEGATION: scoped grant, read and revoke');
  // Materialization belongs to the independent worker; no email delivery worker is started.
  const deadlineId=randomUUID();
  await ctx.root.query("INSERT INTO workflow.task(id,plan_id,title,assigned_to,visibility,due_at) VALUES($1,$2,'Atividade vencida sintética','portal-browser-test','ENTERPRISE',now()-interval '1 day')",[deadlineId,planId]);
  const worker=await ctx.target.client('app_worker');
  try{
   const first=(await worker.query('SELECT workflow.process_deadlines() processed')).rows[0].processed;
   const second=(await worker.query('SELECT workflow.process_deadlines() processed')).rows[0].processed;
   assert.ok(Number(first)>=1);assert.equal(Number(second),0);
  }finally{await worker.end();}
  const notifications=await ctx.request('/notifications',{cookie:enterprise.cookie,expected:200});
  const overdue=notifications.json.items.find(n=>n.target===deadlineId&&n.priority==='HIGH');
  assert.ok(overdue,'worker generated a scoped deadline alert');
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=notifications]').disabled);
  await ep.getByRole('button',{name:'Notificações',exact:true}).click();
  await ep.getByText(/Prioridade alta/).first().waitFor();
  await ctx.request('/notifications/'+overdue.id+'/read',{cookie:enterprise.cookie,method:'POST',body:{},expected:200});
  const seen=await ctx.request('/notifications',{cookie:enterprise.cookie,expected:200});
  assert.ok(seen.json.items.find(n=>n.id===overdue.id).read_at);
  console.log('PASS_DEADLINE_WORKER: scoped high-priority alert, idempotency and read status');
  const internal=await browser.newContext({viewport:{width:1440,height:900}});
  await internal.addCookies([{name:'adtis_session',value:token,url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const home=await internal.newPage();await home.goto(ctx.origin+'/');
  await home.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  let cepCalls=0;
  await home.route('**/api/registry/cep',route=>{
    cepCalls++;
    const cep=route.request().postDataJSON().cep;
    return route.fulfill({json:{postalCode:cep==='70000000'?'70000-000':'60000-000',city:cep==='70000000'?'Brasília':'Fortaleza',state:cep==='70000000'?'DF':'CE',street:'Rua sintética',source:'ViaCEP'}});
  });
  await home.locator('#adtis-home-add-btn').click();
  let cnpjCalls=0;
  await home.route('**/api/registry/cnpj',async route=>{
    cnpjCalls++;
    const doc=route.request().postDataJSON().document;
    assert.equal(doc,'11222333000181');
    await route.fulfill({json:{registry:{source:'BrasilAPI',legalName:'Empresa sintética',tradeName:'Marca sintética',city:'Fortaleza',state:'CE',postalCode:'60000-000',address:'Rua sintética, 10'},lookupToken:'synthetic-test-token'}});
  });
  await home.locator('#adtis-new-cnpj').fill('11222333000180');
  await home.waitForFunction(()=>document.querySelector('#adtis-registry-status').textContent.includes('inválido'));
  assert.equal(cnpjCalls,0);
  await home.locator('#adtis-new-cnpj').fill('');
  await home.locator('#adtis-new-city').fill('Sobral');
  await home.route('**/api/registry/search',route=>route.fulfill({json:{items:[{cnpj:'11222333000181',legalName:'Empresa sintética pesquisa',tradeName:'Marca',city:'Fortaleza',state:'CE',status:'Ativa'}],source:{name:'Consulta Data Stone',url:'https://www.datastone.com.br/consulta'}}}));
  await home.locator('#adtis-registry-query').fill('Empresa sintética');
  await home.getByRole('button',{name:'Pesquisar empresa',exact:true}).click();
  await home.getByRole('button',{name:'Usar CNPJ 11.222.333/0001-81',exact:true}).click();
  assert.equal(await home.locator('#adtis-new-cnpj').inputValue(),'11.222.333/0001-81');
  await home.waitForFunction(()=>document.querySelector('#adtis-registry-legal').value==='Empresa sintética');
  assert.equal(cnpjCalls,1);
  assert.equal(await home.locator('#adtis-new-name').inputValue(),'Marca sintética');
  assert.equal(await home.locator('#adtis-registry-cep').inputValue(),'60000-000');
  assert.equal(await home.locator('#adtis-registry-address').inputValue(),'Rua sintética, 10');
  assert.equal(await home.locator('#adtis-new-city').inputValue(),'Sobral');
  await home.locator('#adtis-new-name').fill('Nome manual');
  await home.locator('#adtis-new-cnpj').fill('');
  assert.equal(await home.locator('#adtis-registry-legal').inputValue(),'');
  assert.equal(await home.locator('#adtis-registry-address').inputValue(),'');
  assert.equal(await home.locator('#adtis-new-name').inputValue(),'Nome manual');
  await home.locator('#adtis-registry-cep').fill('60000-000');
  await home.waitForFunction(()=>document.querySelector('#adtis-registry-uf').value==='CE');
  assert.equal(cepCalls,1,'CEP completo consulta automaticamente');
  assert.equal(await home.locator('#adtis-new-city').inputValue(),'Sobral');
  assert.equal(await home.locator('#adtis-registry-uf').inputValue(),'CE');
  assert.equal(await home.locator('#adtis-registry-address').inputValue(),'');
  await home.locator('#adtis-registry-cep').fill('70000-000');
  await home.waitForFunction(()=>document.querySelector('#adtis-registry-uf').value==='DF');
  assert.equal(cepCalls,2);
  assert.equal(await home.locator('#adtis-new-city').inputValue(),'Sobral');
  assert.equal(await home.locator('#adtis-registry-address').inputValue(),'');
  assert.equal(await home.locator('#adtis-save-draft').isVisible(),false);
  home.once('dialog',d=>d.accept());await home.locator('#adtis-add-close').click();
  await home.unroute('**/api/registry/cep');await home.unroute('**/api/registry/search');await home.unroute('**/api/registry/cnpj');
  await home.getByRole('searchbox',{name:'Buscar',exact:true}).fill('empresa sintetica perfil');
  await home.getByRole('searchbox',{name:'Buscar',exact:true}).press('Enter');
  const searchDialog=home.getByRole('dialog',{name:'Busca de empresas'});
  await searchDialog.getByText('Empresa sintética perfil atualizado',{exact:true}).waitFor();
  assert.equal(await searchDialog.getByText('Empresa não autorizada',{exact:true}).count(),0);
  await searchDialog.getByRole('link',{name:'Abrir acompanhamento'}).click();
  await home.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  assert.ok(home.url().includes('CAD-'+companyA));
  const report=await internal.newPage();await report.goto(ctx.origin+'/pages/administracao-avancada.html');
  await report.waitForFunction(()=>document.body.dataset.adminState==='ready');
  await report.getByRole('button',{name:'Relatórios',exact:true}).click();
  await report.getByLabel('Empresa, setor ou município').fill('empresa sintetica perfil');
  await report.getByRole('button',{name:'Aplicar filtros'}).click();
  await report.getByRole('heading',{name:'Empresa sintética perfil atualizado',exact:true}).waitFor();
  assert.equal(await report.getByRole('heading',{name:'Empresa não autorizada',exact:true}).count(),0);
  const csv=await fetch(ctx.origin+'/api/v2/reports/export?q=empresa+sintetica+perfil',{headers:{cookie}});
  assert.equal(csv.status,200);assert.match(await csv.text(),/Empresa sintética perfil atualizado/);
  const excel=await fetch(ctx.origin+'/api/v2/reports/xlsx?q=empresa+sintetica+perfil',{headers:{cookie}});
  assert.equal(excel.status,200);assert.match(excel.headers.get('content-type'),/spreadsheetml/);
  const excelBytes=Buffer.from(await excel.arrayBuffer());assert.equal(excelBytes.readUInt32LE(0),0x04034b50);assert.ok(excelBytes.includes(Buffer.from('Empresa sintética perfil atualizado')));assert.ok(!excelBytes.includes(Buffer.from('Empresa não autorizada')));
  const deniedExcel=await fetch(ctx.origin+'/api/v2/reports/xlsx',{headers:{cookie:enterprise.cookie}});assert.ok([403,404].includes(deniedExcel.status));
  const deniedCsv=await fetch(ctx.origin+'/api/v2/reports/export',{headers:{cookie:enterprise.cookie}});
  assert.ok([403,404].includes(deniedCsv.status));
  await report.goto(ctx.origin+'/pages/administracao-avancada.html?empresa='+companyA);
  await report.getByRole('heading',{name:'Empresa sintética perfil atualizado',exact:true}).waitFor();
  assert.equal(await report.getByRole('heading',{name:'Empresa não autorizada',exact:true}).count(),0);
  assert.ok((await report.getByRole('link',{name:'Exportar Excel (.xlsx)'}).getAttribute('href')).includes('ids='+companyA));
  await report.getByLabel('Exibição',{exact:true}).selectOption('history');
  await report.getByRole('button',{name:'Aplicar filtros'}).click();
  await report.getByText(/Evolução calculada apenas/).waitFor();
  assert.ok((await report.getByRole('link',{name:'Exportar Excel (.xlsx)'}).getAttribute('href')).includes('mode=history'));
  await report.getByLabel('Exibição',{exact:true}).selectOption('current');
  await report.getByRole('button',{name:'Mostrar todas as empresas'}).click();
  await report.getByRole('heading',{name:'Empresa não autorizada',exact:true}).waitFor();
  await ctx.request('/registry/cep',{cookie,method:'POST',body:{cep:'invalid'},expected:422});
  const forbiddenCep=await ctx.request('/registry/cep',{cookie:enterprise.cookie,method:'POST',body:{cep:'invalid'}});
  assert.ok([403,404].includes(forbiddenCep.response.status));
  // Create through the actual onboarding API, without consulting an external registry.
  const onboardingPage=await internal.newPage();await onboardingPage.goto(ctx.origin+'/');
  await onboardingPage.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  const created=await onboardingPage.evaluate(v=>window.adtisCriarStartupReal(v),{"nome":"Empresa sintética análise operacional","setor":"Teste","cidade":"Fortaleza","cnpj":"11222333000181","contato":"Responsável sintético","email":"fixture@example.invalid","estagio":"MVP","resumo":"","fundacao":"2022","modelo":"B2B — vende para empresas","publico":"Hospitais e serviços de saúde","problema":"Demora na triagem","cargo":"Diretora","canal":"E-mail","decisor":"Decisão compartilhada","periodoContato":"Manhã","piloto":"Sim, em andamento","prazo":"Em até 30 dias","necessidade":"Validação tecnológica","prioridade":"Alta","origem":"Indicação","objetivo":"Avaliação DISEC","observacoes":"Contexto sintético de triagem","postalCode":"60000-000","state":"CE","address":"Endereço sintético","analista":"","logoEscolha":"later"});
  await onboardingPage.close();
  const analysisPath='/analyses/'+created.analysisId;
  const before=(await ctx.request(analysisPath,{cookie,expected:200})).json;
  assert.equal(before.onboarding.postalCode,'60000-000');
  const declarations={"foundationYear":"2022","businessModel":"B2B — vende para empresas","market":"Hospitais e serviços de saúde","problemStatement":"Demora na triagem","contactRole":"Diretora","preferredChannel":"E-mail","contactDecisionAuthority":"Decisão compartilhada","contactWindow":"Manhã","pilotStatus":"Sim, em andamento","followupTiming":"Em até 30 dias","primaryNeed":"Validação tecnológica","intakePriority":"Alta","intakeOrigin":"Indicação","intakeGoal":"Avaliação DISEC","intakeNotes":"Contexto sintético de triagem"};
  const persisted=(await ctx.root.query('SELECT profile FROM adtis.startup_legal_identity WHERE startup_id=$1',[created.id])).rows[0].profile;
  for(const [key,value] of Object.entries(declarations)){assert.equal(persisted[key],value);assert.equal(before.onboarding[key],value);}
  assert.equal(persisted.foundationDate,'');
  console.log('PASS_ONBOARDING_DECLARATIONS: real adapter, API, PostgreSQL and analysis reread');
  await ctx.request(analysisPath+'/transition',{cookie,method:'POST',expected:200,body:{revision:before.revision,state:'EM_AUDITORIA',justification:'Triagem conferida no banco isolado',triage:{companyStatus:'ATIVA',legalName:'Empresa sintética análise operacional',cnae:'Atividade sintética'}}});
  const central=await internal.newPage();await central.goto(ctx.origin+'/pages/analises.html');
  await central.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
  async function openOperationalAnalysis(){
   await central.waitForFunction(id=>window.ADTIS_BRIDGE_STATUS==='ready'&&Object.values(window.Analises.empresas).some(e=>e.realId===id),created.id);
   const rowId=await central.evaluate(id=>Object.values(window.Analises.empresas).find(e=>e.realId===id).id,created.id);
   await central.locator('[data-a="view"][data-id="'+rowId+'"]').first().click();
   const dlg=central.getByRole('dialog',{name:'Central de Análises · Empresa sintética análise operacional'});
   await dlg.waitFor();return dlg;
  }
  async function selectOperation(op,title){
   const dlg=await openOperationalAnalysis();await dlg.locator('[name=operation]').selectOption(op);
   await dlg.getByRole('button',{name:'Continuar',exact:true}).click();
   const next=central.getByRole('dialog',{name:title,exact:true});await next.waitFor();return next;
  }
  const comment=await selectOperation('comment','Registrar comentário');
  await comment.locator('[name=body]').fill('Comentário sintético registrado no navegador');
  await comment.getByRole('button',{name:'Confirmar no servidor'}).click();
  await comment.waitFor({state:'hidden'});
  assert.ok((await ctx.request(analysisPath,{cookie,expected:200})).json.comments.some(c=>c.body==='Comentário sintético registrado no navegador'));
  const flag=await selectOperation('flag','Registrar alerta');
  await flag.locator('[name=title]').fill('Alerta sintético de auditoria');
  await flag.locator('[name=severity]').selectOption('ALTO');
  await flag.getByRole('button',{name:'Confirmar no servidor'}).click();
  await flag.waitFor({state:'hidden'});
  const pending=(await ctx.request(analysisPath,{cookie,expected:200})).json.flags.find(f=>f.title==='Alerta sintético de auditoria');
  assert.ok(pending&&!pending.resolved);
  const resolveFlag=await selectOperation('resolveFlag','Resolver alerta');
  await resolveFlag.locator('[name=id]').selectOption(pending.id);
  await resolveFlag.locator('[name=resolution]').fill('Evidência sintética revisada e alerta resolvido');
  await resolveFlag.getByRole('button',{name:'Confirmar no servidor'}).click();
  await resolveFlag.waitFor({state:'hidden'});
  assert.equal((await ctx.request(analysisPath,{cookie,expected:200})).json.flags.find(f=>f.id===pending.id).resolved,true);
  const externalDenied=await ctx.request(analysisPath,{cookie:enterprise.cookie});
  assert.ok([403,404].includes(externalDenied.response.status));
  console.log('PASS_BROWSER_ANALYSIS_OPERATIONS: onboarding, comment, flag creation, resolution and external denial');
  await internal.close();
  console.log('PASS_BROWSER_INDIVIDUAL_REPORT: exact company filter and authenticated CEP validation');
  console.log('PASS_BROWSER_REPORTS: authorized filters, CSV, external denial');
  console.log('PASS_BROWSER_SEARCH: authorized company search and portfolio link');
  const deniedAdmin=await external.newPage();
  await deniedAdmin.goto(ctx.origin+'/pages/administracao-avancada.html');
  await deniedAdmin.waitForFunction(()=>document.body.dataset.adminState==='denied');
  await external.close();
  console.log('PASS_BROWSER_ENTERPRISE: context routing, company-scoped message, isolation, mobile');
  console.log('PASS_BROWSER_ACCESS: registration, encrypted queue, fragment, verification, pending approval, mobile');
}finally{
  if(browser)await browser.close();
  await ctx.close();
  await rm(directory,{recursive:true,force:true});
}
