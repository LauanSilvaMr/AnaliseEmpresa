import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { artifactPath } from "./artifacts.mjs";
import { testRuntime } from "./v2-test-runtime.mjs";

const directory = await mkdtemp(join(tmpdir(), "adtis-child-browser-"));
const credentials = {
  instance: "formulario-externo", keyId: "local",
  apiKey: randomBytes(32).toString("hex"), secret: randomBytes(32).toString("hex"),
};
process.env.ADTIS_CHILD_CREDENTIALS = JSON.stringify([credentials]);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let child, browser;

async function waitFor(check, message) {
  const end = Date.now() + 22_000;
  do {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  } while (Date.now() < end);
  assert.fail(message);
}

async function open(context, origin) {
  const page = await context.newPage();
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.goto(origin);
  await page.locator("#next:enabled").waitFor();
  return page;
}

try {
  child = spawn("python3", ["-B", "integrations/adtis-child/server.py"], {
    env: {
      ...process.env,
      FILHO_PORT: "0", FILHO_HOST: "127.0.0.1", FILHO_ORIGIN: "http://127.0.0.1",
      FILHO_DB_PATH: join(directory, "child.sqlite"), FILHO_CHALLENGE_KEY: randomBytes(32).toString("hex"),
      PAI_BASE_URL: ctx.origin, PAI_INSTANCE: credentials.instance, PAI_KEY_ID: credentials.keyId,
      PAI_API_KEY: credentials.apiKey, PAI_HMAC_SECRET: credentials.secret,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Sistema Filho não iniciou")), 8_000);
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("close", () => { clearTimeout(timer); reject(Error("Sistema Filho encerrou")); });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (data) => {
      output += data;
      const address = /^FILHO_READY (http:\/\/127\.0\.0\.1:\d+)$/m.exec(output)?.[1];
      if (address) { clearTimeout(timer); resolve(address); }
    });
  });
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const desktop = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await open(desktop, origin);
  assert.equal((await desktop.cookies(origin)).length, 0, "no cookies before consent");
  await page.locator("#aceite").check();
  await page.getByRole("button", { name: "Meus dados", exact:true }).waitFor();
  assert.equal((await desktop.cookies(origin)).find(cookie => cookie.name === "adtis_filho")?.httpOnly, true);
  await page.locator("#emp").fill("Organização sintética do teste");
  await page.locator("#resp").fill("Responsável sintético");
  await page.locator("#tipo").selectOption({ index: 1 });
  await page.locator("#setor").selectOption({ index: 1 });
  await page.locator("#veraz").check();
  await page.waitForResponse(response => response.url().endsWith("/api/rascunho") && response.ok());
  await page.reload();
  await page.locator("#next:enabled").waitFor();
  assert.equal(await page.locator("#emp").inputValue(), "Organização sintética do teste");
  await page.locator("#next").click();
  await page.waitForFunction(() => document.getElementById("kicker").textContent === "Etapa 2/5");

  const continuation = await page.evaluate(async () => {
    const response = await fetch("/api/retomada/link", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    return (await response.json()).token;
  });
  assert.match(continuation, /^[A-Za-z0-9_-]{43}$/);
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const resumed = await mobile.newPage();
  await resumed.route("https://fonts.googleapis.com/**", route => route.abort());
  await resumed.goto(origin + "/#retomar=" + continuation);
  await resumed.getByText("Aceite o termo para retomar o diagnóstico.").waitFor();
  assert.equal(new URL(resumed.url()).hash, "");
  await resumed.locator("#aceite").check();
  await resumed.waitForFunction(() => document.getElementById("kicker").textContent === "Etapa 2/5");
  for (const n of [2,3,4]) {
    for (const label of await resumed.locator(".step.show label:has(input[type=radio][value='1'])").all()) {
      await label.click();
    }
    for (const label of await resumed.locator(".step.show label:has(input[type=checkbox])").all()) {
      await label.click();
    }
    await resumed.locator("#next").click();
    await resumed.waitForFunction(stage => document.getElementById("kicker").textContent === "Etapa " + stage + "/5", n + 1);
  }
  await resumed.getByRole("button", { name: "Ver meu resultado", exact: true }).click();
  await resumed.locator("body.results").waitFor();
  const result = await resumed.evaluate(() => window.ADTIS_RESULT);
  assert.equal(result.percentual, 100);
  await waitFor(async () => {
    const { rows } = await ctx.root.query(
      "SELECT resultado FROM captacao.child_diagnostic WHERE instance_id=$1 AND stage=5", [credentials.instance],
    );
    if (!rows.length) return false;
    assert.deepEqual(rows[0].resultado, result);
    return true;
  }, "Resultado do formulário não chegou ao PostgreSQL com a mesma pontuação");
  await resumed.screenshot({ path: artifactPath("filho-resultado-mobile.png"), fullPage: true, animations: "disabled" });
  const admin = await ctx.session("lsnADMIN");
  const report = (await ctx.request("/filho/analitica", { cookie: admin.cookie, expected: 200 })).json;
  assert.equal(report.metricas.concluidos, 1);
  const adminContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await adminContext.addCookies([{
    name: "adtis_session", value: admin.cookie.split("=")[1], url: ctx.origin, httpOnly: true, sameSite: "Strict",
  }]);
  const analytics = await adminContext.newPage();
  await analytics.goto(ctx.origin + "/pages/administracao-avancada.html?area=filho");
  await analytics.getByRole("heading", { name: "Analítica do Sistema Filho" }).waitFor();
  await analytics.getByRole("table", { name: "Conversão por etapa" }).waitFor();
  const diagnosed = analytics.getByRole("button", { name: "Organização sintética do teste" });
  await diagnosed.click();
  const profile = analytics.getByRole("dialog", { name: "Diagnóstico externo" });
  await profile.getByText("Avançada · 100%", { exact: true }).waitFor();
  await profile.getByText("Identificada · Prioridade Baixa", { exact: true }).waitFor();
  await profile.getByText("Registrar encaminhamento", { exact: true }).click();
  await profile.getByLabel("Etapa da oportunidade", { exact: true }).selectOption("TRIAGE");
  await profile.getByLabel("Justificativa do encaminhamento", { exact: true }).fill("Triagem sintética do diagnóstico externo");
  await profile.getByLabel("Confirme sua senha para encaminhar", { exact: true }).fill("Synthetic-only-password-12345");
  await profile.getByRole("button", { name: "Salvar encaminhamento" }).click();
  await profile.getByText("Em triagem · Prioridade Baixa", { exact: true }).waitFor();

  await profile.getByRole("button", { name: "Fechar", exact: true }).click();
  await analytics.getByLabel("Instância", { exact: true }).fill("sem-diagnosticos");
  await analytics.getByRole("button", { name: "Aplicar filtros" }).click();
  await analytics.getByRole("heading", { name: "Diagnósticos registrados" }).locator("..")
    .getByText("Nenhum registro no período.", { exact: true }).waitFor();
  await analytics.getByRole("button", { name: "Limpar filtros" }).click();
  await diagnosed.waitFor();
  await analytics.screenshot({ path: artifactPath("analitica-sistema-filho-desktop.png"), fullPage: true, animations: "disabled" });

  await resumed.getByRole("button", { name: "Meus dados", exact: true }).click();
  const blockedExport = await fetch(origin + "/api/lgpd/exportar", {
    method: "POST", headers: { Origin: origin, "content-type": "application/json" }, body: "{}",
  });
  assert.equal(blockedExport.status, 403, "an unknown browser cannot export a subject");
  const forgedExport = await resumed.evaluate(async () => {
    const response = await fetch("/api/lgpd/exportar", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id_pessoa: "another-subject" }),
    });
    return response.status;
  });
  assert.equal(forgedExport, 422);
  await resumed.evaluate(async () => {
    for (let batch = 0; batch < 2; batch++) {
      const response = await fetch("/api/eventos", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessao_id: crypto.randomUUID(), itens: Array.from({ length: 30 }, () => ({ tipo: "voltar", etapa: 5 })) }),
      });
      if (!response.ok) throw Error("synthetic telemetry rejected");
    }
  });
  await waitFor(async () => {
    const { rows } = await ctx.root.query("SELECT count(*)::int n FROM captacao.child_signal WHERE instance_id=$1", [credentials.instance]);
    return rows[0].n >= 60;
  }, "Extra retained telemetry did not arrive before export");
  const downloadPromise = resumed.waitForEvent("download");
  await resumed.getByRole("button", { name: "Exportar meus dados", exact: true }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "meus-dados-adtis.json");
  const exportedData = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(exportedData.alcance, "pai_e_filho");
  assert.equal(exportedData.diagnostico.resultado.percentual, 100);
  assert.equal(exportedData.pai.revisoes.length, 5);
  assert.ok(exportedData.pai.sinais.length >= 60, "the Python client must retrieve every page");
  assert.ok(!JSON.stringify(exportedData).includes("token_hash"));
  await resumed.getByRole("button", { name: "Revogar consentimento", exact: true }).click();
  await resumed.getByText("Registro de navegação interrompido.", { exact:true }).waitFor();
  assert.equal((await resumed.evaluate(async () => {
    const response = await fetch("/api/lgpd/exportar", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    return response.status;
  })), 200, "revocation must not remove the subject's right to export retained data");
  await resumed.reload();
  await resumed.getByRole("button", { name: "Meus dados", exact: true }).waitFor();
  assert.equal(await resumed.locator("#aceite").isChecked(), false);
  await resumed.locator("#aceite").check();
  await resumed.locator("body.results").waitFor();
  await resumed.getByRole("button", { name: "Meus dados", exact: true }).click();
  await resumed.getByRole("button", { name: "Excluir diagnóstico", exact: true }).click();
  await resumed.getByRole("button", { name: "Confirmar exclusão", exact: true }).click();
  await waitFor(async () => {
    const { rows } = await ctx.root.query(
      "SELECT count(*)::int AS n FROM captacao.child_diagnostic WHERE instance_id=$1", [credentials.instance],
    );
    return rows[0].n === 0;
  }, "Exclusão local não chegou ao PostgreSQL");
  console.log("PASS CHILD_BROWSER: original five stages, private draft, resume on mobile, Python outbox to PostgreSQL, same score, deletion");
} finally {
  await browser?.close();
  if (child && child.exitCode === null && child.signalCode === null) {
    await new Promise(resolve => { child.once("close", resolve); child.kill("SIGTERM"); });
  }
  await ctx.close();
  await rm(directory, { force: true, recursive: true });
}
