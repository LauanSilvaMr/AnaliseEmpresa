import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {testRuntime} from './v2-test-runtime.mjs';
import {artifactPath} from './artifacts.mjs';

const ctx=await testRuntime(process.argv[2],{}, {realtime:true});
let browser;
try {
  const {cookie}=await ctx.session('lsnADMIN');
  const token=cookie.split('=')[1];
  browser=await chromium.launch({headless:true});
  const registrationContext=await browser.newContext({viewport:{width:1440,height:900}});
  await registrationContext.addCookies([{name:'adtis_session',value:token,url:ctx.origin,httpOnly:true,sameSite:'Strict'}]);
  const registration=await registrationContext.newPage();
  try {
    await registration.goto(ctx.origin);
    await registration.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
    await registration.locator('#adtis-home-add-btn').click();
    // Modal React "Adicionar startup": empresa sem CNPJ exige o CPF do responsável na etapa 2.
    const modal=registration.locator('#adtis-add-dialog');
    await modal.locator('#adtis-new-nome').fill('Empresa sintética sem CNPJ');
    await modal.locator('#adtis-new-setor').selectOption({label:'Saúde'});
    await modal.locator('#adtis-new-cidade').fill('Fortaleza');
    await modal.locator('#adtis-new-uf').fill('CE');
    await modal.locator('[data-chip="estagio"] [data-v="MVP / protótipo"]').click();
    await modal.locator('[data-chip="vende"] [data-v="Empresas"]').click();
    await modal.locator('#adtis-new-grupo').selectOption('Plataformas e aplicativos de saúde');
    await modal.locator('#adtis-new-faz').fill('Plataforma sintética de triagem.');
    await modal.locator('#adtis-new-ajuda').fill('Reduz a espera do paciente.');
    await modal.locator('#adtis-wizard-next').click();
    await modal.locator('#adtis-new-rnome').fill('Responsável sintético');
    await modal.locator('#adtis-new-email').fill('manual@example.invalid');
    await modal.locator('#adtis-new-tel').fill('85999999999');
    await modal.locator('#adtis-wizard-next').click();
    await modal.getByText('CPF inválido.').waitFor();
    await modal.getByLabel('CPF do responsável').fill('529.982.247-25');
    await modal.locator('#adtis-wizard-next').click();
    await modal.locator('#asm-st2').waitFor();
    await modal.locator('#adtis-wizard-next').click();
    await modal.locator('#conf').check();
    const saved=registration.waitForResponse(response=>new URL(response.url()).pathname==='/api/startups'&&response.request().method()==='POST');
    await modal.locator('#adtis-wizard-next').click();
    const response=await saved;
    assert.equal(response.status(),201,await response.text());
    const created=await response.json();
    const initialAnalysis=(await ctx.request('/analyses/'+created.analysisId,{cookie,expected:200})).json;
    assert.equal(initialAnalysis.onboarding.contactName,'Responsável sintético');
    await modal.getByText('Empresa sintética sem CNPJ foi criada').waitFor();
    await modal.locator('#adtis-add-close').click();
    const nextSteps=registration.getByRole('region',{name:'Próximas etapas do cadastro'});
    await nextSteps.getByRole('link',{name:'Abrir cadastro no Acompanhamento'}).waitFor();
    for(const email of ['manual.representante@adtis.org.br','outro.representante@adtis.org.br']){
      await nextSteps.getByRole('button',{name:'Convidar representante'}).click();
      const invite=registration.getByRole('dialog',{name:'Convidar representante da empresa'});
      await invite.getByLabel('E-mail',{exact:true}).waitFor();
      assert.equal(await invite.getByLabel('E-mail',{exact:true}).inputValue(),'manual@example.invalid');
      await invite.getByLabel('E-mail',{exact:true}).fill(email);
      await invite.getByLabel('Validade do acesso',{exact:true}).fill(new Date(Date.now()+14*86400000).toISOString().slice(0,10));
      await invite.locator('[name=actions][value="enterprise.profile.read"]').check();
      await invite.getByLabel('Justificativa administrativa',{exact:true}).fill('Convite sintético vinculado ao cadastro');
      await invite.getByLabel('Confirme sua senha administrativa',{exact:true}).fill('Synthetic-only-password-12345');
      const sent=registration.waitForResponse(r=>new URL(r.url()).pathname==='/api/identity/invitations'&&r.request().method()==='POST');
      await invite.getByRole('button',{name:'Enviar convite',exact:true}).click();
      const invitation=await sent;
      assert.equal(invitation.status(),202,await invitation.text());
      assert.equal((await invitation.json()).queued,true);
      await invite.waitFor({state:'hidden'});
    }
    const recipients=(await ctx.root.query("SELECT login FROM identity.access_token WHERE template->>'startupId'=$1 ORDER BY login",[created.id])).rows;
    assert.deepEqual(recipients.map(row=>row.login),['manual.representante@adtis.org.br','outro.representante@adtis.org.br']);
    await nextSteps.getByRole('button',{name:'Solicitar documento'}).click();
    const documentDialog=registration.getByRole('dialog',{name:'Solicitar complemento à empresa'});
    await documentDialog.getByLabel('Título da solicitação').fill('Documento de cadastro sintético');
    await documentDialog.getByLabel('Informação ou documento necessário').fill('Envie a identificação legal registrada no cadastro.');
    const documentSaved=registration.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/'+created.id+'/documents')&&r.request().method()==='POST');
    await documentDialog.getByRole('button',{name:'Enviar solicitação'}).click();
    assert.equal((await documentSaved).status(),201);
    await registration.waitForFunction(()=>window.DISEC_DADOS?.atividades?.some(row=>row.titulo==='Empresa sintética sem CNPJ'));
    const ranking=(await ctx.request('/v2/ranking',{cookie,expected:200})).json.items.find(row=>row.startupId===created.id);
    assert.equal(ranking?.score,null);
    assert.equal(ranking.position,null);
    const company=(await ctx.request('/startups',{cookie,expected:200})).json.items.find(row=>row.id===created.id);
    assert.equal(company?.vertical,'V4');
    const portfolio=await registrationContext.newPage();
    try {
      await portfolio.goto(ctx.origin+'/pages/acompanhamento-360.html#empresa/'+created.id);
      await portfolio.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
      await portfolio.getByRole('heading',{name:'Empresa sintética sem CNPJ',exact:true}).waitFor();
      await portfolio.getByRole('button',{name:'Editar cadastro',exact:true}).click();
      const profileEditor=portfolio.getByRole('dialog',{name:'Editar cadastro empresarial'});
      await profileEditor.getByLabel('Cidade',{exact:true}).fill('Sobral');
      await profileEditor.getByRole('button',{name:'Salvar alterações',exact:true}).click();
      await profileEditor.waitFor({state:'hidden'});
      const profile=(await ctx.request('/enterprise/startups/'+created.id+'/profile',{cookie,expected:200})).json;
      assert.equal(profile.data.city,'Sobral');
      assert.ok(profile.history.some(item=>item.fields.includes('city')));
      await portfolio.getByText('Sobral',{exact:false}).first().waitFor();
      await portfolio.screenshot({path:artifactPath('acompanhamento-360-apos-edicao.png'),animations:'disabled',fullPage:true});
    } finally {await portfolio.close();}
    await ctx.request('/startups',{cookie,method:'POST',body:{name:'Referência inválida',sector:'Saúde',city:'Fortaleza',documentType:'CPF',document:'52998224725',evidence:[{type:'OUTRO',title:'Referência inválida',reference:'javascript:invalid'}]},expected:422});
    await ctx.request('/startups',{cookie,method:'POST',body:{name:'Duplicata sintética',sector:'Saúde',city:'Fortaleza',documentType:'CPF',document:'52998224725'},expected:409});
    await registration.screenshot({path:artifactPath('visao-geral-apos-cadastro.png'),animations:'disabled',fullPage:true});
    await registration.setViewportSize({width:390,height:844});
    await registration.waitForFunction(()=>innerWidth===390&&document.documentElement.scrollWidth<=innerWidth,null,{timeout:5000});
    await registration.screenshot({path:artifactPath('visao-geral-mobile.png'),animations:'disabled',fullPage:true});
    await registration.setViewportSize({width:320,height:844});
    await registration.waitForFunction(()=>innerWidth===320&&document.documentElement.scrollWidth<=innerWidth,null,{timeout:5000});
    await ctx.root.query("INSERT INTO adtis.startup(id,name,sector,city) SELECT gen_random_uuid(),'Empresa sintética da carteira '||g,'Saúde','Fortaleza' FROM generate_series(1,30) g");
    const portfolioList=await registrationContext.newPage();
    try {
      await portfolioList.goto(ctx.origin+'/pages/acompanhamento-360.html');
      await portfolioList.waitForFunction(()=>window.ADTIS_BRIDGE_STATUS==='ready');
      await portfolioList.locator('[data-action=page-next]').click();
      assert.ok(await portfolioList.locator('[data-action=page-prev]').isEnabled());
      await portfolioList.getByLabel('Vertical',{exact:true}).selectOption('V4');
      await portfolioList.getByRole('table').getByText('Empresa sintética sem CNPJ',{exact:true}).waitFor();
      assert.equal(await portfolioList.getByRole('table').getByText('Empresa sintética da carteira',{exact:false}).count(),0);
      await portfolioList.getByLabel('Buscar empresa, atividade ou documento',{exact:true}).fill('sem correspondência');
      await portfolioList.getByText('Nenhuma empresa encontrada',{exact:true}).waitFor();
    } finally {await portfolioList.close();}
    console.log('PASS_MANUAL_COMPANY_WITHOUT_CNPJ: references, two scoped invitations, document request, authorized edit, pagination, filtering and mobile reflow');
  } finally {await registrationContext.close();}

} finally {
  if(browser)await browser.close();
  await ctx.close();
}
