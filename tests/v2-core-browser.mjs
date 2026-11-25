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
    await registration.locator('#adtis-new-name').fill('Empresa sintética sem CNPJ');
    await registration.locator('#adtis-new-sector').selectOption({label:'Saúde'});
    await registration.locator('#adtis-new-stage').selectOption({label:'MVP'});
    await registration.locator('#adtis-new-city').fill('Fortaleza');
    await registration.locator('#adtis-new-vertical').selectOption('V4');
    await registration.locator('#adtis-wizard-next').click();
    await registration.getByRole('alert').filter({hasText:'Informe o CPF do responsável'}).waitFor();
    await registration.getByLabel('CPF do responsável legal',{exact:true}).fill('529.982.247-25');
    await registration.locator('#adtis-wizard-next').click();
    await registration.locator('#adtis-new-contact').fill('Responsável sintético');
    await registration.locator('#adtis-new-email').fill('manual@example.invalid');
    await registration.locator('#adtis-new-phone').fill('85999999999');
    await registration.locator('#adtis-wizard-next').click();
    await registration.locator('#adtis-wizard-next').click();
    const saved=registration.waitForResponse(response=>new URL(response.url()).pathname==='/api/startups'&&response.request().method()==='POST');
    await registration.locator('#adtis-wizard-submit').click();
    const response=await saved;
    assert.equal(response.status(),201,await response.text());
    const created=await response.json();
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
    await ctx.request('/startups',{cookie,method:'POST',body:{name:'Duplicata sintética',sector:'Saúde',city:'Fortaleza',documentType:'CPF',document:'52998224725'},expected:409});
    await registration.screenshot({path:artifactPath('visao-geral-apos-cadastro.png'),animations:'disabled',fullPage:true});
    await registration.setViewportSize({width:390,height:844});
    await registration.waitForFunction(()=>innerWidth===390&&document.documentElement.scrollWidth<=innerWidth,null,{timeout:5000});
    await registration.screenshot({path:artifactPath('visao-geral-mobile.png'),animations:'disabled',fullPage:true});
    await registration.setViewportSize({width:320,height:844});
    await registration.waitForFunction(()=>innerWidth===320&&document.documentElement.scrollWidth<=innerWidth,null,{timeout:5000});
    console.log('PASS_MANUAL_COMPANY_WITHOUT_CNPJ: official registration, dashboard refresh, portfolio visibility, unranked result and duplicate rejection');
  } finally {await registrationContext.close();}

} finally {
  if(browser)await browser.close();
  await ctx.close();
}
