import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJSON, stageSnapshot, validateCatalog, validateFollowup, validScheduleDate } from '../shared/disec-governance.mjs';
test('canonical snapshot stable across key order, excludes assignments but covers substantive state',()=>{
 const a=stageSnapshot(4,{data:{n2:{minutes:'ata',updatedAt:'a'}},analysts:['a'],evaluation:{id:'e',payload:{x:1}}});
 const b=stageSnapshot(4,{data:{n2:{updatedAt:'b',minutes:'ata'}},analysts:['b'],evaluation:{payload:{x:1},id:'e'}});
 assert.equal(canonicalJSON(a),canonicalJSON(b));
 assert.notEqual(canonicalJSON(a),canonicalJSON(stageSnapshot(4,{data:{n2:{minutes:'outra'}},evaluation:{id:'e',payload:{x:1}}})));
 assert.throws(()=>stageSnapshot(9,{}));
});
test('catalogs require official discriminated values, real text and boolean status',()=>{
 assert.equal(validateCatalog({kind:'anchor',name:'Demanda real',area:'Saúde',description:'Descrição oficial',active:true}).kind,'anchor');
 for(const p of [{kind:'fake'},{kind:'anchor',name:'a',area:'Saúde',description:'x',active:'true'}]) assert.throws(()=>validateCatalog(p));
});
test('dates reject impossible calendar dates; followup requires evidence and configured appeal window',()=>{
 assert.equal(validScheduleDate('2026-02-30'),false); assert.equal(validScheduleDate('2026-12-14'),true);
 assert.throws(()=>validateFollowup({kind:'appeal',summary:'Solicito revisão fundamentada',evidence:'https://example.org/prova'}, {releasedAt:'2026-01-01',now:'2026-01-17',appealDays:15}));
 assert.equal(validateFollowup({kind:'milestone',summary:'Marco documentado realizado',evidence:'https://example.org/prova',month:6},{releasedAt:'2026-01-01',now:'2026-07-01'}).month,6);
 assert.throws(()=>validateFollowup({kind:'feedback',summary:'Feedback verificável',evidence:'javascript:alert(1)'},{}));
});
