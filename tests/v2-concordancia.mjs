// 2.6 · Concordância entre analistas no banco descartável: o Superadmin sorteia, o segundo analista avalia às
// cegas (sem ver as notas do primeiro) e o relatório compara; a avaliação e o resultado não mudam.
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
    body: { name: "Concordância Sintética Ltda", sector: "Saúde", city: "Fortaleza", documentType: "CNPJ", document: "11222333000181",
      profile: { contactName: "Responsável sintético", email: "concordancia@example.invalid", phone: "85988887777", stage: "Validação", summary: "Kits de diagnóstico sintéticos para a rede pública de saúde." } },
  })).json;
  const passa = { status: "pass", reason: "" };
  await ctx.request(`/startups/${s.id}/stage-entries`, { cookie, method: "POST", expected: 201,
    body: { stage: "TRIAGEM", reason: "Liberação sintética para a concordância.", filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
  const aid = s.analysisId;
  let f = (await ctx.request("/analysis-flow", { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  if (!f.analysts.includes("lsnADMIN"))
    f = (await ctx.request("/analysis-flow/" + aid, { cookie, method: "POST", expected: 200, body: { revision: f.revision, action: "analistas", analysts: ["lsnADMIN"] } })).json;
  const oficial = (await ctx.request(`/analyses/${aid}`, { cookie, expected: 200 })).json;
  await ctx.request(`/analyses/${aid}/transition`, { cookie, method: "POST", expected: 200,
    body: { revision: oficial.revision, state: "EM_AUDITORIA", justification: "Triagem sintética aprovada para a entrevista DISEC.", triage: { companyStatus: "ATIVA", legalName: "Concordância Sintética Ltda", cnae: "8640-2/02" } } });
  const ev = (await ctx.request(`/disec/analyses/${aid}`, { cookie, method: "POST", expected: 200, body: { action: "create", methodVersion: atual.version } })).json.items[0];
  const scores = atual.config.criteria.map((c) => ({ id: c.id, value: c.id === "traction" ? 2 : 4, filledBy: "analyst", evidence: "Evidência sintética", justification: "Análise sintética",
    answers: (c.questions || []).map((q) => ({ id: q.id, text: "Verificado" })) }));
  await ctx.request(`/disec/analyses/${aid}`, { cookie, method: "POST", expected: 200,
    body: { action: "complete", id: ev.id, revision: ev.revision, payload: { phase: "interview", priority: "A", primaryVertical: "V2", secondaryVerticals: [], verticalFit: "direct",
      verticalReason: "Kits de diagnóstico.", interviewDate: "2026-12-10", participants: "Equipe DISEC", strengths: "", limitations: "", evidenceValidations: [], scores } } });
  const antes = (await ctx.root.query("SELECT payload, result FROM adtis.disec_evaluation WHERE id=$1", [ev.id])).rows[0];

  // Segundo analista sintético (só leitura de avaliação; sem edição DISEC).
  const rev = "u_cnc_rev";
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Segundo analista sintético','ANALISTA',true)", [rev]);
  const raiz = (await ctx.root.query("SELECT id, expires_at FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND revoked_at IS NULL LIMIT 1")).rows[0];
  await ctx.root.query(
    "INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by,expires_at) VALUES($1,'ANALISTA',ARRAY['evaluation.read'],'INTERNAL','GLOBAL',$2,'lsnADMIN',$3)",
    [rev, raiz.id, raiz.expires_at],
  );
  const revCookie = (await ctx.session(rev)).cookie;

  // Quem avaliou não recebe a própria avaliação; só o Superadmin sorteia.
  const sozinho = (await ctx.request("/analytics/disec-agreement/sample", { cookie, method: "POST", expected: 201, body: { size: 5, reviewers: ["lsnADMIN"] } })).json;
  assert.equal(sozinho.sampled, 0, "o avaliador não faz a própria segunda avaliação");
  await ctx.request("/analytics/disec-agreement/sample", { cookie: revCookie, method: "POST", expected: 403, body: { size: 1, reviewers: [rev] } });
  const amostra = (await ctx.request("/analytics/disec-agreement/sample", { cookie, method: "POST", expected: 201, body: { size: 5, reviewers: [rev] } })).json;
  assert.equal(amostra.sampled, 1);
  assert.match(amostra.seed, /^\d{4}-T[1-4]:0$/);
  pass("CONCORDANCIA_SORTEIO");

  // Às cegas: o segundo analista vê empresa e critérios, nunca as notas da primeira avaliação.
  const minhas = (await ctx.request("/analytics/disec-agreement/mine", { cookie: revCookie, expected: 200 })).json.items;
  assert.equal(minhas.length, 1);
  assert.deepEqual(minhas[0].scores, {});
  const texto = JSON.stringify(minhas[0]);
  for (const proibido of ["payload", "result", "value", "evidence", "Evidência sintética", "evaluator"]) assert.equal(texto.includes(proibido), false, `não expõe ${proibido}`);
  await ctx.request("/analytics/disec-agreement", { cookie: revCookie, expected: 403 });
  pass("CONCORDANCIA_AS_CEGAS");

  // Navegador: o segundo analista avalia pela Central.
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addCookies([{ name: "adtis_session", value: revCookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(ctx.origin + "/#central-analise", { waitUntil: "domcontentloaded" });
  const central = page.frameLocator("#adtis-analises-frame");
  const painel = central.locator('section[aria-label="Concordância entre analistas"]');
  await painel.waitFor({ timeout: 30000 });
  await painel.getByRole("button", { name: /Concordância Sintética Ltda/ }).click();
  for (const c of atual.config.criteria) await painel.getByRole("group", { name: `Nota cega · ${c.code}` }).getByRole("button", { name: c.id === "traction" ? "4" : "3", exact: true }).click();
  await painel.getByRole("button", { name: "Enviar segunda avaliação" }).click();
  await painel.getByRole("button", { name: /Concordância Sintética Ltda .* enviada/ }).waitFor({ timeout: 15000 });
  assert.deepEqual(errors, []);
  pass("CONCORDANCIA_FORMULARIO_CEGO");

  // Relatório: A2 diverge 2 pontos (2 × 4); os demais 1 ponto (4 × 3). Nada muda na avaliação.
  const rel = (await ctx.request("/analytics/disec-agreement", { cookie, expected: 200 })).json;
  assert.equal(rel.enviadas, 1);
  const por = Object.fromEntries(rel.relatorio.criterios.map((c) => [c.code, c]));
  assert.equal(por.A2.diferencaMedia, 2);
  assert.equal(por.A1.diferencaMedia, 1);
  assert.equal(rel.relatorio.maisDivergentes[0], "A2");
  const depois = (await ctx.root.query("SELECT payload, result FROM adtis.disec_evaluation WHERE id=$1", [ev.id])).rows[0];
  assert.deepEqual(depois, antes, "o relatório não muda notas");
  await ctx.request(`/analytics/disec-agreement/${minhas[0].id}`, { cookie: revCookie, method: "POST", expected: 409, body: { scores: {}, submit: false } });
  pass("CONCORDANCIA_RELATORIO_SEM_MUDAR_NOTAS");
} finally {
  await browser?.close();
  await ctx.close?.();
}
