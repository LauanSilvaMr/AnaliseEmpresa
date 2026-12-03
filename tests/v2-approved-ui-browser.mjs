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
import { artifactPath } from './artifacts.mjs';
import { observeBrowserSession } from "./browser-session-evidence.mjs";
let captureBrowser;
await mkdir('.local',{recursive:true});
const directory=await mkdtemp(resolve('.local/ui-evidence-'));
const storage=createPrivateStorage({root:directory,scan:async()=> 'CLEAN'});
const ctx=await testRuntime(process.argv[2],{storage}, { realtime:true, legacyNavigation:true });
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
   ctx.tick(); // Independent page contract; keep admission limits deterministic.
   const page=await context.newPage();
   page.on('pageerror',error=>errors.push({page:path,error:String(error.message).slice(0,250)}));
   if(path==='/')process.env.ADTIS_TEST_LEGACY_NAVIGATION='false';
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
     for(const name of ['Central de Trabalho','Comunicação','Captação e Questionários','Inteligência Empresarial','Agenda e Documentos']){
       assert.equal(await page.getByRole('link',{name,exact:true}).count(),0,name+' fora da navegação empresarial');
     }
     const primaryViews = await page.locator('#adtis-menu [data-adtis-view]:visible')
       .evaluateAll(links => links.map(link => link.dataset.adtisView));
     assert.deepEqual(primaryViews, [
       'visao', 'analises', 'pessoas', 'ranking', 'acompanhamento', 'diagnostico', 'analytics', 'administracao',
     ]);
     assert.equal(await page.locator('#adtis-menu [data-adtis-view="administracao"]').isVisible(),true);
     assert.equal(await page.locator('#adtis-menu [data-adtis-view="administracao"]').getAttribute('href'),'#administracao-disec');
     await page.getByRole('heading',{name:'Situação da carteira',exact:true}).waitFor();
     await page.getByText('Sem publicações para exibir.',{exact:true}).waitFor();
     assert.equal(await page.getByText('Onde as 18 startups estão concentradas',{exact:true}).count(),0);
     assert.equal(await page.getByRole('button',{name:'Redefinir demonstração',exact:true}).count(),0);
     assert.equal(await page.locator('#gs1,#gs2,#gs3,#gs4').count(),0);
     // Regression of retained legacy features runs only with explicit isolated test configuration.
     process.env.ADTIS_TEST_LEGACY_NAVIGATION='true';
     await page.reload({waitUntil:'domcontentloaded'});
     await page.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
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
  ctx.tick();
  const adminPage=await context.newPage();
  await adminPage.goto(ctx.origin+'/pages/administracao-avancada.html');
  await adminPage.waitForFunction(()=>document.body.dataset.adminState==='ready');
  await adminPage.getByText('Versão ativa 1. Cada ativação cria uma nova versão.',{exact:false}).waitFor();
  for(const pillar of ['Maturidade', 'Alinhamento ao DISEC', 'Prontidão']){
    await adminPage.getByLabel(pillar + ' (0 a 100)',{exact:true}).fill('60');
  }
  await adminPage.getByRole('button',{name:'Comparar trilhas',exact:true}).click();
  const scenario = adminPage.getByRole('row').filter({has:adminPage.getByRole('cell',{name:'Proposta',exact:true})});
  await scenario.getByRole('cell',{name:'60',exact:true}).waitFor();
  await adminPage.getByLabel('Nome da metodologia',{exact:true}).fill('DISEC sintético versão 2');
  await adminPage.getByRole('button',{name:'Revisar proposta',exact:true}).click();
  await adminPage.getByLabel('Justificativa (mínimo 10 caracteres)').fill('Homologação sintética do editor administrativo');
  await adminPage.getByLabel('Confirme sua senha').fill('Synthetic-only-password-12345');
  await adminPage.getByRole('button',{name:'Ativar nova versão'}).click();
  await adminPage.getByText('Versão ativa 2. Cada ativação cria uma nova versão.',{exact:false}).waitFor();
  const versions=(await ctx.root.query("SELECT version,config->>'name' name FROM adtis.disec_method ORDER BY version")).rows;
  assert.equal(versions.length,2);
  assert.equal(versions[1].name,'DISEC sintético versão 2');
  assert.notEqual(versions[0].name,versions[1].name);
  await adminPage.getByLabel('Justificativa da simulação',{exact:true}).fill('Comparação sintética da carteira');
  await adminPage.getByRole('button',{name:'Simular carteira',exact:true}).click();
  await adminPage.getByText(/^Registros analisados: \d+ · Comparáveis: 0 ·/).waitFor();
  await adminPage.getByRole('link',{name:'Baixar CSV da simulação',exact:true}).waitFor();
  console.log('PASS_BROWSER_ADMIN: simulation, reauthentication, new version, history retained');
  await adminPage.getByRole('button',{name:'Diagnóstico',exact:true}).click();
  await adminPage.getByRole('heading',{name:'Diagnóstico da aplicação',exact:true}).waitFor();
  await adminPage.getByRole('heading',{name:'Saúde operacional',exact:true}).waitFor();
  await adminPage.getByText('Requisições nos últimos 60 minutos',{exact:true}).waitFor();
  await adminPage.getByRole('button',{name:'APIs e integrações',exact:true}).click();
  await adminPage.getByRole('heading',{name:'APIs e integrações',exact:true}).waitFor();
  await adminPage.getByRole('heading',{name:'ViaCEP',exact:true}).waitFor();
  await adminPage.getByRole('heading',{name:'E-mail transacional',exact:true}).waitFor();
  const viaCepPanel=adminPage.getByRole('article').filter({has:adminPage.getByRole('heading',{name:'ViaCEP',exact:true})});
  assert.equal(await adminPage.getByRole('button',{name:'Cancelar',exact:true}).count(),0);
  await adminPage.getByRole('button',{name:'Pausar ViaCEP',exact:true}).click();
  await viaCepPanel.getByLabel('Confirme sua senha',{exact:true}).fill('Synthetic-only-password-12345');
  await viaCepPanel.getByRole('button',{name:'Confirmar',exact:true}).click();
  await adminPage.getByRole('button',{name:'Ativar ViaCEP',exact:true}).click();
  await viaCepPanel.getByLabel('Confirme sua senha',{exact:true}).fill('Synthetic-only-password-12345');
  await viaCepPanel.getByRole('button',{name:'Confirmar',exact:true}).click();
  await adminPage.getByRole('button',{name:'Pausar ViaCEP',exact:true}).waitFor();
  console.log('PASS_BROWSER_INTEGRATIONS: dedicated tab, pause and reactivation');
  await adminPage.getByRole('button',{name:'Instituição',exact:true}).click();
  await adminPage.getByLabel('Nome da instituição',{exact:true}).fill('Atendimento institucional sintético');
  await adminPage.getByLabel('E-mail de atendimento no Portal',{exact:true}).fill('atendimento@example.invalid');
  await adminPage.getByLabel('Confirme sua senha',{exact:true}).fill('Synthetic-only-password-12345');
  await adminPage.getByRole('button',{name:'Salvar configuração',exact:true}).click();
  await adminPage.getByRole('status').filter({hasText:'Configuração institucional salva.'}).waitFor();
  await adminPage.reload();
  await adminPage.waitForFunction(()=>document.body.dataset.adminState==='ready');
  await adminPage.getByRole('button',{name:'Instituição',exact:true}).click();
  assert.equal(await adminPage.getByLabel('E-mail de atendimento no Portal',{exact:true}).inputValue(),'atendimento@example.invalid');
  await adminPage.screenshot({path:artifactPath('administracao-configuracao-institucional.png'),animations:'disabled'});
  console.log('PASS_BROWSER_INSTITUTION: saved settings survive reload');
  await adminPage.close();
  await context.close();
  const anonymous=await browser.newContext({viewport:{width:390,height:844}});
  const access=await anonymous.newPage();
  const email='browser.' + randomUUID().replaceAll("-", "") + '@adtis.org.br';
  await access.goto(ctx.origin+'/pages/acesso.html?mode=register');
  await access.getByLabel('Nome completo',{exact:true}).fill('Cadastro sintético de navegador');
  await access.getByLabel('E-mail',{exact:true}).fill(email);
  await access.getByLabel('Telefone',{exact:true}).fill('85999990000');
  await access.getByLabel('Instituição ou organização',{exact:true}).fill('Instituição sintética');
  await access.getByLabel('Finalidade do cadastro',{exact:true}).fill('Homologação de cadastro');
  await access.locator('#signup').getByLabel('Senha',{exact:true}).fill('Synthetic-browser-password-8491');
  await access.locator('#signup').getByLabel('Confirmar senha',{exact:true}).fill('Synthetic-browser-password-8491');
  await access.locator('#s-terms').check();
  await access.locator('#signup').getByRole('button',{name:'Criar conta',exact:true}).click();
  await access.getByLabel('Código de verificação',{exact:true}).waitFor();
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
  await access.getByLabel('Aceito os termos de uso',{exact:true}).check();
  await access.getByLabel('Li a política de privacidade',{exact:true}).check();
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
  await ctx.root.query("INSERT INTO workflow.state_event(kind,target,startup_id,startup_reference,previous_state,next_state,reason,actor_id) VALUES('document',$1,$2,$2,'REVIEWING','CORRECTION','A página de identificação precisa estar legível.','lsnADMIN')",[docId,companyA]);
  await ctx.root.query("INSERT INTO workflow.plan(id,startup_id,startup_reference,title,route,reason,owner_id) VALUES($1,$2,$2,'Plano sintético','Desenvolver','Plano de teste isolado','lsnADMIN')",[planId,companyA]);
  await ctx.root.query("INSERT INTO workflow.task(id,plan_id,title,assigned_to,visibility,requires_evidence) VALUES($1,$2,'Atividade sem evidência','portal-browser-test','ENTERPRISE',false)",[taskId,planId]);
  ctx.tick();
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
  await recordsDialog.getByLabel('Área',{exact:true}).selectOption('agenda');
  await recordsDialog.getByRole('button',{name:'Agendar compromisso',exact:true}).click();
  await recordsDialog.getByLabel('Plano do compromisso',{exact:true}).selectOption(planId);
  await recordsDialog.getByLabel('Assunto do compromisso',{exact:true}).fill('Reunião sintética da agenda');
  await recordsDialog.getByLabel('Início do compromisso',{exact:true}).fill('2030-01-08T14:00');
  await recordsDialog.getByLabel('Término do compromisso',{exact:true}).fill('2030-01-08T15:00');
  await recordsDialog.getByLabel('Objetivos do compromisso',{exact:true}).fill('Verificar agenda e registros do plano');
  await recordsDialog.getByLabel('Participantes do compromisso',{exact:true}).fill('Equipe sintética');
  await recordsDialog.getByRole('button',{name:'Agendar no servidor',exact:true}).click();
  await recordsDialog.getByText('Reunião sintética da agenda',{exact:true}).waitFor();
  const agendaSaved=(await ctx.root.query("SELECT id,state,starts_at FROM workflow.meeting WHERE plan_id=$1 AND title='Reunião sintética da agenda'",[planId])).rows;
  assert.equal(agendaSaved.length,1);assert.equal(agendaSaved[0].state,'SCHEDULED');assert.equal(new Date(agendaSaved[0].starts_at).toISOString(),'2030-01-08T17:00:00.000Z');
  await recordsDialog.getByRole('button',{name:'2030-01-08 — 1 compromisso(s)',exact:true}).click();
  await recordsDialog.getByRole('button',{name:'Registrar resultado',exact:true}).click();
  await recordsDialog.getByLabel('Resultado',{exact:true}).selectOption('CANCELLED');
  await recordsDialog.getByLabel('Ata ou justificativa',{exact:true}).fill('Cancelamento sintético solicitado pela equipe');
  await recordsDialog.getByRole('button',{name:'Salvar resultado',exact:true}).click();
  await recordsDialog.getByText(/Reunião · Cancelada/).waitFor();
  assert.equal((await ctx.root.query('SELECT state FROM workflow.meeting WHERE id=$1',[agendaSaved[0].id])).rows[0].state,'CANCELLED');
  console.log('PASS_BROWSER_OPERATIONAL_AGENDA: scheduling, calendar day, cancellation persisted');
  await recordsDialog.getByRole('button',{name:'Fechar',exact:true}).click();
  await recordsDialog.waitFor({state:'hidden'});
  assert.equal(await recordsPage.locator('dialog[open]').count(),0,'Agenda deve encerrar antes de navegar');
  ctx.tick();
  await ctx.request('/workflow/startups/'+companyA+'/opportunities',{cookie:recordsSession.cookie,method:'POST',expected:201,body:{title:'Oportunidade sintética de integração',partner:'Parceiro sintético'}});
  await recordsPage.getByRole('link',{name:'Inteligência Empresarial',exact:true}).click();
  const intelligence=recordsPage.getByRole('dialog',{name:'Inteligência Empresarial',exact:true});
  await intelligence.getByRole('heading',{name:'Empresa sintética portal',exact:true}).waitFor();
  const intelCompany=intelligence.locator('section').filter({has:recordsPage.getByRole('heading',{name:'Empresa sintética portal',exact:true})});
  await intelCompany.getByRole('button',{name:'Consultar relacionamento',exact:true}).click();
  await intelCompany.getByRole('heading',{name:'Engajamento registrado',exact:true}).waitFor();
  await intelCompany.getByRole('heading',{name:'Oportunidade sintética de integração',exact:true}).waitFor();
  assert.equal(await intelCompany.locator('dd').nth(0).textContent(),'1');
  await intelCompany.getByRole('button',{name:'Registrar oportunidade',exact:true}).click();
  const opportunityEditor=intelCompany.getByRole('form',{name:'Nova oportunidade',exact:true});
  await opportunityEditor.getByLabel('Título',{exact:true}).fill('Piloto sintético de inteligência');
  await opportunityEditor.getByLabel('Categoria',{exact:true}).selectOption('PILOT');
  await opportunityEditor.getByLabel('Prioridade',{exact:true}).selectOption('HIGH');
  await opportunityEditor.getByLabel('Prazo',{exact:true}).fill('2030-05-20');
  await opportunityEditor.getByLabel('Parceiro',{exact:true}).fill('Parceiro piloto sintético');
  await opportunityEditor.getByRole('button',{name:'Salvar oportunidade',exact:true}).click();
  await intelCompany.getByRole('heading',{name:'Piloto sintético de inteligência',exact:true}).waitFor();
  const opportunityRow=(await ctx.root.query("SELECT id,category,priority,stage FROM workflow.company_opportunity WHERE startup_id=$1 AND title='Piloto sintético de inteligência'",[companyA])).rows[0];
  assert.deepEqual({category:opportunityRow.category,priority:opportunityRow.priority,stage:opportunityRow.stage},{category:'PILOT',priority:'HIGH',stage:'IDENTIFIED'});
  const opportunityCard=intelCompany.locator('article').filter({has:recordsPage.getByRole('heading',{name:'Piloto sintético de inteligência',exact:true})});
  await opportunityCard.getByRole('button',{name:'Alterar etapa',exact:true}).click();
  await opportunityCard.getByLabel('Nova etapa',{exact:true}).selectOption('CONTACT');
  await opportunityCard.getByLabel('Justificativa',{exact:true}).fill('Contato inicial confirmado pela equipe');
  await opportunityCard.getByRole('button',{name:'Salvar etapa',exact:true}).click();
  await opportunityCard.getByText('Contato inicial confirmado pela equipe',{exact:false}).waitFor();
  assert.equal((await ctx.root.query('SELECT stage FROM workflow.company_opportunity WHERE id=$1',[opportunityRow.id])).rows[0].stage,'CONTACT');
  const filteredOpps=(await ctx.request('/workflow/startups/'+companyA+'/opportunities?category=PILOT&priority=HIGH&stage=CONTACT&query=piloto',{cookie:recordsSession.cookie,expected:200})).json;
  assert.equal(filteredOpps.items.length,1);assert.equal(filteredOpps.items[0].id,opportunityRow.id);assert.ok(filteredOpps.metrics.total>=2);
  await ctx.request('/workflow/startups/'+companyA+'/opportunities?stage=INVALID',{cookie:recordsSession.cookie,expected:400});
  await intelCompany.getByLabel('Buscar oportunidades',{exact:true}).fill('Piloto sintético');
  await intelCompany.getByRole('button',{name:'Filtrar oportunidades',exact:true}).click();
  await intelCompany.getByRole('heading',{name:'Piloto sintético de inteligência',exact:true}).waitFor();
  assert.equal(await intelCompany.getByRole('heading',{name:'Oportunidade sintética de integração',exact:true}).count(),0);
  await opportunityCard.getByRole('button',{name:'Editar oportunidade',exact:true}).click();
  const editOpp=opportunityCard.getByRole('form',{name:'Editar detalhes',exact:true});
  await editOpp.getByLabel('Próxima ação',{exact:true}).fill('Preparar proposta técnica');
  await editOpp.getByLabel('Motivo da edição',{exact:true}).fill('Atualizar próximo encaminhamento');
  const editResponse = recordsPage.waitForResponse(response => response.request().method() === 'POST'
    && response.url().endsWith('/opportunities/' + opportunityRow.id + '/details'));
  await editOpp.getByRole('button',{name:'Salvar detalhes',exact:true}).click();
  const mutationResponse = await editResponse;
  assert.equal(mutationResponse.status(), 200, JSON.stringify(await mutationResponse.json()));
  await opportunityCard.getByText('Próxima ação: Preparar proposta técnica',{exact:true}).waitFor();
  const intelligencePath='/workflow/startups/'+companyA+'/intelligence';
  const needBody={kind:'NEED',category:'Validação tecnológica',title:'Necessidade sintética',description:'Testar tecnologia em ambiente controlado',source:'Entrevista sintética',priority:'HIGH',state:'OPEN',assessment:'DECLARED',opportunityId:opportunityRow.id};
  const needKey=randomUUID();
  const need=(await ctx.request(intelligencePath,{cookie:recordsSession.cookie,method:'POST',body:needBody,key:needKey,expected:201})).json;
  const needReplay=(await ctx.request(intelligencePath,{cookie:recordsSession.cookie,method:'POST',body:needBody,key:needKey,expected:201})).json;assert.equal(needReplay.id,need.id);
  await ctx.request(intelligencePath+'/'+need.id,{cookie:recordsSession.cookie,method:'POST',body:{...needBody,revision:1,reason:'Análise técnica de necessidade',assessment:'ANALYZED',state:'RESOLVED',result:'Validação registrada'},expected:200});
  const strategyReport=(await ctx.request(intelligencePath,{cookie:recordsSession.cookie,expected:200})).json;
  assert.equal(strategyReport.items.find(x=>x.id===need.id).state,'RESOLVED');assert.equal(strategyReport.items.find(x=>x.id===need.id).history.length,2);
  assert.equal(strategyReport.metrics.resolvedNeeds,1);assert.ok(strategyReport.timeline.some(x=>x.title==='Necessidade sintética'));
  const totals=(await ctx.request('/workflow/intelligence',{cookie:recordsSession.cookie,expected:200})).json;assert.ok(totals.opportunities.total>=2);assert.equal(totals.strategic.resolvedNeeds,1);assert.equal(totals.monthly.length,12);
  const owners=(await ctx.request('/workflow/startups/'+companyA+'/intelligence-owners',{cookie:recordsSession.cookie,expected:200})).json.items;assert.ok(owners.some(x=>x.id==='lsnADMIN'));assert.ok(!owners.some(x=>x.id==='portal-browser-test'));
  const deniedOwner=await ctx.request('/workflow/startups/'+companyA+'/opportunities',{cookie:recordsSession.cookie,method:'POST',body:{title:'Responsável externo indevido',ownerId:'portal-browser-test'},expected:409});assert.equal(deniedOwner.json.code,'CONSTRAINT_REJECTED');assert.equal((await ctx.root.query("SELECT count(*)::int n FROM workflow.company_opportunity WHERE startup_id=$1 AND title='Responsável externo indevido'",[companyA])).rows[0].n,0);
  const limitedBefore=(await ctx.request('/workflow/intelligence',{cookie:profileAnalyst.cookie,expected:200})).json;assert.equal(limitedBefore.companies,1);
  await ctx.root.query("INSERT INTO workflow.company_opportunity(startup_id,title,created_by,created_at) SELECT $1,'Oportunidade paginada '||i,'lsnADMIN',now()-i*interval '1 minute' FROM generate_series(1,101) i",[companyB]);
  const page1=(await ctx.request('/workflow/startups/'+companyB+'/opportunities',{cookie:recordsSession.cookie,expected:200})).json;assert.equal(page1.items.length,100);assert.ok(page1.nextCursor);
  const page2=(await ctx.request('/workflow/startups/'+companyB+'/opportunities?cursor='+page1.nextCursor,{cookie:recordsSession.cookie,expected:200})).json;assert.equal(page2.items.length,1);
  await ctx.root.query("INSERT INTO workflow.company_opportunity(startup_id,title,created_by,created_at) VALUES($1,'Inserção concorrente','lsnADMIN',now()+interval '1 second')",[companyB]);
  const page2Again=(await ctx.request('/workflow/startups/'+companyB+'/opportunities?cursor='+page1.nextCursor,{cookie:recordsSession.cookie,expected:200})).json;assert.deepEqual(page2Again.items.map(x=>x.id),page2.items.map(x=>x.id));
  const limitedAfter=(await ctx.request('/workflow/intelligence',{cookie:profileAnalyst.cookie,expected:200})).json;assert.deepEqual(limitedAfter.opportunities,limitedBefore.opportunities);
  await ctx.request('/workflow/startups/'+companyA+'/opportunities?cursor='+page1.nextCursor,{cookie:recordsSession.cookie,expected:400});
  const forbiddenStrategy=await ctx.request('/workflow/startups/'+companyB+'/intelligence',{cookie:profileAnalyst.cookie});assert.ok([403,404].includes(forbiddenStrategy.response.status));
  console.log('PASS_INTELLIGENCE_SCOPE_CURSOR: isolated portfolio, authorized owners, concurrent insert and foreign cursor');
  await ctx.request(intelligencePath+'/'+need.id,{cookie:recordsSession.cookie,method:'POST',body:{...needBody,revision:1,reason:'Revisão antiga inválida'},expected:409});
  await ctx.request(intelligencePath+'?kind=NEED&query=Necessidade',{cookie:recordsSession.cookie,expected:200});
  await ctx.request(intelligencePath+'?cursor=invalid',{cookie:recordsSession.cookie,expected:400});
  await ctx.request('/workflow/startups/'+companyA+'/opportunities?cursor=invalid',{cookie:recordsSession.cookie,expected:400});
  await ctx.request('/workflow/startups/'+companyA+'/opportunities?cursor='+randomUUID(),{cookie:recordsSession.cookie,expected:400});
  await ctx.request(intelligencePath,{cookie:recordsSession.cookie,method:'POST',body:{kind:'TRL',category:'NASA',title:'TRL inválido',description:'Sem documento comprovado',source:'Teste',priority:'NORMAL',state:'OPEN',assessment:'VALIDATED',trlLevel:3,methodVersion:'1'},expected:422});
  await intelCompany.getByRole('button',{name:'Atualizar relacionamento',exact:true}).click();
  await intelCompany.getByRole('heading',{name:'Necessidade sintética',exact:true}).waitFor();
  for(const [width,height] of [[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080],[2560,1440]]){
    await recordsPage.setViewportSize({width,height});
    assert.ok(await intelligence.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'radar fits '+width);
    await intelligence.screenshot({path:artifactPath('inteligencia-'+width+'x'+height+'.png'),animations:'disabled'});
  }
  await recordsPage.setViewportSize({width:1366,height:768});
  console.log('PASS_INTELLIGENCE_RECORDS: metadata, needs, revision, replay, TRL evidence and viewports');
  console.log('PASS_BROWSER_OPPORTUNITY_MANAGEMENT: classification, priority, deadline, stage history, global metrics and filters');
  console.log('PASS_BROWSER_INTELLIGENCE_RELATIONSHIP: real engagement and opportunity linked to radar');
  await intelligence.getByLabel('Pesquisar',{exact:true}).fill('Empresa sintética portal');
  await intelligence.getByRole('status').filter({hasText:'1 empresa(s)'}).waitFor();
  await intelligence.getByRole('button',{name:'Fechar',exact:true}).click();
  await intelligence.waitFor({state:'hidden'});
  console.log('PASS_BROWSER_INSTITUTIONAL_NAVIGATION: documents and intelligence with native dialog dismissal');
  // Keep the independent internal session for the bidirectional communication scenario below.
  // Start the independent portal scenario in a new injected admission window.
  // Otherwise machine speed makes >240 loopback requests exhaust the same minute.
  ctx.tick();
  const enterprise=await ctx.session('portal-browser-test','ENTERPRISE',companyA);
  const external=await browser.newContext({viewport:{width:390,height:844}});
  await external.addCookies([{name:'adtis_session',value:enterprise.cookie.split('=')[1],url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const ep=await external.newPage();
  captureBrowser = observeBrowserSession(ep, "portal-redirecionamento-navegador");
  const restrictedRequests = [];
  const isRestricted = path => /^\/api\/(identity\/(accounts|registrations|teams|invitations)|audit-events|environment\/integrations)(?:$|\/)/.test(path);
  const collectRestricted = request => {
    const path = new URL(request.url()).pathname;
    if (isRestricted(path)) restrictedRequests.push(path);
  };
  ep.on('request', collectRestricted);
  await ep.goto(ctx.origin+'/pages/gestao-pessoas.html');
  await ep.waitForURL('**/pages/portal-empresa.html');
  await ep.waitForFunction(()=>document.body.dataset.portalState==='ready');
  await ep.getByRole('link',{name:'atendimento@example.invalid',exact:true}).waitFor();
  await ctx.request('/v2/institution',{cookie:enterprise.cookie,expected:403});
  assert.equal(await ep.getByRole('heading', { name: 'Gestão de pessoas', exact: true }).count(), 0);
  assert.deepEqual(restrictedRequests, []);
  ep.off('request', collectRestricted);
  await captureBrowser("legado");

  // The legacy administrator's cookie must not override the enterprise slot selected in this tab.
  const slot = randomUUID().replaceAll('-', '');
  const multi = await browser.newContext();
  await multi.addCookies([
    { name: 'adtis_session', value: token, url: ctx.origin, httpOnly: true, sameSite: 'Strict' },
    { name: 'adtis_session_s' + slot, value: enterprise.cookie.split('=')[1], url: ctx.origin, httpOnly: true, sameSite: 'Strict' },
  ]);
  const slotted = await multi.newPage();
  await slotted.addInitScript(value => sessionStorage.setItem('adtis-account-tab-v1', value), slot);
  const captureSlotted = observeBrowserSession(slotted, 'portal-slot-navegador');
  try {
    slotted.on('request', collectRestricted);
    for (const path of ['/pages/gestao-pessoas.html', '/pages/administracao-avancada.html']) {
      await slotted.goto(ctx.origin + path);
      await slotted.waitForURL('**/pages/portal-empresa.html');
      await slotted.waitForFunction(() => document.body.dataset.portalState === 'ready');
      assert.equal(await slotted.locator('#company').innerText(), 'Empresa sintética portal');
    }
    assert.deepEqual(restrictedRequests, []);
    slotted.off('request', collectRestricted);
    const accountsStatus = await slotted.evaluate(async () => (await fetch('/api/identity/accounts', {
      headers: { 'X-ADTIS-Account': sessionStorage.getItem('adtis-account-tab-v1') },
    })).status);
    assert.equal(accountsStatus, 403);
  } finally {
    await captureSlotted();
    await multi.close();
  }
  console.log('PASS_BROWSER_ENTERPRISE_PROTECTED_ROUTES_LEGACY_AND_SELECTED_SLOT');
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
  await ep.bringToFront();
  await ep.getByRole('button',{name:'Mensagens',exact:true}).click();
  await ep.getByRole('textbox',{name:'Mensagem',exact:true}).fill('Mensagem sintética pelo portal');
  const portalSend=ep.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname.endsWith('/messages'));
  await ep.getByRole('button',{name:'Enviar mensagem'}).click();
  const portalSent=await portalSend;
  assert.equal(portalSent.status(),201,await portalSent.text());
  await ep.getByText('Mensagem sintética pelo portal',{exact:true}).waitFor();
  const stored=await ctx.request('/workflow/startups/'+companyA+'/messages',{cookie,expected:200});
  assert.equal(stored.json.items[0].body,'Mensagem sintética pelo portal');
  await recordsPage.bringToFront();
  ctx.tick();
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
  await internalChat.getByLabel('Canal',{exact:true}).selectOption('internal');
  await internalChat.getByLabel('Plano do registro',{exact:true}).selectOption(planId);
  const privateNote='Nota interna sintética exclusiva da equipe';
  await internalChat.getByLabel('Nota interna',{exact:true}).fill(privateNote);
  const noteResponse = recordsPage.waitForResponse(response => response.request().method() === 'POST'
    && response.url().endsWith('/plans/' + planId + '/interactions'));
  await internalChat.getByRole('button',{name:'Registrar nota interna',exact:true}).click();
  const noteMutation = await noteResponse;
  assert.equal(noteMutation.status(), 201, JSON.stringify(await noteMutation.json()));
  await internalChat.getByRole('log',{name:'Histórico de registros internos'}).getByText(privateNote,{exact:true}).waitFor();
  const noteRows=(await ctx.root.query("SELECT visibility,kind FROM workflow.interaction WHERE plan_id=$1 AND body=$2",[planId,privateNote])).rows;
  assert.equal(noteRows.length,1);assert.equal(noteRows[0].visibility,'INTERNAL');assert.equal(noteRows[0].kind,'NOTE');
  const portalCheck=(await ctx.request('/portal',{cookie:enterprise.cookie,expected:200})).json;
  assert.ok(!JSON.stringify(portalCheck).includes(privateNote),'internal note must not appear in enterprise portal');
  const sharedCheck=(await ctx.request('/workflow/startups/'+companyA+'/messages',{cookie:enterprise.cookie,expected:200})).json;
  assert.ok(!sharedCheck.items.some(x=>x.body===privateNote),'internal note must not appear in company chat');
  await internalChat.getByLabel('Canal',{exact:true}).selectOption('shared');
  await internalChat.getByRole('log',{name:'Histórico de mensagens'}).getByText(responseText,{exact:true}).waitFor();
  assert.equal(await internalChat.getByRole('log',{name:'Histórico de mensagens'}).getByText(privateNote,{exact:true}).count(),0);
  console.log('PASS_BROWSER_INTERNAL_NOTES: separate records and no portal exposure');
  await internalChat.getByRole('button',{name:'Fechar',exact:true}).click();
  await internalChat.waitFor({state:'hidden'});
  await ep.bringToFront();
  // No reload or forced refresh: the authorized portal must receive the reply through polling.
  await ep.getByRole('log',{name:'Histórico de mensagens'}).getByText(responseText,{exact:true}).waitFor({timeout:20000});
  const both=await ctx.request('/workflow/startups/'+companyA+'/messages',{cookie:enterprise.cookie,expected:200});
  assert.ok(both.json.items.some(m=>m.body===responseText),'internal reply persists in company channel');
  await recordsPage.bringToFront();
  await recordsPage.getByRole('link',{name:'Central de Trabalho',exact:true}).click();
  const work=recordsPage.getByRole('dialog',{name:'Central de Trabalho',exact:true});
  await work.getByRole('button',{name:'Tarefas individuais',exact:true}).click();
  const tasks=recordsPage.getByRole('dialog',{name:'Tarefas individuais',exact:true});
  await tasks.getByLabel('Empresa',{exact:true}).selectOption(companyA);
  await tasks.getByRole('heading',{name:'Atividade sem evidência',exact:true}).waitFor();
  await tasks.getByText('Criar e atribuir atividade',{exact:true}).click();
  await tasks.getByLabel('Plano ativo',{exact:true}).selectOption(planId);
  await tasks.getByLabel('Título da atividade',{exact:true}).fill('Atividade sintética da central');
  await tasks.getByLabel('Responsável pela atividade',{exact:true}).selectOption('portal-browser-test');
  await tasks.getByLabel('Descrição da atividade',{exact:true}).fill('Verificar a integração com o plano real.');
  const taskResponse = recordsPage.waitForResponse(response => response.request().method()==='POST'
    && response.url().endsWith('/plans/'+planId+'/tasks'));
  await tasks.getByRole('button',{name:'Criar atividade no servidor',exact:true}).click();
  const taskMutation = await taskResponse;
  assert.equal(taskMutation.status(), 201, JSON.stringify(await taskMutation.json()));
  await tasks.getByRole('heading',{name:'Atividade sintética da central',exact:true}).waitFor();
  const savedWorkTask=(await ctx.root.query("SELECT assigned_to,state,visibility FROM workflow.task WHERE plan_id=$1 AND title='Atividade sintética da central'",[planId])).rows;
  assert.equal(savedWorkTask.length,1);assert.equal(savedWorkTask[0].assigned_to,'portal-browser-test');assert.equal(savedWorkTask[0].state,'OPEN');assert.equal(savedWorkTask[0].visibility,'INTERNAL');
  const workTaskRow=tasks.locator('section').filter({has:recordsPage.getByRole('heading',{name:'Atividade sintética da central',exact:true})});
  await workTaskRow.getByText('Alterar situação da atividade',{exact:true}).click();
  await workTaskRow.getByLabel('Nova situação',{exact:true}).selectOption('CANCELLED');
  await workTaskRow.getByLabel('Justificativa da atividade',{exact:true}).fill('Encerrar atividade sintética de homologação.');
  await workTaskRow.getByRole('button',{name:'Registrar situação',exact:true}).click();
  await tasks.getByLabel('Situação da atividade',{exact:true}).selectOption('CANCELLED');
  await tasks.getByRole('heading',{name:'Atividade sintética da central',exact:true}).waitFor();
  assert.equal((await ctx.root.query("SELECT state FROM workflow.task WHERE plan_id=$1 AND title='Atividade sintética da central'",[planId])).rows[0].state,'CANCELLED');
  await tasks.getByRole('button',{name:'Fechar',exact:true}).click();
  await tasks.waitFor({state:'hidden'});
  console.log('PASS_BROWSER_WORK_TASKS: creation, initial assignee and state transition persisted');
  // Keep the authenticated context open for the directory/export tests below.
  console.log('PASS_BROWSER_BIDIRECTIONAL_CHAT: internal reply persists and reaches portal without reload');
  ctx.tick();
  const denied=await ctx.request('/workflow/startups/'+companyB+'/messages',{cookie:enterprise.cookie});
  assert.ok([403,404].includes(denied.response.status));
  assert.equal(await ep.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'portal fits mobile');
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=documents]').disabled);
  await ep.getByRole('button',{name:'Documentos',exact:true}).click();
  await ep.getByText('A página de identificação precisa estar legível.',{exact:false}).waitFor();
  await ep.getByLabel('Selecionar evidência').setInputFiles({name:'comprovante.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nSynthetic document')});
  await ep.getByRole('button',{name:'Enviar arquivo',exact:true}).click();
  await ep.getByRole('link',{name:'comprovante.pdf'}).waitFor();
  await ep.getByLabel('Justificativa',{exact:true}).fill('Documento corrigido e pronto para análise');
  await ep.getByRole('button',{name:'Enviar documento para análise'}).click();
  await ep.getByRole('article').filter({has:ep.getByRole('heading',{name:'Documento sintético',exact:true})}).getByText('Enviado',{exact:true}).waitFor();
  assert.equal((await ctx.root.query('SELECT state FROM workflow.document_request WHERE id=$1',[docId])).rows[0].state,'SENT');
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=plans]').disabled);
  await ep.getByRole('button',{name:'Desenvolvimento',exact:true}).click();
  await ep.locator('article').filter({has:ep.getByRole('heading',{name:'Atividade sem evidência',exact:true})}).last().getByLabel('Justificativa',{exact:true}).last().fill('Atividade realizada conforme solicitado');
  await ep.getByRole('button',{name:'Concluir atividade',exact:true}).click();
  await ep.getByText('Concluída',{exact:true}).waitFor();
  assert.equal((await ctx.root.query('SELECT state FROM workflow.task WHERE id=$1',[taskId])).rows[0].state,'DONE');
  console.log('PASS_BROWSER_DOCUMENT_TASK: correction upload, submit and task completion');
  ctx.tick();
  const documentPath='/workflow/documents/'+docId;
  const privileges=(await ctx.root.query("SELECT has_function_privilege('app_api','workflow.approve_document_validity(uuid,integer,text,date,uuid)','EXECUTE') approval,has_function_privilege('app_api','workflow.renew_document(uuid,integer,text,timestamptz,uuid)','EXECUTE') renewal,has_function_privilege('app_auth','workflow.renew_document(uuid,integer,text,timestamptz,uuid)','EXECUTE') auth_renewal,has_function_privilege('app_worker','workflow.renew_document(uuid,integer,text,timestamptz,uuid)','EXECUTE') worker_renewal")).rows[0];
  assert.deepEqual(privileges,{approval:true,renewal:true,auth_renewal:false,worker_renewal:false});
  const revision=(await ctx.root.query('SELECT revision FROM workflow.document_request WHERE id=$1',[docId])).rows[0].revision;
  await ctx.request(documentPath+'/transition',{cookie,method:'POST',expected:200,body:{state:'REVIEWING',revision,reason:'Evidência sintética conferida'}});
  const validity=new Date(Date.now()+15*86400000).toISOString().slice(0,10);
  await ctx.request(documentPath+'/transition',{cookie,method:'POST',expected:200,body:{state:'APPROVED',revision:revision+1,reason:'Documento sintético aprovado',validUntil:validity}});
  const trlBody={kind:'TRL',category:'NASA',title:'TRL sintético com evidência',description:'Prova de conceito em relatório',source:'Relatório de prova de conceito',priority:'NORMAL',state:'OPEN',assessment:'VALIDATED',evidenceId:docId,trlLevel:3,methodVersion:'NASA - referência sintética'};
  const trlRecord=(await ctx.request(intelligencePath,{cookie,method:'POST',body:trlBody,expected:201})).json;
  const trlView=(await ctx.request(intelligencePath,{cookie,expected:200})).json;assert.equal(trlView.trl.level,3);assert.ok(trlView.items.some(x=>x.id===trlRecord.id&&x.evidence_id===docId));
  const trlLimited=(await ctx.request(intelligencePath,{cookie:profileAnalyst.cookie,expected:200})).json;assert.equal(trlLimited.trl,null);assert.ok(!Object.hasOwn(trlLimited.items.find(x=>x.id===trlRecord.id),'evidence_id'));
  const partnerBody={kind:'PARTNER',category:'Instituição de pesquisa',title:'Parceiro de pesquisa sintético',source:'Contato institucional registrado',description:'Cooperação em validação',priority:'NORMAL',state:'OPEN',assessment:'ANALYZED',partnerContact:'Contato institucional sintético',partnerInterest:'Validação',partnerCompetencies:'Pesquisa aplicada'};
  const partnerRecord=(await ctx.request(intelligencePath,{cookie,method:'POST',body:partnerBody,expected:201})).json;
  await ctx.request(intelligencePath+'/'+partnerRecord.id,{cookie,method:'POST',body:{...partnerBody,revision:1,reason:'Formalização com evidência aprovada',state:'FORMALIZED',assessment:'VALIDATED',evidenceId:docId,result:'Instrumento de cooperação firmado'},expected:200});
  const formal=(await ctx.request(intelligencePath,{cookie,expected:200})).json;assert.equal(formal.metrics.formalizedPartners,1);assert.equal(formal.items.find(x=>x.id===partnerRecord.id).partner_interest,'Validação');
  const externalIntelligence=await ctx.request(intelligencePath,{cookie:enterprise.cookie});assert.ok([403,404].includes(externalIntelligence.response.status));
  const externalPortfolio=await ctx.request('/workflow/intelligence',{cookie:enterprise.cookie});assert.ok([403,404].includes(externalPortfolio.response.status));
  const sharedDirectory='/workflow/partners';
  const sharedBody={name:'Instituto sintético compartilhado',legalId:'99999999000191',category:'Pesquisa',tags:['Validação tecnológica'],profile:{competencies:'Pesquisa aplicada',city:'Fortaleza',availability:'Sob consulta',evidenceReference:'Referência interna sintética'},privateContact:'Contato privado sintético'};
  await ctx.request(sharedDirectory,{cookie,method:'POST',body:{...sharedBody,legalId:'99999999000199'},expected:422});
  const alphaPartner=(await ctx.request(sharedDirectory,{cookie,method:'POST',body:{name:'Instituição alfanumérica sintética',legalId:'TESTEABC000144',category:'Pesquisa'},expected:201})).json;assert.ok(alphaPartner.id);
  const sharedKey=randomUUID();
  const sharedPartner=(await ctx.request(sharedDirectory,{cookie,method:'POST',body:sharedBody,key:sharedKey,expected:201})).json;
  const sharedReplay=(await ctx.request(sharedDirectory,{cookie,method:'POST',body:sharedBody,key:sharedKey,expected:201})).json;assert.equal(sharedReplay.id,sharedPartner.id);
  await ctx.request(sharedDirectory,{cookie,method:'POST',body:{...sharedBody,name:'Outro nome'},expected:409});
  const partnerB=(await ctx.request('/workflow/startups/'+companyB+'/intelligence',{cookie,method:'POST',body:{...partnerBody,title:'Relação institucional B'},expected:201})).json;
  await ctx.request(intelligencePath+'/'+partnerRecord.id+'/partner',{cookie,method:'POST',body:{partnerId:sharedPartner.id,revision:2,reason:'Vincular identidade institucional confirmada'},expected:200});
  await ctx.request('/workflow/startups/'+companyB+'/intelligence/'+partnerB.id+'/partner',{cookie,method:'POST',body:{partnerId:sharedPartner.id,revision:1,reason:'Vincular mesma instituição à empresa B'},expected:200});
  await ctx.request(intelligencePath,{cookie,method:'POST',body:{...needBody,title:'Necessidade aberta compatível'},expected:201});
  const sharedView=(await ctx.request('/workflow/startups/'+companyA+'/insights',{cookie,expected:200})).json;
  const sharedMatch=sharedView.matches.find(x=>x.id===sharedPartner.id);
  assert.ok(sharedMatch.criteria.includes('validação tecnológica'));assert.equal(sharedMatch.dimensions.municipality,'MATCH');assert.equal(sharedMatch.dimensions.availability,'DECLARED');assert.ok(sharedMatch.needs.length>=1);assert.ok(!Object.hasOwn(sharedMatch,'private_contact'));assert.ok(!JSON.stringify(sharedMatch).includes('Referência interna sintética'));
  assert.ok(sharedView.recommendations.some(x=>x.code==='VERIFY_COMPATIBILITY'));assert.equal(sharedView.recommendations.some(x=>Object.hasOwn(x,'score')),false);
  assert.ok(sharedView.linkedPartners.some(x=>x.recordId===partnerRecord.id));assert.ok(!sharedView.linkedPartners.some(x=>x.recordId===partnerB.id));
  const directoryLimited=(await ctx.request(sharedDirectory,{cookie:profileAnalyst.cookie,expected:200})).json;
  const limitedShared=directoryLimited.items.find(x=>x.id===sharedPartner.id);assert.ok(limitedShared);assert.ok(!Object.hasOwn(limitedShared,'private_contact'));assert.ok(!Object.hasOwn(limitedShared.profile,'evidenceReference'));assert.equal(directoryLimited.canManage,false);
  await ctx.request(sharedDirectory,{cookie:profileAnalyst.cookie,method:'POST',body:{...sharedBody,legalId:''},expected:403});
  await ctx.request('/workflow/startups/'+companyB+'/insights',{cookie:profileAnalyst.cookie,expected:403});
  const hiddenDirectory=await ctx.request(sharedDirectory,{cookie:enterprise.cookie});assert.ok([403,404].includes(hiddenDirectory.response.status));
  await ctx.request(sharedDirectory+'/'+sharedPartner.id,{cookie,method:'POST',body:{...sharedBody,revision:1,active:false,reason:'Arquivar instituição sem perder histórico'},expected:200});
  const archivedView=(await ctx.request('/workflow/startups/'+companyA+'/insights',{cookie,expected:200})).json;assert.ok(!archivedView.matches.some(x=>x.id===sharedPartner.id));assert.ok(archivedView.linkedPartners.some(x=>x.partnerId===sharedPartner.id&&!x.active));
  const trlNew=(await ctx.request(intelligencePath,{cookie,method:'POST',body:{...trlBody,title:'Avaliação tecnológica posterior',assessment:'DECLARED',evidenceId:'',trlLevel:4},expected:201})).json;
  const trlCurrent=(await ctx.request(intelligencePath,{cookie,expected:200})).json;assert.equal(trlCurrent.trl,null);
  const trlHistory=(await ctx.request('/workflow/startups/'+companyA+'/insights',{cookie,expected:200})).json;assert.equal(trlHistory.trlHistory[0].id,trlNew.id);assert.ok(trlHistory.trlHistory.some(x=>x.id===trlRecord.id&&x.effective_assessment==='VALIDATED'));
  const exported=(await ctx.request('/workflow/startups/'+companyA+'/intelligence-export?kind=OPPORTUNITIES&query=Piloto',{cookie,expected:200})).json;assert.ok(exported.count>=1);assert.ok(exported.csv.includes('Piloto sintético de inteligência'));assert.ok(!exported.csv.includes('Oportunidade paginada'));
  const exportedDirectory=(await ctx.request('/workflow/intelligence-export?kind=DIRECTORY',{cookie,expected:200})).json;assert.ok(exportedDirectory.csv.includes('Instituto sintético compartilhado'));assert.ok(!exportedDirectory.csv.includes('Contato privado sintético'));assert.ok(!exportedDirectory.csv.includes('Referência interna sintética'));
  await ctx.request('/workflow/startups/'+companyB+'/intelligence-export?kind=ALL',{cookie:profileAnalyst.cookie,expected:403});
  const deniedExport=await ctx.request('/workflow/intelligence-export?kind=DIRECTORY',{cookie:enterprise.cookie});assert.ok([403,404].includes(deniedExport.response.status));
  const alertOpportunity=(await ctx.request('/workflow/startups/'+companyA+'/opportunities',{cookie,method:'POST',body:{title:'=1+1 sintético',dueOn:'2000-01-01',priority:'HIGH'},expected:201})).json;
  const refsPath='/workflow/startups/'+companyA+'/opportunities/'+alertOpportunity.id+'/references';
  const referralId=randomUUID();await ctx.root.query("INSERT INTO workflow.interaction(id,plan_id,kind,body,actor_id,visibility) VALUES($1,$2,'REFERRAL','Encaminhamento sintético à instituição','lsnADMIN','INTERNAL')",[referralId,planId]);
  const referenceStart=(await ctx.request(refsPath+'?kind=INSTITUTION',{cookie,expected:200})).json;assert.equal(referenceStart.revision,1);assert.ok(referenceStart.choices.some(x=>x.id===alphaPartner.id));
  const refBody={kind:'INSTITUTION',referenceId:alphaPartner.id,action:'LINK',revision:1,reason:'Vincular instituição autorizada'};
  const refKey=randomUUID();const linkedRef=(await ctx.request(refsPath,{cookie,method:'POST',body:refBody,key:refKey,expected:200})).json;assert.equal(linkedRef.revision,2);
  const replayRef=await ctx.request(refsPath,{cookie,method:'POST',body:refBody,key:refKey,expected:200});assert.equal(replayRef.response.headers.get('idempotency-replayed'),'true');
  await ctx.request(refsPath,{cookie,method:'POST',body:refBody,expected:409});
  await ctx.request(refsPath,{cookie,method:'POST',body:{kind:'DOCUMENT',referenceId:docId,action:'LINK',revision:2,reason:'Comprovação documental autorizada'},expected:200});
  await ctx.request(refsPath,{cookie,method:'POST',body:{kind:'REFERRAL',referenceId:referralId,action:'LINK',revision:3,reason:'Vincular encaminhamento existente'},expected:200});
  const links=(await ctx.request(refsPath,{cookie,expected:200})).json;assert.equal(links.revision,4);assert.equal(links.links.filter(x=>x.active).length,3);assert.ok(links.links.some(x=>x.kind==='DOCUMENT'&&x.valid===true));
  const linksLimited=(await ctx.request(refsPath,{cookie:profileAnalyst.cookie,expected:200})).json;assert.ok(!linksLimited.links.some(x=>x.kind==='DOCUMENT'));assert.equal(linksLimited.canReadDocuments,false);
  const externalRefs=await ctx.request(refsPath,{cookie:enterprise.cookie});assert.ok([403,404].includes(externalRefs.response.status));
  await ctx.request('/workflow/startups/'+companyB+'/opportunities/'+alertOpportunity.id+'/references',{cookie,expected:404});
  await ctx.request(refsPath,{cookie,method:'POST',body:{...refBody,action:'UNLINK',revision:4,reason:'Encerrar vínculo sem apagar histórico'},expected:200});
  const unlinked=(await ctx.request(refsPath,{cookie,expected:200})).json;assert.ok(unlinked.links.some(x=>x.kind==='INSTITUTION'&&!x.active));assert.equal(unlinked.revision,5);
  console.log('PASS_OPPORTUNITY_REFERENCES: institution, evidence, referral, replay, scope, optimistic revision and retained history');
  const formulaExport=(await ctx.request('/workflow/startups/'+companyA+'/intelligence-export?kind=OPPORTUNITIES&query=%3D1%2B1',{cookie,expected:200})).json;assert.equal(formulaExport.count,1);assert.ok(formulaExport.csv.includes('"\'=1+1 sintético"'));
  const xlsxExport=(await ctx.request('/workflow/startups/'+companyA+'/intelligence-export?kind=OPPORTUNITIES&query=%3D1%2B1&format=xlsx',{cookie,expected:200})).json;const xlsxBytes=Buffer.from(xlsxExport.base64,'base64');assert.equal(xlsxBytes.subarray(0,2).toString(),'PK');assert.ok(xlsxBytes.includes(Buffer.from('t="inlineStr"')));assert.ok(xlsxBytes.includes(Buffer.from('=1+1 sintético')));assert.ok(!xlsxBytes.includes(Buffer.from('<f>')));assert.equal(xlsxExport.count,1);
  assert.ok(trlHistory.trlEvents.some(x=>x.record_id===trlNew.id&&x.level===4));
  const filteredPortfolio=(await ctx.request('/workflow/intelligence?city=Fortaleza&category=PILOT&priority=HIGH',{cookie,expected:200})).json;
  assert.equal(filteredPortfolio.opportunities.total,1);assert.equal(filteredPortfolio.opportunities.categories.PILOT,1);
  const emptyPortfolio=(await ctx.request('/workflow/intelligence?city=Município inexistente',{cookie,expected:200})).json;assert.equal(emptyPortfolio.companies,0);assert.equal(emptyPortfolio.conversion,null);assert.equal(emptyPortfolio.avgNegotiationDays,null);
  await ctx.request('/workflow/intelligence?trl=99',{cookie,expected:400});
  const filteredMetrics=(await ctx.request('/workflow/intelligence-export?kind=METRICS&city=Município inexistente',{cookie,expected:200})).json;assert.equal(filteredMetrics.criteria.city,'Município inexistente');
  await recordsPage.getByRole('link',{name:'Inteligência Empresarial',exact:true}).click();
  await intelligence.getByText('Diretório institucional de parceiros',{exact:true}).click();
  await intelligence.getByRole('heading',{name:'Instituto sintético compartilhado',exact:true}).waitFor();
  await intelligence.getByRole('button',{name:'Cadastrar parceiro institucional',exact:true}).click();
  const institutionalForm=intelligence.getByRole('form',{name:'Cadastrar instituição',exact:true});
  await institutionalForm.getByLabel('Nome institucional',{exact:true}).fill('Instituto cadastrado pelo navegador');
  await institutionalForm.getByLabel('Categoria institucional',{exact:true}).fill('Pesquisa');
  await institutionalForm.getByLabel('Categorias atendidas (separadas por ponto e vírgula)',{exact:true}).fill('Validação tecnológica');
  await institutionalForm.getByRole('button',{name:'Salvar instituição',exact:true}).click();
  await intelligence.getByRole('heading',{name:'Instituto cadastrado pelo navegador',exact:true}).waitFor();
  const [downloadCsv]=await Promise.all([recordsPage.waitForEvent('download'),intelligence.getByRole('button',{name:'Exportar diretório CSV',exact:true}).click()]);
  assert.equal(downloadCsv.suggestedFilename(),'adtis-inteligencia-directory.csv');assert.equal(await downloadCsv.failure(),null);
  const [downloadXlsx]=await Promise.all([recordsPage.waitForEvent('download'),intelligence.getByRole('button',{name:'Exportar diretório XLSX',exact:true}).click()]);assert.equal(downloadXlsx.suggestedFilename(),'adtis-inteligencia-directory.xlsx');assert.equal(await downloadXlsx.failure(),null);
  await intelligence.getByText('Filtros dos indicadores consolidados',{exact:true}).click();
  await intelligence.getByLabel('Município da carteira',{exact:true}).fill('Município inexistente');
  await intelligence.getByRole('button',{name:'Aplicar filtros da carteira',exact:true}).click();
  await intelligence.getByText(/Empresas no escopo operacional: 0/).waitFor();
  await intelligence.getByRole('button',{name:'Limpar filtros da carteira',exact:true}).click();
  await intelligence.getByRole('button',{name:'Exportar indicadores CSV',exact:true}).waitFor();
  for(const [width,height] of [[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080],[2560,1440]]){
    await recordsPage.setViewportSize({width,height});assert.ok(await intelligence.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'directory fits '+width);
    const primary=intelligence.locator('.adtis-intelligence-primary');await primary.waitFor();
    assert.ok(await primary.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length>=2),'at least two priority columns '+width);
    await intelligence.evaluate(e=>{e.scrollTop=0;});await intelligence.screenshot({path:artifactPath('inteligencia-resumo-'+width+'x'+height+'.png'),animations:'disabled'});
    await intelligence.getByRole('heading',{name:'Instituto cadastrado pelo navegador',exact:true}).scrollIntoViewIfNeeded();
    await intelligence.screenshot({path:artifactPath('inteligencia-diretorio-'+width+'x'+height+'.png'),animations:'disabled'});
  }
  await recordsPage.setViewportSize({width:1440,height:900});
  await intelligence.getByRole('button',{name:'Fechar',exact:true}).click();
  await recordsContext.close();
  console.log('PASS_BROWSER_SHARED_DIRECTORY: creation, CSV download, applied filters and eight viewports');
  console.log('PASS_INTELLIGENCE_FILTERED_PORTFOLIO: global dimensions, record filters, no denominator and export parity');
  console.log('PASS_INTELLIGENCE_EXPORT: filtered CSV, private-field exclusion and formula defense');
  console.log('PASS_SHARED_PARTNERS: duplicate legal identity, shared links, analyst redaction, evidence-aware TRL and archival');
  console.log('PASS_INTELLIGENCE_EVIDENCE: validated TRL, formalized partner, restricted evidence, enterprise denial');
  const renewalBody={revision:revision+2,reason:'Renovação anual sintética',dueAt:null};
  const renewalKey=randomUUID();
  const renewed=await ctx.request(documentPath+'/renew',{cookie,method:'POST',expected:201,body:renewalBody,key:renewalKey});
  const replay=await ctx.request(documentPath+'/renew',{cookie,method:'POST',expected:201,body:renewalBody,key:renewalKey});
  assert.equal(replay.json.id,renewed.json.id);assert.equal(replay.response.headers.get('idempotency-replayed'),'true');
  await ctx.request(documentPath+'/renew',{cookie,method:'POST',expected:409,body:{...renewalBody,reason:'Conteúdo diferente para a mesma chave'},key:renewalKey});
  const successor=(await ctx.root.query('SELECT previous_document_id,document_version,state FROM workflow.document_request WHERE id=$1',[renewed.json.id])).rows[0];
  assert.equal(successor.previous_document_id,docId);assert.equal(successor.document_version,2);assert.equal(successor.state,'REQUESTED');
  const original=(await ctx.root.query("SELECT state,to_char(valid_until,'YYYY-MM-DD') validity FROM workflow.document_request WHERE id=$1",[docId])).rows[0];
  assert.equal(original.state,'APPROVED');assert.equal(original.validity,validity);
  const duplicate=await ctx.request(documentPath+'/renew',{cookie,method:'POST',body:renewalBody});assert.ok(duplicate.response.status>=400&&duplicate.response.status<500);
  const deniedRenewal=await ctx.request(documentPath+'/renew',{cookie:enterprise.cookie,method:'POST',body:renewalBody});assert.ok([403,404].includes(deniedRenewal.response.status));
  const foreignDoc=randomUUID();
  await ctx.root.query("INSERT INTO workflow.document_request(id,startup_id,startup_reference,title,reason,state,requested_by,valid_until) VALUES($1,$2,$2,'Documento externo sintético','Documento de outra empresa','APPROVED','lsnADMIN',CURRENT_DATE-1)",[foreignDoc,companyB]);
  const foreignRead=await ctx.request('/workflow/startups/'+companyB+'/documents',{cookie:enterprise.cookie});assert.ok([403,404].includes(foreignRead.response.status));
  const foreignRenew=await ctx.request('/workflow/documents/'+foreignDoc+'/renew',{cookie:profileAnalyst.cookie,method:'POST',body:{revision:1,reason:'Tentativa sintética externa',dueAt:null}});assert.ok([403,404].includes(foreignRenew.response.status));
  const companyPortal=(await ctx.request('/portal',{cookie:enterprise.cookie,expected:200})).json;
  assert.ok(companyPortal.documents.some(d=>d.id===renewed.json.id&&d.document_version===2));assert.ok(!companyPortal.documents.some(d=>d.id===foreignDoc));
  console.log('PASS_DOCUMENT_RENEWAL: approval, validity, linked successor, duplicate and enterprise denial');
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
  const expiredDocument=randomUUID(),supersededDocument=randomUUID(),replacementDocument=randomUUID(),futureDocument=randomUUID();
  await ctx.root.query("INSERT INTO workflow.document_request(id,startup_id,startup_reference,title,reason,state,requested_by,valid_until) SELECT x,$1,$1,'Validade sintética','Validade para teste isolado','APPROVED','lsnADMIN',(now() AT TIME ZONE 'America/Fortaleza')::date+delta FROM unnest($2::uuid[],$3::integer[]) AS v(x,delta)",[companyA,[expiredDocument,supersededDocument,futureDocument],[-1,-1,31]]);
  await ctx.root.query("INSERT INTO workflow.document_request(id,startup_id,startup_reference,title,reason,state,requested_by,previous_document_id,document_version,valid_until) VALUES($1,$2,$2,'Validade renovada','Renovação para teste isolado','APPROVED','lsnADMIN',$3,2,(now() AT TIME ZONE 'America/Fortaleza')::date+90)",[replacementDocument,companyA,supersededDocument]);
  await ctx.root.query("INSERT INTO workflow.task(id,plan_id,title,assigned_to,visibility,due_at) VALUES($1,$2,'Atividade vencida sintética','portal-browser-test','ENTERPRISE',now()-interval '1 day')",[deadlineId,planId]);
  const worker=await ctx.target.client('app_worker');
  try{
   const first=(await worker.query('SELECT workflow.process_deadlines() processed')).rows[0].processed;
   const second=(await worker.query('SELECT workflow.process_deadlines() processed')).rows[0].processed;
   assert.ok(Number(first)>=1);assert.equal(Number(second),0);
   const alertRow=(await ctx.root.query("SELECT id,priority,resolved_at FROM workflow.notification WHERE target=$1 AND user_id='lsnADMIN' AND strategic_event='OPPORTUNITY_OVERDUE'",[alertOpportunity.id])).rows[0];assert.ok(alertRow);assert.equal(alertRow.priority,'HIGH');assert.equal(alertRow.resolved_at,null);
   await ctx.root.query("UPDATE workflow.company_opportunity SET due_on=(now() AT TIME ZONE 'America/Fortaleza')::date+60 WHERE id=$1",[alertOpportunity.id]);
   await worker.query('SELECT workflow.process_deadlines() processed');
   assert.ok((await ctx.root.query('SELECT resolved_at FROM workflow.notification WHERE id=$1',[alertRow.id])).rows[0].resolved_at);
  }finally{await worker.end();}
  const notifications=await ctx.request('/notifications',{cookie:enterprise.cookie,expected:200});
  const overdue=notifications.json.items.find(n=>n.target===deadlineId&&n.priority==='HIGH');
  assert.ok(overdue,'worker generated a scoped deadline alert');
  assert.ok(!notifications.json.items.some(n=>n.kind==='intelligence'),'internal strategic alerts never leak to portal');
  assert.ok(notifications.json.items.some(n=>n.target===docId&&n.event_type==='DOCUMENT_EXPIRING'&&n.priority==='NORMAL'),'validity warning');
  assert.ok(!notifications.json.items.some(n=>n.target===foreignDoc),'no cross-company validity notification');
  assert.ok(notifications.json.items.some(n=>n.target===expiredDocument&&n.event_type==='DOCUMENT_EXPIRED'&&n.priority==='HIGH'),'expired document high priority');
  // 078 also emits document-created notices; only deadline events belong to
  // this expiry-window assertion. Creation notices must not be mistaken for alerts.
  assert.ok(!notifications.json.items.some(n=>
   (n.target===supersededDocument||n.target===futureDocument)&&
   ['DOCUMENT_EXPIRING','DOCUMENT_EXPIRED'].includes(n.event_type)),
   'no validity alert for superseded or outside window');
  assert.equal(Number((await ctx.root.query(
   "SELECT count(*) n FROM workflow.deadline_event WHERE kind='document_validity' AND target=ANY($1::uuid[])",
   [[supersededDocument,futureDocument]])).rows[0].n),0,
   'deadline worker must not materialize superseded or outside-window validity events');
  await ep.waitForFunction(()=>!document.querySelector('[data-tab=notifications]').disabled);
  await ep.getByRole('button',{name:'Notificações',exact:true}).click();
  await ep.getByText(/Prioridade alta/).first().waitFor();
  await ctx.request('/notifications/'+overdue.id+'/read',{cookie:enterprise.cookie,method:'POST',body:{},expected:200});
  const seen=await ctx.request('/notifications',{cookie:enterprise.cookie,expected:200});
  assert.ok(seen.json.items.find(n=>n.id===overdue.id).read_at);
  console.log('PASS_DEADLINE_WORKER: scoped high-priority alert, idempotency and read status');
  // More than one full page, identical timestamps, insertion between requests and foreign anchor.
  const noticeBatch='phase28-8-notice-'+randomUUID();
  const inserted=(await ctx.root.query("INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority,created_at) SELECT 'portal-browser-test',$1,'document',$2,$3||':'||i,'NORMAL',now()-interval '2 days' FROM generate_series(1,105) i RETURNING id",[companyA,docId,noticeBatch])).rows.map(x=>x.id);
  const foreignNotice=(await ctx.root.query("INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority) VALUES('portal-browser-test',$1,'document',$2,$3,'NORMAL') RETURNING id",[companyB,foreignDoc,noticeBatch+':foreign'])).rows[0].id;
  const firstNoticePage=(await ctx.request('/notifications',{cookie:enterprise.cookie,expected:200})).json;
  assert.equal(firstNoticePage.items.length,100);assert.ok(firstNoticePage.nextCursor);
  assert.ok(!firstNoticePage.items.some(n=>n.id===foreignNotice));
  await ctx.root.query("INSERT INTO workflow.notification(user_id,startup_reference,kind,target,dedupe,priority,created_at) VALUES('portal-browser-test',$1,'document',$2,$3,'NORMAL',now()+interval '1 day')",[companyA,docId,noticeBatch+':new']);
  const secondNoticePage=(await ctx.request('/notifications?cursor='+firstNoticePage.nextCursor,{cookie:enterprise.cookie,expected:200})).json;
  const firstIds=new Set(firstNoticePage.items.map(n=>n.id));
  assert.ok(secondNoticePage.items.every(n=>!firstIds.has(n.id)&&n.id!==foreignNotice));
  const bothIds=new Set([...firstIds,...secondNoticePage.items.map(n=>n.id)]);
  assert.ok(inserted.every(id=>bothIds.has(id)),'all 105 notices remain reachable');
  await ctx.request('/notifications?cursor=bad',{cookie:enterprise.cookie,expected:400});
  await ctx.request('/notifications?cursor='+foreignNotice,{cookie:enterprise.cookie,expected:400});
  await ep.getByRole('button',{name:'Notificações',exact:true}).click();
  await ep.getByRole('button',{name:'Próxima página de notificações',exact:true}).click();
  await ep.getByText('Página 2',{exact:true}).waitFor();
  await ep.getByRole('button',{name:'Página anterior de notificações',exact:true}).click();
  await ep.getByText('Página 1',{exact:true}).waitFor();
  await ctx.root.query('DELETE FROM workflow.notification WHERE dedupe LIKE $1',[noticeBatch+':%']);
  console.log('PASS_NOTIFICATION_PAGINATION: stable pages, new insert, foreign cursor denied and portal navigation');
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
  const internalSearch=(await ctx.request('/search?q=empresa+sintetica+perfil&kind=company',{cookie,expected:200})).json;
  assert.ok(internalSearch.items.some(x=>x.id===companyA&&x.kind==='company'));
  assert.ok(!internalSearch.items.some(x=>x.id===companyB));
  const recordSearch=(await ctx.request('/search?q=Atividade+sintetica+da+central&kind=task',{cookie,expected:200})).json;
  assert.ok(recordSearch.items.some(x=>x.startup_id===companyA&&x.kind==='task'));
  const scopedSearch=(await ctx.request('/search?q=empresa&kind=company',{cookie:profileAnalyst.cookie,expected:200})).json;
  assert.ok(scopedSearch.items.some(x=>x.id===companyA));
  assert.ok(!scopedSearch.items.some(x=>x.id===companyB));
  const scopedForeign=(await ctx.request('/search?q='+companyB+'&kind=company',{cookie:profileAnalyst.cookie,expected:200})).json;
  assert.equal(scopedForeign.items.length,0);
  const privateDescription = 'Descrição interna exclusiva do cenário';
  await ctx.root.query(
    "INSERT INTO workflow.company_opportunity(startup_id,title,description,created_by) VALUES ($1,'Parceria de busca escopada',$3,'lsnADMIN'),($2,'Parceria de busca escopada',$3,'lsnADMIN')",
    [companyA, companyB, privateDescription],
  );
  const searchAll = (await ctx.request('/search?kind=opportunity&q=parceria+de+busca+escopada',{cookie,expected:200})).json;
  assert.deepEqual(new Set(searchAll.items.map(item => item.startup_id)), new Set([companyA, companyB]));
  const searchScoped = (await ctx.request('/search?kind=opportunity&q=parceria+de+busca+escopada',{
    cookie:profileAnalyst.cookie,expected:200,
  })).json;
  assert.deepEqual(searchScoped.items.map(item => item.startup_id), [companyA]);
  assert.deepEqual(Object.keys(searchScoped.items[0]).sort(), ['company_name','id','kind','startup_id','title']);
  const searchPrivate = (await ctx.request('/search?kind=opportunity&q='+encodeURIComponent(privateDescription),{cookie,expected:200})).json;
  assert.equal(searchPrivate.items.length, 0);
  const directRead = await ctx.root.query("SELECT has_table_privilege('app_api','workflow.company_opportunity','SELECT') allowed");
  assert.equal(directRead.rows[0].allowed, false);
  console.log('PASS_SEARCH_OPPORTUNITY_SCOPE: authorized titles, no private descriptions or direct table access');
  await ctx.request('/search?q=empresa',{cookie:enterprise.cookie,expected:403});
  await ctx.request('/search?q=empresa&offset=1',{cookie,expected:400});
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
  // Independent browser scenario, same loopback IP. Advance only the injected test clock.
  ctx.tick();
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
  const complement=await selectOperation('documentRequest','Solicitar complemento à empresa');
  await complement.getByLabel('Título da solicitação').fill('Evidência sintética solicitada na Central');
  await complement.getByLabel('Informação ou documento necessário').fill('Anexe uma demonstração do produto descrito.');
  await complement.getByRole('button',{name:'Enviar solicitação',exact:true}).click();
  await complement.waitFor({state:'hidden'});
  const documents=(await ctx.request('/workflow/startups/'+created.id+'/documents',{cookie,expected:200})).json.items;
  assert.ok(documents.some(d=>d.title==='Evidência sintética solicitada na Central'&&d.analysis_id===created.analysisId));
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
  const disec='/disec'+analysisPath;
  const method=(await ctx.request(disec,{cookie,expected:200})).json.methods[0];
  const initial=(await ctx.request(disec,{cookie,method:'POST',expected:200,body:{action:'create',methodVersion:method.version}})).json.items[0];
  const completed=(await ctx.request(disec,{cookie,method:'POST',expected:200,body:{
    action:'complete',id:initial.id,revision:initial.revision,payload:{...initial.payload,
      scores:initial.payload.scores.map(criterion=>({...criterion,value:3,justification:'Critério sintético conferido',evidence:'Evidência de homologação isolada'})),
      primaryVertical:'V4',verticalReason:'Classificação da solução sintética na entrevista',interviewDate:'2026-11-21',participants:'Equipe de homologação e representante',
    },
  }})).json.items[0];
  const correction=await selectOperation('revision:new','Solicitar devolução para correção');
  await correction.locator('[name=reason]').fill('Atualizar evidências do critério tecnológico');
  central.once('dialog',dialog=>dialog.accept());
  await correction.getByRole('button',{name:'Confirmar no servidor'}).click();
  await correction.waitFor({state:'hidden'});
  const revisionPath='/workflow/startups/'+created.id+'/revisions';
  const activeRequest=(await ctx.request(revisionPath,{cookie,expected:200})).json.items.find(item=>item.original_id===completed.id);
  assert.equal(activeRequest?.state,'REQUESTED');
  const decision=await openOperationalAnalysis();
  await decision.locator('[name=operation]').selectOption('revision:'+activeRequest.id+':AUTHORIZED');
  await decision.getByRole('button',{name:'Continuar',exact:true}).click();
  const authorization=central.getByRole('dialog',{name:/Autorizar devolução para correção/});
  await authorization.locator('[name=reason]').fill('Devolução autorizada para complementar a evidência');
  await authorization.getByLabel('Confirme sua senha administrativa').fill('Synthetic-only-password-12345');
  central.once('dialog',dialog=>dialog.accept());
  await authorization.getByRole('button',{name:'Confirmar no servidor'}).click();
  await authorization.waitFor({state:'hidden'});
  const reread=(await ctx.request(disec,{cookie,expected:200})).json.items;
  assert.ok(reread.find(item=>item.id===completed.id)?.completed_at);
  assert.ok(reread.some(item=>item.supersedes===completed.id&&item.completed_at===null));
  console.log('PASS_BROWSER_ANALYSIS_OPERATIONS: onboarding, complement request, flags, audited correction and external denial');
  await internal.close();
  console.log('PASS_BROWSER_INDIVIDUAL_REPORT: exact company filter and authenticated CEP validation');
  console.log('PASS_BROWSER_REPORTS: authorized filters, CSV, external denial');
  console.log('PASS_BROWSER_SEARCH: authorized company search and portfolio link');
  ctx.tick();
  await ctx.root.query("INSERT INTO workflow.document_request(startup_id,startup_reference,title,reason,state,requested_by) SELECT $1,$1,'Histórico sintético '||g,'Registro sintético de paginação','APPROVED','lsnADMIN' FROM generate_series(1,101) g",[companyA]);
  const firstPage=(await ctx.request('/workflow/startups/'+companyA+'/documents',{cookie,expected:200})).json;
  const nextPage=(await ctx.request('/workflow/startups/'+companyA+'/documents?documentOffset=100',{cookie,expected:200})).json;
  assert.equal(firstPage.items.length,100);assert.equal(firstPage.nextOffset,100);assert.ok(nextPage.items.length>0);assert.ok(nextPage.items.every(d=>!firstPage.items.some(x=>x.id===d.id)));
  const portalFirst=(await ctx.request('/portal',{cookie:enterprise.cookie,expected:200})).json;
  const portalNext=(await ctx.request('/portal?documentOffset=100',{cookie:enterprise.cookie,expected:200})).json;
  assert.equal(portalFirst.documents.length,100);assert.equal(portalFirst.documentNextOffset,100);assert.ok(portalNext.documents.length>0&&portalNext.documents.every(d=>!portalFirst.documents.some(x=>x.id===d.id)));
  await ctx.request('/portal?documentOffset=-1',{cookie:enterprise.cookie,expected:400});
  assert.ok(firstPage.nextCursor&&portalFirst.documentNextCursor);
  await ctx.root.query("INSERT INTO workflow.document_request(startup_id,startup_reference,title,reason,state,requested_by,created_at) VALUES($1,$1,'Novo registro concorrente','Registro sintético de concorrência','APPROVED','lsnADMIN',now()+interval '1 second')",[companyA]);
  const stable=(await ctx.request('/workflow/startups/'+companyA+'/documents?documentCursor='+firstPage.nextCursor,{cookie,expected:200})).json;
  assert.deepEqual(stable.items.map(d=>d.id),nextPage.items.map(d=>d.id));
  const portalStable=(await ctx.request('/portal?documentCursor='+portalFirst.documentNextCursor,{cookie:enterprise.cookie,expected:200})).json;
  assert.deepEqual(portalStable.documents.map(d=>d.id),portalNext.documents.map(d=>d.id));
  const global=(await ctx.request('/workflow/startups/'+companyA+'/documents?documentQuery='+encodeURIComponent('Documento sintético')+'&documentState=APPROVED',{cookie,expected:200})).json;
  assert.ok(global.items.some(d=>d.id===docId));assert.ok(global.items.every(d=>d.state==='APPROVED'));
  const portalGlobal=(await ctx.request('/portal?documentQuery='+encodeURIComponent('comprovante.pdf')+'&documentState=APPROVED',{cookie:enterprise.cookie,expected:200})).json;
  assert.ok(portalGlobal.documents.some(d=>d.id===docId));
  await ctx.request('/portal?documentCursor=invalid',{cookie:enterprise.cookie,expected:400});
  for(const invalidCursor of [foreignDoc,randomUUID()]){
    const suffix='?documentCursor='+invalidCursor;
    const internalCursor=await ctx.request('/workflow/startups/'+companyA+'/documents'+suffix,{cookie,expected:400});
    const externalCursor=await ctx.request('/portal'+suffix,{cookie:enterprise.cookie,expected:400});
    assert.equal(internalCursor.json.code,'INVALID_DOCUMENT_CURSOR');
    assert.equal(externalCursor.json.code,'INVALID_DOCUMENT_CURSOR');
  }
  const literal=(await ctx.request('/workflow/startups/'+companyA+'/documents?documentQuery='+encodeURIComponent("%_' OR 1=1 --"),{cookie,expected:200})).json;
  assert.equal(literal.items.length,0);
  await ctx.request('/portal?documentState=INVALID',{cookie:enterprise.cookie,expected:400});
  await ep.reload();await ep.waitForFunction(()=>document.body.dataset.portalState==='ready');
  await ep.getByRole('button',{name:'Documentos',exact:true}).click();
  await ep.getByRole('button',{name:'Próxima página',exact:true}).click();
  await ep.getByText('Página 2',{exact:true}).waitFor();assert.equal(await ep.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await ep.getByRole('button',{name:'Página anterior',exact:true}).click();await ep.getByText('Página 1',{exact:true}).waitFor();
  await ep.getByLabel('Pesquisar documentos',{exact:true}).fill('comprovante.pdf');await ep.getByLabel('Situação documental',{exact:true}).selectOption('APPROVED');await ep.getByRole('button',{name:'Pesquisar',exact:true}).click();await ep.getByRole('link',{name:'comprovante.pdf'}).waitFor();
  for(const [width,height] of [[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080],[2560,1440]]){
    await ep.setViewportSize({width,height});
    assert.ok(await ep.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'document portal fits '+width);
    assert.ok(await ep.getByRole('button',{name:'Pesquisar',exact:true}).isVisible());
    assert.ok(await ep.evaluate(()=>{const main=document.querySelector('main'),nav=document.querySelector('nav');return main.getBoundingClientRect().top<=document.querySelector('aside').getBoundingClientRect().bottom+2&&(innerWidth>820||nav.scrollWidth<=nav.clientWidth);}), 'top alignment and fully readable mobile navigation '+width);
    await ep.getByLabel('Pesquisar documentos',{exact:true}).focus();
    assert.equal(await ep.getByLabel('Pesquisar documentos',{exact:true}).evaluate(el=>el===document.activeElement),true);
    await ep.getByLabel('Pesquisar documentos',{exact:true}).blur();
    await ep.screenshot({path:artifactPath('portal-documentos-'+width+'x'+height+'.png'),animations:'disabled',fullPage:true});
  }
  console.log('PASS_DOCUMENT_VIEWPORTS: eight synthetic portal captures and keyboard focus');
  console.log('PASS_DOCUMENT_PAGINATION: global filters, concurrent insert, internal and enterprise pages, no overlap, invalid inputs and responsive navigation');
  const deniedAdmin=await external.newPage();
  await deniedAdmin.goto(ctx.origin+'/pages/administracao-avancada.html');
  await deniedAdmin.waitForURL('**/pages/portal-empresa.html');
  await deniedAdmin.waitForFunction(()=>document.body.dataset.portalState==='ready');
  await captureBrowser();
  await external.close();
  console.log('PASS_BROWSER_ENTERPRISE: context routing, company-scoped message, isolation, mobile');
  console.log('PASS_BROWSER_ACCESS: registration, encrypted queue, fragment, verification, pending approval, mobile');
}finally{
  await captureBrowser?.();
  if(browser)await browser.close();
  await ctx.close();
  await rm(directory,{recursive:true,force:true});
}
