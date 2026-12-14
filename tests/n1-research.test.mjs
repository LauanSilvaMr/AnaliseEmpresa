import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMethod, calculateAssessment, calculatePreliminary } from '../shared/disec-method.mjs';
import { metodoVersao2026123 } from '../shared/disec-metodo-2026-12-3.mjs';
import { deferMissingDeskScores, deskResearchRecord, deskResearchValid, DESK_RESEARCH_GUIDE } from '../shared/disec-desk-research.mjs';
import { pontosAConfirmar } from '../shared/n2-roteiro.mjs';
import { progressoAprofundamento } from '../shared/disec-aprofundamento.mjs';

const method=metodoVersao2026123(defaultMethod);
const payload=()=>({scores:method.criteria.map(c=>({id:c.id,value:c.id==='vertical'?5:null,filledBy:c.id==='vertical'?'analyst':null,justification:'',evidence:c.id==='vertical'?'Site público com descrição do produto.':''})),primaryVertical:'V2',verticalFit:'direct',secondaryVerticals:[],verticalReason:'Descrição pública de um kit diagnóstico.',interviewDate:'',participants:'',finalidade:'piloto'});

test('N1 termina pesquisa com dados públicos e lacunas, sem respostas da startup ou reunião',()=>{
  const p=payload();p.scores=deferMissingDeskScores(p.scores,method);
  const r=calculatePreliminary(p,method);
  assert.equal(r.complete,true);
  assert.equal(r.notes.maturity,null);
  assert.equal(r.route,null,'cobertura insuficiente não produz trilha');
  assert.equal(calculateAssessment(p,method).complete,false,'N2 continua exigindo dados e requisitos');
  assert.equal(p.interviewDate,'');assert.equal(p.participants,'');
});

test('encaminhamento não inventa nota nem substitui o enquadramento B1',()=>{
  const p=payload(),before=structuredClone(p.scores);
  const scores=deferMissingDeskScores(p.scores,method);
  assert.deepEqual(p.scores,before);
  assert.ok(scores.filter(s=>s.deskResearch).every(s=>s.value===null));
  const b1=scores.find(s=>s.id==='vertical');b1.value=null;
  b1.deskResearch={status:'confirm_n2',note:'Precisamos conversar para saber o enquadramento.'};
  assert.equal(calculatePreliminary({...p,scores},method).complete,false);
});

test('lacunas passam à pauta da N2 com motivo e pergunta específica',()=>{
  const p=payload();p.scores=deferMissingDeskScores(p.scores,method);
  p.scores.find(s=>s.id==='capital').deskResearch.note='O site não informa recursos disponíveis; confirmar custos e caixa.';
  const points=pontosAConfirmar({payload:p,method});
  assert.equal(points.filter(x=>x.id==='branco:A5').length,1);
  assert.match(points.find(x=>x.id==='branco:A5').texto,/custos e caixa/);
  assert.ok(points.some(x=>x.id==='branco:A1'&&/demonstr|funcion/i.test(x.texto)));
  assert.equal(points.find(x=>x.id==='branco:A1').texto.split(DESK_RESEARCH_GUIDE.technology.meetingQuestion).length,2,'pergunta aparece uma única vez');
});

test('encaminhar uma lacuna não dispensa registrar as lacunas de outro pilar',()=>{
  const p=payload();
  p.scores.find(s=>s.id==='territory').value=5;
  p.scores.find(s=>s.id==='territory').filledBy='analyst';
  p.scores.find(s=>s.id==='territory').evidence='Cadastro público confirma a operação no território.';
  p.scores.find(s=>s.id==='sus').deskResearch=deskResearchRecord('sus','confirm_n2');
  const result=calculatePreliminary(p,method);
  assert.equal(result.complete,false);
  assert.ok(result.missingContext.some(text=>text.includes('Maturidade')));
  p.scores=deferMissingDeskScores(p.scores,method);
  assert.equal(calculatePreliminary(p,method).complete,true);
});

test('pesquisa de aprofundamento é opcional e entrevista mantém sua verificação',()=>{
  assert.equal(progressoAprofundamento({},'desk').completo,true);
  assert.equal(progressoAprofundamento({},'interview').completo,false);
});

test('registro de pesquisa aceita rascunho, recusa tipo desconhecido e limita texto',()=>{
  assert.equal(deskResearchValid(undefined),true);
  assert.equal(deskResearchValid({status:'not_found',note:''}),true);
  assert.equal(deskResearchValid({status:'approved',note:'Não localizado'}),false);
  assert.equal(deskResearchValid({status:'confirm_n2',note:'x'.repeat(1001)}),false);
  const p=payload();p.scores.find(s=>s.id==='sus').deskResearch={status:'not_found',note:''};
  assert.equal(calculatePreliminary(p,method).complete,false,'lacuna sem motivo não é encaminhamento completo');
});

test('guia de N1 orienta fontes existentes, N2 concentra perguntas dirigidas à startup',()=>{
  assert.equal(Object.keys(DESK_RESEARCH_GUIDE).length,8);
  for(const g of Object.values(DESK_RESEARCH_GUIDE)){
    assert.ok(g.sources.length>0);
    assert.doesNotMatch(g.question,/vocês|sua equipe|quem assina/i);
    assert.ok(g.meetingQuestion.endsWith('?'));
  }
});

test('trocar situação da pesquisa preserva fontes e observações já escritas',()=>{
  const previous={status:'not_found',note:'PNCP consultado em 13/12: nenhum contrato localizado; confirmar pilotos.'};
  const next=deskResearchRecord('traction','confirm_n2',previous);
  assert.equal(next.status,'confirm_n2');assert.equal(next.note,previous.note);
  assert.equal(previous.status,'not_found');
  const p=payload();p.scores.find(s=>s.id==='traction').deskResearch={status:'not_found',note:'Site XYZ'};
  const scores=deferMissingDeskScores(p.scores,method);
  assert.equal(scores.find(s=>s.id==='traction').deskResearch.note,'Site XYZ','ação em lote preserva rascunho curto');
  assert.equal(calculatePreliminary({...p,scores},method).complete,false,'motivo curto ainda precisa ser completado');
});
