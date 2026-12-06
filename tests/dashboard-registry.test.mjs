import test from 'node:test';
import assert from 'node:assert/strict';
import {DASHBOARDS,GROUPS,getDashboard,resolveDashboardRoute,canAccessDashboard,moduleFrameUrl,dashboardHash} from '../frontend/src/shell/dashboard-registry.js';
const session=actions=>({actor:{id:'operator'},activeContext:{type:'INTERNAL'},capabilities:actions.map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))});
test('o catálogo tem exatamente os 23 destinos e preserva seis hashes aprovados',()=>{
 assert.equal(DASHBOARDS.length,23);assert.equal(new Set(DASHBOARDS.map(d=>d.id)).size,23);assert.equal(GROUPS.length,5);
 assert.deepEqual(DASHBOARDS.filter(d=>d.protected).map(d=>d.hash),['#visao-geral','#central-analise','#gestao-de-pessoas','#ranking-geral','#acompanhamento-empresarial','#metodologia-disec']);
 assert.equal(DASHBOARDS.filter(d=>d.title==='Diagnóstico Empresarial').length,1);
 for(const d of DASHBOARDS){assert.equal(resolveDashboardRoute(d.hash).id,d.id);assert.equal(getDashboard(d.id),d);}
});
test('links legados preservam seleção de empresa e terminam em um único destino',()=>{
 const uuid='00000000-0000-4000-8000-000000000001';
 assert.deepEqual(resolveDashboardRoute('#administracao-disec?area=reports&empresa='+uuid),{id:'reports',companyId:uuid});
 assert.equal(resolveDashboardRoute('/auditoria-seguranca').id,'audit');
 assert.equal(resolveDashboardRoute('/web-analytics/index.html?tab=child_diagnostics').id,'diagnostico');
 assert.equal(resolveDashboardRoute('#administracao?area=filho').id,'diagnostico');
 assert.equal(resolveDashboardRoute('#inexistente'),null);
 assert.ok(!moduleFrameUrl('reports').includes('admin_disec'));
});
test('permissões independentes não ampliam privilégio ou contexto',()=>{
 assert.equal(canAccessDashboard(session(['captacao.read']),'diagnostico'),true);
 assert.equal(canAccessDashboard(session(['captacao.read']),'analytics'),false);
 assert.equal(canAccessDashboard(session(['audit.read']),'audit'),true);
 assert.equal(canAccessDashboard(session(['environment.read']),'health'),false);
 assert.equal(canAccessDashboard(session(['superadmin.manage']),'bulk_import'),false);
 assert.equal(canAccessDashboard(session(['superadmin.manage','startup.analysis.create']),'bulk_import'),true);
 assert.equal(canAccessDashboard({...session(['superadmin.manage']),activeContext:{type:'ENTERPRISE'}},'analytics'),false);
 assert.equal(canAccessDashboard(null,'audit'),false);
 assert.equal(canAccessDashboard(session(['superadmin.manage']),'unknown'),false);
});

 test('mailbox request deep links retain one strict UUID through canonical routing',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const route=resolveDashboardRoute('/pages/administracao-avancada.html?area=caixas&mailboxRequest='+id);
 assert.deepEqual(route,{id:'mailboxes',companyId:null,mailboxRequestId:id});
 assert.equal(moduleFrameUrl(route.id,route),'/web-analytics/index.html?module=mailboxes&mailboxRequest='+id);
 assert.equal(dashboardHash(route.id,route),'#caixas-institucionais?mailboxRequest='+id);
 for(const query of ['abc',id+'&mailboxRequest='+id]) assert.equal(resolveDashboardRoute('#caixas-institucionais?mailboxRequest='+query).mailboxRequestId,undefined);
 });
