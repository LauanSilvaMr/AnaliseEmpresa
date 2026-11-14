import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { hashPassword } from "../server/password.mjs";
import { artifactPath } from "./artifacts.mjs";
const ctx=await testRuntime(process.argv[2]),results=[];
const password="Synthetic-access-experience-12345",hash=await hashPassword(password);
const sa=await ctx.session("lsnADMIN");let browser;
const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
async function principal(role,actions){
 const id="u_"+randomUUID(),login="access-"+randomUUID()+"@example.invalid";
 await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$2,'USUARIO',true)",[id,"Perfil sintético "+role]);
 await ctx.root.query("INSERT INTO identity.principal(user_id,login) VALUES($1,$2)",[id,login]);
 await ctx.root.query("INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)",[id,hash]);
 const grant=(await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES($1,$2,$3,'INTERNAL','GLOBAL',$4,'lsnADMIN') RETURNING id",[id,role,actions,parent])).rows[0].id;
 return {id,login,grant};
}
const pass=id=>{results.push({id,result:"PASS"});console.log("PASS",id);};
async function login(page,login,secret=password){await page.goto(ctx.origin);await page.getByLabel("Usuário",{exact:true}).fill(login);await page.getByLabel("Senha",{exact:true}).fill(secret);await page.locator("form.auth-form button[type=submit]").click();}
try{
 browser=await chromium.launch({headless:true});
 const creator=await principal("ADMIN_DELEGADO",["invitation.create"]),analyst=await principal("ANALISTA",["startup.read"]);
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
 await page.goto(ctx.origin);await page.getByLabel("Usuário",{exact:true}).waitFor();assert.equal(await page.getByLabel("Usuário",{exact:true}).inputValue(),"");
 await page.getByRole("button",{name:"Recuperar acesso",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Recuperar acesso"});await dialog.waitFor();assert.equal(await dialog.getByLabel("E-mail cadastrado").inputValue(),"");
 await dialog.getByRole("button",{name:"Cancelar",exact:true}).click();pass("LOGIN_AND_RECOVERY_START_WITHOUT_PROTECTED_ACCOUNT_PREFILL");
 let attempts=0;page.on("request",r=>{if(new URL(r.url()).pathname==="/api/auth/login")attempts++;});
 await page.route("**/api/auth/login",async route=>{await new Promise(r=>setTimeout(r,250));await route.continue();});
 await page.getByLabel("Usuário",{exact:true}).fill(analyst.login);await page.getByLabel("Senha",{exact:true}).fill("Wrong-synthetic-password");
 await page.locator("form.auth-form").evaluate(form=>{form.requestSubmit();form.requestSubmit();});
 await page.getByRole("alert").filter({hasText:"Usuário ou senha inválidos"}).waitFor();assert.equal(attempts,1);assert.equal(await page.getByLabel("Senha",{exact:true}).inputValue(),"");await page.getByRole("status").filter({hasText:"mesma instância"}).waitFor();
 pass("WRONG_LOGIN_SINGLE_REQUEST_CLEARS_PASSWORD_AND_EXPLAINS_SAFE_NEXT_STEPS");
 await page.unroute("**/api/auth/login");ctx.tick();await login(page,creator.login);
 await page.getByRole("heading",{name:"Escolha sua área de trabalho"}).waitFor();assert.equal(await page.getByRole("button",{name:"Painel executivo",exact:true}).count(),0);
 assert.equal(await page.getByRole("heading",{name:"Painel executivo"}).count(),0);
 const choices=await page.evaluate(async()=>{const s=await (await fetch("/api/session",{headers:{"X-ADTIS-Account":sessionStorage.getItem("adtis-account-tab-v1")||"legacy"}})).json();return {contexts:s.contexts.length,assignments:s.assignments.length};});assert.ok(choices.contexts>0,JSON.stringify(choices));
 await page.getByLabel("Contexto",{exact:true}).selectOption("0");await page.getByRole("button",{name:"Gestão de pessoas",exact:true}).click();
 await page.getByRole("heading",{name:"Contas, equipes e permissões"}).waitFor();await page.getByRole("heading",{name:"Criar conta por convite seguro"}).waitFor();
 assert.equal(await page.getByLabel("Buscar conta",{exact:true}).count(),0);assert.equal(await page.getByText("SUPER ADMIN",{exact:true}).count(),0);
 assert.equal(await page.locator(".sidebar-user").textContent().then(t=>t.includes("Administrador")),true);
 const errors=await page.getByRole("alert").allTextContents();assert.equal(errors.some(t=>/FORBIDDEN|não autorizado|sem permissão/i.test(t)),false);
 pass("INVITATION_ONLY_ADMIN_LOADS_ALLOWED_MODULE_WITHOUT_ACCOUNT_READ");
 let releaseSession,signalSession;
 const sessionHeld=new Promise(resolve=>{signalSession=resolve;}),releaseHeld=new Promise(resolve=>{releaseSession=resolve;});
 await page.route("**/api/session",async route=>{const response=await route.fetch();signalSession();await releaseHeld;await route.fulfill({response});});
 await page.getByLabel("Senha para confirmar ações críticas").fill(password);await page.getByRole("button",{name:"Confirmar acesso recente",exact:true}).click();await sessionHeld;
 await page.getByRole("button",{name:"Sair",exact:true}).click();await page.getByLabel("Usuário",{exact:true}).waitFor();
 const oldResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/session");releaseSession();await oldResponse;await page.waitForTimeout(250);
 assert.equal(await page.getByRole("heading",{name:"Contas, equipes e permissões"}).count(),0);await page.getByLabel("Usuário",{exact:true}).waitFor();await page.unroute("**/api/session");
 pass("LOGOUT_REJECTS_LATE_REAUTH_SESSION_RESPONSE_AND_CLEARS_PRIVATE_SCREEN");
 ctx.tick();await login(page,creator.login);await page.getByLabel("Contexto",{exact:true}).selectOption("0");await page.getByRole("button",{name:"Gestão de pessoas",exact:true}).click();await page.getByRole("heading",{name:"Contas, equipes e permissões"}).waitFor();

 // Revocation while viewing accounts must remove the module and private form.
 ctx.tick();await ctx.request("/identity/grants/"+creator.grant+"/revoke",{cookie:sa.cookie,method:"POST",body:{},expected:200});
 await page.evaluate(()=>dispatchEvent(new CustomEvent("adtis:authorization-changed")));
 await page.getByRole("heading",{name:"Acesso sem módulos disponíveis"}).waitFor();assert.equal(await page.getByRole("heading",{name:"Contas, equipes e permissões"}).count(),0);
 pass("LIVE_REVOCATION_REMOVES_OPEN_ADMINISTRATIVE_MODULE");
 await page.getByRole("button",{name:"Sair",exact:true}).click();await page.getByLabel("Usuário",{exact:true}).waitFor();ctx.tick();await login(page,analyst.login);
 await page.getByRole("heading",{name:"Escolha sua área de trabalho"}).waitFor();await page.getByLabel("Contexto",{exact:true}).selectOption("0");await page.getByRole("button",{name:"Startups",exact:true}).waitFor();
 for(const title of ["Documentos","Análises","Gestão de pessoas","Auditoria","Relatórios"])assert.equal(await page.getByRole("button",{name:title,exact:true}).count(),0,title);
 assert.equal(await page.locator(".sidebar-user").textContent().then(t=>t.includes("Analista")),true);
 await page.waitForLoadState("networkidle");
 await page.screenshot({path:artifactPath("analista-acesso-limitado.png"),fullPage:false});
 pass("STARTUP_ONLY_ANALYST_HAS_CORRECT_ROLE_AND_NO_UNGRANTED_MODULES");
 await context.close();
}finally{await browser?.close();await ctx.close();const unexpected=ctx.observedErrors.filter(e=>!e.status && !["42501","28000","23514","23505","P0002","22023","22P02"].includes(e.code)).map(e=>({name:e.name,code:e.code||null,message:e.message?.slice(0,160)}));await writeFile(artifactPath("acesso-experiencia.json"),JSON.stringify({results,http:ctx.evidence,unexpectedServerErrors:unexpected},null,2));if(unexpected.length)console.log("TEARDOWN_DIAGNOSTIC",JSON.stringify(unexpected));assert.equal(unexpected.length,0,"no unaccounted server errors during the flow or teardown");}
