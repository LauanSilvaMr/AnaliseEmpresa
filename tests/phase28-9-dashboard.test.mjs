import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ranking=readFileSync(new URL('../frontend/src/panels/ranking-geral/scripts/ranking.js',import.meta.url),'utf8');

// Compila a Visão Geral React/TypeScript (src/features/overview) uma vez para todos os testes.
const work=resolve(import.meta.dirname,'../work');
await mkdir(work,{recursive:true});
const dir=await mkdtemp(resolve(work,'overview-'));
test.after(()=>rm(dir,{recursive:true,force:true}));
async function compile(entry,name){
 const outfile=resolve(dir,name);
 await build({entryPoints:[resolve(import.meta.dirname,'..',entry)],outfile,bundle:true,format:'esm',platform:'browser',jsx:'automatic',external:['react','react-dom','react/jsx-runtime'],logLevel:'silent'});
 return import(pathToFileURL(outfile).href);
}
const model=await compile('frontend/src/features/overview/model.ts','model.mjs');
const motor=await compile('frontend/src/features/overview/motor.ts','motor.mjs');
const page=await compile('frontend/src/features/overview/OverviewPage.tsx','page.mjs');

function render(dados,real){
 const previous=globalThis.window;
 globalThis.window={ADTIS_LIVE:real,DISEC_DADOS:dados,location:{origin:'http://127.0.0.1'}};
 try{return renderToStaticMarkup(React.createElement(page.OverviewPage));}
 finally{globalThis.window=previous;}
}

test('overview live approval sends to the real analysis panel instead of simulating success',()=>{
 const dados={meta:70,indicadores:{emAnalise:1},avaliacoesPendentes:[{id:'a',startup:'A',concluidaEm:'2000-01-01'}]};
 const acoes=motor.analisarOndeAgir(dados,motor.mesclarRegras(),{resolvidas:[],dispensadas:[]});
 assert.equal(acoes[0].acao.tipo,'aprovar');
 const real=render(dados,true);
 assert.match(real,/Revisar na Central/);
 assert.doesNotMatch(real,/Dados de exemplo|Redefinir demonstração/);
 assert.equal((real.match(/class="adtis-kpi-spark-empty" role="note"/g)??[]).length,4);
 assert.equal(model.modeloIndicadores(dados,[]).pendentes,1);
 const demo=render(undefined,false);
 assert.match(demo,/Dados de exemplo/);
 assert.doesNotMatch(demo,/adtis-kpi-spark-empty/);
});

test('overview does not invent missing notes, time variation or graph lines',()=>{
 const dados={meta:70,indicadores:{startups:{valor:0,variacao:null},indiceMedio:{valor:null,variacao:null}},serie:[]};
 const ind=model.modeloIndicadores(dados,[]);
 assert.equal(ind.indice,'—');assert.equal(ind.indicePill,'—');assert.equal(ind.startupsPill,'—');
 const ev=model.modeloEvolucao(dados,'6m',true);
 assert.equal(ev.nLabel,'0 meses');assert.equal(ev.area,'');assert.equal(ev.faixa,'');assert.equal(ev.linha,'');
 assert.equal(ev.crescimento,'—');assert.equal(ev.contraAnterior,'—');
 assert.equal(model.modeloFunil({etapas:[]}),null);
 assert.equal(model.modeloFunil({etapas:[{id:'triagem',nome:'Triagem',diasMedios:null,entraram:0,avancaram:0}]}),null);
 const html=render(dados,true);
 assert.doesNotMatch(html,/NaN|Infinity|undefined/);
 assert.match(html,/Ainda não há análises suficientes para medir a conversão por etapa/);
});

test('real funnel shows counts and keeps unknown stage time unavailable',()=>{
 const f=model.modeloFunil({etapas:[
  {id:'triagem',nome:'Triagem',diasMedios:null,entraram:4,avancaram:3},
  {id:'auditoria',nome:'Auditoria',diasMedios:null,entraram:3,avancaram:2},
  {id:'revisao',nome:'Revisão',diasMedios:null,entraram:2,avancaram:1}]});
 assert.equal(f.conversao,25);assert.equal(f.inicio,4);assert.equal(f.fim,1);
 assert.deepEqual(f.linhas.map(l=>[l.pct,l.dias,l.gargalo]),[[75,'tempo indisponível',false],[67,'tempo indisponível',false],[50,'tempo indisponível',false]]);
});

test('comparison uses the same calendar month in the preceding window',()=>{
 const values=model.publicationWindow([{mes:'2026-06',media:10},{mes:'2026-08',media:0},{mes:'2026-09',media:50},{mes:'2026-11',media:75}],3,new Date('2026-11-15T12:00:00Z'));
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
