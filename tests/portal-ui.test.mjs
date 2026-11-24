import test from 'node:test';import assert from 'node:assert/strict';import {canCompany,profilePatch,visibleNotifications} from '../frontend/src/portal/portal.js';
test('enterprise permissions are scoped to active company',()=>{const s={activeContext:{type:'ENTERPRISE',startupId:'A'},capabilities:[{action:'enterprise.workflow.write',context:'ENTERPRISE',scope:{type:'STARTUP',id:'A'}}]};assert.equal(canCompany(s,'enterprise.workflow.write','A'),true);assert.equal(canCompany(s,'enterprise.workflow.write','B'),false);assert.equal(canCompany({...s,activeContext:{type:'INTERNAL',startupId:'A'}},'enterprise.workflow.write','A'),false);});
test('profile sends only changed readable writable catalog fields',()=>{const p={fields:{name:{read:true,write:true},city:{read:true,write:false},email:{read:true,write:true}},data:{name:'Empresa',city:'Fortaleza',email:'a@example.invalid'}};assert.deepEqual(profilePatch(p,{name:' Empresa B ',city:'Outra',email:'a@example.invalid',unknown:'x'}),{name:'Empresa B'});});
test('company notification projection excludes other-company items',()=>{assert.deepEqual(visibleNotifications([{id:1,startup_reference:'A'},{id:2,startup_reference:'B'},{id:3,startup_reference:null}],'A').map(n=>n.id),[1,3]);});

import {profileFields as browserFields} from '../frontend/src/portal/profile-fields.js';
import {profileFields as canonicalFields} from '../shared/enterprise-profile.mjs';
test('frontend profile catalog stays synchronized with backend validation',()=>assert.deepEqual(browserFields,canonicalFields));
