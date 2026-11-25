import test from 'node:test';
import assert from 'node:assert/strict';
import { runPortfolioImpact } from '../server/disec-portfolio-impact.mjs';

const baseline = {weights:{maturity:40,alignment:40,readiness:20},aggregation:{maturity:'weighted',alignment:'weighted',readiness:'weighted'},scale:[{value:0},{value:5}],criteria:['maturity','alignment','readiness'].map(p=>({id:p,pillar:p,weight:100,required:true})),thresholds:{maturity:60,alignment:60}};
const candidate = {...baseline,thresholds:{maturity:70,alignment:65}};
const rows = [
 {evaluationId:'a',methodVersion:3,resultStatus:'PUBLISHED',route:'Converter',pillars:{maturity:65,alignment:80,readiness:75}},
 {evaluationId:'b',methodVersion:3,resultStatus:'PUBLISHED',route:'Converter',pillars:{maturity:70,alignment:65,readiness:75}},
 {evaluationId:'c',methodVersion:4,resultStatus:'PUBLISHED',route:'Converter',pillars:{maturity:65,alignment:80,readiness:75}},
 {evaluationId:'d',methodVersion:3,resultStatus:'IN_REVIEW',route:'Converter',pillars:{maturity:65,alignment:80,readiness:75}},
 {evaluationId:'e',methodVersion:3,resultStatus:'PUBLISHED',route:'Nutrir',pillars:{maturity:65,alignment:80,readiness:75}},
];
const input = {baseVersion:3,baseline,config:candidate,rows,cutoffsOnly:false};

test('runs Python and reconciles the published cohort without altering inputs', async () => {
 const before=JSON.stringify(input);
 const result=await runPortfolioImpact(input);
 assert.equal(result.avaliacoes_comparaveis,2);
 assert.equal(result.avaliacoes_com_mudanca_de_trilha,1);
 assert.equal(result.matriz_trilha_atual_para_simulada.Converter.Desenvolver,1);
 assert.deepEqual(result.registros_excluidos,{outra_versao:1,sem_publicacao:1,trilha_incompativel_com_referencia:1});
 assert.equal(JSON.stringify(input),before);
 assert.equal(result.ha_mudancas_de_calculo_fora_da_simulacao,false);
});

test('refuses changes to score calculation unless cutoffs-only is explicitly accepted',async()=>{
 const config=structuredClone(candidate);config.criteria[0].required=false;
 await assert.rejects(runPortfolioImpact({...input,config}), /IMPACT_REQUIRES_CUTOFFS_ONLY/);
 assert.equal((await runPortfolioImpact({...input,config,cutoffsOnly:true})).ha_mudancas_de_calculo_fora_da_simulacao,true);
});

test('rejects over-limit inputs without silently truncating the portfolio',async()=>{
 await assert.rejects(runPortfolioImpact({...input,rows:Array(10001).fill(rows[0])}),/IMPACT_LIMIT/);
});

test('a numeric score missing from the snapshot is never treated as zero',async()=>{
 const result=await runPortfolioImpact({...input,rows:[{...rows[0],pillars:{maturity:null,alignment:80}}]});
 assert.equal(result.avaliacoes_comparaveis,0);
 assert.equal(result.registros_excluidos.nota_incompleta_ou_invalida,1);
});

test('keeps exact cutoffs and handles concurrent admission limits', async () => {
 const exact={...input,rows:[{...rows[0],pillars:{maturity:69.99999999999999,alignment:65}},{...rows[1],pillars:{maturity:70,alignment:65}}]};
 const first=runPortfolioImpact(exact),second=runPortfolioImpact(exact);
 await assert.rejects(runPortfolioImpact(exact),/IMPACT_BUSY/);
 for (const result of await Promise.all([first,second])) {
   assert.equal(result.matriz_trilha_atual_para_simulada.Converter.Desenvolver,1);
   assert.equal(result.matriz_trilha_atual_para_simulada.Converter.Converter,1);
 }
});

test('criterion reordering is explicitly treated as a calculation change', async () => {
 const config=structuredClone(candidate);config.criteria.reverse();
 await assert.rejects(runPortfolioImpact({...input,config}), /IMPACT_REQUIRES_CUTOFFS_ONLY/);
 const report=await runPortfolioImpact({...input,config,cutoffsOnly:true});
 assert.equal(report.ha_mudancas_de_calculo_fora_da_simulacao,true);
});
