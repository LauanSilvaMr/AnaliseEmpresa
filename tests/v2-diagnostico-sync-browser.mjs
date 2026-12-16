// Formulário público do Core (/diagnostico) em banco descartável:
//  - a sincronização das etapas é silenciosa (nenhum aviso no canto da tela, nem de sucesso nem de falha);
//  - um id_pessoa apagado (LGPD/limpeza) guardado no navegador não trava o envio: o formulário começa outro;
//  - voltar a uma etapa anterior e avançar de novo atualiza as respostas sem conflito de etapa.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";

const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
const apagado = "eeb35130-4261-4fd0-b244-ae53a070ed39";
let browser;

async function waitFor(check, message) {
  const end = Date.now() + 20_000;
  do {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 250));
  } while (Date.now() < end);
  assert.fail(message);
}
const diagnostico = async () =>
  (await ctx.root.query("SELECT person_id::text,stage,revision,identity_data FROM captacao.child_diagnostic WHERE instance_id='adtis-filho-web'")).rows;

try {
  await ctx.root.query("INSERT INTO captacao.child_instance(id,last_seen_at) VALUES('adtis-filho-web',now()) ON CONFLICT DO NOTHING");
  await ctx.root.query("INSERT INTO captacao.child_deleted_person(instance_id,person_id,expires_at) VALUES('adtis-filho-web',$1,now()+interval '30 days')", [apagado]);

  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  const respostas = [];
  page.on("response", (r) => { if (r.url().includes("/api/filho/public-diagnostic")) respostas.push(r.status()); });
  await page.addInitScript((id) => { if (!localStorage.getItem("adtis_filho_person_v1")) localStorage.setItem("adtis_filho_person_v1", id); }, apagado);
  await page.goto(ctx.origin + "/diagnostico");
  await page.locator("#next").waitFor();

  await page.fill("#emp", "Organização sintética de saúde");
  await page.fill("#resp", "Responsável sintético");
  await page.fill("#tel", "85988887777");
  await page.fill("#email", "teste.sintetico.adtis@outlook.com");
  await page.selectOption("#tipo", { index: 1 });
  await page.selectOption("#setor", "Telessaúde e telemedicina");
  await page.selectOption("#porte", { index: 1 });
  await page.selectOption("#tempo", { index: 1 });
  await page.evaluate(() => { for (const id of ["aceite", "veraz"]) { const el = document.getElementById(id); if (!el.checked) el.click(); } });
  await page.click("#next");

  const primeiro = await waitFor(async () => (await diagnostico()).find((d) => d.stage === 1), "etapa 1 não chegou ao banco");
  assert.notEqual(primeiro.person_id, apagado, "um identificador apagado é trocado por um novo");
  assert.equal(await page.evaluate(() => localStorage.getItem("adtis_filho_person_v1")), primeiro.person_id);
  assert.deepEqual(respostas.slice(0, 2), [409, 200], "o servidor recusa o id apagado e aceita o novo");
  console.log("PASS ID_APAGADO_GERA_NOVO_E_SINCRONIZA");

  const responder = async () => page.evaluate(() => {
    for (const card of document.querySelectorAll("input[type=radio][value='1']")) {
      if (card.offsetParent !== null || card.closest("label")?.offsetParent !== null) card.click();
    }
  });
  await responder();
  await page.click("#next");
  await waitFor(async () => (await diagnostico()).find((d) => d.stage === 2), "etapa 2 não chegou ao banco");

  // Volta para a etapa 1, troca o setor e avança de novo: atualiza sem regredir a etapa.
  await page.click("#back");
  await page.click("#back");
  await page.selectOption("#setor", "Biotecnologia em saúde");
  const revAntes = (await diagnostico())[0].revision;
  await page.click("#next");
  const depois = await waitFor(async () => (await diagnostico()).find((d) => d.revision > revAntes), "a volta para a etapa 1 não sincronizou");
  assert.equal(depois.stage, 2, "a etapa gravada não regride");
  const setor = (await ctx.root.query("SELECT stages->'1'->'dados'->>'setor' s FROM captacao.child_diagnostic WHERE person_id=$1", [depois.person_id])).rows[0].s;
  assert.equal(setor, "Biotecnologia em saúde", "a resposta alterada chegou ao sistema");
  console.log("PASS VOLTAR_E_AVANCAR_ATUALIZA_SEM_CONFLITO");

  const avisos = await page.evaluate(() => [...document.querySelectorAll(".sync-chip,[role=status]")].map((el) => el.textContent.trim()).filter(Boolean));
  assert.deepEqual(avisos, [], "nenhum aviso de sincronização na tela");
  console.log("PASS SINCRONIZACAO_SILENCIOSA");

  // Lead em andamento: aparece no painel com o avanço real (2 de 5 etapas) e o detalhe mostra etapa a etapa.
  {
    const adminParcial = await ctx.session("lsnADMIN");
    const parcial = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
    await parcial.addCookies([{ name: "adtis_session", value: adminParcial.cookie.split("=")[1], url: ctx.origin }]);
    const pp = await parcial.newPage();
    await pp.goto(ctx.origin + "/#diagnostico-empresarial", { waitUntil: "domcontentloaded" });
    const errosP = [];
    pp.on("pageerror", (e) => errosP.push(e.message));
    const hubP = pp.frameLocator('iframe[src*="module=diagnostico"]');
    await pp.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready", null, { timeout: 30000 }).catch(() => undefined);
    try { await hubP.locator("#dg-tab-leads").click({ timeout: 45000 }); } catch (e) {
      if (process.env.ADTIS_SHOT) await pp.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-falha-parcial.png"), fullPage: true });
      console.log("ERROS_PAGINA", JSON.stringify(errosP), "FRAMES", JSON.stringify(pp.frames().map((f) => f.url())));
      throw e;
    }
    const cardP = hubP.locator(".lcard2").filter({ hasText: "Organização sintética de saúde" }).first();
    await cardP.waitFor({ timeout: 30000 });
    assert.match(await cardP.textContent(), /2 de 5 etapas · agora na etapa 3 · Solução e operação/, "card com o avanço real das etapas");
    assert.equal(await cardP.locator(".seg5 i.on").count(), 2, "2 segmentos preenchidos");
    assert.match(await hubP.locator(".ck").filter({ hasText: "Em andamento" }).textContent(), /1/);
    await cardP.click();
    const etp = hubP.locator("ol.etp li");
    await etp.first().waitFor({ timeout: 20000 });
    assert.deepEqual(await etp.evaluateAll((li) => li.map((x) => x.className)), ["ok", "ok", "agora", "falta", "falta"]);
    assert.match(await etp.nth(1).textContent(), /concluída.* · \d+ respostas/);
    if (process.env.ADTIS_SHOT) await pp.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-lead-parcial.png") });
    await parcial.close();
    console.log("PASS LEAD_EM_ANDAMENTO_PELO_AVANCO_DAS_ETAPAS");
  }

  // Termina o formulário e confere o reaproveitamento no painel: trilha provável no card e plano de ação no lead.
  await page.click("#next");
  await responder();
  await page.click("#next");
  await responder();
  await page.click("#next");
  if (await page.locator("#go").isVisible().catch(() => false)) await page.click("#go");
  const final = await waitFor(async () => (await diagnostico()).find((d) => d.stage === 5), "etapa 5 não chegou ao banco");
  const admin = await ctx.session("lsnADMIN");
  const wb = await ctx.request("/analytics/evaluation/workbench", { cookie: admin.cookie });
  assert.equal(wb.response.status, 200);
  assert.ok(wb.json.leads.some((l) => typeof l.percentual === "number"), "o servidor pontua o lead concluído");
  const painel = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await painel.addCookies([{ name: "adtis_session", value: admin.cookie.split("=")[1], url: ctx.origin }]);
  const dash = await painel.newPage();
  const erros = [];
  dash.on("pageerror", (e) => erros.push(e.message));
  await dash.goto(ctx.origin + "/#diagnostico-empresarial", { waitUntil: "domcontentloaded" });
  const hub = dash.frameLocator('iframe[src*="module=diagnostico"]');
  await dash.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === "ready", null, { timeout: 30000 }).catch(() => undefined);
  // Visão analítica: sem o bloco de Filtros; "Diagnósticos registrados · Por trilha" vem logo abaixo dos indicadores (Taxa de conclusão).
  await hub.locator('section[aria-label="Diagnósticos registrados"]').waitFor({ timeout: 45000 });
  await hub.getByText("TAXA DE CONCLUSÃO").waitFor({ timeout: 30000 });
  const ordem = await hub.locator("#dg-view").evaluate((v) => {
    const y = (el) => (el ? el.getBoundingClientRect().top : NaN);
    const filtros = v.querySelector('section[aria-label="Filtros"]');
    const trilha = v.querySelector('section[aria-label="Diagnósticos registrados"]');
    const taxa = [...v.querySelectorAll(".l")].find((e) => e.textContent.trim() === "TAXA DE CONCLUSÃO");
    return [filtros ? 1 : 0, y(trilha), y(taxa)];
  });
  assert.equal(ordem[0], 0, "o bloco de Filtros foi removido da Visão analítica");
  assert.ok(ordem[1] > ordem[2], "Por trilha abaixo da Taxa de conclusão: " + ordem.join(","));
  if (process.env.ADTIS_SHOT) await dash.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-visao.png"), fullPage: false });
  console.log("PASS SEM_FILTROS_E_POR_TRILHA_ABAIXO_DOS_INDICADORES");
  assert.equal(await hub.locator("#dg-tab-captacao").count(), 0, "aba Inteligência de Captação removida");
  assert.equal(await hub.getByRole("tab", { name: /Inteligência de Captação/ }).count(), 0);
  console.log("PASS SEM_ABA_INTELIGENCIA_DE_CAPTACAO");
  try { await hub.locator("#dg-tab-leads").click({ timeout: 30000 }); } catch (e) {
    if (process.env.ADTIS_SHOT) await dash.screenshot({ path: process.env.ADTIS_SHOT, fullPage: true });
    throw e;
  }
  const card = hub.getByRole("button", { name: /Abrir lead Organização sintética de saúde/ });
  await card.waitFor({ timeout: 30000 });
  for (let i = 0; i < 6 && !/%/.test(await card.textContent()); i++) {
    await hub.getByRole("button", { name: "Atualizar", exact: true }).first().click();
    await dash.waitForTimeout(1500);
  }
  const textoCard = await card.textContent();
  assert.match(textoCard, /N1 pendente: (Converter ou Conectar|Desenvolver ou Nutrir)/, "card mostra a trilha provável: " + textoCard);
  await card.click();
  const lead = hub.getByRole("dialog", { name: /Organização sintética de saúde/ });
  await lead.getByText("Plano de ação do diagnóstico").waitFor({ timeout: 20000 });
  assert.match(await lead.textContent(), /Práticas implantadas\s*\d+ de 31/);
  assert.match(await lead.textContent(), /O que fazer agora/);
  assert.match(await lead.textContent(), /Possibilidades após encaminhamento e N1/);
  // Encaminhar ao sistema: a trilha vem do diagnóstico (não é digitada).
  await lead.getByRole("button", { name: "Fechar lead" }).click();
  let aberto = false;
  for (const aba of ["visao", "leads", "empresas"]) {
    await hub.locator(`#dg-tab-${aba}`).click();
    const btn = hub.getByRole("button", { name: /^Encaminhar/ }).first();
    if (await btn.waitFor({ timeout: 8000 }).then(() => true, () => false)) { await btn.click(); aberto = true; break; }
  }
  assert.ok(aberto, "botão Encaminhar encontrado em alguma aba");
  const enc = hub.locator('[role=dialog][aria-labelledby="ovTitle"]');
  await enc.waitFor({ timeout: 20000 });
  await enc.getByText(/N1 pendente: (Converter ou Conectar|Desenvolver ou Nutrir)/).waitFor({ timeout: 20000 });
  // Selo da trilha provável visível (texto na cor da trilha, não branco sobre branco).
  const corSelo = await enc.locator(".trl.prov").first().evaluate((e) => getComputedStyle(e).color);
  assert.notEqual(corSelo, "rgb(255, 255, 255)", "selo da trilha provável legível");
  assert.match(await enc.textContent(), /Puxada do diagnóstico \(\d+% [<≥] 60\)/);
  if (process.env.ADTIS_SHOT) await enc.getByText(/N1 pendente:/).scrollIntoViewIfNeeded();
  console.log("PASS ENCAMINHAR_COM_TRILHA_DO_DIAGNOSTICO");
  // Encaminha sem CNPJ e completa o cadastro legal no Painel de Empresas (janela em 3 passos).
  await enc.locator("textarea").first().fill("Encaminhamento sintético para o teste do cadastro.");
  const senhaEnc = enc.getByLabel("Confirme sua senha");
  if (await senhaEnc.count()) await senhaEnc.fill("Synthetic-only-password-12345");
  await enc.locator(".cf-ck input").check();
  await enc.getByRole("button", { name: /^Encaminhar (ao sistema|com exceção)/ }).click();
  const novaEmpresa = await waitFor(async () => (await ctx.root.query("SELECT id FROM startup WHERE name=$1", ["Organização sintética de saúde"])).rows[0], "encaminhamento não criou a empresa");
  await dash.goto(ctx.origin + "/#dash-geral", { waitUntil: "domcontentloaded" });
  const emp = dash.frameLocator('iframe[src*="module=empresas"]');
  await emp.getByRole("button", { name: "Entrar em contato: Organização sintética de saúde" }).click({ timeout: 45000 });
  const cad = emp.getByRole("dialog");
  await cad.getByText("Completar o cadastro legal").waitFor();
  assert.equal(await cad.locator(".cad-s").count(), 3, "três passos");
  assert.match(await cad.locator(".mf").textContent(), /Passo 1 de 3/);
  await cad.getByLabel("Informe o CNPJ").fill("11.444.777/0001-61");
  await cad.getByText("✓ válido").waitFor();
  await cad.locator(".cad-ck input").check();
  assert.match(await cad.locator(".mf").textContent(), /Pronto para confirmar/);
  if (process.env.ADTIS_SHOT) await dash.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-cadastro.png") });
  await cad.getByRole("button", { name: "Confirmar CNPJ" }).click();
  await cad.waitFor({ state: "detached", timeout: 20000 });
  const reg = (await ctx.root.query("SELECT document_type FROM startup_legal_identity WHERE startup_id=$1", [novaEmpresa.id])).rows[0];
  assert.equal(reg?.document_type, "CNPJ", "CNPJ registrado pela janela");
  console.log("PASS CADASTRO_LEGAL_EM_3_PASSOS");
  // Liberar para a triagem: janela larga e, em cada filtro, os dados do próprio lead para conferir.
  await emp.getByRole("button", { name: /^Liberar.*: Organização sintética de saúde$/ }).click({ timeout: 30000 });
  const lib = emp.getByRole("dialog");
  await lib.locator(".lib-side").waitFor({ timeout: 20000 });
  const largura = await lib.evaluate((d) => d.getBoundingClientRect().width);
  assert.ok(largura > 1000, "janela larga: " + largura);
  const altura = await lib.evaluate((d) => d.getBoundingClientRect().height);
  assert.ok(altura > 500, "janela alta (não achatada): " + altura);
  assert.equal(await lib.evaluate((d) => getComputedStyle(d).display), "block");
  await lib.locator(".evd dt", { hasText: "Setor informado" }).first().waitFor({ timeout: 20000 });
  const textoLib = await lib.textContent();
  assert.match(textoLib, /Biotecnologia em saúde/, "setor do lead");
  assert.match(textoLib, /Responsável sintético/, "decisor do lead");
  assert.match(textoLib, /11\.444\.777\/0001-61/, "CNPJ do lead");
  assert.match(textoLib, /Diagnóstico\s*\d+%/, "resultado do diagnóstico");
  assert.match(textoLib, /Termo de uso aceito\s*Sim/, "termo aceito no formulário");
  if (process.env.ADTIS_SHOT) await dash.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, "-liberar.png") });
  console.log("PASS LIBERAR_COM_DADOS_DO_LEAD");
  if (process.env.ADTIS_SHOT) await dash.screenshot({ path: process.env.ADTIS_SHOT });
  assert.deepEqual(erros, []);
  assert.ok(final.person_id);
  console.log("PASS LEAD_COM_PLANO_E_TRILHA_PROVAVEL");
} finally {
  await browser?.close();
  await ctx.close?.();
}
