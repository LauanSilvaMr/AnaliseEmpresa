import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMethod } from '../shared/disec-method.mjs';
import { metodoCompleto, isMetodoCompleto, calcularPesquisa, pendenciasReuniao, validarMaturidadeN2, proximosPassos } from '../shared/disec-completo.mjs';
const method = () => metodoCompleto(defaultMethod);
const score = (id,value=3,extra={}) => ({id,value,filledBy:'analyst',forca:'documento',evidence:'Documento conferido',consultas:[{fonte:'Documento enviado',url:'https://example.org/prova',em:'2026-12-14'}],...extra});
const research = (m=method()) => ({scores:m.criteria.filter(c=>c.pillar==='maturity').map(c=>score(c.id)),indicios:{scores:['vertical','anchor','sus','territory'].map(id=>score(id,4))},riscos:{}});
const meeting = (m=method()) => ({...research(m),scores:m.criteria.map(c=>score(c.id)),reuniao:{catalogRefs:{},intention:{},schedule:{},decisionMaker:{},minutes:'Ata da reunião com o registro dos participantes.',endedAt:'2026-12-14T14:00:00Z',pendingDocuments:[]}});

test('builder clones historical config, restores complete anchors and single meeting policy',()=>{
 const base=structuredClone(defaultMethod); base.decisionPolicy={version:'old'};base.calibration={status:'pending'};const before=structuredClone(base);const m=metodoCompleto(base);
 assert.deepEqual(base,before);assert.equal(m.release,'2026.12.4');assert.ok(isMetodoCompleto(m));assert.equal(isMetodoCompleto(defaultMethod),false);
 assert.equal(m.decisionPolicy,undefined);assert.equal(m.calibration,undefined);assert.deepEqual(m.weights,{maturity:40,alignment:40,readiness:20});assert.equal(m.minCoverage,.7);
 assert.equal(m.phases.desk.length,5);assert.equal(m.phases.interview.length,8);assert.ok(m.phases.interview.includes('vertical'));assert.deepEqual(m.order.map(x=>x.field),['readiness','final','completedAt']);
 assert.equal(m.meetingScript.reduce((n,x)=>n+x.minutos,0),65);assert.ok(m.criteria.every(c=>Object.keys(c.anchors).length===5));
});
test('N1 normalizes 1–5, ignores official alignment and keeps preliminary clues separate',()=>{
 const m=method(),p=research(m);p.scores.push(score('vertical',1));const r=calcularPesquisa(p,m);
 assert.equal(r.notas.maturity,50);assert.equal(r.notas.alignment,75);assert.equal(r.preliminar.trilha,'Desenvolver');assert.equal(r.confidence.level,'alta');assert.equal(r.complete,true);
 assert.equal(calcularPesquisa({...p,scores:p.scores.map(s=>({...s,value:1}))},m).notas.maturity,0);
});
test('unknown is null, documented research can finish with incomplete coverage',()=>{
 const m=method(),p=research(m);p.scores=p.scores.map(s=>({...s,value:null,incerteza:'Informação não localizada nas fontes.'}));const r=calcularPesquisa(p,m);
 assert.equal(r.complete,true);assert.equal(r.notas.maturity,null);assert.equal(r.preliminar.trilha,null);assert.equal(r.confidence.provenWeight,0);assert.equal(r.pontos.length,5);
 p.scores[0].incerteza='';assert.equal(calcularPesquisa(p,m).complete,false);
});
test('coverage boundary is inclusive at 70 and confidence is inclusive at 30/60',()=>{
 const m=method();const cs=m.criteria.filter(c=>c.pillar==='maturity');cs.forEach((c,i)=>c.weight=[30,30,10,20,10][i]);const p=research(m);
 p.scores.forEach((s,i)=>{if(i>2){s.value=null;s.incerteza='A confirmar por falta de prova.';}});assert.equal(calcularPesquisa(p,m).notas.maturity,50);
 p.scores[2].value=null;p.scores[2].incerteza='A confirmar por falta de prova.';assert.equal(calcularPesquisa(p,m).notas.maturity,null);
 p.scores.forEach(s=>s.forca='declarada');p.scores[0].forca='documento';assert.equal(calcularPesquisa(p,m).confidence.level,'media');assert.equal(calcularPesquisa(p,m).confidence.provenWeight,30);
 p.scores[1].forca='documento';assert.equal(calcularPesquisa(p,m).confidence.level,'alta');p.scores[0].forca='declarada';p.scores[1].forca='declarada';assert.equal(calcularPesquisa(p,m).confidence.level,'baixa');
});
test('source, safe HTTP link, strict date and analyst confirmation are mandatory; declared cannot support 4',()=>{
 for(const change of [{consultas:[]},{consultas:[{fonte:'Fonte',url:'javascript:alert(1)',em:'2026-12-14'}]},{consultas:[{fonte:'Fonte',url:'https://example.org',em:'2026-02-30'}]},{filledBy:'startup'},{value:4,forca:'declarada'},{value:4,evidence:''},{value:0},{value:'3'}]){
  const p=research();Object.assign(p.scores[0],change);assert.equal(calcularPesquisa(p,method()).complete,false,JSON.stringify(change));
 }
 const p=research();p.scores.push({...p.scores[0],value:5});assert.equal(calcularPesquisa(p,method()).complete,false,'duplicate cannot shadow real score');
});
test('cadastral and sanctions block pending trusted admin review; coherence creates specific point',()=>{
 const p=research();p.riscos={situacaoCadastral:'INAPTA',sancao:true,coerencia:'Tração declarada sem fonte',dependenciaRegulatoria:true,concentracao:true};
 let r=calcularPesquisa(p,method());assert.equal(r.complete,false);assert.equal(r.riscos.blocked,true);assert.ok(r.pontos.some(p=>p.tipo==='coerencia'));
 p.riscos.adminReview={reviewerId:'admin-1',role:'analyst',reason:'Analisado com fontes públicas',at:'2026-12-14T12:00:00Z'};assert.equal(calcularPesquisa(p,method()).riscos.blocked,true);
 p.riscos.adminReview.role='admin';assert.equal(calcularPesquisa(p,method()).riscos.blocked,true,'admin cannot waive inactive CNPJ');p.riscos.situacaoCadastral='ATIVA';assert.equal(calcularPesquisa(p,method()).riscos.blocked,false);
});
test('N2 protects maturity from new, missing, duplicate or unjustified scores',()=>{
 const m=method(),p=research(m),n1=calcularPesquisa(p,m),n2=meeting(m);assert.deepEqual(validarMaturidadeN2(n2,n1,m),[]);
 n2.scores[0].value=4;assert.ok(validarMaturidadeN2(n2,n1,m).length);n2.scores[0].justification='Justificativa específica com documento';assert.ok(validarMaturidadeN2(n2,n1,m).length);
 p.scores[0].incerteza='Confirmar demonstração da tecnologia.';const uncertain=calcularPesquisa(p,m);assert.deepEqual(validarMaturidadeN2(n2,uncertain,m),[]);
 n2.scores=n2.scores.filter(s=>s.id!=='team');assert.ok(validarMaturidadeN2(n2,uncertain,m).some(x=>x.includes('A3')));
});
test('N2 gates high scores against real active catalogs, accepted date and named present decision maker',()=>{
 const m=method(),p=meeting(m);p.scores=p.scores.map(s=>({...s,value:4}));p.scores.find(s=>s.id==='intention').value=5;
 const options={now:'2026-12-14T15:00:00Z',catalogs:[{id:'a',kind:'anchor',name:'Área',area:'Área',active:true},{id:'p',kind:'persona',name:'Persona',area:'Área',active:true}]};
 let pending=pendenciasReuniao(p,m,options);assert.ok(pending.some(x=>x.includes('B2')));assert.ok(pending.some(x=>x.includes('B4')));assert.ok(pending.some(x=>x.includes('C1')));assert.ok(pending.some(x=>x.includes('C2')));assert.ok(pending.some(x=>x.includes('C3')));
 Object.assign(p.reuniao,{catalogRefs:{anchor:'a',persona:'p'},intention:{request:'Piloto',deadline:'2027-01-15',owner:'Responsável'},schedule:{date:'2027-01-15',acceptanceId:'aceite-real'},decisionMaker:{present:true,name:'Decisor identificado'}});
 assert.deepEqual(pendenciasReuniao(p,m,options),[]);options.catalogs[0].active=false;assert.ok(pendenciasReuniao(p,m,options).some(x=>x.includes('B2')));
});
test('N2 requires reason only above 20 alignment delta, explicit late closure and business day document deadline',()=>{
 const m=method(),p=meeting(m),n1=calcularPesquisa(research(m),m); // preliminary 75; official 50 delta 25
 let options={n1,now:'2026-12-15T14:00:00Z',catalogs:[]};assert.ok(pendenciasReuniao(p,m,options).some(x=>x.includes('20')));
 p.reuniao.alignmentReason='A reunião comprovou menor encaixe.';assert.deepEqual(pendenciasReuniao(p,m,options),[]);
 options.now='2026-12-15T14:00:01Z';assert.ok(pendenciasReuniao(p,m,options).some(x=>x.includes('24')));p.reuniao.delayReason='Documento recebido depois da reunião.';
 p.reuniao.pendingDocuments=[{criterionId:'sus',description:'Contrato',dueDate:'2026-12-21',status:'pending'}];assert.ok(pendenciasReuniao(p,m,options).some(x=>x.includes('pendência')));
 p.reuniao.pendingDocuments[0].status='received';assert.deepEqual(pendenciasReuniao(p,m,options),[]);
 p.reuniao.pendingDocuments[0].dueDate='2026-12-22';assert.ok(pendenciasReuniao(p,m,options).some(x=>x.includes('5 dias')));
});
test('next steps only considers a one-point improvement that changes route, readiness never changes it',()=>{
 const m=method(),p=meeting(m);p.scores.filter(s=>m.criteria.find(c=>c.id===s.id)?.pillar==='maturity').forEach(s=>s.value=3);p.scores.find(s=>s.id==='technology').value=4;
 const next=proximosPassos(p,m);assert.ok(next.some(x=>x.id==='traction'));assert.ok(next.every(x=>x.pillar!=='readiness'));assert.ok(next.every(x=>x.to===x.from+1));
});

test('builder restores normative internal weights and A4/A5 semantics from previous proposal',()=>{
 const base=structuredClone(defaultMethod);for(const c of base.criteria){c.weight=1;c.name='Proposta antiga';c.question='Recursos para entrega';}const m=metodoCompleto(base);
 assert.deepEqual(m.criteria.filter(c=>c.pillar==='maturity').map(c=>c.weight),[25,25,17.5,20,12.5]);
 assert.match(m.criteria.find(c=>c.id==='regulatory').name,/PI/);assert.match(m.criteria.find(c=>c.id==='capital').question,/captado/);
});
test('nested research risk rows are evaluated and exact alignment delta of 20 needs no reason',()=>{
 const m=method(),p=research(m);p.pesquisa={indicios:p.indicios,riscos:[{code:'cnpj',status:'INATIVA'}]};delete p.indicios;delete p.riscos;
 assert.equal(calcularPesquisa(p,m).riscos.blocked,true);
 const n1=calcularPesquisa(research(m),m);n1.notas.alignment=70;const n2=meeting(m);
 assert.deepEqual(pendenciasReuniao(n2,m,{n1,now:'2026-12-14T15:00:00Z'}),[]);
 n1.notas.alignment=70.0001;assert.ok(pendenciasReuniao(n2,m,{n1,now:'2026-12-14T15:00:00Z'}).some(x=>x.includes('20')));
});
test('N2 analyst-confirmed lower scores need no research consultations but high scores still require proof',()=>{
 const m=method(),p=meeting(m);p.scores.forEach(s=>s.consultas=[]);
 assert.deepEqual(pendenciasReuniao(p,m,{now:'2026-12-14T15:00:00Z'}),[]);
 p.scores.find(s=>s.id==='sus').value=4;assert.ok(pendenciasReuniao(p,m,{now:'2026-12-14T15:00:00Z'}).some(x=>x.includes('B3')));
});
test('same maturity value cannot replace its proof without an authorized point and justification',()=>{
 const m=method(),p=research(m),n1=calcularPesquisa(p,m),n2=meeting(m);
 n2.scores[0].evidence='Comprovação adulterada depois da N1';
 assert.ok(validarMaturidadeN2(n2,n1,m).some(x=>x.includes('A1')));
 p.scores[0].incerteza='Confirmar documentação apresentada.';const uncertain=calcularPesquisa(p,m);
 assert.ok(validarMaturidadeN2(n2,uncertain,m).length);
 n2.scores[0].justification='Nova documentação conferida na reunião.';assert.deepEqual(validarMaturidadeN2(n2,uncertain,m),[]);
 n2.scores[1].consultas[0].url='https://example.org/outra-fonte';assert.ok(validarMaturidadeN2(n2,uncertain,m).some(x=>x.includes('A2')));
});
test('route threshold includes exactly 60 and never rounds a value below the cut upward',()=>{
 const m=method(),cs=m.criteria.filter(c=>c.pillar==='maturity');cs.forEach((c,i)=>c.weight=[40,20,20,10,10][i]);
 const p=research(m);p.scores[0].value=4;let result=calcularPesquisa(p,m);
 assert.equal(result.notas.maturity,60);assert.equal(result.preliminar.trilha,'Converter');
 cs[0].weight=39.99;cs[1].weight=20.01;result=calcularPesquisa(p,m);
 assert.ok(result.notas.maturity<60);assert.equal(result.preliminar.trilha,'Desenvolver');
});
