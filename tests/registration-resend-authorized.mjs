// Manual only: explicit recipient, one POST guarded by an exclusive local lock.
import assert from 'node:assert/strict';
import {readFileSync, mkdirSync, openSync, closeSync, writeFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {testRuntime} from './v2-test-runtime.mjs';
import {persistentDeliveryWorker} from '../server/delivery-worker.mjs';
import {createResendTransport} from '../server/integrations/resend.mjs';
import {artifactPath} from './artifacts.mjs';
assert.equal(process.argv[3],'--authorized-registration-only');
const recipient=process.env.ADTIS_AUTHORIZED_TEST_RECIPIENT;
assert.match(recipient||'',/^[^\s@]+@[^\s@]+\.[^\s@]+$/,'explicitly authorized recipient required');
const credentials=parseEnv(readFileSync(new URL('../.env.local',import.meta.url),'utf8'));
assert.ok(credentials.RESEND_FROM,'authorized sender configuration required');
assert.match(credentials.RESEND_API_KEY||'',/^re_[A-Za-z0-9_-]{8,}$/,'Resend key configuration required');
const ctx=await testRuntime(process.argv[2]);
let browser,worker;
const evidence={outboundRequests:0,providerHttp:null,accepted:false,deliveryConfirmedByProvider:false,databaseState:null,webhook:'HTTPS_CALLBACK_NOT_CONFIGURED_FOR_DISPOSABLE_RUNTIME'};
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 await page.goto(ctx.origin+'/pages/acesso.html?mode=register');
 for(const [label,value] of [['Nome completo','Teste autorizado de cadastro'],['E-mail',recipient],['Telefone','85999990000'],['Instituição ou organização','Homologação descartável'],['Finalidade do cadastro','Teste autorizado do envio do código']])await page.getByLabel(label,{exact:true}).fill(value);
 await page.locator('#s-pass').fill('Synthetic-authorized-test-password-12345');
 await page.locator('#s-pass2').fill('Synthetic-authorized-test-password-12345');
 await page.locator('#s-terms').check();
 const started=page.waitForResponse(r=>r.url().endsWith('/api/identity/registration/start')&&r.status()===202);
 await page.locator('#signup').getByRole('button',{name:'Criar conta',exact:true}).click();
 const token=(await (await started).json()).continuationToken;
 await page.getByRole('heading',{name:'Digite o código enviado ao seu e-mail',exact:true}).waitFor();
 const digest=createHash('sha256').update(token).digest('hex');
 const queue=(await ctx.root.query('SELECT digest FROM identity.delivery_secret')).rows;
 assert.deepEqual(queue,[{digest}]);
 worker=await ctx.target.client('app_worker');
 const transport=createResendTransport({apiKey:credentials.RESEND_API_KEY,from:credentials.RESEND_FROM,fetchImpl:async(url,options)=>{
  const payload=JSON.parse(options.body);
  assert.deepEqual(payload.to,[recipient]);
  assert.equal(payload.template.id,'adtis-validacao-cadastro');
  assert.deepEqual(Object.keys(payload.template.variables).sort(),['CODE','LOGO_URL']);
  assert.equal(evidence.outboundRequests,0);
  mkdirSync('.local/authorized-registration',{recursive:true});
  const lock=createHash('sha256').update(new Date().toISOString().slice(0,10)+':'+recipient).digest('hex');
  closeSync(openSync('.local/authorized-registration/'+lock+'.lock','wx',0o600));
  evidence.outboundRequests++;
  const response=await fetch(url,options);
  evidence.providerHttp=response.status;
  return response;
 }});
 const deliver=persistentDeliveryWorker({query:(...args)=>worker.query(...args),key:process.env.ADTIS_DELIVERY_KEY,origin:ctx.origin,provider:'resend',transport});
 await worker.query("SELECT identity.record_delivery_worker('resend','idle')");
 assert.equal(await deliver(),true);
 evidence.accepted=true;
 const receipt=(await ctx.root.query('SELECT message_id,state FROM identity.resend_delivery_receipt WHERE access_digest=$1',[digest])).rows[0];
 evidence.databaseState=receipt.state;
 assert.equal(receipt.state,'ACCEPTED');
 for(let i=0;i<10;i++){
  const response=await fetch('https://api.resend.com/emails/'+receipt.message_id,{headers:{Authorization:'Bearer '+credentials.RESEND_API_KEY},signal:AbortSignal.timeout(10000)});
  evidence.providerReadHttp=response.status;
  if(!response.ok)break;
  const result=await response.json();
  evidence.providerLastEvent=result.last_event;
  if(result.last_event==='delivered'){evidence.deliveryConfirmedByProvider=true;break;}
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 const status=await ctx.request('/identity/registration/delivery',{method:'POST',body:{token},expected:200});
 assert.equal(status.json.delivered,false,'without signed callback database must remain ACCEPTED');
 console.log('AUTHORIZED_REGISTRATION_RESULT',JSON.stringify(evidence));
}finally{
 writeFileSync(artifactPath('authorized-registration-result.json'),JSON.stringify(evidence,null,2)+'\n',{mode:0o600});
 await browser?.close();await worker?.end();await ctx.close();
}
