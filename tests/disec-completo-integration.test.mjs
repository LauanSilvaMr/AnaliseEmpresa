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

test('sinais sem ocorrência não viram pendências da reunião', () => {
  const method = metodoCompleto(defaultMethod);
  const data = input(method);
  data.pesquisa.riscos = [{code: 'coerencia',status: 'clear'}, {code:'concentracao',status:'alert'}];
  const { research } = calculatePreliminary(data,method);
  assert.deepEqual(research.pontos.filter(p => p.tipo === 'coerencia').map(p => p.id), ['coerencia:concentracao']);
});

test('prévia da reunião cobra o atraso desde o encerramento real', () => {
  const method = metodoCompleto(defaultMethod);
  const data = {...input(method), phase:'interview', reuniao:{
    endedAt: new Date(Date.now()-48*3600000).toISOString(), minutes:'Ata da reunião concluída.'
  }};
  assert.ok(calculateAssessment(data,method).missingContext.some(x=>x.includes('24 horas')));
  data.reuniao.delayReason='Pendências documentais exigiram verificação.';
  assert.ok(!calculateAssessment(data,method).missingContext.some(x=>x.includes('24 horas')));
});
