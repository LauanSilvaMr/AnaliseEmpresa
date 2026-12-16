// "A caminho do ranking" mostra as 8 etapas da Central (banco descartável, navegador real):
// empresa na N1 da fila → Dados concluída, N1 atual, 6 pendentes, e o texto "Etapa 2 de 8".
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { SITUACOES } from "../shared/analysis-flow.mjs";

const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const admin = await ctx.session("lsnADMIN");
  const cookie = admin.cookie;
  const NOME = "Sintética a caminho";
  const s = (await ctx.request("/startups", { cookie, method: "POST", expected: 201, body: {
    name: NOME, sector: "Saúde", city: "Fortaleza", documentType: "CNPJ", document: "11222333000181",
    profile: { contactName: "Responsável sintético", email: "ranking@example.invalid", phone: "85988887777", stage: "Validação", summary: "Empresa sintética para o teste do ranking." },
  } })).json;
  const passa = { status: "pass", reason: "" };
  await ctx.request(`/startups/${s.id}/stage-entries`, { cookie, method: "POST", expected: 201,
    body: { stage: "TRIAGEM", reason: "Liberação sintética para a triagem de mesa.", filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
  let f = (await ctx.request("/analysis-flow", { cookie, expected: 200 })).json.items.find((i) => i.analysisId === s.analysisId);
  const acao = async (body) => { f = (await ctx.request("/analysis-flow/" + s.analysisId, { cookie, method: "POST", body: { revision: f.revision, ...body }, expected: 200 })).json; };
  if (!f.analysts.includes("lsnADMIN")) await acao({ action: "analistas", analysts: ["lsnADMIN"] });
  await acao({ action: "dados", recebidos: ["cnpj"], conferidos: ["cnpj"], concluir: true, campos: {
    cnpj: "11.222.333/0001-81", nome: NOME, responsavel: "Responsável sintético", data_dados: "01/12/2026",
    razao: "Sintética Ltda", contato: "ranking@example.invalid", doc: "Protocolo sintético", data_abertura: "10/03/2020", situacao: SITUACOES[0],
    just: "Cadastro sintético conferido.", setor: "Saúde", segmento: "Diagnóstico laboratorial e kits (IVD)", cep: "60000-000", endereco: "Rua Sintética, 100",
    porte: "Microempresa (ME)", natureza: "Sociedade empresária limitada", municipio: "Fortaleza", uf: "CE", lgpd: "sim" } });
  assert.equal(f.stage, 2, "empresa na N1 da Central");

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(ctx.origin + "/#ranking-geral", { waitUntil: "domcontentloaded" });
  const rk = page.frameLocator('iframe[src*="module=ranking"]');
  const card = rk.locator(`.pc[data-id="${s.id}"]`);
  await card.waitFor({ timeout: 45000 });
  await card.scrollIntoViewIfNeeded();
  const marcas = await card.locator(".stp > div").evaluateAll((els) => els.map((e) => (e.classList.contains("f") ? "f" : e.classList.contains("c") ? "c" : "-")).join(""));
  assert.equal(marcas, "fc------", "8 bolinhas: Dados concluída, N1 atual");
  assert.match(await card.textContent(), /Etapa 2 de 8 · falta concluir N1/);
  if (process.env.ADTIS_SHOT) await card.screenshot({ path: process.env.ADTIS_SHOT }).catch(() => undefined);
  console.log("PASS RANKING_8_ETAPAS_DA_CENTRAL");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await ctx.close?.();
}
