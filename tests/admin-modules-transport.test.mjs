import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "esbuild";
import { chromium } from "playwright";

test("administrative transport cancels response bodies and blocks late mutation refresh after unmount", async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `import React,{useEffect}from'react';import{createRoot}from'react-dom/client';import{useAdminFetch}from'./web-analytics/src/modules/admin/shared.tsx';const root=createRoot(document.getElementById('root'));function Probe(){const request=useAdminFetch(()=>{});useEffect(()=>{window.request=request;},[request]);return React.createElement('p',null,'Ready');}root.render(React.createElement(Probe));window.unmount=()=>root.render(null);`,
    },
    bundle: true,
    format: "iife",
    write: false,
    logLevel: "silent",
  });
  let bodyResponse, releaseMutation;
  const paths = [];
  const server = createServer((req, res) => {
    paths.push(req.url);
    if (req.url === "/bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.end(bundle.outputFiles[0].text);
      return;
    }
    if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end('<div id="root"></div><script src="/bundle.js"></script>');
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.url === "/body") {
      bodyResponse = res;
      res.flushHeaders();
      res.write('{"partial":');
      return;
    }
    if (req.url === "/mutation") {
      releaseMutation = () => res.end("{}");
      res.flushHeaders();
      return;
    }
    res.end("{}");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await page.waitForFunction(() => !!window.request);
    await page.evaluate(() => {
      window.bodyPromise = window
        .request("/body")
        .then((response) => {
          window.headersReceived = true;
          return response.json();
        })
        .then(
          () => {
            window.bodyOutcome = "read";
          },
          (error) => {
            window.bodyOutcome = error.name;
          },
        );
    });
    await page.waitForFunction(() => window.headersReceived);
    await page.evaluate(() => window.unmount());
    await page.waitForFunction(() => !document.querySelector("p"));
    await page.waitForFunction(() => window.bodyOutcome === "AbortError");
    assert.equal(await page.evaluate(() => window.bodyOutcome), "AbortError");
    bodyResponse.end("1}");
    await page.reload();
    await page.waitForFunction(() => !!window.request);
    await page.evaluate(() => {
      window.mutationPromise = window
        .request("/mutation", { method: "POST" })
        .then(async (response) => {
          window.mutationHeadersReceived = true;
          try {
            await response.json();
          } catch {}
          return window.request("/late-refresh");
        })
        .then(
          () => (window.mutationOutcome = "refreshed"),
          (error) => (window.mutationOutcome = error.name),
        );
    });
    await page.waitForFunction(() => window.mutationHeadersReceived);
    await page.evaluate(() => window.unmount());
    await page.waitForFunction(() => !document.querySelector("p"));
    releaseMutation();
    await page.waitForFunction(() => window.mutationOutcome === "AbortError");
    assert.ok(
      !paths.includes("/late-refresh"),
      "unmounted callback never sends another request",
    );
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
