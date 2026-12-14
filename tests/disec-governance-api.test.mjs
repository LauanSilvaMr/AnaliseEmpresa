import test from 'node:test';
import assert from 'node:assert/strict';
import { hashSnapshot,assertSignedStage,assertStageEditable,assertScheduleAcceptance,termPDF,handleDisecGovernance } from '../server/disec-governance-api.mjs';
import { stageSnapshot } from '../shared/disec-governance.mjs';
const snapshot=stageSnapshot(4,{data:{n2:{minutes:'Ata real'}},evaluation:{id:'e',method_version:'v',payload:{scores:[4]}}});
const cFor=rows=>({query:async()=>({rows})});
test('term gate rejects missing, revoked and stale snapshot while matching persisted hash passes',async()=>{
 await assert.rejects(assertSignedStage(cFor([]),'a',4,snapshot),e=>e.code==='PHASE_TERM_REQUIRED');
 const c=cFor([{snapshot_hash:hashSnapshot(snapshot)}]);assert.equal(await assertSignedStage(c,'a',4,snapshot),true);
 await assert.rejects(assertSignedStage(c,'a',4,{...snapshot,data:{n2:{minutes:'Alterada'}}}),e=>e.code==='PHASE_TERM_REQUIRED');
 await assert.rejects(assertStageEditable(c,'a',4),e=>e.code==='PHASE_SIGNED');
 assert.equal(await assertStageEditable(c,'a',4,snapshot),true);
 assert.equal(await assertStageEditable(cFor([]),'a',4),true);
});
test('term hash stable on completion metadata but includes source evidence dates',()=>{
 const draft=stageSnapshot(4,{data:{n2:{minutes:'Ata',consultas:[{em:'2026-12-14'}]}},evaluation:{id:'e',method_version:'v',payload:{x:1}}});
 const final=stageSnapshot(4,{data:{n2:{minutes:'Ata',consultas:[{em:'2026-12-14'}],nota:80,notaGeral:90,rota:'x',avaliacao:'e'}},evaluation:{id:'e',methodVersion:'v',payload:{x:1},completed_at:'now',result:{complete:true}}});
 assert.equal(hashSnapshot(draft),hashSnapshot(final));
 final.data.n2.consultas[0].em='2026-12-15';assert.notEqual(hashSnapshot(draft),hashSnapshot(final));
});
test('schedule acceptance is bound to analysis, company, id and exact date',async()=>{
 let args;const c={query:async(_,a)=>{args=a;return {rows:[{id:a[0]}]};}};
 const values={analysisId:'a',startupId:'s',acceptanceId:'a0000000-0000-4000-8000-000000000000',date:'2026-12-15'};
 await assertScheduleAcceptance(c,values);assert.deepEqual(args,[values.acceptanceId,'a','s','2026-12-15']);
 await assert.rejects(assertScheduleAcceptance(cFor([]),values),e=>e.code==='SCHEDULE_ACCEPTANCE_REQUIRED');
});
test('PDF uses valid byte offsets, includes acknowledgment and full snapshot across pages',()=>{
 const bytes=termPDF({id:'t',stage:4,signed_by:'ator',signed_at:'2026-12-14',snapshot_hash:hashSnapshot(snapshot),snapshot:{...snapshot,long:'conteúdo'.repeat(1000)}});
 const pdf=bytes.toString();assert.ok(pdf.startsWith('%PDF-1.4'));assert.match(pdf,/Sem certificacao gov.br/);assert.match(pdf,/\/Count [2-9]/);
 const start=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(bytes.subarray(start,start+4).toString(),'xref');
 const entries=pdf.slice(start).split('\n').slice(3).filter(x=>/^\d{10} 00000 n/.test(x));entries.forEach((entry,i)=>assert.equal(bytes.subarray(Number(entry.slice(0,10)),Number(entry.slice(0,10))+`${i+1} 0 obj`.length).toString(),`${i+1} 0 obj`));
});
test('handler refuses anonymous governance routes before database access',async()=>{
 await assert.rejects(handleDisecGovernance({path:'/api/disec/catalogs',req:{method:'GET'},actor:{}}),e=>e.code==='SESSION_REQUIRED');
 assert.equal(await handleDisecGovernance({path:'/unrelated'}),false);
});
