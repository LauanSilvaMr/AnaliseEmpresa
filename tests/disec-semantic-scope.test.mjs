import test from 'node:test';
import assert from 'node:assert/strict';
import { simulatePublishedPortfolio } from '../server/disec-portfolio-api.mjs';
import { createPortfolioImpactPanel } from '../frontend/src/admin/portfolio-impact.js';

const base = {weights:{maturity:40,alignment:40,readiness:20},scale:[{value:0,label:'Ausente'},{value:5,label:'Comprovado'}],criteria:['maturity','alignment','readiness'].map(p=>({id:p,pillar:p,name:p,guidance:'Prova',required:true,weight:100})),thresholds:{maturity:60,alignment:60}};
const actor={v2:true,id:'synthetic'};
const simulate=(config,baseline=base)=>simulatePublishedPortfolio(actor,{baseVersion:3,config},{
 validateMethod:m=>m, project:r=>r, filter:r=>r,
 transaction:async (a,fn)=>fn({query:async(sql)=>({rows:sql.includes('disec_method')?[{config:baseline}]:sql.includes('ranking_source')?[{items:[]}]:[]})}),
 engine:async()=>({ha_mudancas_de_calculo_fora_da_simulacao:false})
});

test('cutoffs alone have no detected semantic change',async()=>{
 const result=await simulate({...base,thresholds:{maturity:70,alignment:60}});
 assert.equal(result.evidenceReview,'NO_CHANGE_DETECTED');
});
test('changes to scale labels and guidance require evidence review independently of arithmetic',async()=>{
 for(const edit of [m=>m.scale[1].label='Protótipo',m=>m.criteria[0].guidance='Outra prova',m=>m.criteria[0].required=false]){
  const config=structuredClone(base);edit(config);
  const result=await simulate(config);
  assert.equal(result.evidenceReview,'REQUIRED');assert.equal(result.ha_mudancas_de_calculo_fora_da_simulacao,false);
 }
});
test('missing historical semantic fields never imply equivalence',async()=>{
 const legacy=structuredClone(base);delete legacy.criteria[0].guidance;
 assert.equal((await simulate(base,legacy)).evidenceReview,'UNDETERMINED');
});
test('criterion reordering or numeric weights alone do not change meaning',async()=>{
 const config=structuredClone(base);config.criteria.reverse();config.criteria[0].weight=90;
 assert.equal((await simulate(config)).evidenceReview,'NO_CHANGE_DETECTED');
});
const node=(tag,text)=>({tag,text,children:[],value:'',checked:false,append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;this.text='';},setAttribute(){}});
const find=(n,tag)=>n.tag===tag?n:n.children.map(x=>find(x,tag)).find(Boolean);
const allText=n=>[n.text,...n.children.map(allText)].filter(Boolean).join(' ');
async function render(evidenceReview){
 const {panel}=createPortfolioImpactPanel({node,label:(s,x)=>{const n=node('label',s);n.append(x);return n;},section:s=>node('section',s),comparisonTable:()=>({container:node('table'),add(){}}),versions:[{version:3}],baseVersion:3,getProposal:()=>base,simulate:async()=>({evidenceReview,registros_lidos:0,avaliacoes_comparaveis:0,avaliacoes_com_mudanca_de_trilha:0,avaliacoes_sem_mudanca_de_trilha:0})});
 await find(panel,'form').onsubmit({preventDefault(){}});return allText(panel);
}
test('panel warns about semantic change and unknown legacy response',async()=>{
 assert.match(await render('REQUIRED'),/Revalide as evidências históricas/);
 assert.match(await render(undefined),/Equivalência das evidências não verificada/);
 assert.doesNotMatch(await render('NO_CHANGE_DETECTED'),/Revalide as evidências históricas|Equivalência das evidências não verificada/);
});
