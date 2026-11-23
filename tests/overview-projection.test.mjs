import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveOverview } from '../shared/overview-projection.mjs';
test('visão geral usa dados reais e não inventa médias ou histórico', () => {
 const p=deriveOverview([{id:'a',name:'Árvore',sector:'IVD',state:'EM_TRIAGEM',date:'2026-11-01'}, {id:'b',name:'Beta',sector:'Social',state:'PUBLICADA',date:'2026-11-03',disecApproved:{result:{final:78},publishedAt:'2026-11-03'}}],{published:1,approved:1,inProgress:1,inReview:0,pendingApprovals:0,evaluation:null});
 assert.equal(p.total,2);
 assert.equal(p.average,null);
 assert.equal(p.approved,1);
 assert.equal(p.byStage.find(x=>x.state==='EM_TRIAGEM').count,1);
 assert.deepEqual(p.recent.map(x=>x.name),['Beta','Árvore']);
 assert.equal(p.routes.length,0);
});
test('prioridades derivam de contagens, não de nomes fictícios',()=>{
 const p=deriveOverview([{id:'a',name:'Sem analista',state:'EM_AUDITORIA',responsible:null}],{pendingApprovals:2,inReview:3});
 assert.deepEqual(p.priorities.map(x=>x.kind),['approval','review','unassigned']);
 assert.deepEqual(p.priorities.map(x=>x.count),[2,3,1]);
});
test('distribuição usa exclusivamente trilhas explicitamente fornecidas',()=>{
 const p=deriveOverview([{id:'a',name:'A',disecApproved:{result:{route:'Converter',final:85}}},{id:'b',name:'B',disecApproved:{result:{route:'Nutrir',final:35}}},{id:'c',name:'C'}],{});
 assert.deepEqual(p.routes,[{route:'Converter',count:1},{route:'Nutrir',count:1}]);
 assert.equal(p.total,3);
 assert.equal(p.average,null);
});
