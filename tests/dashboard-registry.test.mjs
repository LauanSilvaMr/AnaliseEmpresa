import test from 'node:test';
import assert from 'node:assert/strict';
import {DASHBOARDS,GROUPS,getDashboard,resolveDashboardRoute,canAccessDashboard,moduleFrameUrl,dashboardHash} from '../frontend/src/shell/dashboard-registry.js';
const session=actions=>({actor:{id:'operator'},activeContext:{type:'INTERNAL'},capabilities:actions.map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))});
const REMOVED=['pessoas','sla_benchmark','people_governance','audit','health','institution','approvals','reports','mailboxes','client_portals','email_center','bulk_import','integrations','scheduler','webhooks','inspect'];
test('o catálogo tem exatamente os 10 destinos e preserva os hashes aprovados',()=>{
 assert.equal(DASHBOARDS.length,10);assert.equal(new Set(DASHBOARDS.map(d=>d.id)).size,10);assert.equal(GROUPS.length,2);
 for(const id of REMOVED)assert.equal(getDashboard(id),null,id);
 // Os painéis protegidos restantes mantêm os hashes aprovados.
 assert.deepEqual(DASHBOARDS.filter(d=>d.protected).map(d=>d.hash),['#visao-geral','#central-analise','#metodologia-disec']);
 // Ranking Geral virou módulo independente, mas mantém o hash aprovado (links antigos continuam abrindo o ranking).
 assert.equal(getDashboard('ranking').protected,false);assert.equal(getDashboard('ranking').hash,'#ranking-geral');
 assert.equal(moduleFrameUrl('ranking'),'/web-analytics/index.html?module=ranking');
 assert.deepEqual(DASHBOARDS.map(d=>d.id),['visao','analises','empresas','ranking','acompanhamento','metodologia','analytics','diagnostico','usuarios','comunicados']);
 assert.deepEqual(DASHBOARDS.filter(d=>d.global).map(d=>d.id),['empresas','analytics','usuarios','comunicados']);
 // Controle de Usuários e E-mail Global: módulos independentes, só com superadmin.manage global.
 for(const id of ['usuarios','comunicados']){assert.equal(getDashboard(id).protected,false);assert.deepEqual([...getDashboard(id).anyOf],['superadmin.manage']);assert.equal(moduleFrameUrl(id),'/web-analytics/index.html?module='+id);}
 assert.equal(getDashboard('usuarios').hash,'#controle-usuarios');assert.equal(getDashboard('comunicados').hash,'#email-global');
 assert.equal(getDashboard('empresas').group,'principal');
 assert.equal(DASHBOARDS.filter(d=>d.title==='Diagnóstico Empresarial').length,1);
 for(const d of DASHBOARDS){assert.equal(resolveDashboardRoute(d.hash).id,d.id);assert.equal(getDashboard(d.id),d);}
});
test('links legados de módulos removidos não resolvem e os demais terminam em um único destino',()=>{
 const uuid='00000000-0000-4000-8000-000000000001';
 assert.equal(resolveDashboardRoute('#administracao-disec?area=reports&empresa='+uuid),null);
 assert.equal(resolveDashboardRoute('/auditoria-seguranca'),null);
 assert.equal(resolveDashboardRoute('#administracao?area=caixas'),null);
 assert.equal(resolveDashboardRoute('/web-analytics/index.html?tab=people_governance').id,'analytics');
 assert.equal(resolveDashboardRoute('#administracao').id,'metodologia');
 assert.equal(resolveDashboardRoute('/web-analytics/index.html?tab=child_diagnostics').id,'diagnostico');
 assert.equal(resolveDashboardRoute('#administracao?area=filho').id,'diagnostico');
 assert.equal(resolveDashboardRoute('#inexistente'),null);
 assert.throws(()=>moduleFrameUrl('reports'));
 assert.equal(moduleFrameUrl('diagnostico'),'/web-analytics/index.html?module=diagnostico');
 assert.equal(resolveDashboardRoute('#administracao?area=sla_benchmark'),null);
});
test('permissões independentes não ampliam privilégio ou contexto',()=>{
 assert.equal(canAccessDashboard(session(['captacao.read']),'diagnostico'),true);
 assert.equal(canAccessDashboard(session(['captacao.read']),'analytics'),false);
 assert.equal(canAccessDashboard(session(['analytics.access']),'analytics'),true);
 // Dash Geral: qualquer uma das fontes (empresas, captação ou cadastros) abre o painel; cada seção confere a sua.
 for(const a of ['startup.read','captacao.read','account.read'])assert.equal(canAccessDashboard(session([a]),'empresas'),true,a);
 assert.equal(canAccessDashboard(session(['reports.read']),'empresas'),false);
 // Áreas do Superadmin: exigem superadmin.manage global; um Analista nunca as abre, mesmo com permissões a mais.
 for(const id of ['usuarios','comunicados']){
  assert.equal(canAccessDashboard(session(['superadmin.manage']),id),true,id);
  assert.equal(canAccessDashboard(session(['account.read','role.grant','account.status']),id),false,id);
  assert.equal(canAccessDashboard({...session(['superadmin.manage']),assignments:[{role:'ANALISTA',context:'INTERNAL'}]},id),false,id);
 }
 assert.equal(canAccessDashboard({...session(['startup.read']),capabilities:[{action:'startup.read',context:'INTERNAL',scope:{type:'STARTUP'}}]},'empresas'),false);
 assert.equal(resolveDashboardRoute('#dash-geral').id,'empresas');
 assert.equal(moduleFrameUrl('empresas'),'/web-analytics/index.html?module=empresas');
 // ?empresa= abre o perfil no Dash Geral (ex.: logo após Cadastrar startup); valor inválido é descartado.
 const id='00000000-0000-4000-8000-0000000000AB';
 assert.deepEqual(resolveDashboardRoute('#dash-geral?empresa='+id),{id:'empresas',companyId:id.toLowerCase()});
 assert.equal(resolveDashboardRoute('#dash-geral?empresa=x').companyId,null);
 assert.equal(moduleFrameUrl('empresas',{companyId:id.toLowerCase()}),'/web-analytics/index.html?module=empresas&empresa='+id.toLowerCase());
 assert.equal(dashboardHash('empresas',{companyId:id.toLowerCase()}),'#dash-geral?empresa='+id.toLowerCase());
 // Links contextuais: a mesma empresa abre na Central de Análises e no Acompanhamento; outros painéis ignoram.
 assert.deepEqual(resolveDashboardRoute('#central-analise?empresa='+id),{id:'analises',companyId:id.toLowerCase()});
 assert.deepEqual(resolveDashboardRoute('#acompanhamento-empresarial?empresa='+id),{id:'acompanhamento',companyId:id.toLowerCase()});
 assert.equal(moduleFrameUrl('acompanhamento',{companyId:id.toLowerCase()}),'/web-analytics/index.html?module=acompanhamento&empresa='+id.toLowerCase());
 assert.equal(dashboardHash('analises',{companyId:id.toLowerCase()}),'#central-analise?empresa='+id.toLowerCase());
 assert.equal(resolveDashboardRoute('#ranking-geral?empresa='+id).companyId,null);
 assert.equal(resolveDashboardRoute('#central-analise?empresa=x').companyId,null);
 for(const id of REMOVED)assert.equal(canAccessDashboard(session(['superadmin.manage','audit.read','account.read','reports.read','environment.read','startup.analysis.create']),id),false,id);
 assert.equal(canAccessDashboard({...session(['superadmin.manage']),activeContext:{type:'ENTERPRISE'}},'analytics'),false);
 assert.equal(canAccessDashboard(null,'audit'),false);
 assert.equal(canAccessDashboard(session(['superadmin.manage']),'unknown'),false);
});

 test('links de pedido de caixa institucional (módulo removido) não abrem mais nenhum destino',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 assert.equal(resolveDashboardRoute('/pages/administracao-avancada.html?area=caixas&mailboxRequest='+id),null);
 assert.equal(resolveDashboardRoute('#caixas-institucionais?mailboxRequest='+id),null);
 assert.equal(dashboardHash('mailboxes'),null);
 });
