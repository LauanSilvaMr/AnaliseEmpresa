import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdminHash, adminReportQuery } from '../web-analytics/src/utils/admin-deep-link.mjs';
const id='00000000-0000-4000-8000-000000000001';
test('legacy and canonical administration report links are equivalent',()=>{
 for(const route of ['#administracao','#administracao-disec']) assert.deepEqual(parseAdminHash(route+'?empresa='+id),{area:'reports',companyId:id});
});
test('unknown areas and ambiguous or invalid company filters are not interpreted as authorization',()=>{
 assert.deepEqual(parseAdminHash('#administracao?area=caixas'),{area:'caixas',companyId:null});
 for(const value of ['bad',id+','+id,id+'&empresa='+id]) assert.deepEqual(parseAdminHash('#administracao?empresa='+value),{area:'methods',companyId:null});
 assert.equal(parseAdminHash('#visao-geral?empresa='+id),null);
 assert.deepEqual(parseAdminHash('#administracao-disec?area=untrusted'),{area:'methods',companyId:null});
});
test('exact company filter persists through form submissions and exports',()=>{
 assert.equal(adminReportQuery({mode:'history',q:'saúde',ids:'ignored'},id),'ids='+id+'&mode=history&q=sa%C3%BAde');
 assert.equal(adminReportQuery({mode:'history',q:'',ids:id},null),'mode=history');
});
