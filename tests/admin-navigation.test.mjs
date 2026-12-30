import test from 'node:test';
import assert from 'node:assert/strict';
import { adminDestination } from '../frontend/src/admin/navigation.js';
const id='00000000-0000-4000-8000-000000000001';
test('old administrative destinations resolve to their independent canonical module',()=>{
 assert.equal(adminDestination('?area=filho'),'/#diagnostico-empresarial');
 assert.equal(adminDestination('?area=methods'),'/#metodologia-disec');
 // SLA e Benchmarking, Caixas Institucionais e Relatórios Oficiais foram removidos: os links antigos voltam ao início.
 assert.equal(adminDestination('?area=sla_benchmark'),'/');
 assert.equal(adminDestination('?area=caixas&mailboxRequest='+id+'&redirect=https://other.invalid'),'/');
 assert.equal(adminDestination('?empresa='+id),'/');
});
test('unknown, duplicate and invalid deep-link selectors are discarded',()=>{
 assert.equal(adminDestination('?area=caixas&mailboxRequest=abc'),'/');
 assert.equal(adminDestination('?empresa=demo'),'/#metodologia-disec');
 assert.equal(adminDestination('?empresa='+id+'&empresa='+id),'/#metodologia-disec');
});
