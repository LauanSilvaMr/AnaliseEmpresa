// Áreas do Superadmin (banco descartável, API real, navegador real, nenhum e-mail real):
//  - Controle de Usuários: lista as contas do servidor, aplica o perfil Analista com senha, suspende/reativa a conta,
//    mostra quem tem cada perfil e a matriz de painéis por perfil calculada pelo registro;
//  - E-mail Global: conta os destinatários por público, mostra a prévia, envia com senha e enfileira um item
//    ADMIN_BROADCAST por pessoa (sem quem desligou a categoria Administração); repetir a chave não duplica;
//    o worker (transporte falso, em memória) monta o e-mail com o texto escapado; Analista não acessa nada disso.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { hashPassword } from "../server/password.mjs";
import { persistentCommunicationWorker } from "../server/communication-worker.mjs";

const SENHA = "Synthetic-only-password-12345";
const pass = (m) => console.log("PASS", m);
const shot = (sufixo) => (process.env.ADTIS_SHOT ? process.env.ADTIS_SHOT.replace(/\.png$/, `-${sufixo}.png`) : null);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
const esperar = async (check, msg, ms = 30000) => {
  const fim = Date.now() + ms;
  do { const v = await check(); if (v) return v; await new Promise((r) => setTimeout(r, 250)); } while (Date.now() < fim);
  assert.fail(msg);
};
try {
  const admin = await ctx.session("lsnADMIN");
  const raiz = (await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL AND role='SUPERADMIN' AND revoked_at IS NULL")).rows[0];
  const leitura = ["startup.read", "document.read", "workflow.read", "evaluation.read", "ranking.read", "reports.read", "methodology.read", "criteria.read", "captacao.read", "questionnaire.read"];
  const nova = async (nome, prefixo) => {
    const id = "u_" + randomUUID(), login = `${prefixo}.${randomUUID().slice(0, 8)}@adtis.org.br`;
    await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,$2,'USUARIO',true)", [id, nome]);
    await ctx.root.query("INSERT INTO identity.principal(user_id,login,verified_at) VALUES($1,$2,now())", [id, login]);
    await ctx.root.query("INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES($1,$2)", [id, await hashPassword(SENHA)]);
    await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by,expires_at) VALUES($1,'ADMIN_DELEGADO',$2,'INTERNAL','GLOBAL',$3,'lsnADMIN',now()+interval '30 days')", [id, leitura, raiz.id]);
    return { id, login, nome };
  };
  const pessoa = await nova("Pessoa Sintética Controle", "controle");
  const optout = await nova("Pessoa Sintética Sem Comunicados", "optout");
  await nova("Pessoa Sintética Destinatária", "destino");
  await ctx.root.query("INSERT INTO identity.communication_preference(user_id,category,email,inbox) VALUES($1,'ADMINISTRATION',false,false)", [optout.id]);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: "adtis_session", value: admin.cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const erros = [];
  page.on("pageerror", (e) => erros.push(e.message));

  // ---- Menu: as duas áreas aparecem para o Superadmin.
  await page.goto(ctx.origin + "/#controle-usuarios", { waitUntil: "domcontentloaded" });
  for (const v of ["usuarios", "comunicados"]) await page.locator(`#adtis-menu [data-adtis-view="${v}"]`).waitFor({ state: "attached", timeout: 45000 });
  pass("MENU_COM_CONTROLE_DE_USUARIOS_E_EMAIL_GLOBAL");

  // ---- Controle de Usuários
  const us = page.frameLocator('iframe[src*="module=usuarios"]');
  const linha = us.locator(`tr[data-conta="${pessoa.id}"]`);
  await linha.waitFor({ timeout: 45000 });
  assert.match(await linha.innerText(), /Pessoa Sintética Controle[\s\S]*Visualização[\s\S]*Ativa/);
  const total = Number((await ctx.root.query("SELECT count(*) n FROM adtis.app_user")).rows[0].n);
  assert.match(await us.locator(".us-k .kpi").first().innerText(), new RegExp(`\\b${total}\\b`), "KPI conta todas as contas do servidor");
  await us.locator("#us-busca").fill("controle");
  assert.equal(await us.locator("tr[data-conta]").count(), 1, "busca filtra por nome/e-mail");
  if (shot("usuarios")) await page.screenshot({ path: shot("usuarios") });
  pass("CONTAS_DO_SERVIDOR_LISTADAS");

  await linha.getByRole("button", { name: `Gerenciar ${pessoa.nome}` }).click();
  const dlg = us.getByRole("dialog", { name: `Gerenciar ${pessoa.nome}` });
  await dlg.waitFor();
  await dlg.locator(".us-ss li, .us-ss + *, .sub").first().waitFor();
  assert.equal(await dlg.getByRole("button", { name: "Aplicar perfil" }).isDisabled(), true, "sem senha não aplica");
  await dlg.locator('input[type="password"]').fill(SENHA);
  await dlg.getByRole("button", { name: "Aplicar perfil" }).click();
  await esperar(async () => (await ctx.root.query("SELECT 1 FROM identity.assignment WHERE user_id=$1 AND role='ANALISTA' AND revoked_at IS NULL", [pessoa.id])).rowCount, "perfil Analista não foi aplicado")
    .catch(async (e) => { console.log("DIALOGO:", await dlg.locator(".notice.err").allInnerTexts(), ctx.lastError?.message); throw e; });
  await dlg.locator('[data-concessao="ANALISTA"]').waitFor({ timeout: 15000 });
  if (shot("conta")) await page.screenshot({ path: shot("conta") });
  pass("PERFIL_ANALISTA_APLICADO_COM_SENHA");

  await dlg.locator("textarea").fill("Suspensão sintética para teste isolado");
  await dlg.locator('input[type="password"]').fill(SENHA);
  await dlg.getByRole("button", { name: "Suspender", exact: true }).click();
  await esperar(async () => (await ctx.root.query("SELECT state FROM identity.account_state WHERE user_id=$1", [pessoa.id])).rows[0]?.state === "SUSPENDED", "conta não foi suspensa");
  await dlg.getByRole("button", { name: "Ativar", exact: true }).waitFor({ timeout: 15000 });
  await dlg.locator("textarea").fill("Reativação sintética para teste isolado");
  await dlg.locator('input[type="password"]').fill(SENHA);
  await dlg.getByRole("button", { name: "Ativar", exact: true }).click();
  await esperar(async () => (await ctx.root.query("SELECT state FROM identity.account_state WHERE user_id=$1", [pessoa.id])).rows[0]?.state === "ACTIVE", "conta não foi reativada");
  pass("ESTADO_DA_CONTA_SUSPENDER_E_ATIVAR");

  // Revogar o perfil Analista recém-aplicado.
  const concessao = (await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id=$1 AND role='ANALISTA' AND revoked_at IS NULL", [pessoa.id])).rows[0];
  await dlg.locator('input[type="password"]').fill(SENHA);
  await dlg.locator('[data-concessao="ANALISTA"]').getByRole("button", { name: "Revogar" }).click();
  await esperar(async () => (await ctx.root.query("SELECT revoked_at FROM identity.assignment WHERE id=$1", [concessao.id])).rows[0].revoked_at, "perfil não foi revogado")
    .catch(async (e) => { console.log("DIALOGO:", await dlg.locator(".notice.err").allInnerTexts(), ctx.lastError?.message); throw e; });
  pass("PERFIL_REVOGADO_PELO_PAINEL");
  await dlg.getByRole("button", { name: "Fechar", exact: true }).click();

  await us.locator("#us-tab-perfis").click();
  const cardSa = us.locator('[data-perfil="SUPERADMIN"]');
  await cardSa.waitFor();
  assert.match(await cardSa.innerText(), /Controle de Usuários[\s\S]*E-mail Global/, "Superadmin libera as duas áreas");
  assert.doesNotMatch(await us.locator('[data-perfil="ANALISTA"]').innerText(), /Controle de Usuários|E-mail Global/, "Analista não libera as áreas do Superadmin");
  if (shot("perfis")) await page.screenshot({ path: shot("perfis"), fullPage: true });
  pass("PERFIS_COM_PAINEIS_E_DONOS");

  await us.locator("#us-tab-funcionalidades").click();
  const celulas = async (id) => us.locator(`[data-matriz="paineis"] tr[data-painel="${id}"] td.c`).allInnerTexts();
  await us.locator('[data-matriz="paineis"]').waitFor();
  assert.deepEqual(await celulas("usuarios"), ["✓", "—", "—"], "Controle de Usuários: só Superadmin");
  assert.deepEqual(await celulas("analises"), ["✓", "✓", "✓"], "Central: os três perfis internos");
  assert.deepEqual(await celulas("analytics"), ["✓", "—", "—"]);
  await us.locator('[data-matriz="permissoes"] .us-area').first().click();
  assert.ok(await us.locator('[data-matriz="permissoes"] .us-sub').count() > 0, "área abre a lista de permissões");
  if (shot("funcionalidades")) await page.screenshot({ path: shot("funcionalidades"), fullPage: true });
  pass("MATRIZ_DE_FUNCIONALIDADES_POR_PERFIL");

  // ---- E-mail Global
  await page.goto(ctx.origin + "/#email-global", { waitUntil: "domcontentloaded" });
  const em = page.frameLocator('iframe[src*="module=comunicados"]');
  const internos = Number((await ctx.root.query("SELECT count(*) n FROM identity.broadcast_targets('INTERNAL')")).rows[0].n);
  assert.ok(internos >= 2, "há destinatários internos");
  await esperar(async () => (await em.locator('[data-publico="INTERNAL"] .em-cnt').innerText().catch(() => "")).includes(`${internos} destinat`), "contagem do público interno");
  const alvos = (await ctx.root.query("SELECT user_id FROM identity.broadcast_targets('INTERNAL')")).rows.map((r) => r.user_id);
  assert.ok(alvos.includes(pessoa.id) && !alvos.includes(optout.id), "quem desligou Administração fica fora do público");
  assert.equal(await em.locator("[data-enviar-comunicado]").isDisabled(), true, "sem texto não envia");
  const ASSUNTO = "Comunicado sintético " + randomUUID().slice(0, 6);
  await em.locator("#em-assunto").fill(ASSUNTO);
  await em.locator("#em-texto").fill("Olá, equipe.\n\nEste é um <b>teste isolado</b> do e-mail global.");
  assert.match(await em.locator("[data-previa]").innerText(), new RegExp(ASSUNTO + "[\\s\\S]*Olá, equipe\\.[\\s\\S]*<b>teste isolado</b>"), "prévia mostra o texto como texto");
  if (shot("email")) await page.screenshot({ path: shot("email"), fullPage: true });
  await em.locator("[data-enviar-comunicado]").click();
  const conf = em.getByRole("dialog", { name: "Confirmar envio do comunicado" });
  await conf.waitFor();
  assert.match(await conf.innerText(), new RegExp(`Enviar para ${internos} pessoas`));
  await conf.locator('input[type="password"]').fill(SENHA);
  await conf.locator("[data-confirmar-envio]").click();
  const b = await esperar(async () => (await ctx.root.query("SELECT id,recipients,audience FROM identity.broadcast WHERE subject=$1", [ASSUNTO])).rows[0], "comunicado não foi gravado");
  assert.equal(b.recipients, internos);
  const itens = (await ctx.root.query("SELECT user_id,state FROM identity.communication WHERE kind='ADMIN_BROADCAST' AND reference_id=$1", [b.id])).rows;
  assert.equal(itens.length, internos, "um item por destinatário");
  assert.ok(itens.every((i) => i.state === "QUEUED") && !itens.some((i) => i.user_id === optout.id));
  await em.locator(`[data-comunicado="${b.id}"]`).waitFor({ timeout: 15000 });
  if (shot("email-enviado")) await page.screenshot({ path: shot("email-enviado"), fullPage: true });
  pass("EMAIL_GLOBAL_ENFILEIRADO_POR_DESTINATARIO");

  // ---- API: mesma chave não duplica; validação; Analista e sessão sem senha recente bloqueados.
  const key = randomUUID(), corpo = { subject: "Repetição sintética", body: "Texto sintético de repetição.", audience: "SUPERADMIN" };
  const fresca = await ctx.session("lsnADMIN");
  // Senha confirmada há mais de 5 minutos: o banco recusa o envio (REAUTH_REQUIRED).
  await ctx.root.query("UPDATE identity.session_security SET recent_auth_at=now()-interval '10 minutes' WHERE token_hash=$1", [fresca.digest]);
  const semSenha = await ctx.request("/communication/broadcasts", { cookie: fresca.cookie, method: "POST", body: corpo });
  assert.equal(semSenha.response.status, 403, "envio exige senha recente: " + JSON.stringify(semSenha.json));
  await ctx.request("/auth/reauthenticate", { cookie: fresca.cookie, method: "POST", body: { password: SENHA }, expected: 200 });
  const r1 = await ctx.request("/communication/broadcasts", { cookie: fresca.cookie, method: "POST", body: corpo, key, expected: 201 });
  const r2 = await ctx.request("/communication/broadcasts", { cookie: fresca.cookie, method: "POST", body: corpo, key, expected: 201 });
  assert.equal(r2.json.id, r1.json.id); assert.equal(r2.response.headers.get("idempotency-replayed"), "true");
  assert.equal(Number((await ctx.root.query("SELECT count(*) n FROM identity.broadcast WHERE subject='Repetição sintética'")).rows[0].n), 1);
  await ctx.request("/communication/broadcasts", { cookie: fresca.cookie, method: "POST", body: { ...corpo, subject: "a\nb" }, expected: 422 });
  await ctx.request("/communication/broadcasts", { cookie: fresca.cookie, method: "POST", body: { ...corpo, audience: "TODO_MUNDO" }, expected: 422 });
  await ctx.request("/communication/broadcasts", { cookie: fresca.cookie, method: "POST", body: { ...corpo, html: "<b>x</b>" }, expected: 422 });
  pass("ENVIO_IDEMPOTENTE_E_VALIDADO");

  const analista = await nova("Analista Sintético Bloqueado", "analista");
  await ctx.request("/identity/grants", { cookie: fresca.cookie, method: "POST", expected: 201, body: { userId: analista.id, role: "ANALISTA", actions: [], context: "INTERNAL", parentId: raiz.id, expiresAt: new Date(Date.now() + 30 * 864e5).toISOString() } });
  await ctx.root.query("UPDATE identity.assignment SET revoked_at=now() WHERE user_id=$1 AND role='ADMIN_DELEGADO'", [analista.id]);
  const an = await ctx.session(analista.id);
  await ctx.request("/auth/reauthenticate", { cookie: an.cookie, method: "POST", body: { password: SENHA }, expected: 200 });
  for (const [path, method, body] of [["/communication/broadcasts", "GET"], ["/communication/broadcasts/audience?audience=ALL", "GET"], ["/communication/broadcasts", "POST", corpo], ["/communication/broadcast-templates", "GET"], ["/communication/broadcast-templates", "POST", { name: "Teste", description: "", audience: "ALL", subject: "Assunto", body: "Corpo com mais de dez letras.", design: {} }]]) {
    const r = await ctx.request(path, { cookie: an.cookie, method, body });
    assert.equal(r.response.status, 403, `${method} ${path} → ${r.response.status}`);
  }
  await assert.rejects(ctx.api.query("SELECT * FROM identity.broadcast"), /permission denied/);
  pass("ANALISTA_SEM_ACESSO_AO_EMAIL_GLOBAL");

  // ---- Worker com transporte falso (nenhum e-mail sai do processo): lê o texto pelo lease e monta o modelo ADTIS.
  const worker = await ctx.target.client("app_worker");
  try {
    await assert.rejects(worker.query("SELECT * FROM identity.broadcast"), /permission denied/);
    const enviados = [];
    const run = persistentCommunicationWorker({
      key: "a".repeat(64), origin: ctx.origin, provider: "resend", query: (sql, args) => worker.query(sql, args),
      transport: async (mail) => { enviados.push(mail); return { providerMessageId: randomUUID() }; },
    });
    for (let i = 0; i < 200 && (await ctx.root.query("SELECT 1 FROM identity.communication WHERE kind='ADMIN_BROADCAST' AND reference_id=$1 AND state='QUEUED'", [b.id])).rowCount; i++) await run();
    const nossos = enviados.filter((m) => m.subject === `${ASSUNTO} · ADTIS`);
    assert.equal(nossos.length, internos, "um e-mail por destinatário");
    assert.equal(nossos[0].communication.broadcast.body, "Olá, equipe.\n\nEste é um <b>teste isolado</b> do e-mail global.");
    assert.ok(nossos[0].communication.broadcast.recipient && typeof nossos[0].communication.broadcast.recipient.name === "string" && nossos[0].communication.broadcast.recipient.name.length > 0, "worker recebe nome real do destinatário");
    const estados = (await ctx.root.query("SELECT state,count(*)::int n FROM identity.communication WHERE reference_id=$1 GROUP BY state", [b.id])).rows;
    assert.deepEqual(estados, [{ state: "ACCEPTED", n: internos }]);
  } finally { await worker.end(); }
  pass("WORKER_MONTA_COMUNICADO_COM_TRANSPORTE_FALSO");

  // ---- Criação, edição, visualização ao vivo e exclusão de template manipulável no navegador
  await em.locator("#em-tab-novo").click();
  await em.locator('[data-tema="azul-executivo"]').click();
  await em.locator('[data-layout="banner"]').click();
  await em.locator('[data-fonte="georgia"]').click();
  await em.locator('[data-cor="#1d4ed8"]').click();
  await em.locator("[data-toggle-logo]").check();
  await em.locator('[data-header-badge="evento"]').click();
  await em.locator("#em-eyebrow").fill("COMUNICADO 2027");
  await em.locator("#em-brand").fill("ADTIS · Ciclos");
  await em.locator("#em-subtitle").fill("Abertura oficial do novo ciclo");
  await em.locator("#em-sig-name").fill("Coordenação DISEC");
  await em.locator("#em-assunto").fill("Modelo personalizado 2027");
  await em.locator("#em-texto").fill("Olá, {{primeiro_nome}},\n\nEste template foi criado e manipulado no editor visual.");
  await em.locator("#em-preview-nome").fill("Lucas Almeida");
  await em.locator('[data-add-bloco="callout"]').click();
  await em.locator('[data-add-bloco="stats"]').click();
  await em.locator('[data-add-bloco="steps"]').click();
  await em.locator('[data-add-bloco="keyvalue"]').click();
  await em.locator('[data-add-bloco="button"]').click();
  await em.locator('[data-bloco-index="1"] [data-bloco-up]').click();
  await em.locator("#em-footer-text").fill("Rodapé editável do template");
  await em.locator("#em-contact-email").fill("comunicacao@adtis.org.br");
  assert.equal(await em.locator("[data-previa]").getAttribute("data-layout-preview"), "banner");
  assert.match(await em.locator("[data-previa]").innerText(), /COMUNICADO 2027[\s\S]*ADTIS · Ciclos[\s\S]*Modelo personalizado 2027[\s\S]*Olá, Lucas,[\s\S]*Primeiro passo[\s\S]*Equipe ADTIS[\s\S]*Coordenação DISEC[\s\S]*comunicacao@adtis\.org\.br/);
  await em.locator("[data-undo]").click();
  assert.equal(await em.locator("#em-contact-email").inputValue(), "");
  await em.locator("[data-redo]").click();
  assert.equal(await em.locator("#em-contact-email").inputValue(), "comunicacao@adtis.org.br");
  await em.locator('[data-previa-formato="text"]').click();
  assert.match(await em.locator("[data-previa]").innerText(), /Prazo: 5 dias úteis/);
  await em.locator('[data-previa-formato="html"]').click();
  await em.locator("[data-abrir-salvar-template]").click();
  await em.locator("#em-tpl-nome").fill("Convite Ciclo 2027");
  await em.locator("[data-confirmar-salvar-template]").click();
  const tplRow = await esperar(async () => (await ctx.root.query("SELECT id,name,design FROM identity.broadcast_template WHERE name='Convite Ciclo 2027'")).rows[0], "template não foi salvo");
  assert.equal(tplRow.design.layout, "banner");
  assert.equal(tplRow.design.accentColor, "#1d4ed8");
  assert.equal(tplRow.design.fontFamily, "georgia");
  assert.equal(tplRow.design.showLogo, true);
  assert.equal(tplRow.design.headerBadge, "evento");
  assert.equal(tplRow.design.contactEmail, "comunicacao@adtis.org.br");
  assert.equal(tplRow.design.blocks[0].type, "stats", "reordenação de blocos salva");
  assert.equal(tplRow.design.blocks[1].type, "callout");
  assert.equal(tplRow.design.blocks[2].type, "steps");
  assert.equal(tplRow.design.blocks[3].type, "keyvalue");
  assert.equal(tplRow.design.blocks[4].type, "button");
  await em.locator("#em-tab-templates").click();
  await em.locator("#em-tpl-busca").fill("Convite Ciclo 2027");
  await em.locator(`[data-template-id="${tplRow.id}"]`).waitFor({ timeout: 10000 });
  await em.locator("#em-tpl-busca").fill("");
  await em.locator(`[data-editar-template="${tplRow.id}"]`).click();
  await em.locator("#em-assunto").fill("Modelo editado 2027");
  await em.locator("[data-atualizar-template]").click();
  await em.locator("#em-tpl-nome").fill("Convite Ciclo 2027 v2");
  await em.locator("[data-confirmar-salvar-template]").click();
  await esperar(async () => (await ctx.root.query("SELECT name FROM identity.broadcast_template WHERE id=$1", [tplRow.id])).rows[0]?.name === "Convite Ciclo 2027 v2", "edição do template não salvou");
  await em.locator("#em-tab-templates").click();
  await em.locator(`[data-excluir-template="${tplRow.id}"]`).click();
  await em.locator("[data-confirmar-excluir-template]").click();
  await esperar(async () => !(await ctx.root.query("SELECT 1 FROM identity.broadcast_template WHERE id=$1", [tplRow.id])).rowCount, "exclusão do template falhou");
  pass("TEMPLATES_EMAIL_GLOBAL_CRIADOS_EDITADOS_E_EXCLUIDOS");

  assert.deepEqual(erros, [], "sem erros de página");
  console.log("Áreas do Superadmin verificadas no banco descartável (sem envio real de e-mail).");
} finally {
  await browser?.close();
  await ctx.close();
}
