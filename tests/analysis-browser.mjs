/**
 * Jornada de análise DISEC em banco temporário: progresso, renovação de sessão,
 * salvamento, conclusão, leitura e reavaliação. Usa somente fixtures de teste.
 * Confere também amostras de contraste em superfícies planas e layout mobile.
 * Não substitui uma auditoria completa de acessibilidade.
 */
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
const root = await connectTestAdmin();
const dbName = "adtis_analysis_ui_" + randomUUID().replaceAll("-", "");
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
  await db.query("SET search_path=adtis,pg_catalog");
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
    viewport: { width: 1440, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  async function contrast(label) {
    await page.evaluate(async () => {
      await Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" &&
                a.effect?.getComputedTiming().endTime !== Infinity,
            )
            .map((a) => a.finished.catch(() => {})),
        ),
        new Promise((resolve) => setTimeout(resolve, 500)),
      ]);
    });
    const report = await page.evaluate(() => {
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
      const lum = (c) =>
        c
          .slice(0, 3)
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      const rows = [];
      for (const el of document.querySelectorAll("body *")) {
        if (
          !el.getClientRects().length ||
          !Array.from(el.childNodes).some(
            (n) => n.nodeType === 3 && n.textContent.trim(),
          ) ||
          el.closest("svg,script,style")
        )
          continue;
        const css = getComputedStyle(el);
        if (css.visibility === "hidden") continue;
        let node = el,
          bg = null,
          skip = false;
        while (node) {
          const style = getComputedStyle(node);
          if (style.backgroundImage !== "none") {
            skip = true;
            break;
          }
          const color = rgb(style.backgroundColor);
          if (color.length >= 3 && (color.length < 4 || color[3] === 1)) {
            bg = color;
            break;
          }
          node = node.parentElement;
        }
        if (skip) continue;
        bg = bg || [238, 243, 241];
        const fg = rgb(css.color);
        if (fg.length < 3) continue;
        const a = lum(fg),
          b = lum(bg),
          ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const limit =
          parseFloat(css.fontSize) >= 24 ||
          (parseFloat(css.fontSize) >= 18.66 &&
            parseFloat(css.fontWeight) >= 700)
            ? 3
            : 4.5;
        if (ratio < limit)
          rows.push({
            tag: el.tagName,
            cls: el.className,
            text: el.textContent.trim().slice(0, 65),
            ratio: ratio.toFixed(2),
            fg: css.color,
            bg,
          });
      }
      return rows;
    });
    assert.equal(
      report.length,
      0,
      "Contraste insuficiente na amostra de " +
        label +
        ": " +
        JSON.stringify(report),
    );
    console.log("CONTRAST " + label + " OK");
  }
  await page.goto(base);
  await page.getByText("PostgreSQL conectado", { exact: false }).waitFor();
  await contrast("overview");
  async function request(path, body) {
    return page.evaluate(
      async ({ path, body }) => {
        const r = await fetch("/api" + path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw Error(await r.text());
        return r.json();
      },
      { path, body },
    );
  }
  await request("/disec/methods", {
    config: defaultMethod,
    reason: "Metodologia de teste para validar a jornada.",
    baseVersion: 0,
  });
  const company = await request("/startups", {
    name: "Empresa análise legível",
    city: "Fortaleza",
    sector: "Medtech",
    documentType: "CPF",
    document: "52998224725",
  });
  await db.query(
    "UPDATE adtis.analysis SET state='EM_AUDITORIA',triage='{\"approved\":true}' WHERE id=$1",
    [company.analysisId],
  );
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Análises" })
    .click();
  await page.getByRole("button", { name: /Empresa análise legível/ }).click();
  await page
    .getByRole("button", { name: "Iniciar avaliação", exact: true })
    .click();
  await page
    .getByText("0 de 13 critérios preenchidos", { exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Concluir avaliação", exact: true })
      .isDisabled(),
    true,
  );
  await page
    .getByLabel("Vertical principal", { exact: false })
    .selectOption("V4");
  await page
    .getByLabel("Justificativa do enquadramento", { exact: false })
    .fill("Solução digital para melhorar o acesso à saúde.");
  await page
    .getByLabel("Data da entrevista", { exact: true })
    .fill("2026-11-06");
  await page
    .getByLabel("Participantes e decisor envolvido", { exact: true })
    .fill("Responsável técnico e gestor.");
  for (const c of defaultMethod.criteria) {
    await page
      .locator(".assessment-pillar")
      .filter({ has: page.getByLabel("Pontuação: " + c.name, { exact: true }) })
      .evaluate((el) => {
        el.open = true;
      });
    await page
      .getByLabel("Pontuação: " + c.name, { exact: true })
      .selectOption("3");
    await page
      .getByLabel("Justificativa: " + c.name, { exact: true })
      .fill("Condição verificada em entrevista com a empresa.");
    await page
      .getByLabel("Evidências e referências: " + c.name, { exact: true })
      .fill("Registro da entrevista e documento de validação.");
  }
  await page
    .getByLabel("Pontos fortes", { exact: true })
    .fill("Preenchimento que deve sobreviver à expiração da sessão.");
  await page.context().clearCookies();
  await page
    .getByRole("button", { name: "Salvar rascunho", exact: true })
    .click();
  await page.getByText("Alteração salva.", { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel("Pontos fortes", { exact: true }).inputValue(),
    "Preenchimento que deve sobreviver à expiração da sessão.",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Concluir avaliação", exact: true })
      .isEnabled(),
    true,
  );
  await page
    .getByRole("button", { name: "Concluir avaliação", exact: true })
    .click();
  await page
    .getByText("Avaliação concluída e preservada no histórico.", {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Salvar rascunho", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Iniciar reavaliação", exact: true })
      .isEnabled(),
    true,
  );
  await contrast("concluída");
  await page
    .getByRole("button", { name: "Fechar mensagem de inovação" })
    .click();
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "work/analysis-completed-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByRole("button", { name: "Iniciar reavaliação", exact: true })
    .click();
  await page
    .getByText("0 de 13 critérios preenchidos", { exact: true })
    .waitFor();
  await page
    .getByLabel("Pontos fortes", { exact: true })
    .fill("Não perder ao continuar o mesmo rascunho.");
  await page
    .getByRole("button", { name: "Continuar avaliação", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Pontos fortes", { exact: true }).inputValue(),
    "Não perder ao continuar o mesmo rascunho.",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Concluir avaliação", exact: true })
      .isDisabled(),
    true,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: "work/analysis-draft-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.setViewportSize({ width: 1440, height: 1050 });
  for (const name of [
    "Ranking",
    "Startups",
    "Critérios e versões",
    "Configurações",
  ]) {
    await page
      .getByRole("navigation")
      .getByRole("button", { name: new RegExp("^" + name) })
      .click();
    if (name === "Critérios e versões")
      await page.getByText("Versão ativa:", { exact: false }).waitFor();
    await contrast(name);
  }
  await page.waitForLoadState("networkidle");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: progresso, conclusão bloqueada por pendências, renovação sem perder preenchimento, salvamento, conclusão, resultado, reavaliação e continuação sem descarte; mobile sem overflow.",
  );
} catch (error) {
  if (browser) {
    const pages = browser.contexts()[0]?.pages();
    if (pages?.length)
      await pages[0].screenshot({
        path: "work/analysis-browser-failure.png",
        fullPage: true,
      });
  }
  throw error;
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((r) => server.close(r));
  if (pool) await pool.end();
  if (db) await db.end();
  await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await root.end();
}
