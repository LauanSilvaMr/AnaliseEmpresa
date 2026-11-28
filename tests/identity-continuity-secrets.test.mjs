import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';

const key='11'.repeat(32),digest='22'.repeat(32);
const base={kind:'TRACKING_RENEWAL',digest,recipient:'pessoa@adtis.org.br',protocol:'ADTIS-'+'33'.repeat(16),code:'00000007'};
const load=()=>import('../server/identity-continuity-secrets.mjs');

test('continuity OTP cannot be reused for another purpose, challenge, recipient or protocol',async()=>{
 const {continuityCodeVerifier}=await load();
 // Reference independently describes the interoperable, NUL-separated wire contract.
 const expected=createHmac('sha256',Buffer.from(key,'hex')).update([
  'adtis-continuity-code-v1','TRACKING_RENEWAL',digest,'pessoa@adtis.org.br','ADTIS-'+'33'.repeat(16),'00000007',
 ].join('\0')).digest('hex');
 assert.equal(continuityCodeVerifier(base,key),expected);
 for(const change of [{kind:'IDENTITY_CHANGE'},{digest:'44'.repeat(32)},{recipient:'outra@adtis.org.br'},{protocol:'ADTIS-'+'55'.repeat(16)},{code:'00000008'}])
  assert.notEqual(continuityCodeVerifier({...base,...change},key),expected);
 for(const code of ['7','0000000x',7,null,'000000007'])assert.throws(()=>continuityCodeVerifier({...base,code},key));
});

test('continuity domain validation rejects local-only addresses and suffix or Unicode aliases',async()=>{
 const {strictInstitutionalLogin}=await load();
 assert.equal(strictInstitutionalLogin(' Pessoa.Silva@ADTIS.ORG.BR '),'pessoa.silva@adtis.org.br');
 for(const value of ['pessoa','pessoa@gmail.com','pessoa@sub.adtis.org.br','pessoa@adtis.org.br.evil','pessоa@adtis.org.br','pessoa+tag@adtis.org.br','admin.pessoa@adtis.org.br','lsnADMIN',null,{}])
  assert.equal(strictInstitutionalLogin(value),null,String(value));
});

test('subject throttle keys preserve purpose and protocol separation without storing raw identity',async()=>{
 const {continuitySubjectKey}=await load();
 const input={kind:'TRACKING_RENEWAL',recipient:base.recipient,protocol:base.protocol};
 const subject=continuitySubjectKey(input,key);
 assert.match(subject,/^[a-f0-9]{64}$/);
 assert.equal(subject,continuitySubjectKey(input,key));
 assert.notEqual(subject,continuitySubjectKey({...input,kind:'IDENTITY_CHANGE'},key));
 assert.notEqual(subject,continuitySubjectKey({...input,protocol:'ADTIS-'+'44'.repeat(16)},key));
 assert.notEqual(subject,continuitySubjectKey(input,'66'.repeat(32)));
 assert.doesNotMatch(subject,/pessoa|adtis/i);
});

test('tokens use SHA256 and invalid tokens never become database authority',async()=>{
 const {continuityTokenDigest}=await load();
 const token='ab'.repeat(32);
 assert.equal(continuityTokenDigest(token),createHash('sha256').update(token).digest('hex'));
 for(const value of ['',null,{},'ab'.repeat(31),'ab'.repeat(33),'z'.repeat(64)])assert.throws(()=>continuityTokenDigest(value));
});
