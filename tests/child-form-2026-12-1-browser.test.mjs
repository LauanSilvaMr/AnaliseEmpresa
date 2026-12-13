// 6.7 · Formulário 2026.12.1 no navegador (Sistema Filho local, sem integração e sem rede externa):
// uma seção por tela, barra de progresso, "cerca de 15 minutos", salva sozinho a cada resposta e retoma
// na seção em aberto depois de recarregar. Ao fim, o bloco DISEC fica em etapas[1].disec.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

test("formulário 2026.12.1: seções, progresso, salvamento automático e retomada", async () => {
  const directory = await mkdtemp(join(tmpdir(), "adtis-child-2026-12-1-"));
  const db = join(directory, "child.sqlite");
  const env = { ...process.env, ADTIS_CHILD_FORM_VERSION: "2026.12.1", FILHO_PORT: "0", FILHO_HOST: "127.0.0.1", FILHO_ORIGIN: "http://127.0.0.1",
    FILHO_DB_PATH: db, FILHO_CHALLENGE_KEY: randomBytes(32).toString("hex") };
  delete env.PAI_BASE_URL;
  const child = spawn("python3", ["-B", "integrations/adtis-child/server.py"], { env, stdio: ["ignore", "pipe", "inherit"] });
  let browser;
  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Sistema Filho não iniciou")), 8000);
      let out = "";
      child.stdout.setEncoding("utf8").on("data", (d) => {
        out += d;
        const m = /^FILHO_READY (http:\/\/127\.0\.0\.1:\d+)$/m.exec(out);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
      child.once("close", () => reject(Error("Sistema Filho encerrou")));
    });
    browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin);
    await page.locator("#next:enabled").waitFor();
    await page.locator("#aceite").check();
    await page.getByRole("button", { name: "Meus dados", exact: true }).waitFor();
    await page.locator("#emp").fill("Organização sintética 2026.12.1");
    await page.locator("#resp").fill("Responsável sintético");
    await page.locator("#tipo").selectOption({ index: 1 });
    await page.locator("#setor").selectOption({ index: 1 });
    await page.locator("#veraz").check();
    await page.locator("#next").click();

    // Uma seção por tela, com progresso e tempo estimado.
    const bloco = page.locator("#disecSecoes");
    await bloco.waitFor();
    assert.match(await bloco.textContent(), /cerca de 15 minutos/);
    assert.match(await bloco.locator("[data-disec-progresso]").textContent(), /^Seção 1 de 9: Sua solução$/);
    assert.equal(await bloco.locator("fieldset:not([hidden])").count(), 1);
    assert.equal(await page.locator("#emp").isVisible(), false, "a organização sai da tela durante o bloco");
    // Seção sem resposta não avança.
    await page.locator("#next").click();
    assert.match(await page.locator("#err").textContent(), /Responda as perguntas desta seção/);
    // Os rádios são estilizados (input escondido): clica no rótulo, como a pessoa faz.
    const marcar = async (id, valor) => page.locator(`label:has(input[name="d_${id}"][value="${valor}"])`).click();
    await marcar("B1_vertical", "V2");
    await marcar("B1_encaixe", "direct");
    await marcar("A1", "4");
    await page.locator("#next").click();
    assert.match(await bloco.locator("[data-disec-progresso]").textContent(), /^Seção 2 de 9/);
    assert.equal(await bloco.locator("[role=progressbar]").getAttribute("aria-valuenow"), "2");
    await marcar("B3", "ns");
    // Salva sozinho a cada resposta.
    await page.waitForResponse((r) => r.url().endsWith("/api/rascunho") && r.ok());

    // Para e volta depois: recarrega e retoma na seção 2, com as respostas.
    await page.reload();
    await page.locator("#next:enabled").waitFor();
    await bloco.waitFor();
    assert.match(await bloco.locator("[data-disec-progresso]").textContent(), /^Seção 3 de 9/, "retoma na primeira seção com pergunta em aberto (a 2 já está completa)");
    assert.equal(await page.locator('input[name="d_A1"][value="4"]').isChecked(), true);
    assert.equal(await page.locator('input[name="d_B3"][value="ns"]').isChecked(), true);

    // "Não precisa de ANVISA" pula a situação do registro.
    const ate = async (titulo) => {
      for (let i = 0; i < 9; i++) {
        if ((await bloco.locator("[data-disec-progresso]").textContent()).includes(titulo)) return;
        for (const fs of await bloco.locator("fieldset:not([hidden]) [data-pergunta]:not([hidden])").all()) {
          const rotulo = fs.locator("label:has(input[type=radio])");
          if (await rotulo.count() && !(await fs.locator("input:checked").count())) await rotulo.first().click();
        }
        await page.locator("#next").click();
      }
    };
    await ate("Regulatório e PI");
    await marcar("A4_anvisa", "nao");
    assert.equal(await page.locator('[data-pergunta="A4"]').isHidden(), true);
    await ate("Interesse no Distrito");
    for (const id of ["C1", "C2", "C3"]) await marcar(id, "4");
    await page.locator("#next").click();
    await page.waitForFunction(() => document.getElementById("kicker").textContent === "Etapa 2/5");
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    child.kill();
    await new Promise((r) => child.once("close", r));
  }
  const snapshot = JSON.parse(execFileSync("python3", ["-c", "import sqlite3,sys;print(sqlite3.connect(sys.argv[1]).execute('SELECT snapshot FROM diagnostics').fetchone()[0])", db], { encoding: "utf8" }));
  const disec = Object.fromEntries(snapshot.etapas["1"].disec.map((r) => [r.id, r.valores]));
  assert.equal(snapshot.form_versao, "2026.12.1");
  assert.deepEqual(disec.A1, ["4"]);
  assert.deepEqual(disec.B3, ["ns"]);
  assert.deepEqual(disec.A4_anvisa, ["nao"]);
  assert.equal(disec.A4, undefined, "situação do registro pulada");
  await rm(directory, { recursive: true, force: true });
});
