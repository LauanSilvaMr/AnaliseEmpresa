import test from "node:test";
import assert from "node:assert/strict";
import { accountRoleLabel, contextLabel, canOpenPage, firstAvailablePage, loginGuidance } from "../shared/access-experience.mjs";
import { futureEmailApiTransport, futureAuthenticationApi } from "../server/integrations/future-apis.mjs";
const session = actions => ({activeContext:{type:"INTERNAL"},capabilities:actions.map(action=>({action,context:"INTERNAL"}))});
test("navigation separates evaluation access from documents and administrative tools",()=>{
 const s=session(["evaluation.read"]);assert.ok(canOpenPage(s,"analyses"));assert.equal(canOpenPage(s,"documents"),false);assert.equal(canOpenPage(s,"people"),false);assert.equal(firstAvailablePage(s),"analyses");
});
test("each limited permission has a real landing page without a default administrator page",()=>{
 for(const [right,page] of [["startup.read","startups"],["invitation.create","people"],["ranking.read","ranking"],["workflow.read","supervision"],["document.read","documents"]])assert.equal(firstAvailablePage(session([right])),page);
 assert.equal(firstAvailablePage(session([])),"");assert.equal(canOpenPage(session([]),"unknown"),false);
});
test("no-context and enterprise identities cannot open internal pages by a role label",()=>{
 const s=session(["account.read"]);s.activeContext={type:"NONE"};assert.equal(canOpenPage(s,"people"),false);s.activeContext={type:"ENTERPRISE"};assert.equal(canOpenPage(s,"people"),false);
});
test("role labels reflect the active assignment and company",()=>{
 for(const [role,label] of [["SUPERADMIN","Superadmin"],["ADMIN_DELEGADO","Administrador"],["ANALISTA","Analista"],["GESTOR_STARTUP","Gestor empresarial"],["COLABORADOR","Colaborador"]]){
 const enterprise=["GESTOR_STARTUP","COLABORADOR"].includes(role);const type=enterprise?"ENTERPRISE":"INTERNAL";
 assert.equal(accountRoleLabel({activeContext:{type,startupId:"a"},assignments:[{role,context:type,startupId:enterprise?"a":null},{role:"ADMIN_DELEGADO",context:"ENTERPRISE",startupId:"b"}]}),label);
 }
 assert.equal(contextLabel({type:"NONE"}),"Escolha sua área de trabalho");
});
test("login guidance does not assert an account exists or reveal its private status",()=>{
 assert.match(loginGuidance("INVALID_CREDENTIALS"),/mesma instância/);assert.match(loginGuidance("LOGIN_THROTTLED"),/Aguarde/);assert.equal(loginGuidance("OTHER"),"");
});
test("both future API slots remain disabled",()=>{assert.equal(futureEmailApiTransport,null);assert.equal(futureAuthenticationApi,null);});
