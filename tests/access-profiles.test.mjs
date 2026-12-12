import test from 'node:test';
import assert from 'node:assert/strict';
import {ACCESS_PROFILES} from '../frontend/src/access/profiles.js';
import {canAccessDashboard,DASHBOARDS} from '../frontend/src/shell/dashboard-registry.js';
import {canOpenPage} from '../frontend/src/access/session-ui.js';
import {routeContract} from '../server/authorization.mjs';

const session=(role,actions)=>({
 assignments:[{role,context:'INTERNAL'}],
 activeContext:{type:'INTERNAL'},
 capabilities:actions.map(action=>({action,context:'INTERNAL',scope:{type:'GLOBAL'}}))
});

const expectedViewerDashboards=[
 'visao','analises','empresas','ranking','acompanhamento','metodologia','diagnostico'
];

test('non-superadmin roles expose strictly the seven visualization modules and block analytics and people',()=>{
 for(const role of ['ANALISTA','ADMIN_DELEGADO']){
  const actions=ACCESS_PROFILES[role].actions;
  const s=session(role,actions);
  assert.deepEqual(
   DASHBOARDS.filter(d=>canAccessDashboard(s,d.id)).map(d=>d.id),
   expectedViewerDashboards
  );
  assert.equal(canAccessDashboard(s,'analytics'),false);
  assert.equal(canAccessDashboard(s,'pessoas'),false);
  assert.equal(canOpenPage(s,'analytics'),false);
  assert.equal(canOpenPage(s,'people'),false);
  assert.equal(canOpenPage(s,'documents'),true);
 }
});

test('non-superadmin never gains access to web analytics or people governance even with extra synthetic capabilities',()=>{
 for(const role of ['ANALISTA','ADMIN_DELEGADO']){
  const s=session(role,[...ACCESS_PROFILES[role].actions,'analytics.access','account.read','superadmin.manage']);
  assert.equal(canAccessDashboard(s,'analytics'),false);
  assert.equal(canAccessDashboard(s,'pessoas'),false);
 }
});

test('default viewer profile excludes writes while both non-superadmin profiles exclude governance and analytics',()=>{
 const forbiddenWrite=/^(analytics\.|account\.|invitation\.|team\.|role\.|audit\.|superadmin\.|retention\.)|\.(create|edit|manage|triage|review|approve|publish|request|assign|decide|simulate|reopen|flag|comment|submit_review|lookup)$/;
 assert.deepEqual(ACCESS_PROFILES.ADMIN_DELEGADO.actions.filter(a=>forbiddenWrite.test(a)),[]);
 assert.ok(ACCESS_PROFILES.ADMIN_DELEGADO.actions.includes('document.read'));
 assert.ok(ACCESS_PROFILES.ADMIN_DELEGADO.actions.includes('captacao.read'));
 assert.ok(ACCESS_PROFILES.ADMIN_DELEGADO.actions.includes('questionnaire.read'));

 const forbiddenGovernance=/^(analytics\.|account\.|invitation\.|team\.|role\.|audit\.|superadmin\.|retention\.)/;
 assert.deepEqual(ACCESS_PROFILES.ANALISTA.actions.filter(a=>forbiddenGovernance.test(a)),[]);
 assert.ok(ACCESS_PROFILES.ANALISTA.actions.includes('document.read'));
 assert.ok(ACCESS_PROFILES.ANALISTA.actions.includes('captacao.read'));
});

test('superadmin keeps full access to all 10 active dashboards',()=>{
 const superSession=session('SUPERADMIN',[
  'reports.read','evaluation.read','startup.read','ranking.read','methodology.read',
  'analytics.access','superadmin.manage','captacao.read','account.read'
 ]);
 assert.deepEqual(
  DASHBOARDS.filter(d=>canAccessDashboard(superSession,d.id)).map(d=>d.id),
  ['visao','analises','empresas','ranking','acompanhamento','metodologia','analytics','diagnostico','usuarios','comunicados']
 );
 const analista=session('ANALISTA',ACCESS_PROFILES.ANALISTA.actions);
 for(const id of ['usuarios','comunicados'])assert.equal(canAccessDashboard(analista,id),false,id);
});

test('global analytics uses a dedicated permission and keeps governance protected',()=>{
 assert.equal(routeContract('GET /api/analytics/overview').action,'analytics.access');
 assert.equal(routeContract('POST /api/analytics/views').action,'analytics.access');
 assert.equal(routeContract('POST /api/analytics/operations/restart-service').action,'superadmin.manage');
 assert.equal(routeContract('GET /api/analytics/email/logs').action,'superadmin.manage');
 assert.equal(routeContract('GET /api/analytics/child-questions/versions').action,'questionnaire.read');
});
