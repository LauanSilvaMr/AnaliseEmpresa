// Componentes reais, sem banco nem chamadas externas: regressão visual e de interação do gráfico.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { build } from "esbuild";
import { chromium } from "playwright";
import { artifactPath } from "./artifacts.mjs";

test(
  "evolução do diagnóstico mantém amostra única visível e permite consultar os horários",
  { timeout: 60000 },
  async (t) => {
    const bundle = await build({
      stdin: {
        contents: `
  import React from 'react';import {createRoot} from 'react-dom/client';
  import {VisaoAnalitica} from './web-analytics/src/modules/diagnosis/painel/VisaoAnalitica';
  import './web-analytics/src/modules/diagnosis/painel/diagnostico.css';
  const root=createRoot(document.getElementById('root'));
  window.renderSamples=(picos)=>root.render(<div className="dg5"><VisaoAnalitica c={{
   analitica:{metricas:{},picos,funil:[],perguntas:[],oportunidades:{}},diagnosticos:[],linhas:[],alertas:[],
   filtros:{setor:'',etapa:'',oportunidade:''},pontuados:new Map(),estados:new Map(),can:()=>false,
   alterarFiltro:()=>{},limparFiltros:()=>{},exportarCsv:()=>{},irPara:()=>{}
  }}/></div>);
  window.renderSamples([{momento:'2026-12-08T00:00:00Z',sessoes:4}]);
 `,
        loader: "tsx",
        resolveDir: process.cwd(),
      },
      bundle: true,
      format: "esm",
      platform: "browser",
      jsx: "automatic",
      outfile: "/tmp/adtis-diagnosis-chart/chart.js",
      write: false,
      logLevel: "silent",
    });
    const files = new Map(
      bundle.outputFiles.map((f) => [f.path.split("/").at(-1), f.text]),
    );
    const server = http.createServer((req, res) => {
      const name = new URL(req.url, "http://local").pathname.split("/").at(-1);
      if (files.has(name)) {
        res.setHeader(
          "Content-Type",
          name.endsWith(".css") ? "text/css" : "text/javascript",
        );
        res.end(files.get(name));
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/chart.css"><style>body{margin:0;padding:12px}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="/chart.js"></script></body></html>',
      );
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    t.after(() => {
      server.closeAllConnections();
      return new Promise((r) => server.close(r));
    });
    const browser = await chromium.launch({ headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      timezoneId: "Asia/Tokyo",
      hasTouch: true,
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + server.address().port);
    const section = page.getByRole("region", { name: "Evolução", exact: true }),
      plot = section.locator(".lc-plot");
    await section
      .getByRole("heading", { name: "Evolução por hora", exact: true })
      .waitFor();
    const dot = section.locator(".lc-dot");
    assert.equal(
      await dot.count(),
      1,
      "um único horário deve ter um ponto visível antes do mouse",
    );
    const area = await plot.boundingBox(),
      point = await dot.boundingBox(),
      tick = await section.locator(".lc-x span").boundingBox();
    assert.ok(
      Math.abs(point.x + point.width / 2 - (area.x + area.width / 2)) < 2,
      "ponto centralizado",
    );
    assert.ok(
      Math.abs(tick.x + tick.width / 2 - (point.x + point.width / 2)) < 2,
      "horário alinhado ao ponto",
    );
    assert.equal(
      (await section.locator(".lc-x").innerText()).trim(),
      "21:00",
      "fuso Fortaleza mesmo no navegador de Tóquio",
    );
    assert.equal(
      await section.locator("svg polyline").count(),
      0,
      "não inventa um segmento quando só há uma amostra",
    );
    await plot.focus();
    await section.getByRole("tooltip").waitFor();
    assert.match(
      await section.getByRole("tooltip").innerText(),
      /21:00[\s\S]*Sessões[\s\S]*4/,
    );
    await page.keyboard.press("Escape");
    assert.equal(await section.getByRole("tooltip").count(), 0);
    // Zero é um dado válido, e a atualização deve descartar índices que deixaram de existir.
    await page.evaluate(() =>
      window.renderSamples([
        { momento: "2026-12-07T22:00:00Z", sessoes: 0 },
        { momento: "2026-12-07T23:00:00Z", sessoes: 2 },
        { momento: "2026-12-08T00:00:00Z", sessoes: 4 },
      ]),
    );
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[aria-label="Evolução"] .lc-x span')
          .length === 3,
    );
    await section.getByRole("button", { name: /Sessões/ }).focus();
    const multi = await plot.boundingBox();
    await page.mouse.move(multi.x + multi.width / 2, multi.y + 50);
    assert.match(
      await section.getByRole("tooltip").innerText(),
      /20:00[\s\S]*2/,
    );
    await section.getByRole("heading").hover();
    assert.equal(await section.getByRole("tooltip").count(), 0);
    await plot.focus();
    await page.keyboard.press("Home");
    assert.match(
      await section.getByRole("tooltip").innerText(),
      /19:00[\s\S]*Sessões[\s\S]*0/,
    );
    await page.keyboard.press("ArrowRight");
    assert.match(
      await section.getByRole("tooltip").innerText(),
      /20:00[\s\S]*2/,
    );
    await page.keyboard.press("End");
    assert.match(
      await section.getByRole("tooltip").innerText(),
      /21:00[\s\S]*4/,
    );
    await page.evaluate(() =>
      window.renderSamples([{ momento: "2026-12-08T00:00:00Z", sessoes: 4 }]),
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Evolução"] .lc-x')?.textContent ===
        "21:00",
    );
    assert.match(
      await section.getByRole("tooltip").innerText(),
      /21:00[\s\S]*4/,
    );
    await page.keyboard.press("Tab");
    assert.equal(await section.getByRole("tooltip").count(), 0);
    // Toque não depende de hover e a dica deve caber na tela pequena.
    await page.setViewportSize({ width: 390, height: 844 });
    await plot.scrollIntoViewIfNeeded();
    const phone = await plot.boundingBox();
    await page.touchscreen.tap(phone.x + phone.width / 2, phone.y + 50);
    const tip = section.getByRole("tooltip");
    await tip.waitFor();
    const rect = await tip.boundingBox();
    assert.ok(
      rect.x >= 0 && rect.x + rect.width <= 390,
      "dica sem corte horizontal no celular",
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await section.screenshot({
      path: artifactPath("diagnosis-chart-mobile.png"),
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await section.screenshot({
      path: artifactPath("diagnosis-chart-desktop.png"),
    });
    await page.evaluate(() => window.renderSamples([]));
    await section
      .getByText("Nenhuma sessão com presença registrada neste período.", {
        exact: true,
      })
      .waitFor();
    assert.equal(await section.locator(".lc-dot").count(), 0);
    assert.deepEqual(errors, []);
  },
);
