import test from "node:test";import assert from "node:assert/strict";import { peopleSummary } from "../shared/people-projection.mjs";
test("gestão de pessoas distingue solicitações, contas ativadas e convites",()=>{
 const s=peopleSummary([{id:'a',state:'ACTIVE',active:true,activationPending:false},{id:'b',state:'ACTIVE',active:false,activationPending:true},{id:'c',state:'SUSPENDED',active:false,activationPending:false}], [{id:'i',consumed_at:null,revoked_at:null,expires_at:'2099-01-01T00:00:00Z'}]);
 assert.deepEqual(s,{accounts:3,active:1,pending:1,suspended:1,invitationsPending:1});
});
test("convite expirado não conta como aguardando aceitação",()=>{
 const s=peopleSummary([], [{id:'i',expires_at:'2020-01-01T00:00:00Z'}]);
 assert.equal(s.invitationsPending,0);
});
