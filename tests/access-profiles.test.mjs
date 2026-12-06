import test from 'node:test';
import assert from 'node:assert/strict';
import {canAccessDashboard,DASHBOARDS} from '../frontend/src/shell/dashboard-registry.js';
import {canOpenPage} from '../frontend/src/access/session-ui.js';
import {routeContract} from '../server/authorization.mjs';
const session=(role,actions)=>({assignments:[{role,context:'INTERNAL'}],activeContext:{type:'INTERNAL'},capabilities:actions.map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))});
const base=['reports.read','evaluation.read','ranking.read','methodology.read','startup.read','document.read'];
test('analyst menu exposes exactly the four requested modules',()=>{
 const s=session('ANALISTA',base);
 assert.deepEqual(DASHBOARDS.filter(d=>canAccessDashboard(s,d.id)).map(d=>d.id),['visao','analises','ranking','metodologia']);
 assert.equal(canOpenPage(s,'acompanhamento'),false);
});
test('admin adds forms and analytics without acquiring superadmin powers',()=>{
 const s=session('ADMIN_DELEGADO',[...base,'captacao.read','questionnaire.read','questionnaire.manage','analytics.access']);
 assert.deepEqual(DASHBOARDS.filter(d=>canAccessDashboard(s,d.id)).map(d=>d.id),['visao','analises','empresas','ranking','metodologia','analytics','diagnostico']);
 assert.equal(canOpenPage(s,'analytics'),true);
 assert.equal(canAccessDashboard(s,'people_governance'),false);
});
test('global analytics uses a dedicated permission and keeps governance protected',()=>{
 assert.equal(routeContract('GET /api/analytics/overview').action,'analytics.access');
 assert.equal(routeContract('POST /api/analytics/views').action,'analytics.access');
 assert.equal(routeContract('POST /api/analytics/operations/restart-service').action,'superadmin.manage');
 assert.equal(routeContract('GET /api/analytics/email/logs').action,'superadmin.manage');
 assert.equal(routeContract('GET /api/analytics/child-questions/versions').action,'questionnaire.read');
});
