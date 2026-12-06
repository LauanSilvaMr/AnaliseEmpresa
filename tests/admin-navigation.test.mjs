import test from 'node:test';
import assert from 'node:assert/strict';
import { adminDestination } from '../frontend/src/admin/navigation.js';
const id='00000000-0000-4000-8000-000000000001';
test('old administrative destinations resolve to their independent canonical module',()=>{
 assert.equal(adminDestination('?area=filho'),'/#diagnostico-empresarial');
 assert.equal(adminDestination('?area=methods'),'/#metodologia-disec');
 assert.equal(adminDestination('?area=caixas&mailboxRequest='+id+'&redirect=https://other.invalid'),'/#caixas-institucionais?mailboxRequest='+id);
 assert.equal(adminDestination('?empresa='+id),'/#relatorios-oficiais?empresa='+id);
});
test('unknown, duplicate and invalid deep-link selectors are discarded',()=>{
 assert.equal(adminDestination('?area=caixas&mailboxRequest=abc'),'/#caixas-institucionais');
 assert.equal(adminDestination('?empresa=demo'),'/#auditoria-seguranca');
 assert.equal(adminDestination('?empresa='+id+'&empresa='+id),'/#auditoria-seguranca');
});
