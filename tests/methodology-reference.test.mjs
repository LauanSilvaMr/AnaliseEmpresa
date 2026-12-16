import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

test('o painel React preserva estrutura e controles do HTML de referência',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'methodology-reference-'));
 try{
  const output=join(dir,'view.mjs');
  await build({entryPoints:['frontend/src/features/methodology/ReferenceView.tsx'],outfile:output,bundle:true,format:'esm',platform:'node',jsx:'automatic',external:['react','react/jsx-runtime'],logLevel:'silent',nodePaths:[resolve('node_modules')]});
  // Resolve React from this project, even though the temporary bundle is outside it.
  const code=await import('node:fs/promises').then(fs=>fs.readFile(output,'utf8'));
  await import('node:fs/promises').then(fs=>fs.writeFile(output,code.replaceAll('from "react/jsx-runtime"',`from "${resolve('node_modules/react/jsx-runtime.js')}"`)));
  const {ReferenceView}=await import(pathToFileURL(output).href);
  const html=renderToStaticMarkup(React.createElement(ReferenceView));
  for(const id of ['perg','qcount','nq','nc','nw','fp','fq','ps','qtab','pager','vetores','pesos-card','histcard','simExtra','kpi-cells','hexcard','concl-card','syscut','pubModal','pubjust','pubchk','pubgo'])assert.ok(html.includes(`id="${id}"`),`controle ausente: ${id}`);
  assert.equal((html.match(/class="faixa"/g)||[]).length,4);
  assert.ok(html.includes('Mapa de influência'));
  assert.ok(html.includes('Reativos de diagnóstico'));
  assert.ok(html.includes('Cenários rápidos · não são salvos'));
  assert.ok(html.includes('Mostrar'));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('a publicação preserva histórico e arquivamento, e mantém o cálculo compatível',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'methodology-bridge-'));
 try{
  const output=join(dir,'bridge.mjs');
  await build({entryPoints:['frontend/src/features/methodology/bridge.ts'],outfile:output,bundle:true,format:'esm',platform:'node',logLevel:'silent'});
  const {methodFromDraft,initialFromMethod}=await import(pathToFileURL(output).href);
  const {defaultMethod,validateMethod}=await import('../shared/disec-method.mjs');
  const base=structuredClone(defaultMethod);
  const weights={'Tecnologia':10,'Tração':10,'Equipe':7,'Regulatório e PI':8,'Capital':5,'Verticais estratégicas':12,'Sinergia com a âncora':10,'Impacto no SUS':8,'Persona estratégica':5,'Território':5,'Intenção declarada':10,'Agenda':5,'Decisor envolvido':5};
  const q=(code,a)=>({code,p:'mat',c:'Tecnologia',oc:'Tecnologia',t:'Pergunta de investigação?',ot:'Pergunta de investigação?',w:5,o:5,a});
  const draft={weights:{mat:40,ali:40,pro:20},questions:[q('Q01',false),q('Q02',true)],cut:70,rules:{},criterionWeights:weights};
  const saved=methodFromDraft(base,draft);
  assert.deepEqual(base,defaultMethod);
  assert.equal(saved.criteria[0].questions.length,1);
  assert.equal(saved.criteria[0].weight,25);
  assert.equal(saved.thresholds.alignment,70);
  assert.equal(initialFromMethod(saved).questions.length,2);
  assert.equal(saved.technicalPanel.questions[1].a,true);
  assert.deepEqual(validateMethod(saved),saved);
  assert.deepEqual(methodFromDraft(base,{...draft,weights:{mat:30,ali:50,pro:20}}).weights,{maturity:30,alignment:50,readiness:20});
  assert.throws(()=>methodFromDraft(base,{...draft,weights:{mat:30,ali:50,pro:30}}),/somar 100%/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
