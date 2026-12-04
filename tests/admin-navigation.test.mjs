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
  assert.deepEqual(
    adminTabs({
      activeContext:{type:'INTERNAL'},
      capabilities:[{action:'superadmin.manage',context:'INTERNAL',scope:{type:'GLOBAL'}}],
    }).map(t=>t.id),
    ['methods','audit','health','integrations','mailboxes','institution','reports','child'],
  );
});

test('auditoria, metodologia e ambiente não concedem módulos administrativos alheios',()=>{
  const scoped=actions=>({activeContext:{type:'INTERNAL'},capabilities:actions.map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))});
  assert.deepEqual(adminTabs(scoped(['audit.read'])).map(t=>t.id),['audit']);
  assert.deepEqual(adminTabs(scoped(['methodology.manage'])).map(t=>t.id),['methods']);
  assert.deepEqual(adminTabs(scoped(['environment.read'])).map(t=>t.id),['health','integrations','institution']);
  assert.deepEqual(adminTabs(scoped(['methodology.manage','audit.read'])).map(t=>t.id),['methods','audit']);
  assert.deepEqual(adminTabs(scoped(['methodology.read'])).map(t=>t.id),['methods']);
  assert.deepEqual(adminTabs(scoped(['audit.read'])).filter(t=>t.id==='health'||t.id==='methods'),[]);
});
