import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveAnalysisPanorama} from '../frontend/src/panels/analises/analysis-panorama.js';
const now=new Date('2026-12-03T12:00:00Z');
test('empty authorized base has zero counts and absent rate and official average',()=>{
 const x=deriveAnalysisPanorama([],{now});
 assert.equal(x.total,0);assert.equal(x.published,0);assert.equal(x.publicationRate,null);assert.equal(x.average,null);
 assert.equal(x.weeks.length,12);assert.ok(x.weeks.every(w=>w.entries===0&&w.publications===0));
});
test('three authorized records use latest publication including zero and exclude unpub approved',()=>{
 const x=deriveAnalysisPanorama([
 {id:'a',sector:'Saúde',createdAt:'2026-12-01T10:00:00Z',currentAnalysisState:'EM_REVISAO',disecPublished:{publishedAt:'2026-12-02T10:00:00Z',result:{final:0,route:'Nutrir'}}},
 {id:'b',sector:'Saúde',createdAt:'2026-12-01T10:00:00Z',state:'EM_TRIAGEM',disecApproved:{result:{final:100},approvedAt:'2026-12-02'}},
 {id:'c',sector:'Social',createdAt:'2026-11-25T10:00:00Z',state:'EM_AUDITORIA'}
 ],{now});
 assert.equal(x.total,3);assert.equal(x.published,1);assert.equal(x.average,0);assert.ok(Math.abs(x.publicationRate-100/3)<1e-10);
 assert.equal(x.sectors.find(s=>s.name==='Saúde').count,2);
 assert.equal(x.stages.find(s=>s.state==='EM_REVISAO').count,1);
 assert.equal(x.weeks.reduce((n,w)=>n+w.entries,0),3);assert.equal(x.weeks.reduce((n,w)=>n+w.publications,0),1);
});
test('invalid dates never become current entries and weekly boundaries use Fortaleza',()=>{
 const x=deriveAnalysisPanorama([{id:'a',createdAt:'2026-11-30T02:00:00Z',state:'EM_TRIAGEM'},{id:'b',createdAt:'invalid',state:'EM_TRIAGEM'}],{now});
 assert.equal(x.weeks.at(-1).entries,0);assert.equal(x.weeks.at(-2).entries,1);
});
