import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { testRuntime } from "./v2-test-runtime.mjs";
import { artifactPath } from "./artifacts.mjs";

const instance = "homologacao";
const keyId = "ativa";
const key = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const alternate = { instance: "another-instance", keyId, apiKey: randomBytes(32).toString("hex"), secret: randomBytes(32).toString("hex") };
process.env.ADTIS_CHILD_CREDENTIALS = JSON.stringify([{ instance, keyId, apiKey: key, secret }, alternate]);
const checkEvidenceBrowser = process.env.ADTIS_TEST_CHILD_EVIDENCE_BROWSER === "1";
const ctx = await testRuntime(process.argv[2], {}, { realtime: true, legacyNavigation: checkEvidenceBrowser });

async function send(method, path, content, { idempotencyKey = randomUUID(), requestId = randomUUID(), connection = { instance, keyId, apiKey: key, secret } } = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify(content);
  const signingInstance = connection.instance;
  const prefix = ["ADTIS-CHILD-V2", signingInstance, connection.keyId, method, path, timestamp, requestId, idempotencyKey, ""].join("\n");
  const signature = createHmac("sha256", Buffer.from(connection.secret, "hex")).update(prefix).update(body).digest("hex");
  const response = await fetch(ctx.origin + path, {
    method, body, headers: {
      "content-type": "application/json", "x-child-instance": connection.instance, "x-key-id": connection.keyId,
      "x-api-key": connection.apiKey, "x-timestamp": timestamp, "x-request-id": requestId,
      "idempotency-key": idempotencyKey, "x-signature": signature, "x-adtis-protocol": "2",
    },
  });
  assert.match(response.headers.get("content-type") ?? "", /json/, method + " " + path);
  return { status: response.status, body: await response.json() };
}
const dimensions = [
  "Estratégia e gestão", "Solução e tecnologia", "Processos e operação",
  "Público e relacionamento", "Finanças e captação de recursos",
];
const questionDimensions = [0,0,0,1,1,1,2,2,2,1,3,3,3,4,4,4];
const multiple = new Set([1,4,7,12,14]);
const formVersion = "2026.11.1";
const form = {
  form_versao: formVersion,
  perguntas: questionDimensions.map((dimension, indice) => ({
    indice, dimensao: dimensions[dimension], texto: "Pergunta sintética " + (indice + 1),
    etapa: indice < 5 ? 2 : indice < 11 ? 3 : 4, tipo: multiple.has(indice) ? "ck" : "sn",
  })),
};

try {
  const python = spawn("python3", ["-B", "tests/child-python-sender.py"], {
    env: {
      ...process.env, TEST_CHILD_ORIGIN: ctx.origin, TEST_CHILD_INSTANCE: instance, TEST_CHILD_KEY_ID: keyId,
      TEST_CHILD_API_KEY: key, TEST_CHILD_HMAC_SECRET: secret,
    },
    stdio: ["pipe", "pipe", "inherit"],
  });
  let pythonResponse = "";
  python.stdout.setEncoding("utf8").on("data", (chunk) => { pythonResponse += chunk; });
  python.stdin.end(JSON.stringify(form));
  const pythonExit = await new Promise((resolve, reject) => {
    python.once("error", reject);
    python.once("close", resolve);
  });
  assert.equal(pythonExit, 0);
  assert.equal(JSON.parse(pythonResponse).applied, true);
  const formPath = "/v1/formularios/" + formVersion;
  const idempotencyKey = randomUUID();
  assert.equal((await send("PUT", formPath, form, { idempotencyKey })).status, 200);
  const duplicate = await send("PUT", formPath, form, { idempotencyKey });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  const changed = structuredClone(form);
  changed.perguntas[0].texto = "Texto atualizado para outra versão";
  assert.equal((await send("PUT", formPath, changed, { idempotencyKey })).status, 409);
  const requestId = randomUUID();
  assert.equal((await send("PUT", formPath, form, { requestId })).status, 200);
  const repeatedAttempt = await send("PUT", formPath, form, { requestId });
  assert.equal(repeatedAttempt.status, 409);
  assert.equal(repeatedAttempt.body.code, "CHILD_REPLAY");

  const person = randomUUID(), session = randomUUID(), visitor = randomUUID();
  const date = new Date().toISOString();
  const consent = { versao: "2026.11.1", em: date };
  const profile = {
    organizacao: "Organização sintética", responsavel: "Responsável sintético",
    tipo: "Projeto", setor: "Teste", email: "diagnostico@example.invalid",
    aceite_termo: true, declaracao_veracidade: true,
  };
  const diagnostic = {
    id_pessoa: person, identificacao: { nome: profile.responsavel, organizacao: profile.organizacao, email: profile.email },
    etapa_concluida: 1, versao: 1, form_versao: formVersion,
    consentimento: consent, email_verificado_em: date,
    etapas: { "1": { concluida_em: date, dados: profile } },
    resultado: null, atualizado_em: date,
  };
  const diagnosticPath = "/v1/diagnosticos/" + person;
  assert.equal((await send("PUT", diagnosticPath, diagnostic)).status, 200);
  const complete = structuredClone(diagnostic);
  Object.assign(complete, { etapa_concluida: 5, versao: 6 });
  for (const stage of [2, 3, 4]) {
    complete.etapas[stage] = { concluida_em: date, dados: form.perguntas
      .filter(q => q.etapa === stage)
      .map(q => ({ indice: q.indice, valores: q.tipo === "sn" ? ["1"] : ["0","1","2","3"] })) };
  }
  complete.etapas[5] = { concluida_em: date };
  assert.equal((await send("PUT", diagnosticPath, { ...complete, resultado: { percentual: 20 } })).status, 422);
  const incomplete = structuredClone(complete);
  delete incomplete.etapas[3];
  assert.equal((await send("PUT", diagnosticPath, incomplete)).status, 422);
  const completed = await send("PUT", diagnosticPath, complete);
  assert.equal(completed.status, 200);
  assert.equal(completed.body.applied, true);
  assert.equal((await send("PUT", diagnosticPath, { ...diagnostic, versao: 7 })).status, 409);
  const conflictingRevision = structuredClone(diagnostic);
  conflictingRevision.etapas[1].dados.setor = "Outro setor";
  assert.equal((await send("PUT", diagnosticPath, conflictingRevision)).status, 409);

  const item = {
    item_id: randomUUID(), sessao_id: session, visitante_id: visitor, pessoa_id: person,
    consentimento: consent, ts: Date.now() / 1000, etapa: 5,
  };
  const batch = (items) => ({ origem: "filho", itens: items });
  const event = { ...item, tipo: "etapa_concluida" };
  assert.equal((await send("POST", "/v1/eventos", batch([event]))).status, 200);
  assert.equal((await send("POST", "/v1/eventos", batch([event]))).body.applied, false);
  assert.equal((await send("POST", "/v1/eventos", batch([{ ...event, etapa: 4 }]))).status, 409);
  assert.equal((await send("POST", "/v1/eventos", batch([{
    ...event, item_id: randomUUID(), visitante_id: randomUUID(),
  }]))).status, 409);
  assert.equal((await send("POST", "/v1/presenca", batch([{ ...item, ativo: 1 }]))).status, 200);
  const sessionSummary = {
    sessao_id: session, visitante_id: visitor, pessoa_id: person, consentimento: consent,
    etapa_atual: 5, ativo_seg: 1, tempos_etapa: { "5": 1 }, tempos_pergunta: {},
    inicio: date, ultimo_sinal: date, revisao: 1,
  };
  assert.equal((await send("POST", "/v1/sessoes", batch([sessionSummary]))).status, 200);
  assert.equal((await send("POST", "/v1/sessoes", batch([sessionSummary]))).body.applied, false);
  assert.equal((await send("POST", "/v1/sessoes", batch([{ ...sessionSummary, ativo_seg: 0 }]))).status, 409);
  // A signed instance may export its own subject; other people/instances stay isolated.
  const exportPath = "/v1/titular/exportar";
  const exportInput = { id_pessoa: person, visitantes: [visitor], depois: "" };
  const firstExport = await send("POST", exportPath, exportInput);
  assert.equal(firstExport.status, 200, "subject export route must exist");
  assert.equal(firstExport.body.itens.filter(r => r.secao === "revisoes").length, 2);
  assert.equal(firstExport.body.itens.filter(r => r.secao === "sinais").length, 2);
  assert.equal((await send("POST", exportPath, { ...exportInput, id_pessoa: randomUUID() })).body.itens.length, 0,
    "a supplied visitor already owned by another subject must not confer access");
  assert.equal((await send("POST", exportPath, exportInput, { connection: alternate })).body.itens.length, 0,
    "another valid integration credential cannot read this instance's subject");
  const exportAttempt = randomUUID();
  assert.equal((await send("POST", exportPath, exportInput, { requestId: exportAttempt })).status, 200);
  assert.equal((await send("POST", exportPath, exportInput, { requestId: exportAttempt })).status, 409);
  assert.equal((await send("POST", exportPath, { ...exportInput, depois: 10 })).status, 422);
  const originalHeaders = await fetch(ctx.origin + exportPath, { method: "POST", body: "{}" });
  assert.equal(originalHeaders.status, 401);

  const score = await ctx.root.query(
    "SELECT resultado->>'percentual' AS score FROM captacao.child_diagnostic WHERE person_id=$1", [person],
  );
  assert.equal(score.rows[0].score, "100");
  assert.equal((await ctx.root.query("SELECT count(*)::int AS n FROM captacao.child_diagnostic_revision")).rows[0].n, 2);
  assert.equal((await ctx.root.query("SELECT count(*)::int AS n FROM captacao.child_signal")).rows[0].n, 2);
  const extraEvents = Array.from({ length: 55 }, () => ({ ...item, item_id: randomUUID(), tipo: "voltar" }));
  assert.equal((await send("POST", "/v1/eventos", batch(extraEvents))).status, 200);
  let after = "", exportedRecords = [];
  do {
    const page = await send("POST", exportPath, { ...exportInput, depois: after });
    assert.equal(page.status, 200);
    assert.ok(page.body.itens.length <= 50);
    exportedRecords.push(...page.body.itens);
    after = page.body.proxima;
  } while (after);
  assert.equal(exportedRecords.filter(r => r.secao === "sinais").length, 57);
  assert.equal(new Set(exportedRecords.map(r => r.chave)).size, exportedRecords.length);
  assert.ok(!JSON.stringify(exportedRecords).includes("payload_hash"));
  for (const role of ["app_auth", "app_worker"]) {
    const rights = await ctx.root.query("SELECT has_function_privilege($1,'captacao.export_child_subject(text,uuid,uuid,uuid[],text)','EXECUTE') allowed", [role]);
    assert.equal(rights.rows[0].allowed, false);
  }
  const entry = { ...item, item_id: randomUUID(), tipo: "entrada", etapa: 1, valor: {
    dispositivo: "computador", origem: "portal", campanha: "teste",
  } };
  assert.equal((await send("POST", "/v1/eventos", batch([entry]))).status, 200);
  const admin = await ctx.session("lsnADMIN");
  await ctx.request("/filho/analitica", { expected: 401 });
  const report = (await ctx.request("/filho/analitica?origem=portal", { cookie: admin.cookie, expected: 200 })).json;
  assert.equal(report.metricas.concluidos, 1);
  assert.equal(report.metricas.oportunidades, 1);
  assert.equal(report.metricas.sessoes, 1);
  const live = (await ctx.request("/filho/analitica?origem=portal&formato=ao-vivo", {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.equal(live.ao_vivo.length, 1);
  assert.equal(live.ao_vivo[0].segundos_ativos, 1);
  assert.equal(report.funil.find(row => row.etapa === 5).conclusoes, 1);
  assert.equal(report.perguntas.length, 16);
  assert.equal(report.diagnosticos.items[0].id, person);
  assert.equal(report.diagnosticos.items[0].empresaId, null, 'diagnóstico sem vínculo mantém empresaId nulo');
  assert.equal(report.diagnosticos.items[0].empresaNome, null);
  const filtered = (await ctx.request("/filho/analitica?origem=outro", { cookie: admin.cookie, expected: 200 })).json;
  assert.equal(filtered.metricas.concluidos, 0);
  const detail = (await ctx.request("/filho/diagnosticos/" + instance + "/" + person, {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.equal(detail.identificacao.email, "diagnostico@example.invalid");
  assert.equal(detail.resultado.percentual, 100);
  assert.equal(detail.catalogo.length, 16);
  const opportunity = "/filho/oportunidades/" + instance + "/" + person;
  const earlier = (await ctx.request(opportunity, { cookie: admin.cookie, expected: 200 })).json;
  assert.equal(earlier.state, "IDENTIFIED");
  assert.equal(earlier.priority, "LOW");
  let company = randomUUID();
  await ctx.root.query("INSERT INTO adtis.startup(id,external_id,name,sector,city) VALUES($1,$2,$3,$4,$5)",
    [company, "child-synthetic-"+company, "Empresa vinculada sintética", "Teste", "Município sintético"]);
  const companies = (await ctx.request("/filho/empresas?busca=Empresa%20vinculada", {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.equal(companies.items.find(row => row.id === company)?.name, "Empresa vinculada sintética");
  const owners = (await ctx.request("/filho/responsaveis", { cookie: admin.cookie, expected: 200 })).json.items;
  assert.ok(owners.some(owner => owner.id === "lsnADMIN"));

  await ctx.request("/auth/reauthenticate", {
    cookie: admin.cookie, method:"POST", body:{ password:"Synthetic-only-password-12345" }, expected:200,
  });
  const change = (body, options = {}) => ctx.request(opportunity, {
    cookie: admin.cookie, method: "POST", body, expected: 200, ...options,
  });
  const reason = "Validação sintética do encaminhamento";
  const conversionBody={instanceId:instance,personId:person,revision:1,reason,documentType:"",document:"",name:"Conversão sintética",sector:"Teste",city:"Município sintético",contactName:"Responsável sintético",email:"conversion@example.invalid",stage:"Operação"};
  await ctx.request("/filho/convert-to-startup",{cookie:admin.cookie,method:"POST",body:{...conversionBody,personId:randomUUID()},expected:404});
  await ctx.request("/filho/convert-to-startup",{cookie:admin.cookie,method:"POST",body:conversionBody,expected:409});
  await change({ revision: earlier.revision, reason, state: "CONVERTED" }, { expected: 409 });
  const triageKey = randomUUID();
  const triage = { revision: earlier.revision, reason, state: "TRIAGE", ownerId: "lsnADMIN" };
  let relation = (await change(triage, { key: triageKey })).json;
  const repeated = await change(triage, { key: triageKey });
  assert.equal(repeated.json.revision, relation.revision);
  relation = (await change({ revision: relation.revision, reason, state: "CONTACT", contactChannel: "EMAIL", interested: true })).json;
  relation = (await change({ revision: relation.revision, reason, state: "ANALYSIS" })).json;
  const conversionKey=randomUUID();
  const payload={...conversionBody,revision:relation.revision};
  // Empresa do formulário: CPF é recusado; sem documento a conversão é aceita (CNPJ opcional, db/094).
  const withCpf=(await ctx.request("/filho/convert-to-startup",{cookie:admin.cookie,method:"POST",body:{...payload,documentType:"CPF",document:"52998224725"},expected:422})).json;
  assert.equal(withCpf.code,"FORM_DOCUMENT_CNPJ_ONLY");
  const created=(await ctx.request("/filho/convert-to-startup",{cookie:admin.cookie,method:"POST",body:payload,key:conversionKey,expected:201})).json;
  assert.ok(created.startupId);
  company=created.startupId;
  // Toda empresa encaminhada pelo formulário entra na lista do Dash Geral (GET /api/startups) com a origem
  // "Sistema Filho", que o painel mostra como "Sistema formulário"; contato e documento vêm do encaminhamento.
  const listed=(await ctx.request("/startups",{cookie:admin.cookie,expected:200})).json.items.find((x)=>x.id===company);
  assert.ok(listed,"a empresa convertida aparece na lista de empresas");
  assert.deepEqual([listed.intakeOrigin,listed.documentType,listed.contactEmail,listed.currentAnalysisState,listed.analysisId],["Sistema Filho",null,"conversion@example.invalid","EM_TRIAGEM",created.analysisId]);
  // Sem CNPJ não há cadastro legal: a auditoria continua bloqueada até o CNPJ ser informado na triagem.
  const semCnpj=(await ctx.request("/analyses/"+created.analysisId,{cookie:admin.cookie,expected:200})).json;
  assert.equal(semCnpj.legalIdentity?.registered,false);
  await assert.rejects(ctx.root.query("UPDATE adtis.startup_legal_identity SET document_type='CNPJ' WHERE startup_id=$1",[company]),{code:"23514"},"tipo sem número é recusado pelo banco");
  const cpfDepois=(await ctx.request("/startups/"+company+"/identity",{cookie:admin.cookie,method:"POST",body:{documentType:"CPF",document:"52998224725"},expected:422})).json;
  assert.equal(cpfDepois.code,"FORM_DOCUMENT_CNPJ_ONLY");
  await ctx.request("/startups/"+company+"/identity",{cookie:admin.cookie,method:"POST",body:{documentType:"CNPJ",document:"11222333000181"},expected:201});
  const comCnpj=(await ctx.request("/startups",{cookie:admin.cookie,expected:200})).json.items.find((x)=>x.id===company);
  assert.deepEqual([comCnpj.intakeOrigin,comCnpj.documentType],["Sistema Filho","CNPJ"],"o CNPJ completa o cadastro sem perder a origem");
  await ctx.request("/startups/"+company+"/identity",{cookie:admin.cookie,method:"POST",body:{documentType:"CNPJ",document:"11444777000161"},expected:409});
  const replay=(await ctx.request("/filho/convert-to-startup",{cookie:admin.cookie,method:"POST",body:payload,key:conversionKey,expected:201})).json;
  assert.equal(replay.startupId,company);
  relation=(await ctx.request(opportunity,{cookie:admin.cookie,expected:200})).json;
  assert.equal(relation.state, "CONVERTED");
  assert.equal(relation.companyId, company);
  const history = (await ctx.request("/disec/analyses/" + created.analysisId, {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.equal(history.childEvidence[0].personId, person);
  assert.equal(history.childEvidence[0].formVersion, detail.form_versao);
  assert.equal(history.childEvidence[0].questions.length, 16);
  assert.equal(history.childEvidence[0].questions[0].values[0], "1");
  assert.equal(history.childEvidence[0].score, undefined);
  assert.ok(!JSON.stringify(history.childEvidence).includes("diagnostico@example.invalid"));
  if (checkEvidenceBrowser) {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    });
    try {
      const context = await browser.newContext();
      const [name, value] = admin.cookie.split("=");
      await context.addCookies([{ name, value, url: ctx.origin }]);
      const page = await context.newPage();
      await page.goto(ctx.origin + "/pages/analises.html");
      await page.waitForFunction(id => window.ADTIS_BRIDGE_STATUS === "ready" &&
        Object.values(window.Analises.empresas).some(row => row.realId === id), company);
      const rowId = await page.evaluate(id =>
        Object.values(window.Analises.empresas).find(row => row.realId === id).id, company);
      await page.locator('[data-a="view"][data-id="' + rowId + '"]').first().click();
      const dialog = page.getByRole("dialog", { name: "Central de Análises · Conversão sintética" });
      await dialog.getByText(/Respostas originais do Sistema Filho/).click();
      await dialog.locator("li").filter({ hasText: /Pergunta sintética 1(?!\d)/ }).waitFor();
      for (const width of [390, 768, 1366, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        assert.equal(await dialog.isVisible(), true);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({ path: artifactPath("disec-fonte-filho-" + width + ".png") });
      }
      console.log("PASS CHILD_EVIDENCE_BROWSER: respostas originais e Central de Análises em quatro larguras");
    } finally {
      await browser.close();
    }
  }
  assert.equal(relation.sourceRevision, 6);
  const converted = (await ctx.request("/filho/analitica?oportunidade=CONVERTED&responsavel=lsnADMIN", {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.equal(converted.metricas.oportunidades, 1);
  assert.equal(converted.diagnosticos.items[0].empresaId, company, 'lista deve incluir vínculo autorizado sem consulta individual');
  assert.equal(converted.diagnosticos.items[0].empresaNome, listed.name);
  assert.equal(converted.metricas.sessoes, 1);
  const notConverted = (await ctx.request("/filho/analitica?oportunidade=TRIAGE", {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.equal(notConverted.metricas.oportunidades, 0);
  assert.equal(notConverted.metricas.sessoes, 0);
  // 102: o filtro padrão de oportunidade (version='scored') casa as duas versões pontuadas.
  const match = async (formVersion, version) => (await ctx.root.query(
    "SELECT captacao.child_match_diagnostic(jsonb_populate_record(d, jsonb_build_object('form_version',$1::text)), jsonb_build_object('version',$2::text), now()-interval '30 days', now()+interval '1 day') ok FROM captacao.child_diagnostic d LIMIT 1",
    [formVersion, version],
  )).rows[0].ok;
  assert.equal(await match("2026.11.1", "scored"), true);
  assert.equal(await match("2026.11.2", "scored"), true);
  assert.equal(await match("2026.11.c0123456789ab", "scored"), false);
  assert.equal(await match("2026.11.2", "2026.11.1"), false);
  assert.equal(await match("2026.11.2", "2026.11.2"), true);
  console.log("PASS filtro de oportunidade casa 2026.11.1 e 2026.11.2");

  assert.equal(relation.history.filter(record => record.channel === "EMAIL").length, 1);
  assert.equal((await ctx.root.query(
    "SELECT count(*)::int n FROM workflow.company_opportunity WHERE startup_id=$1", [company],
  )).rows[0].n, 1);
  assert.equal((await ctx.root.query(
    "SELECT count(*)::int n FROM adtis.disec_evaluation WHERE startup_id=$1", [company],
  )).rows[0].n, 0, "conversion must not create an official assessment");

  const exported = (await ctx.request("/filho/analitica?origem=portal&formato=csv", {
    cookie: admin.cookie, expected: 200,
  })).json;
  assert.match(exported.csv, /Diagnósticos concluídos/);
  assert.ok(!exported.csv.includes("diagnostico@example.invalid"));
  const workbench=(await ctx.request('/analytics/evaluation/workbench',{cookie:admin.cookie,expected:200})).json;
  assert.equal(workbench.leads.length,1,'workbench must read the authorized capture projection');
  assert.equal(workbench.leads[0].company_id,company);
  const captureOnly='capture_only_'+randomUUID();
  const rootAssignment=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES($1,'Leitor sintético de captação','USUARIO',true)",[captureOnly]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,context,scope_type,actions,parent_id,issued_by) VALUES($1,'ANALISTA','INTERNAL','GLOBAL',ARRAY['captacao.read'],$2,'lsnADMIN')",[captureOnly,rootAssignment]);
  const captureSession=await ctx.session(captureOnly);
  const candidateRows=await ctx.sql(captureOnly,captureSession.digest,async c=>(await c.query('SELECT captacao.child_conversion_candidates() items')).rows[0].items);
  assert.equal(candidateRows.find(r=>r.person_id===person).company_id,null,'capture-only projection must redact inaccessible company linkage');
  const restrictedPage = (await ctx.request('/filho/analitica?oportunidade=CONVERTED', {cookie:captureSession.cookie,expected:200})).json.diagnosticos.items;
  assert.equal(restrictedPage.find(row=>row.id===person).empresaId, null, 'listagem não revela vínculo sem workflow.read');
  assert.equal(restrictedPage.find(row=>row.id===person).empresaNome, null);
  const restrictedEvidence = await ctx.sql(captureOnly, captureSession.digest, async c =>
    (await c.query("SELECT captacao.disec_child_evidence($1) AS items", [created.analysisId])).rows[0].items,
  );
  assert.deepEqual(restrictedEvidence, [], "o acesso à captação não concede acesso às evidências no DISEC");
  console.log('PASS CHILD_CANDIDATE_PRIVACY: app_api execution enforces company visibility');

  assert.equal(workbench.portfolio_baseline.maturity,null,'no published assessment must mean no baseline');
  const recovery = spawn(process.execPath, ["tests/v2-backup-recovery.mjs", process.argv[2], "--child-records"], { stdio: "inherit" });
  const restored = await new Promise((resolve, reject) => {
    recovery.once("error", reject);
    recovery.once("close", resolve);
  });
  assert.equal(restored, 0);



  const revoke = { ...item, item_id: randomUUID(), ts: Date.now() / 1000, tipo: "consentimento_revogado" };
  assert.equal((await send("POST", "/v1/eventos", batch([revoke]))).status, 200);
  assert.equal((await send("POST", "/v1/eventos", batch([revoke]))).body.applied, false);
  const afterRevocation = await send("POST", "/v1/presenca", batch([{
    ...item, item_id: randomUUID(), ts: Date.now() / 1000, ativo: 1,
  }]));
  assert.equal(afterRevocation.status, 200);
  assert.equal(afterRevocation.body.applied, false);

  const requestedAt = new Date(Date.now() - 35 * 86400_000).toISOString();
  assert.equal((await send("DELETE", diagnosticPath, { id_pessoa: person, em: requestedAt })).status, 200);
  assert.equal((await send("PUT", diagnosticPath, complete)).status, 410);
  assert.equal((await send("POST", exportPath, exportInput)).status, 410);
  assert.equal((await send("POST", "/v1/eventos", batch([{ ...event, item_id: randomUUID() }]))).status, 200);
  for (const table of ["child_diagnostic", "child_diagnostic_revision", "child_signal", "child_session", "child_opportunity", "child_opportunity_event"]) {
    assert.equal((await ctx.root.query("SELECT count(*)::int AS n FROM captacao." + table)).rows[0].n, 0);
  }
  await assert.rejects(() => ctx.api.query("SELECT * FROM captacao.child_diagnostic"), { code: "42501" });
  console.log("PASS CHILD_INTEGRATION: six routes, persisted revisions, deterministic scoring, deletion, retention barriers, filtered analytics, opportunity conversion and populated restore");
} finally {
  await ctx.close();
}
