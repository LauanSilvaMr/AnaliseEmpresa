import test from 'node:test';import assert from 'node:assert/strict';
import {sealCommunicationSecret,openCommunicationSecret} from '../server/communication-secrets.mjs';
import {communicationMessage,communicationCatalog} from '../server/communication-message.mjs';
import {persistentCommunicationWorker} from '../server/communication-worker.mjs';
import {providerHttpError} from '../server/delivery-diagnostics.mjs';
import {createResendTransport} from '../server/integrations/resend.mjs';
import {createBrevoTransport} from '../server/integrations/brevo.mjs';
const key='a'.repeat(64),dedupe='b'.repeat(64),kind='TRACKING_RENEWAL_CODE';
test('communication envelope binds purpose, dedupe and key and accepts only closed secrets',()=>{
 const secret={code:'12345678',urlPath:'/pages/acesso.html?mode=renew#renovacao/'+'c'.repeat(64)};
 const ciphertext=sealCommunicationSecret(kind,dedupe,secret,key);assert.deepEqual(openCommunicationSecret(kind,dedupe,ciphertext,key),secret);assert.ok(!ciphertext.includes(secret.code));
 for(const [k,d,k2] of [['IDENTITY_CHANGE_CODE',dedupe,key],[kind,'d'.repeat(64),key],[kind,dedupe,'e'.repeat(64)]])assert.throws(()=>openCommunicationSecret(k,d,ciphertext,k2));
 assert.throws(()=>sealCommunicationSecret(kind,dedupe,{...secret,password:'forbidden'},key));assert.throws(()=>sealCommunicationSecret(kind,dedupe,{...secret,urlPath:'//outside.invalid'},key));
});
test('central worker renders and settles one claimed event with its exact lease',async()=>{
 const item={id:'00000000-0000-4000-8000-000000000001',kind:'PASSWORD_CHANGED',to:'person@adtis.org.br',metadata:{},dedupe,leaseId:'00000000-0000-4000-8000-000000000002'},calls=[];
 const worker=persistentCommunicationWorker({key,origin:'https://institution.example',provider:'resend',query:async(sql,args)=>{calls.push({sql,args});return {rows:[sql.includes('claim_')?{item}:{settled:true}]};},transport:async mail=>{assert.equal(mail.to,item.to);assert.equal(mail.communication.kind,item.kind);assert.match(mail.subject,/senha/i);return {providerMessageId:'00000000-0000-4000-8000-000000000003'};}});
 assert.equal(await worker(),true);assert.equal(calls.length,2);assert.deepEqual(calls[1].args,[item.id,item.leaseId,'00000000-0000-4000-8000-000000000003']);
});
test('worker releases the same lease with safe retry diagnostics and never raw provider text',async()=>{
 const calls=[],item={id:'00000000-0000-4000-8000-000000000001',kind:'PASSWORD_CHANGED',to:'person@adtis.org.br',metadata:{},dedupe,leaseId:'00000000-0000-4000-8000-000000000002'};
 const worker=persistentCommunicationWorker({key,origin:'https://institution.example',provider:'resend',query:async(sql,args)=>{calls.push({sql,args});return {rows:[sql.includes('claim_')?{item}:{}]};},transport:async()=>{throw providerHttpError('body containing secret',429,'120');}});
 await assert.rejects(worker(),/^Error: DELIVERY_FAILED$/);assert.deepEqual(calls[1].args,[item.id,item.leaseId,'HTTP_429',true,false,120]);assert.doesNotMatch(JSON.stringify(calls),/containing secret/);
});
test('Resend and Brevo transmit the catalog template and its encrypted challenge code',async()=>{
 const communication={kind,metadata:{expiresAt:'2026-11-28T00:00:00Z'},secret:{code:'12345678',urlPath:'/pages/identity-continuity.html#renew/'+'c'.repeat(64)},origin:'https://institution.example'};
 const message=communicationMessage(communication),payloads=[];
 const fetchImpl=async(url,options)=>{payloads.push(JSON.parse(options.body));return {ok:true,json:async()=>url.includes('resend')?{id:'00000000-0000-4000-8000-000000000003'}:{messageId:'synthetic-only'}};};
 for(const transport of [createResendTransport({apiKey:'re_synthetic_only',from:'sender@adtis.com.br',fetchImpl}),createBrevoTransport({apiKey:'synthetic-only-key',fromEmail:'sender@adtis.com.br',fetchImpl})])await transport({to:'person@adtis.org.br',dedupe,subject:message.subject,url:message.url,communication});
 for(const payload of payloads){assert.match(payload.html??payload.htmlContent,/12345678/);assert.match(payload.text??payload.textContent,/Validade:/);assert.match(payload.html??payload.htmlContent,/Confirme a renovação/);}
});
test('versioned transactional catalog produces accessible HTML and text without arbitrary HTML or URLs',()=>{
 assert.ok(communicationCatalog.length>=25);assert.equal(communicationCatalog.find(row=>row.kind==='ACCESS_ACTIVATED').critical,true,'activation is a security notice for invited and self-registered accounts');for(const row of communicationCatalog){assert.equal(row.version,1);assert.ok(row.title);}
 const result=communicationMessage({kind:'PASSWORD_CHANGED',metadata:{},secret:null,origin:'https://institution.example'});assert.match(result.html,/lang="pt-BR"/);assert.match(result.text,/ADTIS/);assert.match(result.subject,/senha/i);assert.doesNotMatch(result.html,/<script|<form|https?:\/\/[^" ]+\.(?:woff|ttf)/);
 assert.throws(()=>communicationMessage({kind:'UNKNOWN',metadata:{},origin:'https://institution.example'}));assert.throws(()=>communicationMessage({kind:'PASSWORD_CHANGED',metadata:{html:'<script>'},origin:'https://institution.example'}));
 const otp=communicationMessage({kind,metadata:{expiresAt:'2026-11-28T00:00:00Z'},secret:{code:'12345678',urlPath:'/pages/acesso.html?mode=renew#renovacao/'+'c'.repeat(64)},origin:'https://institution.example'});assert.match(otp.text,/12345678/);assert.match(otp.html,/Validade/);
});
test('comunicado institucional (ADMIN_BROADCAST) escapa o texto do Superadmin e o worker lê o conteúdo pelo próprio lease',async()=>{
 const origin='https://institution.example',broadcast={subject:'Aviso <b>geral</b>',body:'Olá equipe,\nlinha dois\n\n<script>alert(1)</script> https://phishing.invalid'};
 const m=communicationMessage({kind:'ADMIN_BROADCAST',metadata:{},origin,broadcast});
 assert.equal(m.subject,'Aviso <b>geral</b> · ADTIS');assert.doesNotMatch(m.html,/<script|<b>geral/);assert.match(m.html,/&lt;script&gt;/);assert.match(m.html,/Olá equipe,<br>linha dois/);
 assert.doesNotMatch(m.html,/href="https:\/\/phishing/,'links do texto nunca viram âncoras');assert.equal(m.url,origin+'/');assert.match(m.text,/Olá equipe,\nlinha dois\n\n/);
 for(const bad of [{kind:'ADMIN_BROADCAST'},{kind:'PASSWORD_CHANGED',broadcast},{kind:'ADMIN_BROADCAST',broadcast:{subject:'a\nbcd',body:'0123456789'}},{kind:'ADMIN_BROADCAST',broadcast:{subject:'abcd',body:'curto'}},{kind:'ADMIN_BROADCAST',broadcast:{subject:'abcd',body:'x'.repeat(5001)}}])
  assert.throws(()=>communicationMessage({metadata:{},origin,...bad}),/INVALID_COMMUNICATION_MESSAGE/);
 const item={id:'00000000-0000-4000-8000-000000000001',kind:'ADMIN_BROADCAST',to:'person@adtis.org.br',metadata:{},dedupe,leaseId:'00000000-0000-4000-8000-000000000002',reference:'00000000-0000-4000-8000-000000000009'},calls=[];
 const worker=persistentCommunicationWorker({key,origin,provider:'resend',query:async(sql,args)=>{calls.push({sql,args});return {rows:[sql.includes('claim_')?{item}:sql.includes('broadcast_content')?{content:{subject:'Aviso geral',body:'Texto do comunicado.'}}:{settled:true}]};},transport:async mail=>{assert.equal(mail.subject,'Aviso geral · ADTIS');assert.equal(mail.communication.broadcast.body,'Texto do comunicado.');return {providerMessageId:'00000000-0000-4000-8000-000000000003'};}});
 assert.equal(await worker(),true);assert.deepEqual(calls[1].args,[item.id,item.leaseId],'conteúdo lido com o id e o lease reservados');
 const semConteudo=persistentCommunicationWorker({key,origin,provider:'resend',query:async(sql)=>({rows:[sql.includes('claim_')?{item}:sql.includes('broadcast_content')?{content:null}:{}]}),transport:async()=>{throw Error('não deveria transmitir');}});
 await assert.rejects(semConteudo());
});
