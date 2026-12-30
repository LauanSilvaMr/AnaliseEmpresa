import assert from "node:assert/strict";
import { chromium } from "playwright";
import { testRuntime } from "./v2-test-runtime.mjs";
import { ativarMeta4 } from "../scripts/ativar-metodologia-meta4.mjs";
import { ativarAncorasCompletas } from "../scripts/ativar-ancoras-completas.mjs";
import { SITUACOES } from "../shared/analysis-flow.mjs";
import { HourlySchedulerService } from "../server/analytics/bundle.mjs";
import { registroSugestao, SUGESTAO_FORMULARIO } from "../shared/disec-suggestion.mjs";

const pass = (m) => console.log("PASS", m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;

try {
  const admin = await ctx.session("lsnADMIN");
  const cookie = admin.cookie;
  await ctx.request("/auth/reauthenticate", {
    cookie,
    method: "POST",
    body: { password: "Synthetic-only-password-12345" },
    expected: 200,
  });
  const api = async (path, body, method) => {
    const r = await ctx.request(
      path,
      body === undefined ? { cookie } : { cookie, method: method || "POST", body },
    );
    return { status: r.response.status, json: r.json };
  };

  await ativarMeta4(api);
  const ancRes = await ativarAncorasCompletas(api);
  const { versao } = ancRes;
  const metodo = (await api("/disec/methods")).json.items.find((m) => m.version === versao).config;
  pass(`META4_E_ANCORAS v${versao}`);

  // 1. Verifica 2.2: lsnADMIN sem MFA; ADMIN_DELEGADO com permissão crítica passa a exigir MFA.
  assert.equal(
    (await ctx.root.query("SELECT identity.mfa_needed('lsnADMIN') AS n")).rows[0].n,
    false,
    "lsnADMIN preserva login sem MFA",
  );
  await ctx.root.query(
    "INSERT INTO adtis.app_user(id, name, role, active) VALUES('u_del_crit', 'Delegado Crítico', 'ANALISTA', true) ON CONFLICT DO NOTHING",
  );
  const rootGrant = (
    await ctx.root.query(
      "SELECT id, expires_at FROM identity.assignment WHERE user_id='lsnADMIN' AND role='SUPERADMIN' AND revoked_at IS NULL LIMIT 1",
    )
  ).rows[0];
  await ctx.root.query(
    `INSERT INTO identity.assignment(user_id, role, actions, context, scope_type, parent_id, issued_by, expires_at)
     VALUES('u_del_crit', 'ADMIN_DELEGADO', ARRAY['evaluation.publish'], 'INTERNAL', 'GLOBAL', $1, 'lsnADMIN', $2)`,
    [rootGrant.id, rootGrant.expires_at],
  );
  assert.equal(
    (await ctx.root.query("SELECT identity.mfa_needed('u_del_crit') AS n")).rows[0].n,
    true,
    "ADMIN_DELEGADO com permissão crítica exige MFA",
  );
  pass("MFA_2_2");

  // 2. Cria startup, grava profile.registry (CNAE saúde + IBGE Fortaleza) e libera para TRIAGEM.
  const manual = (
    await ctx.request("/startups", {
      cookie,
      method: "POST",
      expected: 201,
      body: {
        name: "BioSaúde 105 Ltda",
        sector: "Saúde",
        city: "Fortaleza",
        documentType: "CNPJ",
        document: "11222333000181",
        profile: {
          contactName: "Ana Paula",
          email: "contato105@example.invalid",
          phone: "85988887777",
          stage: "Validação",
          summary: "Dispositivos médicos conectados para hospitais do SUS.",
        },
      },
    })
  ).json;
  await ctx.root.query(
    `UPDATE adtis.startup_legal_identity
     SET profile = profile || jsonb_build_object(
       'registry',
       '{"status":"ATIVA","cnae":"3250-7/01","municipioIbge":"2304400","queriedAt":"2026-12-10T10:00:00Z"}'::jsonb
     )
     WHERE startup_id = $1`,
    [manual.id],
  );
  const passa = { status: "pass", reason: "" };
  await ctx.request(`/startups/${manual.id}/stage-entries`, {
    cookie,
    method: "POST",
    expected: 201,
    body: {
      stage: "TRIAGEM",
      reason: "Liberação para validação dos fluxos da migração 105.",
      filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa },
    },
  });
  const aid = manual.analysisId;

  // 3. Semear evidência pública (4.1) via função SECURITY DEFINER de 105.
  await ctx.root.query(
    `SELECT adtis.scheduler_sync_public_evidence($1, $2::jsonb)`,
    [
      manual.id,
      JSON.stringify([
        {
          fonte: "ANVISA",
          fonteNome: "ANVISA · dados abertos",
          chave: "a".repeat(64),
          identificador: "registro 80000000099",
          resumo: "Monitor Multiparamétrico Teste 105",
          criterios: ["regulatory"],
          dataDoDado: "2026-11-15",
          consultadoEm: "2026-12-11T06:00:00Z",
          url: "https://dados.anvisa.gov.br/dados/TA_PRODUTO_SAUDE_SITE.csv",
          regra: "evidencia-publica-anvisa",
          versao: "2026.12.1",
        },
      ]),
    ],
  );

  // 4. Verifica scheduler hourly_sla_scan contra app_api real (não pode retornar 0).
  const slaSnap = (await ctx.root.query("SELECT adtis.scheduler_sla_snapshot() AS s")).rows[0].s;
  assert.ok(Number(slaSnap.openCount) >= 1, `openCount=${slaSnap.openCount} deve contar a análise ativa`);
  const sched = new HourlySchedulerService({ pool: ctx.runtime });
  const runSla = await sched.runJob("hourly_sla_scan", { triggerMode: "MANUAL", triggeredBy: "lsnADMIN" });
  assert.ok(runSla.metrics.open_analyses >= 1, "hourly_sla_scan contou análise real via app_api");
  const runEv = await sched.runJob("daily_health_digest", { triggerMode: "MANUAL", triggeredBy: "lsnADMIN" });
  assert.equal(runEv.metrics.public_evidence_active, false, "flag evidência pública continua desligada");
  pass("SCHEDULER_SLA_PG_REAL");

  // 5. Conclui etapa Dados para abrir N1
  let f = (await ctx.request("/analysis-flow", { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  const acao = async (body) => {
    f = (
      await ctx.request("/analysis-flow/" + aid, {
        cookie,
        method: "POST",
        body: { revision: f.revision, ...body },
        expected: 200,
      })
    ).json;
  };
  if (!f.analysts.includes("lsnADMIN")) await acao({ action: "analistas", analysts: ["lsnADMIN"] });
  await acao({
    action: "dados",
    recebidos: ["cnpj"],
    conferidos: ["cnpj"],
    concluir: true,
    campos: {
      cnpj: "11.222.333/0001-81",
      nome: "BioSaúde 105 Ltda",
      responsavel: "Ana Paula",
      data_dados: "01/12/2026",
      razao: "BioSaúde 105 Ltda",
      contato: "contato105@example.invalid",
      doc: "Protocolo sintético",
      data_abertura: "10/03/2020",
      situacao: SITUACOES[0],
      just: "Dados conferidos.",
      setor: "Saúde",
      segmento: "Diagnóstico laboratorial e kits (IVD)",
      cep: "60000-000",
      endereco: "Rua Sintética, 100",
      porte: "Microempresa (ME)",
      natureza: "Sociedade empresária limitada",
      municipio: "Fortaleza",
      uf: "CE",
      lgpd: "sim",
    },
  });

  // 6. Browser real (Chromium): Minha Fila, Prazos Superadmin, ModalN1 (B5, CNAE, Evidências Públicas) e ModalRevisao
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: "adtis_session", value: cookie.split("=")[1], url: ctx.origin }]);
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto(ctx.origin + "/#central-analise", { waitUntil: "domcontentloaded" });
  const central = page.frameLocator("#adtis-analises-frame");

  // 4.2 Minha fila + editor de prazos do Superadmin
  await central.locator("[data-minha-fila]").waitFor({ timeout: 25000 });
  await central.locator("[data-minha-fila]").click();
  await central.locator("[data-minha-fila-resumo]").waitFor({ timeout: 10000 });
  await central.locator("[data-config-prazos]").click();
  await central.locator('[data-prazo-grupo="N1"]').fill("8");
  await central.locator("[data-salvar-prazos]").click();
  await page.waitForTimeout(500);
  const slaAfter = (await ctx.request("/analysis-flow/sla-config", { cookie, expected: 200 })).json;
  assert.equal(slaAfter.config.dias.N1, 8, "Prazo N1 salvo pelo Superadmin");
  pass("BROWSER_MINHA_FILA_E_PRAZOS");

  // ModalN1: B5 município Fortaleza, pista CNAE, confirmar evidência pública
  await central.getByRole("button", { name: /Triagem de mesa/ }).first().click({ timeout: 20000 });
  const n1 = central.getByRole("dialog", { name: /^N1 · / });
  await n1.waitFor({ timeout: 20000 });
  await n1.getByRole("button", { name: /Começar a F2/ }).click();
  await n1.locator("[data-evidencias-publicas]").waitFor({ timeout: 15000 });
  await n1.getByText(/B5 veio do município da sede/i).waitFor({ timeout: 10000 });
  await n1.locator('[data-evidencia-acao="CONFIRMADA"]').first().click();
  await page.waitForTimeout(500);
  const evList = (await ctx.request(`/startups/${manual.id}/public-evidences`, { cookie, expected: 200 })).json.items;
  assert.equal(evList[0].state, "CONFIRMADA", "Confirmar evidência pública atualizou no banco");
  await n1.getByRole("tab", { name: /^F3/ }).click();
  await n1.locator("[data-cnae-dica]").waitFor({ timeout: 10000 });
  await n1.getByRole("button", { name: "Cancelar" }).click();
  pass("BROWSER_MODAL_N1_B5_CNAE_EVIDENCIAS");

  // Prepara avaliação DISEC completa e move fluxo para Revisão (etapa 5)
  const officialAnalysis = (await ctx.request(`/analyses/${aid}`, { cookie, expected: 200 })).json;
  await ctx.request(`/analyses/${aid}/transition`, {
    cookie,
    method: "POST",
    expected: 200,
    body: {
      revision: officialAnalysis.revision,
      state: "EM_AUDITORIA",
      justification: "Triagem cadastral e documental aprovada para entrevista DISEC.",
      triage: { companyStatus: "ATIVA", legalName: "BioSaúde 105 Ltda", cnae: "3250-7/01" },
    },
  });
  const disecInit = (
    await ctx.request(`/disec/analyses/${aid}`, {
      cookie,
      method: "POST",
      expected: 200,
      body: { action: "create", methodVersion: versao },
    })
  ).json.items[0];
  const scores = metodo.criteria.map((c) => {
    const base = {
      id: c.id,
      value: c.id === "technology" ? 5 : 4,
      filledBy: "analyst",
      evidence: c.id === "regulatory" ? "Produto clínico em validação" : "Evidência documental verificada",
      justification: c.id === "technology" ? "Comprovação técnica validada" : "Análise técnica",
      answers: (c.questions || []).map((q) => ({ id: q.id, text: "Verificado" })),
    };
    if (c.id === "technology") {
      base.suggested = registroSugestao(2, SUGESTAO_FORMULARIO);
    }
    return base;
  });
  await ctx.request(`/disec/analyses/${aid}`, {
    cookie,
    method: "POST",
    expected: 200,
    body: {
      action: "complete",
      id: disecInit.id,
      revision: disecInit.revision,
      payload: {
        phase: "interview",
        priority: "A",
        primaryVertical: "V1",
        secondaryVerticals: [],
        verticalFit: "direct",
        verticalReason: "Solução clínica direta no SUS.",
        interviewDate: "2026-12-10",
        participants: "Ana Paula, Equipe DISEC",
        strengths: "Equipe sênior",
        limitations: "Escala comercial",
        scores,
      },
    },
  });

  // 5.1 Devolutiva: salva rascunho e aprova
  const devSaved = (await ctx.request(`/analyses/${aid}/devolutiva`, { cookie, method: "POST", expected: 200, body: {} })).json;
  assert.equal(devSaved.draft.state, "RASCUNHO");
  const devApproved = (await ctx.request(`/analyses/${aid}/devolutiva/approve`, { cookie, method: "POST", expected: 200, body: {} })).json;
  assert.equal(devApproved.draft.state, "APROVADA");
  pass("API_DEVOLUTIVA_5_1");

  await ctx.root.query(
    `UPDATE adtis.analysis_flow
     SET stage=5,
         data=data || '{"n1":{"ok":true},"reuniao":{"data":"2026-12-10","hora":"10:00"},"n2":{"passo":3,"convidados":["lsnADMIN"],"time":"DISEC","inicio":"10:00","termino":"11:00","coleta":{},"notas":{"lsnADMIN":8},"justificativa":"Entrevista completa","enquadramento":"V1","nota":80,"rota":"Converter"}}'::jsonb
     WHERE analysis_id=$1`,
    [aid],
  );
  await page.goto(ctx.origin + "/#central-analise", { waitUntil: "domcontentloaded" });
  await central.getByRole("button", { name: /Iniciar revisão/ }).first().click({ timeout: 20000 });
  const rev = central.getByRole("dialog", { name: /^Revisão · / });
  await rev.waitFor({ timeout: 20000 });
  for (let step = 0; step < 5; step++) {
    await rev.getByRole("button", { name: /Conferido/ }).click();
    await rev.getByRole("button", { name: /Continuar/ }).click();
    await page.waitForTimeout(150);
  }
  const comp = rev.locator('[data-sugestao-comparativo="technology"]');
  await comp.waitFor({ timeout: 10000 });
  assert.match(await comp.textContent(), /Sugerida 2 → confirmada 5/);
  await rev.locator('[data-coerencia="COH-A4-EVID"]').waitFor({ timeout: 10000 });
  pass("BROWSER_MODAL_REVISAO_SUGERIDA_E_COERENCIA");

  // 5.2 Arquivamento estruturado + supressão < 5 + 4.3 meta4-targets
  await ctx.request(`/startups/${manual.id}/archive`, {
    cookie,
    method: "POST",
    expected: 200,
    body: {
      confirmation: officialAnalysis.name,
      reason: "Startup desistiu temporariamente do ciclo.",
      revision: 0,
      exitReason: { motivo: "DESISTIU", texto: "Mudança de prioridade." },
    },
  });
  const exitStats = (await ctx.request("/analytics/exit-reasons", { cookie, expected: 200 })).json;
  const desistiu = exitStats.porMotivo.find((x) => x.motivo === "DESISTIU");
  assert.equal(desistiu.total, null, "Grupo < 5 é suprimido com total null");
  assert.equal(desistiu.rotulo, "menos de 5");

  const m4Get = (await ctx.request("/analytics/meta4-targets", { cookie, expected: 200 })).json;
  assert.deepEqual(m4Get.targets, {}, "Padrão vazio sem metas inventadas");
  const m4Put = (
    await ctx.request("/analytics/meta4-targets", {
      cookie,
      method: "PUT",
      expected: 200,
      body: { targets: { "2026-12": 15, V1: 4 } },
    })
  ).json;
  assert.equal(m4Put.targets["2026-12"], 15);
  assert.deepEqual(pageErrors, [], `Erros de página: ${pageErrors.join("; ")}`);
  pass("API_EXIT_REASONS_E_META4_TARGETS");
} finally {
  await browser?.close();
  await ctx.close();
}
