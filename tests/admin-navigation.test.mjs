import test from 'node:test';
import assert from 'node:assert/strict';
import { adminDestination, adminTabs } from '../frontend/src/admin/navigation.js';

test('destinos administrativos mantêm o shell e somente parâmetros conhecidos',()=>{
  assert.equal(adminDestination('?area=filho'), '/#administracao?area=filho');
  assert.equal(adminDestination('?area=caixas&mailboxRequest=abc&redirect=https://other.invalid&embedded=1'), '/#administracao?area=caixas&mailboxRequest=abc');
  assert.equal(adminDestination('?empresa=demo'), '/#administracao?empresa=demo');
});

test('o submenu respeita contexto e capacidades do backend',()=>{
  const session={activeContext:{type:'INTERNAL'},capabilities:[{action:'captacao.read',context:'INTERNAL',scope:{type:'GLOBAL'}}]};
  assert.deepEqual(adminTabs(session).map(t=>t.id),['child']);
  assert.deepEqual(adminTabs({...session,activeContext:{type:'ENTERPRISE'}}),[]);
  assert.deepEqual(adminTabs({...session,capabilities:[{action:'captacao.read',context:'INTERNAL',scope:{type:'STARTUP'}}]}),[]);
  assert.deepEqual(adminTabs({activeContext:{type:'INTERNAL'},capabilities:[{action:'reports.read',context:'INTERNAL',scope:{type:'STARTUP'}}]}).map(t=>t.id),['reports']);
});
