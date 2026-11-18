/**
 * GUIA DE LEITURA — tests/retention-browser.mjs
 * Função: Verificações de regressão: lixeira, Baú, consulta sem edição e recuperação em navegador.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
const root = await connectTestAdmin();
const dbName = "adtis_retention_ui_" + randomUUID().replaceAll("-", "");
let server, browser, pool, db;
try {
  await root.query(`CREATE DATABASE "${dbName}"`);
  process.env.DB_NAME = dbName;
  for (const script of ["scripts/migrate.mjs", "scripts/seed.mjs"])
    execFileSync(process.execPath, [script], {
      env: process.env,
      stdio: "pipe",
    });
  db = new pg.Client(connection(true));
  await db.connect();
  const { createApp } = await import("../server/app.mjs");
  ({ pool } = await import("../server/repository.mjs"));
  server = createApp({
    frontendDirectory: new URL("../dist", import.meta.url).pathname,
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.APP_ORIGIN = base;
  browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    headless: true,
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  const input = {
    name: "Empresa ciclo navegador",
    city: "Fortaleza",
    sector: "Medtech",
    documentType: "CPF",
    document: "52998224725",
  };
  const created = await page.evaluate(async (input) => {
    const response = await fetch("/api/startups", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify(input),
    });
    if (response.status !== 201) throw Error(await response.text());
    return response.json();
  }, input);
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Gerenciar dados" })
    .click();
  const row = () =>
    page
      .locator(".admin-data-row")
      .filter({ has: page.getByText(input.name, { exact: true }) });
  async function confirm(button) {
    const dialog = page.getByRole("dialog");
    await dialog.locator("input").fill(input.name);
    await dialog
      .getByLabel("Justificativa")
      .fill("Teste de retenção no navegador.");
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  }
  await row().getByRole("button", { name: "Excluir", exact: true }).click();
  await confirm("Enviar à lixeira");
  await page.getByRole("button", { name: /^Lixeira \(1\)/ }).click();
  await row().getByRole("button", { name: "Restaurar da lixeira" }).click();
  await confirm("Restaurar startup");
  await page.getByRole("button", { name: /^Ativas \(/ }).click();
  await row().getByRole("button", { name: "Arquivar", exact: true }).click();
  await confirm("Arquivar startup");
  await db.query(
    "UPDATE adtis.startup SET archived_at=now()-interval '30 days' WHERE id=$1",
    [created.id],
  );
  await page.getByRole("button", { name: "Atualizar listas" }).click();
  await page.getByRole("button", { name: /Baú \(1\)/ }).click();
  await row().getByRole("button", { name: "Consultar dados" }).click();
  await page
    .getByText("Consulta de registro inativo.", { exact: false })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Registrar triagem", exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Gerenciar dados" })
    .click();
  await page.getByRole("button", { name: /Baú \(1\)/ }).click();
  await row().getByRole("button", { name: "Recuperar do Baú" }).click();
  await confirm("Restaurar startup");
  await page.getByRole("button", { name: /^Ativas \(/ }).click();
  await row().getByRole("button", { name: "Excluir", exact: true }).click();
  await confirm("Enviar à lixeira");
  await db.query(
    "UPDATE adtis.startup SET deleted_at=now()-interval '15 days' WHERE id=$1",
    [created.id],
  );
  await page.getByRole("button", { name: "Atualizar listas" }).click();
  await page.getByRole("button", { name: /Baú \(1\)/ }).click();
  await row().getByText("somente consulta", { exact: false }).waitFor();
  assert.equal(
    await row().getByRole("button", { name: "Recuperar do Baú" }).count(),
    0,
  );
  await page
    .getByRole("button", { name: "Fechar mensagem de inovação" })
    .click();
  await page.getByRole("button", { name: "Fechar aviso" }).click();
  await page.screenshot({
    path: "work/retention-vault-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "work/retention-vault-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  const replacement = await page.evaluate(async (input) => {
    const response = await fetch("/api/startups", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({ ...input, name: "Cadastro novo preservado" }),
    });
    if (response.status !== 201) throw Error(await response.text());
    return response.json();
  }, input);
  await page.getByRole("button", { name: "Atualizar listas" }).click();
  await row()
    .getByRole("button", { name: "Excluir definitivamente", exact: true })
    .click();
  const purgeDialog = page.getByRole("dialog");
  const purgeButton = purgeDialog.getByRole("button", {
    name: "Excluir definitivamente",
    exact: true,
  });
  assert.equal(await purgeButton.isDisabled(), true);
  await purgeDialog.locator('input:not([type="checkbox"])').fill(input.name);
  assert.equal(await purgeButton.isDisabled(), true);
  await purgeDialog.getByRole("checkbox", { name: /Entendo que/ }).check();
  await purgeButton.click();
  await purgeDialog.waitFor({ state: "hidden" });
  assert.equal(await row().count(), 0);
  assert.equal(
    (
      await db.query("SELECT count(*)::int n FROM adtis.startup WHERE id=$1", [
        created.id,
      ])
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await db.query("SELECT count(*)::int n FROM adtis.startup WHERE id=$1", [
        replacement.id,
      ])
    ).rows[0].n,
    1,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: excluir, restaurar lixeira, arquivar, Baú em 30 dias, consulta sem edição, recuperar, Baú de excluídas em 15 dias sem reativação; exclusão definitiva com confirmação e cadastro novo preservado; desktop/mobile sem overflow ou erros JS.",
  );
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((r) => server.close(r));
  if (pool) await pool.end();
  if (db) await db.end();
  await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await root.end();
}
