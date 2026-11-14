// Exercises the actual local launcher and mailbox. Secrets stay in memory only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { disposableTarget } from "./disposable-target.mjs";
import { resolve } from "node:path";
process.env.ADTIS_TEST_ARTIFACT_DIR ||= resolve("docs/auditoria-contas-"+new Date().toISOString().replaceAll(":","-")+"-"+randomUUID().slice(0,8));
const { artifactPath } = await import("./artifacts.mjs");
const child = spawn(process.execPath, ["scripts/local-isolated.mjs"], { stdio: ["ignore", "pipe", "pipe"] });
let output = "", exited = false, browser, root, stage = "startup", proof;
child.stdout.on("data", b => { output += b; });
child.stderr.on("data", () => {});
const exit = new Promise(resolve => child.once("exit", code => { exited = true; resolve(code); }));
const results = [];
const progress=setInterval(()=>console.log("CHECK",stage),10000);
const until = async fn => { for(let i=0;i<600;i++){const value=await fn();if(value)return value;if(exited)throw Error("LOCAL_SESSION_EXITED");await new Promise(r=>setTimeout(r,200));}throw Error("WAIT_TIMEOUT"); };
let origin, mailboxUrl;
const apiErrors=[];
const rootPassword = "Synthetic-only-password-12345";
const call = async (page, path, body) => page.evaluate(async ({path,body}) => {
  const r=await fetch("/api"+path,{method:body===undefined?"GET":"POST",headers:{"X-ADTIS-Account":sessionStorage.getItem("adtis-account-tab-v1")||"legacy",...(body===undefined?{}:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,json:await r.json()};
},{path,body});
async function login(page, username, password) {
  await page.goto(origin);
  await page.getByLabel("Usuário",{exact:true}).fill(username);
  await page.getByLabel("Senha",{exact:true}).fill(password);
  await page.locator("form.auth-form button[type=submit], form.auth-form button:not([type])").last().click();
}
async function selectRights(page, rights) {
  const summary=page.locator("summary").filter({hasText:"Permissões individuais"});
  if(!(await summary.locator("..").evaluate(el=>el.open)))await summary.click();
  const group=page.getByRole("group",{name:"Permissões dentro da autoridade selecionada"});
  for(const label of await group.locator("label").all()) await label.locator("input").setChecked(rights.includes((await label.textContent()).trim()));
}
try {
 await until(()=>output.includes("Caixa de e-mail de testes:"));
 origin=output.match(/Aplicação: (http:\/\/[^\s]+)/)[1];
 mailboxUrl=output.match(/Caixa de e-mail de testes: (http:\/\/[^\s]+)/)[1];
 const target=disposableTarget(JSON.parse(output.match(/BOOTSTRAP_SYNTHETIC (\{[^\n]+\})/)[1]).id);proof=target.inspect();root=await target.client();
 browser=await chromium.launch({headless:true});
 const adminContext=await browser.newContext({viewport:{width:1440,height:1000}}),admin=await adminContext.newPage();
 admin.on("response",async r=>{if(r.url().includes("/api/") && r.status()>=400){const data=await r.json().catch(()=>({}));apiErrors.push({status:r.status(),path:new URL(r.url()).pathname,code:data.code});}});
 stage="invalid-invitation-exit";
 const invalidContext=await browser.newContext(),invalidPage=await invalidContext.newPage();
 await invalidPage.goto(origin+"#acesso/invite/"+randomBytes(32).toString("hex"));
 await invalidPage.getByRole("button",{name:"Voltar para entrar",exact:true}).click();await invalidPage.getByLabel("Usuário",{exact:true}).waitFor();assert.equal(await invalidPage.getByLabel("Usuário",{exact:true}).inputValue(),"");await invalidContext.close();
 results.push({id:"INVALID_INVITATION_HAS_SAFE_RETURN_TO_LOGIN",result:"PASS"});console.log("PASS",results.at(-1).id);
 stage="root-login";await login(admin,"lsnADMIN",rootPassword);
 await admin.getByRole("button",{name:"Gestão de pessoas",exact:true}).click();
 await admin.getByLabel("Senha para confirmar ações críticas").fill(rootPassword);
 await admin.getByRole("button",{name:"Confirmar acesso recente"}).click();
 await admin.getByRole("status").filter({hasText:"Acesso recente confirmado"}).waitFor();
 stage="mailbox-link";assert.equal(await admin.getByRole("link",{name:"Caixa de e-mail de testes",exact:true}).getAttribute("href"),mailboxUrl);
 stage="mailbox-root";assert.equal((await fetch(new URL("/",mailboxUrl))).status,404);
 stage="mailbox-host-check";
 const {request}=await import("node:http");
 const invalidHostStatus=await new Promise((resolve,reject)=>{const req=request(mailboxUrl,{headers:{Host:"attacker.invalid"}},res=>{res.resume();resolve(res.statusCode);});req.on("error",reject);req.end();});
 assert.equal(invalidHostStatus,404);
 if (!process.argv.includes("--same-browser-only")) {
 for(const [index, config] of [{phrase:false,approval:false},{phrase:true,approval:false},{phrase:true,approval:true}].entries()) {
  if(index>0){
    stage="rate-window-"+index;
    await new Promise(resolve=>setTimeout(resolve,61000));
    await admin.getByLabel("Senha para confirmar ações críticas").fill(rootPassword);
    await admin.getByRole("button",{name:"Confirmar acesso recente"}).click();
    await admin.getByRole("status").filter({hasText:"Acesso recente confirmado"}).waitFor();
  }
  stage="create-invite-"+index;
  const email="browser-activation-"+randomUUID()+"@example.invalid",name="Analista sintético "+index,password="Synthetic-own-"+randomBytes(16).toString("hex");let phrase="Temporary-phrase-"+randomBytes(16).toString("hex"),invalidatedPhrase=null;
  stage="invite-name-"+index;
  await admin.getByLabel("Nome completo",{exact:true}).fill(name);
  stage="invite-email-"+index;
  await admin.getByLabel("E-mail",{exact:true}).fill(email);
  stage="invite-policy-"+index;
  await admin.getByLabel("Política de ativação",{exact:false}).last().selectOption(config.approval?"ADMIN_APPROVAL":"SELF_SERVICE");
  stage="invite-phrase-"+index;
  await admin.getByLabel("Exigir palavra-chave de ativação combinada com o destinatário").setChecked(config.phrase);
  if(config.phrase){await admin.getByLabel("Palavra-chave ou frase secreta",{exact:true}).fill(phrase);await admin.getByLabel("Confirmar palavra-chave",{exact:true}).fill(phrase);await admin.getByLabel("Confirmo que este segredo",{exact:false}).check();}
  stage="invite-rights-"+index;
  await selectRights(admin,["startup.read","evaluation.read","reports.read"]);
  stage="invite-submit-"+index;
  await admin.getByRole("button",{name:"Criar usuário / Conceder acesso",exact:true}).click();
  stage="invite-notice-"+index;
  await admin.getByRole("status").filter({hasText:"Convite criado e e-mail na fila"}).waitFor();
  assert.equal((await root.query("SELECT count(*)::int n FROM identity.access_token WHERE login=$1 AND consumed_at IS NULL",[email])).rows[0].n,1);
  assert.equal((await root.query("SELECT count(*)::int n FROM identity.principal WHERE login=$1",[email])).rows[0].n,0);
  if(index===1){
    stage="phrase-controls";
    const invitation=admin.locator(".team-row").filter({hasText:email});await invitation.locator("summary").filter({hasText:"Administrar ativação"}).click();
    invalidatedPhrase=phrase;
    await invitation.getByRole("button",{name:"Revogar palavra-chave e suspender ativação"}).click();
    await admin.getByRole("status").filter({hasText:"Palavra-chave revogada"}).waitFor();
    phrase="Replaced-phrase-"+randomBytes(16).toString("hex");
    await invitation.getByLabel("Nova palavra-chave",{exact:true}).fill(phrase);await invitation.getByLabel("Confirmar palavra-chave",{exact:true}).fill(phrase);
    await invitation.getByRole("button",{name:"Substituir palavra-chave",exact:true}).click();await admin.getByRole("status").filter({hasText:"Palavra-chave de ativação configurada"}).waitFor();
  }
  const recipient=await browser.newContext(),box=await recipient.newPage();
  stage="mailbox-"+index;
  await until(async()=>{const r=await box.goto(mailboxUrl);assert.equal(r.status(),200);return await box.locator("article").filter({hasText:email}).count();});
  const article=box.locator("article").filter({hasText:email}).first();
  let code=(await article.locator("[data-verification-code]").textContent()).trim();assert.equal(/^\d{8}$/.test(code),true);
  let url=await article.getByRole("link",{name:"Abrir convite ou recuperação"}).getAttribute("href");assert.equal(new URL(url).origin,origin);
  await admin.getByText(email,{exact:false}).first().waitFor();
  await until(async()=>{const data=await call(admin,"/identity/invitations");return data.json.items.find(i=>i.login===email)?.deliveryState==="DELIVERED";});
  if(index===0){
    stage="resend-control";
    const previous=url;
    const invitation=admin.locator(".team-row").filter({hasText:email});await invitation.locator("summary").filter({hasText:"Administrar ativação"}).click();await invitation.getByRole("button",{name:"Reenviar código e convite",exact:true}).click();
    await admin.getByRole("status").filter({hasText:"Novo convite e código na fila"}).waitFor();
    const stale=await call(admin,"/identity/access-info",{token:new URL(previous).hash.split("/").at(-1)});assert.equal(stale.status,422);
    await until(async()=>{await box.reload();return await box.locator("article").filter({hasText:email}).count()>=2;});
    code=(await article.locator("[data-verification-code]").textContent()).trim();url=await article.getByRole("link",{name:"Abrir convite ou recuperação"}).getAttribute("href");assert.equal(url===previous,false);
  }
  stage="accept-"+index;
  const page=await recipient.newPage();await page.goto(url);
  await page.getByLabel("E-mail do convite").fill(email);await page.getByLabel("Código de 8 dígitos").fill(code);await page.getByRole("button",{name:"Verificar e-mail",exact:true}).click();
  if(config.phrase){if(invalidatedPhrase){await page.getByLabel("Palavra-chave de ativação",{exact:true}).fill(invalidatedPhrase);await page.getByRole("button",{name:"Confirmar palavra-chave",exact:true}).click();await page.getByRole("alert").waitFor();}await page.getByLabel("Palavra-chave de ativação",{exact:true}).fill(phrase);await page.getByRole("button",{name:"Confirmar palavra-chave",exact:true}).click();}
  await page.getByLabel("Senha",{exact:true}).fill(password);await page.getByLabel("Confirmar senha",{exact:true}).fill(password);await page.getByRole("button",{name:"Confirmar acesso",exact:true}).click();
  await page.getByRole("status").filter({hasText:config.approval?"Aguarde a aprovação administrativa":"Conta ativada"}).waitFor();
  const account=(await root.query("SELECT p.user_id,u.active FROM identity.principal p JOIN adtis.app_user u ON u.id=p.user_id WHERE p.login=$1",[email])).rows[0];assert.equal(account.active,!config.approval);
  const count=(await root.query("SELECT count(*)::int n FROM identity.access_token WHERE login=$1 AND consumed_at IS NOT NULL",[email])).rows[0].n;assert.equal(count,1);
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  if(config.approval){
   stage="approval-"+index;await login(page,email,password);await page.getByRole("alert").waitFor();assert.equal((await call(page,"/session")).status,401);
   await admin.getByRole("button",{name:"Atualizar",exact:true}).click();
   await admin.getByLabel("Justificativa administrativa").fill("Aprovação sintética após conferência da ativação");
   await admin.locator("tbody tr").filter({hasText:email}).getByRole("button",{name:"Aprovar ativação",exact:true}).click();
   await until(async()=>(await root.query("SELECT active FROM adtis.app_user WHERE id=$1",[account.user_id])).rows[0].active);
  }
  stage="analyst-login-"+index;await login(page,email,password);await until(async()=>(await call(page,"/session")).status===200);
  let selected=await call(page,"/session");
  if(selected.json.activeContext.type==="NONE"){
    assert.equal(selected.json.capabilities.length,0);
    const internal=selected.json.contexts.findIndex(c=>c.type==="INTERNAL");assert.ok(internal>=0);
    await page.getByLabel("Contexto",{exact:false}).selectOption(String(internal));
    await until(async()=>(await call(page,"/session")).json.activeContext.type==="INTERNAL");
  }
  await page.getByRole("button",{name:"Startups",exact:true}).waitFor();
  assert.equal((await page.locator(".admin-only-badge").textContent()).trim(),"Analista");
  assert.equal(await page.getByRole("button",{name:"Gestão de pessoas",exact:true}).count(),0);
  assert.equal(await page.getByRole("button",{name:"Auditoria",exact:true}).count(),0);
  let session=await call(page,"/session");assert.deepEqual(session.json.capabilities.map(c=>c.action).sort(),["evaluation.read","reports.read","startup.read"]);assert.equal("syntheticMailboxUrl" in session.json,false);
  assert.equal((await call(page,"/identity/accounts")).status,403);assert.equal((await call(page,"/audit-events")).status,403);assert.equal((await call(page,"/metrics")).status,200);
  // Two independent resources prove the granted analyst scope at HTTP and SQL.
  const company=randomUUID(),foreign=randomUUID(),analysis=randomUUID();
  await root.query("INSERT INTO adtis.startup(id,name,city,sector,payload) VALUES($1,'Empresa sintética autorizada','Fortaleza','Terceiro Setor','{}'),($2,'Empresa sintética alheia','Fortaleza','Terceiro Setor','{}')",[company,foreign]);
  await root.query("INSERT INTO adtis.analysis(id,startup_id,assigned_to,criteria_version) VALUES($1,$2,$3,(SELECT version FROM adtis.criteria_catalog ORDER BY revision LIMIT 1)),($4,$5,'lsnADMIN',(SELECT version FROM adtis.criteria_catalog ORDER BY revision LIMIT 1))",[analysis,company,account.user_id,randomUUID(),foreign]);
  const list=await call(page,"/startups");assert.equal(list.status,200);assert.equal(list.json.items.some(c=>c.id===company),true);assert.equal(list.json.items.some(c=>c.id===foreign),false);
  const cookies=await recipient.cookies(origin),token=cookies.find(c=>c.name==="adtis_session").value,digest=createHash("sha256").update(token).digest("hex");
  const api=await target.client("app_api");try{await api.query("BEGIN");await api.query("SELECT set_config('adtis.actor_id',$1,true),set_config('adtis.session_hash',$2,true)",[account.user_id,digest]);const rows=(await api.query("SELECT id FROM adtis.startup WHERE id=ANY($1)",[[company,foreign]])).rows;assert.deepEqual(rows.map(r=>r.id),[company]);}finally{await api.query("ROLLBACK");await api.end();}
  stage="revoke-permission-"+index;
  await admin.getByRole("button",{name:"Atualizar",exact:true}).click();
  const row=admin.locator("tbody tr").filter({hasText:email});await row.locator("summary").first().click();await row.getByRole("button",{name:"Revogar autoridade",exact:true}).click();await until(async()=>!(await call(page,"/session")).json.capabilities.some(c=>c.action==="reports.read"));
  await row.getByRole("button",{name:"Gerenciar conta",exact:true}).click();await admin.getByLabel("Justificativa administrativa").fill("Redução sintética das permissões para validar a revogação");await selectRights(admin,["startup.read","evaluation.read"]);
  await admin.getByRole("button",{name:"Conceder acesso e permissões",exact:true}).click();
  await admin.getByRole("status").filter({hasText:"Acesso e permissões concedidos"}).waitFor();
  assert.equal((await call(page,"/metrics")).status,403);assert.equal((await call(page,"/startups")).status,200);assert.equal((await call(page,"/session")).status,200);
  await page.reload();await page.getByRole("button",{name:"Startups",exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Relatórios",exact:true}).count(),0);
  results.push({id:config.approval?"ANALYST_PHRASE_AND_ADMIN_APPROVAL":config.phrase?"ANALYST_WITH_ACTIVATION_PHRASE":"ANALYST_WITHOUT_ACTIVATION_PHRASE",result:"PASS",mailboxHttp:200,activationConsumedOnce:true,scopeSqlAndHttp:true,revokedReports403:true,retainedStartup200:true,unauthorizedNavigationHidden:true});console.log("PASS",results.at(-1).id);
  // Capture only the account listing after all password/phrase inputs were cleared.
  await admin.getByRole("heading",{name:"Contas, equipes e permissões",exact:true}).scrollIntoViewIfNeeded();
  await admin.screenshot({path:artifactPath("contas-ativadas-"+index+".png"),fullPage:false});
  await recipient.close();
  // Return the same existing form to invitation mode for the next scenario.
  await admin.goto(origin);
  await admin.getByRole("button",{name:"Gestão de pessoas",exact:true}).click();
 }
 stage="cancel-control";
 const cancelled="cancel-"+randomUUID()+"@example.invalid";
 await admin.getByLabel("Nome completo",{exact:true}).fill("Convite sintético cancelado");await admin.getByLabel("E-mail",{exact:true}).fill(cancelled);await selectRights(admin,["startup.read"]);await admin.getByRole("button",{name:"Criar usuário / Conceder acesso",exact:true}).click();await admin.getByRole("status").filter({hasText:"Convite criado e e-mail na fila"}).waitFor();
 await admin.locator(".team-row").filter({hasText:cancelled}).getByRole("button",{name:"Cancelar convite",exact:true}).click();await admin.getByRole("status").filter({hasText:"Convite cancelado"}).waitFor();
 assert.equal((await root.query("SELECT count(*)::int n FROM identity.access_token WHERE login=$1 AND revoked_at IS NOT NULL AND consumed_at IS NULL",[cancelled])).rows[0].n,1);
 assert.equal((await root.query("SELECT count(*)::int n FROM identity.principal WHERE login=$1",[cancelled])).rows[0].n,0);
 results.push({id:"INVITATION_RESEND_PHRASE_REPLACEMENT_REVOCATION_AND_CANCELLATION_UI",result:"PASS"});console.log("PASS",results.at(-1).id);
 }
 stage="same-browser-rate-window";
 if (!process.argv.includes("--same-browser-only")) await new Promise(resolve=>setTimeout(resolve,61000));
 await admin.getByLabel("Senha para confirmar ações críticas").fill(rootPassword);await admin.getByRole("button",{name:"Confirmar acesso recente"}).click();await admin.getByRole("status").filter({hasText:"Acesso recente confirmado"}).waitFor();
 stage="same-browser-activation";
 const sharedLogin="shared-browser-"+randomUUID()+"@example.invalid",sharedPassword="Synthetic-shared-"+randomBytes(16).toString("hex");
 const protectedHash=(await root.query("SELECT password_hash FROM adtis.admin_credential WHERE user_id='lsnADMIN'")).rows[0].password_hash;
 await admin.getByLabel("Nome completo",{exact:true}).fill("Analista no mesmo navegador");await admin.getByLabel("E-mail",{exact:true}).fill(sharedLogin);await selectRights(admin,["startup.read"]);await admin.getByRole("button",{name:"Criar usuário / Conceder acesso",exact:true}).click();await admin.getByRole("status").filter({hasText:"Convite criado e e-mail na fila"}).waitFor();
 const sharedBox=await adminContext.newPage();await until(async()=>{await sharedBox.goto(mailboxUrl);return await sharedBox.locator("article").filter({hasText:sharedLogin}).count();});
 const sharedArticle=sharedBox.locator("article").filter({hasText:sharedLogin});
 const sharedCode=(await sharedArticle.locator("[data-verification-code]").textContent()).trim(),sharedUrl=await sharedArticle.getByRole("link",{name:"Abrir convite ou recuperação"}).getAttribute("href");
 await admin.goto(sharedUrl);await admin.getByLabel("E-mail do convite").fill(sharedLogin);await admin.getByLabel("Código de 8 dígitos").fill(sharedCode);await admin.getByRole("button",{name:"Verificar e-mail",exact:true}).click();await admin.getByLabel("Senha",{exact:true}).fill(sharedPassword);await admin.getByLabel("Confirmar senha",{exact:true}).fill(sharedPassword);await admin.getByRole("button",{name:"Confirmar acesso",exact:true}).click();await admin.getByRole("status").filter({hasText:"Conta ativada"}).waitFor();
 assert.equal((await call(admin,"/session")).json.actor.id,"lsnADMIN");
 await admin.getByRole("button",{name:"Entrar",exact:true}).click();await admin.getByLabel("Usuário",{exact:true}).waitFor();assert.equal((await call(admin,"/session")).status,401);
 stage="activated-account-prefilled-login";
 assert.equal(await admin.getByLabel("Usuário",{exact:true}).inputValue(),sharedLogin);
 await admin.getByLabel("Senha",{exact:true}).fill(sharedPassword);
 await admin.locator("form.auth-form button[type=submit], form.auth-form button:not([type])").last().click();await until(async()=>(await call(admin,"/session")).status===200);await admin.getByLabel("Contexto",{exact:false}).selectOption("0");await admin.getByRole("button",{name:"Startups",exact:true}).waitFor();
 assert.equal((await call(admin,"/session")).json.login,sharedLogin);assert.equal(await admin.getByRole("button",{name:"Gestão de pessoas",exact:true}).count(),0);
 assert.equal((await root.query("SELECT password_hash FROM adtis.admin_credential WHERE user_id='lsnADMIN'")).rows[0].password_hash,protectedHash);
 results.push({id:"SAME_BROWSER_ACTIVATION_TAB_SELECTION_AND_ANALYST_LOGIN",result:"PASS",protectedCredentialUnchanged:true});console.log("PASS",results.at(-1).id);
 stage="recovery-through-login";
 await admin.getByRole("button",{name:"Sair",exact:true}).click();await admin.getByLabel("Usuário",{exact:true}).waitFor();
 await admin.getByRole("button",{name:"Recuperar acesso",exact:true}).click();const recovery=admin.getByRole("dialog",{name:"Recuperar acesso",exact:true});
 await recovery.getByLabel("E-mail cadastrado").fill(sharedLogin);let recoveryRequests=0;const countRecovery=req=>{if(new URL(req.url()).pathname==="/api/identity/recovery")recoveryRequests++;};admin.on("request",countRecovery);
 await recovery.locator("form").evaluate(form=>{form.requestSubmit();form.requestSubmit();});
 await recovery.getByRole("status").filter({hasText:"Se a conta estiver habilitada"}).waitFor();assert.equal(recoveryRequests,1);admin.off("request",countRecovery);
 await recovery.getByRole("button",{name:"Cancelar",exact:true}).click();
 await until(async()=>{await sharedBox.goto(mailboxUrl);return await sharedBox.locator("article").filter({hasText:sharedLogin}).count()>=2;});
 const recoveryUrl=await sharedBox.locator("article").filter({hasText:sharedLogin}).first().getByRole("link",{name:"Abrir convite ou recuperação"}).getAttribute("href");
 const recoveredPassword="Synthetic-recovered-"+randomBytes(16).toString("hex");
 await admin.goto(recoveryUrl);await admin.getByLabel("Senha",{exact:true}).fill(recoveredPassword);await admin.getByLabel("Confirmar senha",{exact:true}).fill(recoveredPassword);await admin.getByRole("button",{name:"Confirmar acesso",exact:true}).click();await admin.getByRole("status").filter({hasText:"Senha atualizada"}).waitFor();await admin.getByRole("button",{name:"Entrar",exact:true}).click();
 assert.equal(await admin.getByLabel("Usuário",{exact:true}).inputValue(),sharedLogin);
 assert.equal((await call(admin,"/auth/login",{username:sharedLogin,password:sharedPassword})).status,401);
 await admin.getByLabel("Senha",{exact:true}).fill(recoveredPassword);await admin.locator("form.auth-form button[type=submit]").click();await admin.getByRole("heading",{name:"Escolha sua área de trabalho",exact:true}).waitFor();await admin.getByLabel("Contexto",{exact:true}).selectOption("0");await admin.getByRole("button",{name:"Startups",exact:true}).waitFor();
 assert.equal((await root.query("SELECT password_hash FROM adtis.admin_credential WHERE user_id='lsnADMIN'")).rows[0].password_hash,protectedHash);
 results.push({id:"REAL_RECOVERY_MAIL_NEW_PASSWORD_OLD_PASSWORD_DENIED_AND_SINGLE_SUBMISSION",result:"PASS",protectedCredentialUnchanged:true});console.log("PASS",results.at(-1).id);

} catch(error) { console.log("SAFE_DIAGNOSTIC",JSON.stringify({stage,kind:error.name,locations:error.stack?.match(/v2-account-activation-browser\.mjs:\d+:\d+/g),actualNumber:typeof error.actual==="number"?error.actual:null,expectedNumber:typeof error.expected==="number"?error.expected:null,apiErrors}));throw Error("ACCOUNT_ACTIVATION_FAILED stage="+stage+" kind="+error.name); }
finally {
 clearInterval(progress);await browser?.close();await root?.end();child.kill("SIGTERM");
 let exitTimer;
 const code=await Promise.race([exit,new Promise(resolve=>{exitTimer=setTimeout(()=>resolve("TIMEOUT"),30000);})]);
 clearTimeout(exitTimer);
 await writeFile(artifactPath("contas-ativacao-browser.json"),JSON.stringify({proof,results,launcherExit:code,secretsRecorded:false},null,2));
 assert.equal(code,0,"launcher must clean up its own disposable resources");
}
