import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultMethod, calculateAssessment, validateMethod } from '../shared/disec-method.mjs';
import { metodoVersao2026123 } from '../shared/disec-metodo-2026-12-3.mjs';
import { calibrationError, decisionRequirements, validateDecisionDetails } from '../shared/disec-decision-policy.mjs';
import { sugestoesFormulario } from '../shared/formulario-2026-12-1.mjs';

const method = () => metodoVersao2026123(defaultMethod);
const check = () => ({ status: 'compatible', evidence: 'Relatório do teste e compromisso documentado.', strength: 'documento', verifiedBy: 'Analista técnico', verifiedOn: '2026-12-13', nextAction: '' });
const payload = () => ({
  scores: defaultMethod.criteria.map(c => ({ id: c.id, value: 5, filledBy: 'analyst', justification: '', evidence: 'Documento verificado para este critério.', forca: 'documento' })),
  primaryVertical: 'V2', secondaryVerticals: [], verticalFit: 'direct', verticalReason: 'Aplicação direta na vertical.',
  interviewDate: '2026-12-13', participants: 'Analista e responsável pela empresa', strengths: '', limitations: '', finalidade: 'piloto',
  decision: { executionRole:'Coordenação do piloto',deliveryDate:'2027-03-01',technology: check(), regulatory: check(), execution: check(), funding: check(), dataProtection: { ...check(), status: 'not_applicable', evidence: 'Não há tratamento de dados pessoais no escopo documentado.' }, usesPersonalData: false, intellectualProperty: { status: 'none', evidence: 'Não há proteção intelectual registrada.' } },
});

test('nova proposta incorpora salvaguardas, mantém pesos e não altera base', () => {
  const before = structuredClone(defaultMethod), m = method();
  assert.deepEqual(defaultMethod, before);
  assert.equal(m.criteria.length, 13);
  assert.deepEqual(m.weights, defaultMethod.weights);
  assert.equal(m.minCoverage, .7);
  assert.deepEqual(m.reviewBand, [55,65]);
  assert.equal(m.validityMonths, 12);
  assert.equal(m.release, '2026.12.3');
  assert.equal(m.calibration.status, 'pending');
  assert.equal(validateMethod(m).decisionPolicy.version, '2026.12.3');
  assert.match(m.criteria.find(c=>c.id==='capital').anchors[5], /recursos|contingência/i);
  assert.doesNotMatch(m.criteria.find(c=>c.id==='regulatory').anchors[5], /patente/i);
  for (const c of m.criteria) for (let n=1;n<=5;n++) assert.ok(c.anchors[n]);
});

test('piloto comprovado conclui; pontuação alta não compensa tecnologia ou regulação insuficiente', () => {
  assert.equal(calculateAssessment(payload(), method()).complete, true);
  for (const id of ['technology','regulatory','capital']) {
    const p=payload(); p.scores.find(s=>s.id===id).value=1;
    const r=calculateAssessment(p,method());
    assert.equal(r.complete,false,id); assert.equal(r.status,'Em avaliação');
    assert.ok(r.decisionRequirements.some(x=>x.id===(id==='capital'?'funding':id) && x.status==='pending'),id);
  }
});

test('A1 em branco e cobertura 75% não liberam piloto', () => {
  const p=payload();p.scores.find(s=>s.id==='technology').value=null;
  const r=calculateAssessment(p,method());
  assert.equal(r.incompletePillars.length,0);
  assert.equal(r.complete,false);
  assert.match(r.missingContext.join(' '),/tecnologia/i);
});

test('declaração não comprova requisito crítico nem nota técnica 4–5', () => {
  const p=payload();p.decision.technology.strength='declarada';
  assert.equal(calculateAssessment(p,method()).complete,false);
  const p2=payload();p2.scores.find(s=>s.id==='technology').forca='declarada';
  assert.equal(calculateAssessment(p2,method()).complete,false);
  p2.finalidade='desenvolvimento';
  assert.equal(calculateAssessment(p2,method()).complete,false);
});

test('desenvolvimento não exige checklist de piloto, mas exige finalidade e cobertura', () => {
  const p=payload(); delete p.decision; p.finalidade='desenvolvimento';
  assert.equal(calculateAssessment(p,method()).complete,true);
  delete p.finalidade;
  assert.equal(calculateAssessment(p,method()).complete,false);
  p.finalidade='desenvolvimento';
  for(const s of p.scores) if(['technology','traction','team','regulatory'].includes(s.id))s.value=null;
  assert.equal(calculateAssessment(p,method()).complete,false);
});

test('patente concedida não atende requisito regulatório; dispensa justificada pode atender', () => {
  const p=payload();p.decision.regulatory.status='pending';
  p.decision.intellectualProperty={status:'granted',evidence:'Patente concedida documentada.'};
  assert.equal(decisionRequirements(p,method()).find(x=>x.id==='regulatory').status,'pending');
  p.decision.regulatory={...check(),status:'not_applicable',evidence:'Enquadramento oficial: a solução está dispensada no uso avaliado.'};
  assert.equal(calculateAssessment(p,method()).complete,false,'dispensa não pode inventar nota máxima');
  p.scores.find(s=>s.id==='regulatory').value=null;
  assert.equal(calculateAssessment(p,method()).complete,true);
});

test('dados pessoais exigem proteção; dispensa sem justificativa não libera', () => {
  const p=payload();p.decision.usesPersonalData=true;
  assert.equal(calculateAssessment(p,method()).complete,false);
  p.decision.dataProtection=check();
  assert.equal(calculateAssessment(p,method()).complete,true);
  p.decision.usesPersonalData=false;p.decision.dataProtection={...check(),status:'not_applicable',evidence:''};
  assert.equal(calculateAssessment(p,method()).complete,false);
});

test('parceria também exige compromissos; falta de responsável e data deixa requisito pendente', () => {
  const p=payload();p.finalidade='parceria';p.decision.execution.verifiedBy='';
  assert.equal(calculateAssessment(p,method()).complete,false);
  p.decision.execution=check();p.decision.execution.verifiedOn='';
  assert.equal(calculateAssessment(p,method()).complete,false);
});

test('TRL é contextual, documentado e não altera nota', () => {
  const p=payload();const before=calculateAssessment(p,method());
  p.trl={solution:'Dispositivo de diagnóstico',version:'1.0',intendedUse:'Teste no laboratório da instituição',declaredLevel:7,supportedLevel:6,environment:'relevante',evidence:'Relatório com parâmetros, condições e resultados de desempenho.',assessedBy:'Revisor técnico',assessedOn:'2026-12-13',nextStep:'Demonstrar no ambiente operacional.'};
  const after=calculateAssessment(p,method());
  assert.equal(after.complete,true);assert.equal(after.final,before.final);
  delete p.trl.declaredLevel;
  assert.equal(calculateAssessment(p,method()).complete,false);
  p.trl.declaredLevel=7;
  p.trl.supportedLevel=8;
  assert.equal(calculateAssessment(p,method()).complete,false);
  p.trl.environment='operacional';p.trl.evidence='';
  assert.equal(calculateAssessment(p,method()).complete,false);
  p.trl.supportedLevel=10;
  assert.match(validateDecisionDetails(p,method()),/TRL/i);
});

test('entrada malformada é recusada, datas impossíveis não passam e rascunho vazio é permitido', () => {
  assert.equal(validateDecisionDetails({decision:{}},method()),null);
  assert.ok(validateDecisionDetails({decision:{technology:{status:'anything'}}},method()));
  assert.ok(validateDecisionDetails({decision:{technology:{...check(),verifiedOn:'2026-02-30'}}},method()));
  assert.ok(validateDecisionDetails({decision:{unknown:true}},method()));
  assert.throws(()=>validateMethod({...method(),decisionPolicy:{version:'wrong'}}));
});

test('ativação exige calibração real registrada; tamanho, independência e tempo são validados', () => {
  const m=method(); assert.match(calibrationError(m),/calibra/i);
  m.calibration={status:'reviewed',caseCount:10,reviewerCount:2,independent:true,averageExtraMinutes:25,report:'Relatório com referências dos casos reais e divergências.',reviewedOn:'2026-12-13'};
  assert.equal(calibrationError(m),null);
  for(const [key,value] of [['caseCount',9],['reviewerCount',1],['independent',false],['averageExtraMinutes',31],['report',''],['reviewedOn','2026-02-30']]){
    assert.ok(calibrationError({...m,calibration:{...m.calibration,[key]:value}}),key);
  }
});

test('versão antiga conserva resultados e não exige novos campos', () => {
  const p=payload();delete p.finalidade;delete p.decision;
  p.scores.find(s=>s.id==='technology').value=1;
  assert.equal(calculateAssessment(p,defaultMethod).status,'Converter');
  assert.equal(calibrationError(defaultMethod),null);
});

test('perguntas antigas de patente e captação não atribuem nota às novas âncoras',()=>{
  const answers=[{id:'A4',valores:['5']},{id:'A5',valores:['5']},{id:'A1',valores:['3']}];
  assert.equal(sugestoesFormulario(answers,defaultMethod).notas.length,3);
  assert.deepEqual(sugestoesFormulario(answers,method()).notas.map(s=>s.id),['technology']);
});
