import test from 'node:test';import assert from 'node:assert/strict';import {canCompany,profilePatch,visibleNotifications} from '../frontend/src/portal/portal.js';
test('enterprise permissions are scoped to active company',()=>{const s={activeContext:{type:'ENTERPRISE',startupId:'A'},capabilities:[{action:'enterprise.workflow.write',context:'ENTERPRISE',scope:{type:'STARTUP',id:'A'}}]};assert.equal(canCompany(s,'enterprise.workflow.write','A'),true);assert.equal(canCompany(s,'enterprise.workflow.write','B'),false);assert.equal(canCompany({...s,activeContext:{type:'INTERNAL',startupId:'A'}},'enterprise.workflow.write','A'),false);});
test('profile sends only changed readable writable catalog fields',()=>{const p={fields:{name:{read:true,write:true},city:{read:true,write:false},email:{read:true,write:true}},data:{name:'Empresa',city:'Fortaleza',email:'a@example.invalid'}};assert.deepEqual(profilePatch(p,{name:' Empresa B ',city:'Outra',email:'a@example.invalid',unknown:'x'}),{name:'Empresa B'});});
test('company notification projection excludes other-company items',()=>{assert.deepEqual(visibleNotifications([{id:1,startup_reference:'A'},{id:2,startup_reference:'B'},{id:3,startup_reference:null}],'A').map(n=>n.id),[1,3]);});

import {profileFields as browserFields} from '../frontend/src/portal/profile-fields.js';
import {profileFields as canonicalFields} from '../shared/enterprise-profile.mjs';
test('frontend profile catalog stays synchronized with backend validation',()=>assert.deepEqual(browserFields,canonicalFields));

import {documentActions,taskActions} from '../frontend/src/portal/portal.js';
test('document submission requires uploaded evidence and supports correction',()=>{assert.deepEqual(documentActions({state:'REQUESTED',evidence:[]},true),['upload']);assert.deepEqual(documentActions({state:'CORRECTION',evidence:[{id:'a'}]},true),['upload','SENT']);assert.deepEqual(documentActions({state:'APPROVED',evidence:[{}]},true),[]);assert.deepEqual(documentActions({state:'REQUESTED'},false),[]);});
test('assigned task actions follow evidence and plan state',()=>{const p={state:'ACTIVE'},t={assigned_to:'a',state:'OPEN',requires_evidence:true};assert.deepEqual(taskActions(p,t,'a',true),['DOING','upload']);assert.deepEqual(taskActions(p,{...t,evidence:[{}]},'a',true),['DOING','upload','REVIEW']);assert.deepEqual(taskActions(p,{...t,requires_evidence:false},'a',true),['DOING','DONE']);assert.deepEqual(taskActions(p,t,'b',true),[]);assert.deepEqual(taskActions({state:'COMPLETED'},t,'a',true),[]);});

import {fieldGrantRequest} from '../frontend/src/portal/portal.js';
test('profile field delegation cannot expand manager permissions or expiration',()=>{const now=Date.parse('2026-11-23T00:00:00Z');const session={actor:{id:'manager'},activeContext:{type:'ENTERPRISE',startupId:'A'},capabilities:[{action:'enterprise.collaborator.manage',context:'ENTERPRISE',scope:{type:'STARTUP',id:'A'}}],assignments:[{id:'parent',role:'GESTOR_STARTUP',context:'ENTERPRISE',startupId:'A',actions:['enterprise.collaborator.manage'],expiresAt:'2026-12-31T00:00:00Z'}]};const args={session,member:{id:'other',active:true},profile:{fields:{name:{read:true,write:false}}},fields:['name'],parentId:'parent',expiresAt:'2026-12-01T00:00:00Z'};assert.deepEqual(fieldGrantRequest(args,now).operations,['read']);assert.throws(()=>fieldGrantRequest({...args,write:true},now));assert.throws(()=>fieldGrantRequest({...args,expiresAt:'2027-01-01T00:00:00Z'},now));assert.throws(()=>fieldGrantRequest({...args,member:{id:'manager',active:true}},now));});

import {createMessageSync,createMessageAttempt} from '../frontend/src/portal/message-sync.js';
test('message refresh serializes reads, pauses hidden tabs and stops on authorization loss or navigation',async()=>{
 await (async (fn,assert)=>{
 const timers=new Map(),calls=[],received=[],errors=[];let seq=0,visible=true;
 const schedule=(f,ms)=>{timers.set(++seq,{f,ms});return seq},cancel=id=>timers.delete(id);
 const read=signal=>new Promise((resolve,reject)=>calls.push({signal,resolve,reject}));
 const sync=fn({read,onItems:x=>received.push(x),onError:(e,fatal)=>errors.push([e.status,fatal]),visible:()=>visible,schedule,cancel});
 const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 const next=()=>{const [id,t]=timers.entries().next().value;timers.delete(id);t.f();return t.ms};
 sync.refresh();await tick();sync.refresh();sync.refresh();await tick();assert(calls.length===1,'single active request');
 calls[0].resolve([{id:'a'}]);await tick();assert(calls.length===2,'queued refresh');
 calls[1].resolve([{id:'b'}]);await tick();assert(received.length===2&&timers.size===1,'results and timer');
 visible=false;assert(next()===5000,'5 second interval');await tick();assert(calls.length===2&&timers.size===1,'hidden tab pauses');
 visible=true;next();await tick();assert(calls.length===3,'resume');
 calls[2].reject(Object.assign(Error('rate'),{status:429}));await tick();assert([...timers.values()][0].ms===60000,'rate limit delay');
 next();await tick();calls[3].reject(Object.assign(Error('revoked'),{status:403}));await tick();assert(timers.size===0&&errors.at(-1)[1]===true,'revoked access stops');
 sync.refresh();await tick();assert(calls.length===4,'cannot restart stopped poll');
 const other=fn({read,onItems:x=>received.push(x),schedule,cancel});other.refresh();await tick();other.stop();assert(calls[4].signal.aborted,'abort pending read');calls[4].resolve([{id:'late'}]);await tick();assert(received.length===2&&timers.size===0,'ignore stale response');
})(createMessageSync,(ok,message)=>assert.ok(ok,message));
});

test('mensagem não confirmada reutiliza chave até mudança de texto ou confirmação',()=>{const ck=(ok,msg)=>assert.ok(ok,msg);(create=>{let n=0;const state=create(()=>String(++n));ck(state.keyFor('a')==='1','first');ck(state.keyFor('a')==='1','retry');ck(state.keyFor('b')==='2','changed body');state.confirm();ck(state.keyFor('b')==='3','after confirmation');})(createMessageAttempt);});

import {portalNotificationTab,accountDownload} from '../frontend/src/portal/portal.js';
test('portal notification destinations are authorized for the selected company and downloads carry its selected account',()=>{
 const s={activeContext:{type:'ENTERPRISE',startupId:'a'},capabilities:[{action:'enterprise.document.read',context:'ENTERPRISE',scope:{type:'STARTUP',id:'a'}}]};
 assert.equal(portalNotificationTab({kind:'document',startup_reference:'a'},s),'documents');
 assert.equal(portalNotificationTab({kind:'document',startup_reference:'b'},s),null);
 assert.equal(portalNotificationTab({kind:'result',startup_reference:'a'},s),null);
 assert.equal(portalNotificationTab({kind:'account'},s),null);
 assert.equal(accountDownload('file-id','slot'),'/api/files/file-id?account=slot');
});

import {portalOverviewSummary} from '../frontend/src/portal/portal.js';
test('portal overview uses only current authorized published classification and actionable records',()=>{
 const id='a',session={activeContext:{type:'ENTERPRISE',startupId:id},capabilities:['enterprise.results.read','enterprise.workflow.read','enterprise.document.read'].map(action=>({action,context:'ENTERPRISE',scope:{type:'STARTUP',id}}))};
 const data={company:{id},results:[{published_at:'2026-11-21T00:00:00Z',snapshot:{route:'Converter',score:60}},{published_at:'2026-11-20T00:00:00Z',snapshot:{route:'Nutrir',score:10}}],plans:[{route:'Nutrir',state:'ACTIVE',tasks:[{id:'t',state:'OPEN',due_at:'2026-11-20T00:00:00Z'},{id:'done',state:'DONE',due_at:'2026-11-20T00:00:00Z'}]}],documents:[{state:'CORRECTION'},{state:'APPROVED'}]};
 const result=portalOverviewSummary(session,data,Date.parse('2026-11-24T00:00:00Z'));
 assert.equal(result.route,'Converter');assert.equal(result.score,60);assert.equal(result.overdueTasks,1);assert.equal(result.pendingDocuments,1);
 assert.equal(portalOverviewSummary(session,{...data,results:[]}).route,null);
 assert.equal(portalOverviewSummary({...session,capabilities:[]},data).route,null);
 assert.equal(portalOverviewSummary(session,{...data,company:{id:'b'}}),null);
 assert.equal(portalOverviewSummary(session,{...data,results:[{published_at:'2026-11-21T00:00:00Z',snapshot:{route:'Em avaliação',score:48}}]}).route,null);
});

test('Portal mostra a etapa autorizada e mantém o último resultado durante reavaliação',()=>{
 const id='company-1';
 const data={company:{id},evaluationStage:'IN_EVALUATION',results:[{id:'release',published_at:'2026-11-20T00:00:00Z',snapshot:{route:'Converter',score:60,recommendation:'Recomendação publicada da versão DISEC.'}}]};
 const session={activeContext:{type:'ENTERPRISE',startupId:id},capabilities:[{action:'enterprise.results.read',context:'ENTERPRISE',scope:{type:'STARTUP',id}}]};
 assert.equal(portalOverviewSummary(session,data).evaluationStage,'IN_EVALUATION');
 assert.equal(portalOverviewSummary(session,data).route,'Converter');
 assert.equal(portalOverviewSummary(session,data).recommendation,'Recomendação publicada da versão DISEC.');
 assert.equal(portalOverviewSummary({...session,capabilities:[]},data).recommendation,null);
 assert.equal(portalOverviewSummary({...session,capabilities:[]},data).evaluationStage,null);
 assert.equal(portalOverviewSummary(session,{...data,evaluationStage:'PRIVATE_INTERNAL_DETAIL'}).evaluationStage,null);
});
