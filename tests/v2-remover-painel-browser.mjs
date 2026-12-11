// Botões de remover fora da Central (banco descartável, navegador real, rotas oficiais):
//  - Diagnóstico Empresarial → Leads: a lixeira do card apaga o lead (nome + motivo + senha); o diagnóstico
//    sai do banco e o id fica marcado como apagado (o navegador da pessoa recomeça com outro id);
//  - Painel de Empresas: a lixeira do card arquiva a empresa (sai da lista) e apaga outra definitivamente.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";

const SENHA = "Synthetic-only-password-12345";
const pass = (m) => console.log("PASS", m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
const esperar = async (check, msg, ms = 30000) => {
  const fim = Date.now() + ms;
  do { const v = await check(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } while (Date.now() < fim);
  assert.fail(msg);
};
try {
  const admin = await ctx.session("lsnADMIN");
  const cookie = admin.cookie;
  browser = await chromium.launch({ headless: true });

  // ---- Lead do Diagnóstico Empresarial (etapa 1 do formulário real)
  const ORG = "Lead sintético para apagar";
  const form = await browser.newPage();
  await form.route("https://fonts.googleapis.com/**", (r) => r.abort());
  await form.goto(ctx.origin + "/diagnostico");
  await form.locator("#next").waitFor();
  await form.fill("#emp", ORG);
  await form.fill("#resp", "Responsável sintético");
  await form.fill("#tel", "85988887777");
  await form.fill("#email", "teste.sintetico.adtis@outlook.com");
  await form.selectOption("#tipo", { index: 1 });
  await form.selectOption("#setor", "Telessaúde e telemedicina");
  await form.selectOption("#porte", { index: 1 });
  await form.selectOption("#tempo", { index: 1 });
  await form.evaluate(() => { for (const id of ["aceite", "veraz"]) { const el = document.getElementById(id); if (!el.checked) el.click(); } });
  await form.click("#next");
  const lead = await esperar(async () => (await ctx.root.query("SELECT instance_id,person_id::text FROM captacao.child_diagnostic WHERE identity_data->>'organizacao'=$1", [ORG])).rows[0], "lead não chegou ao banco");

  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(ctx.origin + "/#diagnostico-empresarial", { waitUntil: "domcontentloaded" });
  const hub = page.frameLocator('iframe[src*="module=diagnostico"]');
  await hub.locator("#dg-tab-leads").click({ timeout: 45000 });
  const lixo = hub.locator(`[data-apagar-lead="${ORG}"]`);
  await lixo.waitFor({ timeout: 30000 });
  // A lixeira fica encostada em "Abrir lead", na mesma linha do rodapé do card.
  const abrir = hub.locator(".lcard2").filter({ hasText: ORG }).first().locator(".btn-lead");
  const [bl, ba] = [await lixo.boundingBox(), await abrir.boundingBox()];
  assert.ok(Math.abs(ba.x - (bl.x + bl.width) - 8) <= 1.5, `lixeira a 8px de "Abrir lead": ${ba.x - (bl.x + bl.width)}`);
  assert.ok(Math.abs((bl.y + bl.height / 2) - (ba.y + ba.height / 2)) <= 1.5, "lixeira alinhada na altura de \"Abrir lead\"");
  if (process.env.ADTIS_SHOT) await hub.locator(".lcard2").filter({ hasText: ORG }).first().screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-lixeira.png") });
  console.log("PASS LIXEIRA_AO_LADO_DE_ABRIR_LEAD");
  await lixo.click();
  const dlg = hub.getByRole("dialog", { name: `Apagar lead ${ORG}` });
  await dlg.waitFor();
  const confirmar = dlg.locator("[data-confirmar-apagar-lead]");
  assert.equal(await confirmar.isDisabled(), true);
  await dlg.getByLabel("Motivo").fill("Lead sintético apagado no teste.");
  await dlg.getByLabel(/Digite o nome da organização/).fill(ORG);
  await dlg.getByLabel("Confirme sua senha").fill(SENHA);
  await confirmar.click();
  await dlg.waitFor({ state: "detached", timeout: 20000 });
  await lixo.waitFor({ state: "detached", timeout: 20000 });
  assert.equal((await ctx.root.query("SELECT 1 FROM captacao.child_diagnostic WHERE person_id=$1", [lead.person_id])).rowCount, 0, "diagnóstico apagado");
  assert.equal((await ctx.root.query("SELECT 1 FROM captacao.child_deleted_person WHERE person_id=$1", [lead.person_id])).rowCount, 1, "id marcado como apagado");
  const audit = await ctx.root.query("SELECT 1 FROM audit_event WHERE action='CHILD_LEAD_DELETED' AND target=$1", [lead.instance_id + ":" + lead.person_id]);
  assert.equal(audit.rowCount, 1, "exclusão registrada na auditoria");
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-leads.png") }).catch(() => undefined);
  pass("APAGAR_LEAD_PELO_CARD");

  // Sem a senha recente o servidor recusa (permissão crítica).
  const semSenha = await ctx.session("lsnADMIN");
  const r = await ctx.request("/filho/delete-lead", { cookie: semSenha.cookie, method: "POST", body: { instanceId: lead.instance_id, personId: lead.person_id, confirmation: ORG, reason: "Tentativa sem senha." } });
  assert.ok([403, 404].includes(r.response.status), "sem reautenticação ou já apagado: recusado (" + r.response.status + ")");
  pass("APAGAR_LEAD_EXIGE_PERMISSAO");

  // ---- Painel de Empresas
  const passa = { status: "pass", reason: "" };
  const criar = async (name, document) => {
    const s = (await ctx.request("/startups", { cookie, method: "POST", expected: 201, body: {
      name, sector: "Saúde", city: "Fortaleza", documentType: "CNPJ", document,
      profile: { contactName: "Responsável sintético", email: "remover@example.invalid", phone: "85988887777", stage: "Validação", summary: "Empresa sintética para teste de remoção." },
    } })).json;
    await ctx.request(`/startups/${s.id}/stage-entries`, { cookie, method: "POST", expected: 201,
      body: { stage: "TRIAGEM", reason: "Liberação sintética para a triagem de mesa.", filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
    return { ...s, name };
  };
  const A = await criar("Empresa sintética arquivar", "11222333000181");
  const B = await criar("Empresa sintética apagar", "11444777000161");
  await page.goto(ctx.origin + "/#dash-geral", { waitUntil: "domcontentloaded" });
  const remover = async (nome, opcao, definitiva = false) => {
    const f = page.frameLocator('iframe[src*="module=empresas"]');
    console.log("STEP remover", nome, opcao);
    await f.locator(`[data-remover-empresa="${nome}"]`).click({ timeout: 45000 });
    const d = f.getByRole("dialog", { name: `Remover ${nome}` });
    await d.waitFor();
    await d.getByRole("radio", { name: new RegExp(opcao) }).check();
    await d.getByLabel("Motivo").fill("Remoção sintética de teste.");
    await d.getByLabel(/Digite o nome da empresa/).fill(nome);
    if (definitiva) {
      await d.getByLabel(/EXCLUIR DEFINITIVAMENTE/).fill("EXCLUIR DEFINITIVAMENTE");
      await d.getByLabel("Confirme sua senha").fill(SENHA);
    }
    if (process.env.ADTIS_SHOT && definitiva) await page.screenshot({ path: process.env.ADTIS_SHOT }).catch(() => undefined);
    await d.locator("[data-confirmar-remover-empresa]").click();
    await d.waitFor({ state: "detached", timeout: 20000 });
    await f.locator(`[data-remover-empresa="${nome}"]`).waitFor({ state: "detached", timeout: 20000 });
  };
  await remover(A.name, "Arquivar");
  const arquivadas = (await ctx.request("/startups/archived", { cookie, expected: 200 })).json.items.map((i) => i.id);
  assert.ok(arquivadas.includes(A.id), "A em Arquivadas");
  pass("PAINEL_EMPRESAS_ARQUIVAR");
  await remover(B.name, "Apagar definitivamente", true);
  assert.equal((await ctx.root.query("SELECT 1 FROM startup WHERE id=$1", [B.id])).rowCount, 0, "B apagada do banco");
  pass("PAINEL_EMPRESAS_APAGAR");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await ctx.close?.();
}
