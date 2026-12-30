import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Compila o modelo e o Panorama da Central (src/features/analyses) uma vez para todos os testes.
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
const fluxo=await compile('frontend/src/features/analyses/lib.ts','lib.mjs');
const view=await compile('frontend/src/features/analyses/components/Panorama.tsx','view.mjs');
const host=await compile('frontend/src/features/analyses/host.ts','host.mjs');
globalThis.window??={};

// 03/12/2026 09:00 em Fortaleza (UTC−3).
const agora=new Date('2026-12-03T12:00:00Z');
const entrada=(id,extra={})=>({id,setor:'Saúde',etapa:0,criadaEm:null,publicadaEm:null,nota:null,...extra});
const empresa=(id,extra={})=>({id,realId:'r'+id,analysisId:'a'+id,analysisState:'EM_AUDITORIA',publicationStatus:'NOT_PUBLISHED',documentType:'CNPJ',n:'E'+id,s:'Saúde',o:'',dt:'',desde:null,nota:null,dados:{},_real:true,...extra});
const testid=(html,id)=>html.match(new RegExp(`data-testid="${id}"[^>]*>([^<]*)<`))?.[1];
const renderizar=(empresas,datas)=>{
 const todas=empresas.map(e=>fluxo.linha(e,new Map(),[],agora));
 return renderToStaticMarkup(React.createElement(view.Panorama,{todas,r:fluxo.resumir(todas),datas,agora}));
};

test('base autorizada vazia: contagens zero, sem taxa nem média inventadas',()=>{
 const html=renderizar([],[]);
 assert.equal(testid(html,'analysis-total'),'0');
 assert.equal(testid(html,'analysis-published'),'0');
 assert.equal(testid(html,'analysis-rate'),'—');
 assert.equal(testid(html,'analysis-average'),'—');
 assert.match(html,/Nenhuma startup no fluxo/);
 assert.doesNotMatch(html,/Carlos Lima|Agricultura e agronegócio|cenário|dados de exemplo/);
});

test('publicação válida com nota zero conta na taxa e na média; o funil tem as 8 etapas',()=>{
 const html=renderizar([
  empresa(1,{analysisState:'PUBLICADA',publicationStatus:'PUBLISHED',nota:0}),
  empresa(2,{analysisState:'PUBLICADA',publicationStatus:'PUBLISHED',nota:80}),
  empresa(3),empresa(4,{analysisState:'CONCLUIDA'}),
 ],[]);
 assert.equal(testid(html,'analysis-total'),'4');
 assert.equal(testid(html,'analysis-published'),'2');
 assert.equal(testid(html,'analysis-rate'),'50,0%');
 assert.equal(testid(html,'analysis-average'),'40');
 for(const etapa of ['Dados','N1','Agenda','N2 · DISEC','Revisão','Validação','Confirmação','Publicação'])assert.match(html,new RegExp(`<span>${etapa}</span>`));
 assert.match(html,/Aguardando confirmação<b>1<\/b>/);
});

test('ritmo por dia do mês e por hora em America/Fortaleza; o futuro fica vazio',()=>{
 const dados=[
  entrada('a',{criadaEm:'2026-12-01T02:30:00Z'}), // 30/11 23:30 em Fortaleza
  entrada('b',{criadaEm:'2026-12-02T13:10:00Z',publicadaEm:'2026-12-03T11:59:00Z'}),
  entrada('c',{criadaEm:'data inválida',publicadaEm:''}),
 ];
 const dez=model.serieMensal(dados,2026,11,agora);
 assert.equal(dez.entradas.length,31);
 assert.deepEqual(dez.entradas.slice(0,4),[0,1,0,null]);
 assert.deepEqual(dez.publicadas.slice(0,4),[0,0,1,null]);
 const nov=model.serieMensal(dados,2026,10,agora);
 assert.equal(nov.entradas[29],1,'a entrada das 23:30 de Fortaleza conta em 30/11');
 const dia=model.serieDiaria(dados,2026,11,2,agora);
 assert.equal(dia.entradas[10],1);assert.equal(model.soma(dia.entradas),1);
 const hoje=model.serieDiaria(dados,2026,11,3,agora);
 assert.equal(hoje.publicadas[8],1);assert.equal(hoje.entradas[10],null,'hora futura não vira zero');
 assert.equal(model.variacao(3,0),null);assert.equal(model.variacao(3,2),50);
 assert.deepEqual(model.periodoAnterior(dados,2026,11,3,agora),{entradas:0,publicadas:0},'mesmo período: 1 a 3 de novembro');
 assert.deepEqual(model.periodoAnterior(dados,2026,11,30,agora),{entradas:1,publicadas:0});
});

test('setores além do quinto viram "Outros"',()=>{
 const {lista,distintos}=model.setores(['A','A','B','C','D','E','F','G',''].map(s=>({s})));
 assert.equal(distintos,8);
 assert.deepEqual(lista.map(s=>s.nome),['A','B','C','D','E','Outros']);
 assert.deepEqual(lista.at(-1).agrupados,['F','G','Setor não informado']);
 assert.equal(lista.at(-1).total,3);
});

test('não existe cenário de exemplo: espera o sistema, usa as datas reais ou a própria fila da prévia',()=>{
 assert.equal(host.lerDatas(undefined,{previa:false,empresas:[]}),null);
 const reais=[entrada('x',{criadaEm:'2026-12-01T12:00:00Z'})];
 assert.equal(host.lerDatas(reais,{previa:true,empresas:[]}),reais);
 const fila=host.lerDatas(undefined,{previa:true,empresas:[{id:0,n:'X',s:'Saúde',o:'',dt:'2026-12-01',desde:null,nota:null,dados:{}}]});
 assert.equal(fila.length,1);assert.equal(fila[0].publicadaEm,null);
 assert.equal(model.serieMensal(fila,2026,11,agora).entradas[0],1);
 assert.match(renderizar([],null),/Carregando as datas do servidor/);
});

test('a Central carrega o React gerado e o contrato com live.js',()=>{
 const page=readFileSync(new URL('../frontend/pages/analises.html',import.meta.url),'utf8');
 const live=readFileSync(new URL('../frontend/src/integrations/live.js',import.meta.url),'utf8');
 const scripts=[...page.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(scripts,['/vendor/react.production.min.js','/vendor/react-dom.production.min.js','/src/panels/analises/analises-app.js','/src/integrations/live.js']);
 assert.match(page,/<div id="adtis-central-root"><\/div>/);
 assert.match(readFileSync(new URL('../frontend/src/panels/analises/analises-app.js',import.meta.url),'utf8'),/adtis-central-root/);
 assert.match(live,/window\.ADTIS_PANORAMA_DADOS=panoramaEntries\(companies\)/);
 assert.match(live,/dispatchEvent\(new Event\('adtis:panorama-dados'\)\)/);
 assert.match(live,/documentType:s\.documentType\|\|null,intakeOrigin:s\.intakeOrigin\|\|null/);
});
