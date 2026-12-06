import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Compila o Panorama analítico React/TypeScript (src/features/analyses) uma vez para todos os testes.
const work=resolve(import.meta.dirname,'../work');
await mkdir(work,{recursive:true});
const dir=await mkdtemp(resolve(work,'analyses-'));
test.after(()=>rm(dir,{recursive:true,force:true}));
async function compile(entry,name){
 const outfile=resolve(dir,name);
 await build({entryPoints:[resolve(import.meta.dirname,'..',entry)],outfile,bundle:true,format:'esm',platform:'browser',jsx:'automatic',external:['react','react-dom','react/jsx-runtime'],logLevel:'silent'});
 return import(pathToFileURL(outfile).href);
}
const model=await compile('frontend/src/features/analyses/panorama.ts','panorama.mjs');
const page=await compile('frontend/src/features/analyses/PanoramaAnalitico.tsx','page.mjs');
const host=await compile('frontend/src/features/analyses/host.ts','host.mjs');
globalThis.window??={};

const now=new Date('2026-12-03T12:00:00Z');
const entry=(id,extra={})=>({id,setor:'Saúde',etapa:0,criadaEm:null,publicadaEm:null,nota:null,...extra});
const render=estado=>renderToStaticMarkup(React.createElement(page.PanoramaConteudo,{estado}));
const testid=(html,id)=>html.match(new RegExp(`data-testid="${id}"[^>]*>([^<]*)<`))?.[1];

test('base autorizada vazia tem contagens zero, sem taxa nem média inventadas',()=>{
 const p=model.montarPanorama([],now);
 assert.equal(p.total,0);assert.equal(p.publicadas,0);assert.equal(p.notaMedia,null);
 assert.equal(model.taxaPublicacao(p),null);
 assert.equal(p.semanas.length,12);assert.ok(p.semanas.every(w=>w.entradas===0&&w.publicadas===0));
 assert.deepEqual(p.etapas.map(e=>e.total),[0,0,0,0]);
 const html=render({status:'pronto',panorama:p});
 assert.equal(testid(html,'analysis-total'),'0');assert.equal(testid(html,'analysis-published'),'0');
 assert.equal(testid(html,'analysis-rate'),'—');assert.equal(testid(html,'analysis-average'),'—');
 assert.doesNotMatch(html,/NaN|Infinity|undefined|cenário de/);
 assert.match(html,/Nenhuma startup cadastrada ainda/);
});

test('publicação válida com nota zero conta e entra na média; etapas seguem a projeção',()=>{
 const p=model.montarPanorama([
  entry('a',{etapa:2,criadaEm:'2026-12-01T10:00:00Z',publicadaEm:'2026-12-02T10:00:00Z',nota:0}),
  entry('b',{etapa:0,criadaEm:'2026-12-01T10:00:00Z'}),
  entry('c',{setor:'Social',etapa:1,criadaEm:'2026-11-25T10:00:00Z'})],now);
 assert.equal(p.total,3);assert.equal(p.publicadas,1);assert.equal(p.notaMedia,0);
 assert.ok(Math.abs(model.taxaPublicacao(p)-100/3)<1e-10);
 assert.deepEqual(p.etapas.map(e=>[e.id,e.total]),[['triagem',1],['auditoria',1],['disec',1],['publicada',0]]);
 assert.deepEqual(p.setores.map(s=>[s.nome,s.total]),[['Saúde',2],['Social',1]]);
 assert.equal(p.semanas.reduce((n,w)=>n+w.entradas,0),3);assert.equal(p.semanas.reduce((n,w)=>n+w.publicadas,0),1);
 const html=render({status:'pronto',panorama:p});
 assert.equal(testid(html,'analysis-total'),'3');assert.equal(testid(html,'analysis-published'),'1');
 assert.equal(testid(html,'analysis-rate'),'33,3%');assert.equal(testid(html,'analysis-average'),'0');
 for(const id of ['analysis-weekly','analysis-sectors','analysis-stages'])assert.match(html,new RegExp(`data-testid="${id}"`));
 assert.match(html,/Em DISEC/);assert.match(html,/Sem comparação mensal/);
 assert.doesNotMatch(html,/NaN|Infinity|undefined|dados de exemplo|cenário de/);
});

test('datas inválidas não viram entradas e a semana fecha em America/Fortaleza',()=>{
 const p=model.montarPanorama([entry('a',{criadaEm:'2026-11-30T02:00:00Z'}),entry('b',{criadaEm:'invalid'})],now);
 assert.equal(p.semanas.at(-1).entradas,0);assert.equal(p.semanas.at(-2).entradas,1);
 assert.equal(p.semanas.at(-1).inicio,'2026-11-30');
});

test('setores além do quarto viram "Outros" e a escala do eixo é redonda',()=>{
 const nomes=['A','A','A','B','B','C','C','D','E','F'];
 const p=model.montarPanorama(nomes.map((setor,i)=>entry(String(i),{setor})),now);
 assert.deepEqual(p.setores.map(s=>[s.nome,s.total]),[['A',3],['B',2],['C',2],['D',1],['Outros',2]]);
 assert.deepEqual(model.escalaY(96),{passo:30,topo:120});
 assert.deepEqual(model.escalaY(0),{passo:1,topo:4});
 assert.equal(model.variacaoSemanal(96,88),9);assert.equal(model.variacaoSemanal(3,0),null);
});

test('não existe cenário de exemplo: espera o sistema, usa dados reais ou a própria fila da prévia',()=>{
 assert.equal(host.lerEstado(undefined,{previa:false,empresas:[]}).status,'carregando');
 assert.match(render({status:'carregando'}),/Carregando panorama autorizado/);
 const real=host.lerEstado([entry('a',{etapa:3,publicadaEm:'2026-12-01T10:00:00Z',nota:90})],{previa:true,empresas:[]},now);
 assert.equal(real.panorama.total,1);assert.equal(real.panorama.publicadas,1);
 const vazia=host.lerEstado(undefined,{previa:true,empresas:[]},now);
 assert.equal(vazia.status,'pronto');assert.equal(vazia.panorama.total,0);
 const fila=host.lerEstado(undefined,{previa:true,empresas:[{id:0,n:'X',s:'Saúde',k:0,o:'',dt:'2026-12-01',f:[0,0,0],lib:0,nota:null,dados:{}}]},now);
 assert.equal(fila.panorama.total,1);assert.equal(fila.panorama.semanas.at(-1).entradas,1);assert.equal(fila.panorama.publicadas,0);
 const html=render(vazia);
 assert.match(html,/Panorama analítico · <span data-testid="analysis-total">0<\/span> startups/);
 assert.doesNotMatch(html,/cenário|1\.000|Terceiro Setor|dados de exemplo/);
});

test('a Central carrega o panorama React gerado e o contrato com live.js',()=>{
 const page=readFileSync(new URL('../frontend/pages/analises.html',import.meta.url),'utf8');
 const live=readFileSync(new URL('../frontend/src/integrations/live.js',import.meta.url),'utf8');
 const scripts=[...page.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(scripts,['/vendor/react.production.min.js','/vendor/react-dom.production.min.js','/src/panels/analises/analises-app.js','/src/integrations/live.js']);
 assert.match(page,/<div id="adtis-central-root"><\/div>/);
 assert.match(readFileSync(new URL('../frontend/src/panels/analises/analises-app.js',import.meta.url),'utf8'),/adtis-central-root/);
 assert.match(live,/window\.ADTIS_PANORAMA_DADOS=panoramaEntries\(companies\)/);
 assert.match(live,/dispatchEvent\(new Event\('adtis:panorama-dados'\)\)/);
 assert.doesNotMatch(live,/analysis-panorama\.js/);
});
