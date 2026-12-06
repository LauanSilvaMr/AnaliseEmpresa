import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardNavigation } from '../shared/dashboard-navigation.mjs';
import { DASHBOARDS, GROUPS } from '../frontend/src/shell/dashboard-registry.js';
test('compatibility navigation derives the same 23 destinations and five categories',()=>{
 const session={actor:{role:'ADMIN'}};
 const groups=buildDashboardNavigation({canOpenPage:()=>true,session});
 assert.deepEqual(groups.map(([label])=>label),GROUPS.map(g=>g.title));
 assert.deepEqual(groups.flatMap(([,ids])=>ids),DASHBOARDS.map(d=>d.id));
});
test('enterprise context and denied protected pages produce no internal menu',()=>{
 const session={activeContext:{type:'ENTERPRISE'},capabilities:[{action:'superadmin.manage',context:'INTERNAL',scope:{type:'GLOBAL'}}]};
 assert.deepEqual(buildDashboardNavigation({canOpenPage:()=>false,session}),[]);
});
test('audit grant does not implicitly grant other administrative modules',()=>{
 const session={activeContext:{type:'INTERNAL'},capabilities:[{action:'audit.read',context:'INTERNAL',scope:{type:'GLOBAL'}}]};
 assert.deepEqual(buildDashboardNavigation({canOpenPage:()=>false,session}).flatMap(([,ids])=>ids),['audit']);
});
