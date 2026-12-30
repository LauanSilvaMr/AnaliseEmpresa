import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMailboxTrackingLink,mailboxStateCopy} from '../frontend/src/access/mailbox-copy.js';
import {mailboxTokenDigest,validateMailboxRequest} from '../server/mailbox-request-model.mjs';
const token='a'.repeat(64),origin='https://workspace.example.test';
test('mailbox links accept only the private capability and the exact local page',()=>{
 for(const input of [token,'#caixa/'+token,origin+'/pages/caixa-institucional.html?mode=status#caixa/'+token])assert.equal(parseMailboxTrackingLink(input,origin),token);
 for(const input of ['A'.repeat(64),'ADTIS-CAIXA-'+'a'.repeat(32),'https://evil.invalid/pages/caixa-institucional.html?mode=status#caixa/'+token,origin+'/pages/acesso.html?mode=status#caixa/'+token,origin+'/pages/caixa-institucional.html?token='+token,'#caixa/'+token+'/extra'])assert.equal(parseMailboxTrackingLink(input,origin),null);
 assert.match(mailboxTokenDigest(token),/^[a-f0-9]{64}$/);assert.notEqual(mailboxTokenDigest(token),token);
});
test('external contact requires separate consent and remains outside institutional identity',()=>{
 const fields={name:'Pessoa sintética',organization:'Organização sintética',purpose:'Solicitar atendimento de caixa institucional',requestedIdentity:'caixa.sintetica',externalContact:'pessoa@example.test',requestConsent:true,contactConsent:true,noticeVersion:'2026-11-27'};
 assert.equal(validateMailboxRequest(fields).requestedIdentity,'caixa.sintetica@adtis.org.br');
 for(const changes of [{contactConsent:false},{requestConsent:false},{externalContact:'x@adtis.org.br'},{externalContact:'x@example.test\r\nBcc:y@example.test'},{requestedIdentity:'admin@adtis.org.br'},{noticeVersion:'old'},{userId:'lsnADMIN'}])assert.throws(()=>validateMailboxRequest({...fields,...changes}));
 assert.equal(validateMailboxRequest({...fields,externalContact:null,contactConsent:false}).externalContact,null);
});
test('operational completion never represents verified mailbox provisioning',()=>{
 assert.match(mailboxStateCopy('CLOSED_WITH_EXTERNAL_RECORD').help,/não comprova que a caixa funciona/);
 assert.match(mailboxStateCopy('FORWARDED').help,/nenhuma comunicação externa foi enviada/);
 assert.equal(mailboxStateCopy('PROVISIONED').label,'Situação indisponível');
});
