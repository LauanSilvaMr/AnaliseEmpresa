import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioImpactPanel } from '../frontend/src/admin/portfolio-impact.js';
const createNode=(tag,text,className)=>({tag,text,className,children:[],value:'',checked:false,append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;this.text='';},setAttribute(){}});
const label=(text,field)=>{const n=createNode('label',text);n.append(field);return n;};
const section=text=>createNode('section',text);
const table=()=>{const container=createNode('table');return {container,add:values=>container.append(createNode('tr',values.join(' ')))};};
const find=(node,tag)=>node.tag===tag?node:node.children.map(n=>find(n,tag)).find(Boolean);
const allText=n=>[n.text,...n.children.map(allText)].filter(Boolean).join(' ');
const response={registros_lidos:2,avaliacoes_comparaveis:1,avaliacoes_com_mudanca_de_trilha:1,avaliacoes_sem_mudanca_de_trilha:0,registros_excluidos:{outra_versao:1},matriz_trilha_atual_para_simulada:{Converter:{Desenvolver:1}},ha_mudancas_de_calculo_fora_da_simulacao:true};
const setup=simulate=>createPortfolioImpactPanel({node:createNode,label,section,comparisonTable:table,versions:[{version:3},{version:2}],baseVersion:3,getProposal:()=>({name:'Proposta'}),simulate});

test('portfolio panel sends explicit reference and renders counts, matrix and partial-mode warning',async()=>{
 const calls=[];const {panel}=setup(async payload=>{calls.push(payload);return response;});
 find(panel,'textarea').value='Justificativa sintética';
 await find(panel,'form').onsubmit({preventDefault(){}});
 assert.deepEqual(calls[0],{baseVersion:3,config:{name:'Proposta'},filters:{q:'',sector:'',since:'',until:''},cutoffsOnly:false,reason:'Justificativa sintética'});
 const text=allText(panel);assert.match(text,/Comparáveis: 1/);assert.match(text,/Mudam de trilha: 1/);assert.match(text,/Somente os cortes/);assert.match(text,/Outra versão: 1/);
});

test('changing selection invalidates in-flight result',async()=>{
 let resolve;const {panel,clear}=setup(()=>new Promise(r=>{resolve=r;}));
 const pending=find(panel,'form').onsubmit({preventDefault(){}});clear();resolve(response);await pending;
 assert.doesNotMatch(allText(panel),/Comparáveis: 1/);
});
