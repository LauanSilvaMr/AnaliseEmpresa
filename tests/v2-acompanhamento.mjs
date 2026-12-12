// 2.7 · Marcos depois da avaliação e painel de equidade no banco descartável: rota dos marcos (equipe), relatório
// trilha × marcos e equidade com supressão de grupos com menos de 5, e o quadro na Central.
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
  const atual = (await api("/disec/methods")).json.items[0];
  const s = (await ctx.request("/startups", {
    cookie, method: "POST", expected: 201,
    body: { name: "Acompanhamento Sintético Ltda", sector: "Saúde", city: "Fortaleza", documentType: "CNPJ", document: "11222333000181",
      profile: { contactName: "Responsável sintético", email: "acompanhamento@example.invalid", phone: "85988887777", stage: "Validação", summary: "Kits de diagnóstico sintéticos para a rede pública de saúde." } },
  })).json;
  const passa = { status: "pass", reason: "" };
  await ctx.request(`/startups/${s.id}/stage-entries`, { cookie, method: "POST", expected: 201,
    body: { stage: "TRIAGEM", reason: "Liberação sintética para o acompanhamento.", filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
  const aid = s.analysisId;
  let f = (await ctx.request("/analysis-flow", { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  if (!f.analysts.includes("lsnADMIN"))
    f = (await ctx.request("/analysis-flow/" + aid, { cookie, method: "POST", expected: 200, body: { revision: f.revision, action: "analistas", analysts: ["lsnADMIN"] } })).json;
  const oficial = (await ctx.request(`/analyses/${aid}`, { cookie, expected: 200 })).json;
  await ctx.request(`/analyses/${aid}/transition`, { cookie, method: "POST", expected: 200,
    body: { revision: oficial.revision, state: "EM_AUDITORIA", justification: "Triagem sintética aprovada para a entrevista DISEC.", triage: { companyStatus: "ATIVA", legalName: "Acompanhamento Sintético Ltda", cnae: "8640-2/02" } } });
  const ev = (await ctx.request(`/disec/analyses/${aid}`, { cookie, method: "POST", expected: 200, body: { action: "create", methodVersion: atual.version } })).json.items[0];
  const scores = atual.config.criteria.map((c) => ({ id: c.id, value: c.id === "traction" ? 2 : 4, filledBy: "analyst", evidence: "Evidência sintética", justification: "Análise sintética",
    answers: (c.questions || []).map((q) => ({ id: q.id, text: "Verificado" })) }));
  await ctx.request(`/disec/analyses/${aid}`, { cookie, method: "POST", expected: 200,
    body: { action: "complete", id: ev.id, revision: ev.revision, payload: { phase: "interview", priority: "A", primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct",
      verticalReason: "Kits de diagnóstico.", interviewDate: "2026-12-10", participants: "Equipe DISEC", strengths: "", limitations: "", evidenceValidations: [], scores } } });
  // Publicação sintética (só no banco descartável) com data antiga; o relatório lê workflow.result_release.
  await ctx.root.query(
    "INSERT INTO workflow.result_release(startup_id,startup_reference,evaluation_id,evaluation_reference,snapshot,published_by,published_at) VALUES($1,$1,$2,$2,'{}'::jsonb,'lsnADMIN','2025-01-10T12:00:00Z')",
    [s.id, ev.id],
  );

  // Marco da equipe: tipo, data e fonte validados; futuro recusado.
  await ctx.request(`/startups/${s.id}/milestones`, { cookie, method: "POST", expected: 422, body: { kind: "PILOTO", occurredOn: "2099-01-01", source: "https://exemplo.test" } });
  await ctx.request(`/startups/${s.id}/milestones`, { cookie, method: "POST", expected: 201, body: { kind: "PILOTO", occurredOn: "2025-04-01", source: "https://exemplo.test/piloto" } });
  const marcos = (await ctx.request(`/startups/${s.id}/milestones`, { cookie, expected: 200 })).json.items;
  assert.deepEqual(marcos.map((m) => [m.kind, m.occurred_on, m.origin]), [["PILOTO", "2025-04-01", "EQUIPE"]]);
  pass("MARCOS_EQUIPE");

  // Relatório: uma única empresa publicada → todos os grupos aparecem como "menos de 5".
  const rel = (await ctx.request("/analytics/disec-outcomes", { cookie, expected: 200 })).json;
  const trilha = rel.cruzamento.find((c) => c.empresas.rotulo === "menos de 5" && c.trilha);
  assert.ok(trilha);
  assert.ok(rel.cruzamento.every((c) => c.empresas.total === null), "nenhum grupo com 5 ou mais");
  assert.deepEqual(rel.equidade.vertical.map((g) => [g.grupo, g.rotulo, g.notaMedia]), [["V2", "menos de 5", null]]);
  assert.equal(JSON.stringify(rel).includes("Acompanhamento Sintético"), false, "relatório só com contagens, sem nomes");
  pass("ACOMPANHAMENTO_SUPRESSAO_MENOS_DE_5");

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(ctx.origin + "/#central-analise", { waitUntil: "domcontentloaded" });
  const central = page.frameLocator("#adtis-analises-frame");
  const painel = central.locator('section[aria-label="Acompanhamento e equidade"]');
  await painel.waitFor({ timeout: 30000 });
  assert.match(await painel.locator('[data-equidade="vertical"] tr[data-grupo="V2"]').textContent(), /menos de 5/);
  await painel.getByLabel("Empresa do marco").selectOption({ label: "Acompanhamento Sintético Ltda" });
  await painel.getByLabel("Tipo do marco").selectOption("CONTRATO");
  await painel.getByLabel("Data do marco").fill("2025-09-01");
  await painel.getByLabel("Fonte do marco").fill("https://exemplo.test/contrato");
  await painel.getByRole("button", { name: "Registrar marco" }).click();
  await page.waitForTimeout(1500);
  const depois = (await ctx.request(`/startups/${s.id}/milestones`, { cookie, expected: 200 })).json.items;
  assert.deepEqual(depois.map((m) => m.kind).sort(), ["CONTRATO", "PILOTO"]);
  assert.deepEqual(errors, []);
  pass("ACOMPANHAMENTO_QUADRO_CENTRAL");
} finally {
  await browser?.close();
  await ctx.close?.();
}
