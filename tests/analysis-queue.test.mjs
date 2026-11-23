import test from "node:test";
import assert from "node:assert/strict";
import { prepareAnalysisQueue } from "../shared/analysis-queue.mjs";

const records=[
 {id:"a",name:"Árvore",sector:"IVD",state:"EM_TRIAGEM",responsible:null,date:"2026-11-01"},
 {id:"b",name:"Beta",sector:"Saúde digital",state:"EM_AUDITORIA",responsible:"Lia"},
 {id:"c",name:"Cedar",sector:"IVD",state:"EM_REVISAO",analysisId:"ev1",disecApproved:null},
 {id:"d",name:"Digi",sector:"Social",state:"PUBLICADA",responsible:"Marcos",disecApproved:{result:{final:80},methodVersion:2,publishedAt:"2026-11-10"}}
];
test("fila conserva todas empresas autorizadas, inclusive sem avaliação",()=>{
 const r=prepareAnalysisQueue(records,{});
 assert.equal(r.total,4);
 assert.equal(r.items.length,4);
 assert.equal(r.summary.inTriage,1);
 assert.equal(r.summary.inReview,1);
 assert.equal(r.summary.unassigned,2);
});
test("pesquisa sem acentos e filtro de fase selecionam empresas reais",()=>{
 assert.deepEqual(prepareAnalysisQueue(records,{query:"arvore"}).items.map(x=>x.id),["a"]);
 assert.deepEqual(prepareAnalysisQueue(records,{state:"EM_REVISAO"}).items.map(x=>x.id),["c"]);
});
test("não inventa aprovação ou notas; preserva pontuação oficial fornecida",()=>{
 const r=prepareAnalysisQueue(records,{});
 assert.equal(r.items.find(x=>x.id==="a").score,null);
 assert.equal(r.items.find(x=>x.id==="c").score,null);
 assert.equal(r.items.find(x=>x.id==="d").score,80);
 assert.equal(r.items.find(x=>x.id==="d").methodVersion,2);
});
test("filtro somente sem analista não assume que o campo vazia é preenchido",()=>{
 const r=prepareAnalysisQueue(records,{onlyUnassigned:true});
 assert.deepEqual(r.items.map(x=>x.id),["a","c"]);
});
