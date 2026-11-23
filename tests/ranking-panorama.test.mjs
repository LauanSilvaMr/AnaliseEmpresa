import test from 'node:test';import assert from 'node:assert/strict';
import { rankingPanorama } from '../shared/ranking-panorama.mjs';
const rows=[{id:'a',name:'A',state:'EM_TRIAGEM',sector:'IVD'},
{id:'b',name:'B',state:'PUBLICADA',sector:'IVD',city:'Fortaleza',responsible:'Lia',disecApproved:{publishedAt:'2026-11-20',result:{route:'Converter',final:81}}},
{id:'c',name:'C',state:'EM_REVISAO',sector:'Digital',disecApproved:{result:{final:47}}}];
test('o ranking não classifica empresa sem resultado publicado',()=>{
 const p=rankingPanorama(rows,{});
 assert.equal(p.total,3);assert.equal(p.published,1);assert.equal(p.unpublished,2);
 assert.deepEqual(p.routes,[{label:'Converter',count:1}]);
 assert.deepEqual(p.bySector,[{label:'IVD',count:2},{label:'Digital',count:1}]);
});
test('completude é declaradamente básica, baseada nos 4 campos informados',()=>{
 const p=rankingPanorama(rows,{});assert.equal(p.fieldsConsidered,4);assert.equal(p.completeEssential,1);
 assert.equal(p.status.find(x=>x.label==='Em revisão').count,1);
});


test('uma avaliação atual não publicada não apaga a referência oficial anterior',()=>{
 const p=rankingPanorama([{id:'d',name:'D',disecApproved:{evaluationId:'nova',publishedAt:null,result:{route:'Nutrir',final:21}},disecPublished:{evaluationId:'antiga',result:{route:'Converter',final:81}}}],{});
 assert.equal(p.published,1);
 assert.deepEqual(p.routes,[{label:'Converter',count:1}]);
});
