import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultMethod,validateMethod,calculatePreliminary,calculateAssessment} from '../shared/disec-method.mjs';
import {metodoCompleto} from '../shared/disec-completo.mjs';
const input=m=>({scores:m.criteria.map(c=>({id:c.id,value:null,filledBy:null,evidence:'',justification:'',incerteza:'Informação não localizada nas fontes públicas.'})),primaryVertical:'',secondaryVerticals:[],verticalFit:'',verticalReason:'',interviewDate:'',participants:'',phase:'desk',pesquisa:{indicios:{scores:[],primaryVertical:'',verticalFit:'',verticalReason:''},riscos:[]}});
test('método completo coloca só Maturidade na N1 e não exige vertical oficial antes da reunião',()=>{
 const m=metodoCompleto(defaultMethod);assert.doesNotThrow(()=>validateMethod(m));
 assert.deepEqual(m.phases.desk,m.criteria.filter(c=>c.pillar==='maturity').map(c=>c.id));
 const r=calculatePreliminary(input(m),m);
 assert.equal(r.complete,true,'pesquisa termina com lacunas documentadas');assert.equal(r.notes.maturity,null);assert.equal(r.route,null);
});
test('declaração da startup não sustenta nota4 na nova versão, legado preservado',()=>{
 const m=metodoCompleto(defaultMethod),p=input(m);
 Object.assign(p.scores[0],{value:4,filledBy:'analyst',forca:'declarada',evidence:'A startup informou que realizou teste.',consultas:[{fonte:'Site público',url:'https://empresa.invalid/produto',em:'2026-12-14'}]});
 assert.throws(()=>calculateAssessment(p,m),/evidência|documento|declarad/i);
 assert.doesNotThrow(()=>calculateAssessment({...p,pesquisa:undefined},defaultMethod));
});
