// 1.1 · Tela da devolutiva: abrir na etapa 8 (Publicação), editar, salvar, aprovar e ver o status mudar.
// Sem aprovação nada entra na fila institucional; com aprovação, o envio fica QUEUED (nenhum worker roda aqui,
// nenhum e-mail real é enviado). Banco descartável.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { ativarMeta4 } from "../scripts/ativar-metodologia-meta4.mjs";

const pass = (m) => console.log("PASS", m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;

try {
  const admin = await ctx.session("lsnADMIN");
  const cookie = admin.cookie;
  await ctx.request("/auth/reauthenticate", { cookie, method: "POST", body: { password: "Synthetic-only-password-12345" }, expected: 200 });
  const api = async (path, body) => {
    const r = await ctx.request(path, body === undefined ? { cookie } : { cookie, method: "POST", body });
    return { status: r.response.status, json: r.json };
  };
  await ativarMeta4(api);
  const metodos = (await api("/disec/methods")).json.items;
  const atual = metodos[0];

  const s = (
    await ctx.request("/startups", {
      cookie, method: "POST", expected: 201,
      body: {
        name: "Devolutiva Sintética Ltda", sector: "Saúde", city: "Fortaleza", documentType: "CNPJ", document: "11222333000181",
        profile: { contactName: "Responsável sintético", email: "devolutiva@example.invalid", phone: "85988887777", stage: "Validação", summary: "Kits de diagnóstico sintéticos para a rede pública de saúde." },
      },
    })
  ).json;
  const passa = { status: "pass", reason: "" };
  await ctx.request(`/startups/${s.id}/stage-entries`, {
    cookie, method: "POST", expected: 201,
    body: { stage: "TRIAGEM", reason: "Liberação sintética para a devolutiva.", filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } },
  });
  const aid = s.analysisId;
  let f = (await ctx.request("/analysis-flow", { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  if (!f.analysts.includes("lsnADMIN"))
    f = (await ctx.request("/analysis-flow/" + aid, { cookie, method: "POST", expected: 200, body: { revision: f.revision, action: "analistas", analysts: ["lsnADMIN"] } })).json;
  const oficial = (await ctx.request(`/analyses/${aid}`, { cookie, expected: 200 })).json;
  await ctx.request(`/analyses/${aid}/transition`, {
    cookie, method: "POST", expected: 200,
    body: { revision: oficial.revision, state: "EM_AUDITORIA", justification: "Triagem sintética aprovada para a entrevista DISEC.", triage: { companyStatus: "ATIVA", legalName: "Devolutiva Sintética Ltda", cnae: "8640-2/02" } },
  });
  const ev = (await ctx.request(`/disec/analyses/${aid}`, { cookie, method: "POST", expected: 200, body: { action: "create", methodVersion: atual.version } })).json.items[0];
  const scores = atual.config.criteria.map((c) => ({
    id: c.id, value: c.id === "regulatory" ? 2 : 4, filledBy: "analyst",
    evidence: "Evidência sintética conferida", justification: "Análise sintética",
    answers: (c.questions || []).map((q) => ({ id: q.id, text: "Verificado" })),
  }));
  await ctx.request(`/disec/analyses/${aid}`, {
    cookie, method: "POST", expected: 200,
    body: { action: "complete", id: ev.id, revision: ev.revision, payload: {
      phase: "interview", priority: "A", primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct",
      verticalReason: "Kits de diagnóstico para a rede pública.", interviewDate: "2026-12-10", participants: "Equipe DISEC",
      strengths: "", limitations: "", evidenceValidations: [], scores,
    } },
  });
  // Etapa 8 (Publicação) no fluxo da Central.
  await ctx.root.query("UPDATE adtis.analysis_flow SET stage=8 WHERE analysis_id=$1", [aid]);
  // Membro sintético da startup: destinatário possível do envio (só QUEUED; nenhum worker roda).
  const membro = "u_dev_membro";
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Membro sintético da devolutiva','USUARIO',true)", [membro]);
  await ctx.root.query("INSERT INTO identity.principal(user_id,login,verified_at) VALUES($1,'devolutiva.sintetica@adtis.org.br',now())", [membro]);
  await ctx.root.query("INSERT INTO identity.membership(user_id,startup_id,reference,active) VALUES($1,$2,$2,true) ON CONFLICT DO NOTHING", [membro, s.id]);
  const fila = async () => Number((await ctx.root.query("SELECT count(*) n FROM identity.communication WHERE kind='DEVOLUTIVA_RESULTADO' AND reference_id=$1", [aid])).rows[0].n);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(ctx.origin + "/#central-analise", { waitUntil: "domcontentloaded" });
  const central = page.frameLocator("#adtis-analises-frame");
  await central.getByRole("button", { name: /Devolutiva →/ }).first().click({ timeout: 30000 });
  const dlg = central.getByRole("dialog", { name: /^Devolutiva · / });
  await dlg.waitFor({ timeout: 20000 });
  const texto = dlg.getByLabel("Texto da devolutiva");
  await texto.waitFor({ timeout: 20000 });
  assert.match(await texto.inputValue(), /Pontos fortes[\s\S]*Como contestar a avaliação/, "prévia montada por modelos fixos");
  assert.match(await dlg.locator(".dvl-estado").textContent(), /Prévia/);

  // Editar e salvar: rascunho, nada na fila.
  await texto.fill((await texto.inputValue()) + "\n\nObservação da equipe: retorno sintético para o teste.");
  await dlg.getByRole("button", { name: "Salvar rascunho" }).click();
  await dlg.locator('[data-devolutiva="RASCUNHO"]').waitFor({ timeout: 15000 });
  assert.match(await dlg.locator(".dvl-estado").textContent(), /Rascunho/);
  const salvo = (await ctx.request(`/analyses/${aid}/devolutiva`, { cookie, expected: 200 })).json.draft;
  assert.equal(salvo.state, "RASCUNHO");
  assert.match(salvo.body_text, /retorno sintético para o teste/, "edição gravada");
  assert.equal(await fila(), 0, "sem aprovação, nada é enfileirado");
  pass("DEVOLUTIVA_EDITAR_SEM_ENFILEIRAR");

  // Aprovar: status muda, aprovador e data aparecem e o envio entra na fila.
  await dlg.getByRole("button", { name: "Aprovar e enfileirar envio" }).click();
  await dlg.locator('[data-devolutiva="APROVADA"]').waitFor({ timeout: 15000 });
  assert.match(await dlg.locator(".dvl-estado").textContent(), /Aprovada/);
  assert.match(await dlg.locator(".dvl-aprov").textContent(), /Aprovada por .+ em \d{2}\/\d{2}\/\d{4}/);
  assert.equal(await fila(), 1, "aprovação enfileirou um envio");
  const st = (await ctx.root.query("SELECT state FROM identity.communication WHERE kind='DEVOLUTIVA_RESULTADO' AND reference_id=$1", [aid])).rows[0].state;
  assert.equal(st, "QUEUED", "só na fila; nenhum worker enviou");
  assert.equal(await dlg.getByRole("button", { name: "Aprovar e enfileirar envio" }).isDisabled(), true, "aprovada sem mudança não reaprova");
  assert.deepEqual(errors, []);
  pass("DEVOLUTIVA_APROVAR_E_STATUS");
} finally {
  await browser?.close();
  await ctx.close?.();
}
