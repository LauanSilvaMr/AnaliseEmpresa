/**
 * GUIA DE LEITURA — tests/hosting.test.mjs
 * Função: Verificações de regressão: hospedagem: interface, navegação, arquivos e API compartilham um
 *   servidor.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { resolve } from "node:path";
import {
  frontendHandler,
  requireIntegratedBuild,
} from "../server/frontend.mjs";

test("hospedagem: interface, navegação, arquivos e API compartilham um servidor", async (t) => {
  const work = resolve(import.meta.dirname, "../work");
  await mkdir(work, { recursive: true });
  const directory = await mkdtemp(resolve(work, "hosting-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dist = resolve(directory, "dist");
  await mkdir(resolve(dist, "assets"), { recursive: true });
  await writeFile(resolve(dist, "index.html"), "<html>Interface ADTIS</html>");
  await writeFile(resolve(dist, "assets/app-123.js"), "console.log('ADTIS')");
  await writeFile(resolve(directory, "private.txt"), "privado");
  await symlink(resolve(directory, "private.txt"), resolve(dist, "leak.txt"));
  const serve = frontendHandler(dist);
  const server = createServer(async (req, res) => {
    if (await serve(req, res, new URL(req.url, "http://localhost").pathname))
      return;
    res.writeHead(404, { "Content-Type": "application/problem+json" });
    res.end(JSON.stringify({ code: "API_NOT_FOUND" }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const index = await fetch(base);
  assert.equal(index.status, 200);
  assert.match(index.headers.get("content-type"), /text\/html/);
  assert.equal(index.headers.get("cache-control"), "no-cache");
  assert.equal(index.headers.get("x-frame-options"),"SAMEORIGIN");
  assert.equal(index.headers.get("content-security-policy"),"frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
  const html = await index.text();
  const navigation = await fetch(base + "/startups/nova", {
    headers: { Accept: "text/html" },
  });
  assert.equal(await navigation.text(), html);
  const asset = await fetch(base + "/assets/app-123.js");
  assert.match(asset.headers.get("content-type"), /text\/javascript/);
  assert.match(asset.headers.get("cache-control"), /immutable/);
  assert.match(await asset.text(), /ADTIS/);
  const head = await fetch(base, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("x-frame-options"),"SAMEORIGIN");
  assert.equal(head.headers.get("content-security-policy"),index.headers.get("content-security-policy"));
  assert.equal(await head.text(), "");
  assert.equal(
    Number(head.headers.get("content-length")),
    Buffer.byteLength(html),
  );
  for (const path of [
    "/assets/missing.js",
    "/assets/missing",
    "/.env.local",
    "/%2eenv.local",
    "/%2e%2e%2fprivate.txt",
    "/leak.txt",
    "/server/config.mjs",
    "/.adtis-build.json",
  ])
    assert.equal(
      (await fetch(base + path, { headers: { Accept: "text/html" } })).status,
      404,
      path,
    );
  assert.equal((await fetch(base + "/%ZZ")).status, 400);
  assert.equal((await fetch(base, { method: "POST" })).status, 405);
  for (const path of ["/api", "/api/inexistente"]) {
    const api = await fetch(base + path, { headers: { Accept: "text/html" } });
    assert.equal(api.status, 404);
    assert.deepEqual(await api.json(), { code: "API_NOT_FOUND" });
  }

  await assert.rejects(requireIntegratedBuild(dist), /npm run build/);
  await writeFile(
    resolve(dist, ".adtis-build.json"),
    JSON.stringify({ mode: "static" }),
  );
  await assert.rejects(requireIntegratedBuild(dist), /npm run build/);
  await writeFile(
    resolve(dist, ".adtis-build.json"),
    JSON.stringify({ mode: "integrated" }),
  );
  await requireIntegratedBuild(dist);
});

test("inicialização integrada identifica o catálogo de agendamento ausente", async () => {
  const { requireSchedulerSchema } = await import("../server/runtime.mjs");
  const missing = Object.assign(new Error("fixture: undefined table"), { code: "42P01" });
  await assert.rejects(
    requireSchedulerSchema({ query: async () => { throw missing; } }),
    { code: "ADTIS_ANALYTICS_MIGRATIONS_PENDING", cause: missing },
  );
  const offline = Object.assign(new Error("fixture: connection lost"), { code: "ECONNRESET" });
  await assert.rejects(
    requireSchedulerSchema({ query: async () => { throw offline; } }),
    (error) => error === offline,
  );
});

test("hospedagem: cache em memória, ETag 304, compressão br/gzip e imutabilidade em /vendor/", async (t) => {
  const work = resolve(import.meta.dirname, "../work");
  await mkdir(work, { recursive: true });
  const directory = await mkdtemp(resolve(work, "hosting-perf-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dist = resolve(directory, "dist");
  await mkdir(resolve(dist, "vendor"), { recursive: true });
  await writeFile(resolve(dist, "index.html"), "<html>" + "A".repeat(2048) + "</html>");
  const vendorJs = "window.__VENDOR=" + JSON.stringify("X".repeat(2048)) + ";";
  await writeFile(resolve(dist, "vendor/react.js"), vendorJs);

  const serve = frontendHandler(dist);
  const server = createServer(async (req, res) => {
    if (await serve(req, res, new URL(req.url, "http://localhost").pathname)) return;
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;

  // Brotli / gzip compression + ETag + immutable on /vendor/
  const brRes = await fetch(base + "/vendor/react.js", {
    headers: { "Accept-Encoding": "br, gzip" },
  });
  assert.equal(brRes.status, 200);
  assert.equal(brRes.headers.get("content-encoding"), "br");
  assert.equal(brRes.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(brRes.headers.get("vary"), "Accept-Encoding");
  const etag = brRes.headers.get("etag");
  assert.ok(etag && etag.startsWith('W/"'));
  assert.equal(await brRes.text(), vendorJs);

  const gzRes = await fetch(base + "/vendor/react.js", {
    headers: { "Accept-Encoding": "gzip" },
  });
  assert.equal(gzRes.status, 200);
  assert.equal(gzRes.headers.get("content-encoding"), "gzip");
  assert.equal(await gzRes.text(), vendorJs);

  // Conditional request returns 304 Not Modified
  const notMod = await fetch(base + "/vendor/react.js", {
    headers: { "If-None-Match": etag, "Accept-Encoding": "br" },
  });
  assert.equal(notMod.status, 304);
  assert.equal(await notMod.text(), "");

  // Updating file on disk invalidates cache via mtimeMs/size
  const updatedJs = "window.__VENDOR=" + JSON.stringify("Y".repeat(2500)) + ";";
  await writeFile(resolve(dist, "vendor/react.js"), updatedJs);
  const updatedRes = await fetch(base + "/vendor/react.js", {
    headers: { "If-None-Match": etag, "Accept-Encoding": "gzip" },
  });
  assert.equal(updatedRes.status, 200);
  assert.notEqual(updatedRes.headers.get("etag"), etag);
  assert.equal(await updatedRes.text(), updatedJs);
});
