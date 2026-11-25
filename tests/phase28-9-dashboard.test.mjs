import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const overview=readFileSync(new URL('../frontend/src/shell/overview-controller.js',import.meta.url),'utf8');
const ranking=readFileSync(new URL('../frontend/src/panels/ranking-geral/scripts/ranking.js',import.meta.url),'utf8');
function component(dados,real=true){
 const calls=[];
 const window={ADTIS_LIVE:real,adtisMostrarPainel:(...args)=>calls.push(args)};
 const Component=new Function('window','DCLogic',overview+'\nreturn Component;')(window,class {});
 const c=new Component();
 c.props={dados};c.state={};c.setState=x=>Object.assign(c.state,x);
 return {c,calls};
}
test('overview live approval navigates to the real analysis panel without simulating success',()=>{
 const {c,calls}=component({meta:70,avaliacoesPendentes:[{id:'a',startup:'A',concluidaEm:'2000-01-01'}]});
 const v=c.renderVals();
 assert.equal(v.prios[0].btn,'Revisar na Central');
 v.prios[0].act();
 assert.deepEqual(calls,[['analises',true]]);
 assert.equal(c.state.resolvidas,undefined);
 assert.equal(c.renderVals().kpi.pend,1);
});
test('overview does not invent missing notes, time variation or graph lines',()=>{
 const {c}=component({meta:70,indicadores:{startups:{valor:0,variacao:null},indiceMedio:{valor:null,variacao:null}},serie:[]});
 const v=c.renderVals();
 assert.equal(v.kpi.indice,'—');assert.equal(v.kpi.indicePill,'—');
 assert.equal(v.ev.nLabel,'0 meses');assert.equal(v.ev.area,'');assert.equal(v.ev.band,'');
 assert.equal(v.ev.growth,'—');assert.equal(v.ev.vs,'—');
});
test('comparison uses the same calendar month in the preceding window',()=>{
 const start=overview.indexOf('function publicationWindow(');
 assert.ok(start>=0,'comparação por janela ainda indisponível');
 const compute=new Function(overview.slice(start,overview.indexOf('\nclass Component',start+1))+'\nreturn publicationWindow;')();
 const values=compute([{mes:'2026-06',media:10},{mes:'2026-08',media:0},{mes:'2026-09',media:50},{mes:'2026-11',media:75}],3,new Date('2026-11-15T12:00:00Z'));
 assert.deepEqual(values.map(row=>[row.mes,row.anterior]),[['2026-09',10],['2026-11',0]]);
});
test('empty ranking shows zero real companies and finite percentages',()=>{
 const start=ranking.indexOf('function renderCharts()');
 const body=ranking.slice(start,ranking.indexOf('\nfunction ',start+1));
 const elements=new Map();
 const $=k=>{if(!elements.has(k))elements.set(k,{innerHTML:'',textContent:'',dataset:{},style:{setProperty(){}}});return elements.get(k);};
 new Function('window','$','$$','demoCompanies','verticals','CLASS_COLORS','esc',body+'\nrenderCharts();')({ADTIS_LIVE:true},$,()=>[],[],{V1:'V1'},{},String);
 assert.equal($('#donutNumber').textContent,0);
 assert.match($('#evaluationStatusList').innerHTML,/Sem avaliação<\/span><b>0 /);
 for(const e of elements.values())assert.doesNotMatch(e.innerHTML,/NaN|Infinity/);
});
