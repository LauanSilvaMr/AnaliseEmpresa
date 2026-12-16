import test from 'node:test';
import assert from 'node:assert/strict';
import { runPortfolioImpact } from '../server/disec-portfolio-impact.mjs';

const baseline = {model:'meta4',weights:{maturity:40,alignment:40,readiness:20},evidenceAboveScore:3,scale:[{value:1},{value:2},{value:3},{value:4},{value:5}],criteria:['maturity','alignment','readiness'].map(p=>({id:p,pillar:p,weight:100,required:true})),thresholds:{maturity:60,alignment:60}};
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

test('recalculates a weighted criterion from checked marks and excludes missing or irreproducible results', async () => {
 const reference=structuredClone(baseline);
 reference.scale=[0,1,3,5].map(value=>({value}));
 reference.criteria[0].weight=50;
 reference.criteria.unshift({...reference.criteria[0],id:'additional'});
 const config=structuredClone(reference);
 config.criteria[0].weight=75;config.criteria[1].weight=25;
 const values={additional:1,maturity:5,alignment:3,readiness:3};
 const criteria=Object.entries(values).map(([id,value])=>({id,value,evidence:true}));
 const company={...rows[0],sector:'Sintético',vertical:'V4',pillars:{maturity:60,alignment:60,readiness:60},criteria};
 const report=await runPortfolioImpact({baseVersion:3,baseline:reference,config,advanced:true,rows:[
  company,{...company,evaluationId:'missing',criteria:criteria.slice(1)},
  {...company,evaluationId:'incompatible',pillars:{...company.pillars,maturity:61}},
 ]});
 assert.equal(report.avaliacoes_comparaveis,1);
 assert.equal(report.avaliacoes_com_mudanca_de_nota,1);
 assert.deepEqual(report.registros_excluidos,{criterios_sem_evidencia_comparavel:1,notas_historicas_nao_reproduzidas:1});
 assert.equal(report.matriz_trilha_atual_para_simulada.Converter.Desenvolver,1);
 assert.equal(report.grupos.vertical[0].nome,'V4');
 assert.deepEqual(report.mudancas[0],{id:'a',trilha_atual:'Converter',trilha_simulada:'Desenvolver',nota_atual:60,nota_simulada:52,variacao:-8});
 const changed=await runPortfolioImpact({baseVersion:3,baseline:reference,config,advanced:true,semanticChange:true,rows:[company]});
 assert.deepEqual(changed.registros_excluidos,{metodologia_sem_equivalencia:1});
});

test('calculation ignores unrelated keys and Meta 4 normalization keeps fractional weights inside 0..100', async () => {
 const extended=structuredClone(baseline);
 extended.ignored='another setting';
 const compatibility=await runPortfolioImpact({...input,config:extended,advanced:true,cutoffsOnly:true,rows:[]});
 assert.equal(compatibility.ha_mudancas_de_calculo_fora_da_simulacao,false);
 const config=structuredClone(baseline);
 config.criteria.splice(0,1,...[19.75,22.13,36.85,1.85,19.42].map((weight,i)=>({pillar:'maturity',required:true,id:'criterion-'+i,weight})));
 const reference=structuredClone(config);
 reference.evidenceAboveScore=4;
 const company={...rows[0],pillars:{maturity:100,alignment:100,readiness:100},score:100,
  criteria:config.criteria.map(({id})=>({id,value:5,evidence:true}))};
 const report=await runPortfolioImpact({baseVersion:3,baseline:reference,config,advanced:true,rows:[company]});
 // (5−1)/4 × peso / Σpesos: numerador e denominador idênticos → exatamente 100, sem sair do intervalo.
 assert.deepEqual(report.registros_excluidos,{});
 assert.equal(report.avaliacoes_comparaveis,1);
});
