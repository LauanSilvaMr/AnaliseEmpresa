import { canOpenHub } from '../shared/hub-access.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import { accountRoleLabel, contextLabel, canOpenPage, firstAvailablePage, loginGuidance, internalDestination, accessChanged } from "../shared/access-experience.mjs";
import { futureAuthenticationApi } from "../server/integrations/future-apis.mjs";
const session = actions => ({activeContext:{type:"INTERNAL"},capabilities:actions.map(action=>({action,context:"INTERNAL"}))});
test("navigation separates evaluation access from documents and administrative tools",()=>{
 const s=session(["evaluation.read"]);assert.ok(canOpenPage(s,"analyses"));assert.equal(canOpenPage(s,"documents"),false);assert.equal(canOpenPage(s,"people"),false);assert.equal(firstAvailablePage(s),"analyses");
});
test("management does not bypass explicit reading capabilities when bootstrapping modules",()=>{
 const s=session(["superadmin.manage","invitation.create","environment.read","methodology.read","criteria.read"]);
 for(const page of ["startups","acompanhamento","overview","ranking"])assert.equal(canOpenPage(s,page),false,page);
 assert.equal(canOpenPage(s,"analytics"),true);
 assert.equal(canOpenPage(s,"people"),true);
 assert.equal(firstAvailablePage(s),"people");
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
test("future external authentication remains disabled",()=>{assert.equal(futureAuthenticationApi,null);});

test("the selected enterprise or unselected context routes to the portal", () => {
 assert.equal(internalDestination({activeContext:{type:"ENTERPRISE"}}),"/pages/portal-empresa.html");
 assert.equal(internalDestination({activeContext:{type:"NONE"},contexts:[{type:"INTERNAL"}]}),"/pages/portal-empresa.html");
 assert.equal(internalDestination({activeContext:{type:"INTERNAL"},contexts:[{type:"ENTERPRISE"}]}),null);
 assert.equal(internalDestination({actor:{role:"ADMIN"}}),null);
});
test("watching authorization distinguishes removal of effective scopes from unrelated revisions", () => {
 const initial={...session(["account.read","invitation.create"]),actor:{id:"delegado"},authorizationVersion:1};
 const reordered={...initial,authorizationVersion:2,capabilities:[...initial.capabilities].reverse()};
 assert.equal(accessChanged(initial,reordered),false);
 assert.equal(accessChanged(initial,{...initial,capabilities:[initial.capabilities[0]]}),true);
 assert.equal(accessChanged(initial,{...initial,actor:{id:"outra-conta"}}),true);
 assert.equal(accessChanged(initial,{...initial,activeContext:{type:"NONE"}}),true);
});
test("an internal analyst label includes effective startup-scoped assignments", () => {
 const scoped={activeContext:{type:"INTERNAL"},assignments:[{role:"ANALISTA",context:"INTERNAL",startupId:"a"}]};
 assert.equal(accountRoleLabel(scoped),"Analista");
});


test("painéis React não usam superadmin.manage como substituto de leitura empresarial ou de contas",()=>{
 const scoped=actions=>({actor:{id:"admin"},activeContext:{type:"INTERNAL"},capabilities:actions.map(action=>({action,context:"INTERNAL"}))});
 const administrator=scoped(["superadmin.manage"]);
 assert.equal(canOpenHub(administrator,"global_analytics"),true);
 assert.equal(canOpenHub(administrator,"admin_disec"),true);
 assert.equal(canOpenHub(administrator,"child_diagnostics"),false);
 assert.equal(canOpenHub(administrator,"people_governance"),false);
 assert.equal(canOpenHub(scoped(["captacao.read"]),"child_diagnostics"),true);
 assert.equal(canOpenHub(scoped(["account.read"]),"people_governance"),true);
 assert.equal(canOpenHub(scoped(["superadmin.manage","captacao.read","account.read"]),"child_diagnostics"),true);
 assert.equal(canOpenHub(scoped(["superadmin.manage","captacao.read","account.read"]),"people_governance"),true);
});
