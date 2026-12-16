import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyResult,runCommand,checkPlan} from '../scripts/server-check-core.mjs';
test('não aprova processo com falha, timeout ou testes ignorados',()=>{
 assert.equal(classifyResult({code:0}),'OK');
 assert.equal(classifyResult({code:1}),'FALHOU');
 assert.equal(classifyResult({code:0,timedOut:true}),'FALHOU');
 assert.equal(classifyResult({code:0,output:'# skipped 8'}),'AVISO');
 assert.equal(classifyResult({code:0,output:'# skipped 0'}),'OK');
 assert.equal(classifyResult({code:0,output:'--- SKIP: TestDatabase'}),'AVISO');
});
test('executa subprocesso real e mantém código de saída',async()=>{
 const r=await runCommand(process.execPath,['-e','console.log("synthetic");process.exitCode=3']);
 assert.equal(r.code,3);assert.match(r.output,/synthetic/);
});
test('encerra verificação travada dentro do prazo',async()=>{
 const r=await runCommand(process.execPath,['-e','setInterval(()=>{},1000)'],{timeoutMs:100});
 assert.equal(r.timedOut,true);assert.equal(classifyResult(r),'FALHOU');
});
test('completo deduplica aliases e rápido não executa testes nem migrações',()=>{
 const scripts={'test:email:isolated':'node isolated --email','test:isolated':'node isolated --email','db:migrate':'node migrate'};
 const quick=checkPlan('quick',scripts);assert.ok(quick.every(c=>!c.script.startsWith('test')&&!c.script.includes('migrate')));
 const complete=checkPlan('complete',scripts);assert.equal(complete.filter(c=>c.script?.endsWith(':isolated')).length,1);
 assert.ok(!complete.some(c=>c.script==='db:migrate'));
});
test('diagnóstico funcional verifica os dois projetos TypeScript',()=>{
 const plan=checkPlan('full',{});
 assert.ok(plan.some(c=>c.script==='frontend:typecheck'));
 assert.ok(plan.some(c=>c.script==='web-analytics:typecheck'));
});
