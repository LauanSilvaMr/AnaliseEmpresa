/**
 * GUIA DE LEITURA — scripts/test-browser.mjs
 * Função: Preparação de banco isolado e serviços para o roteiro de navegador legado.
 * Efeitos: Cria banco temporário, inicia processos de teste e remove recursos ao terminar.
 * Manutenção: Roteiro e infraestrutura de teste. O cenário legado pode exigir atualização quando o fluxo
 *   de demonstração mudar.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { connection } from "../server/config.mjs";
const admin = new pg.Client(connection(true));
await admin.connect();
const dbName = "adtis_browser_" + randomUUID().replaceAll("-", "");
const children = [];
async function port() {
  const server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const number = server.address().port;
  await new Promise((r) => server.close(r));
  return number;
}
async function wait(url) {
  for (let n = 0; n < 60; n++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error("Serviço não ficou pronto: " + url);
}
try {
  await admin.query(`CREATE DATABASE "${dbName}"`);
  const apiPort = await port(),
    webPort = await port();
  const env = {
    ...process.env,
    DB_NAME: dbName,
    API_PORT: String(apiPort),
    APP_ORIGIN: `http://localhost:${webPort}`,
    API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
  };
  for (const script of ["scripts/migrate.mjs", "scripts/seed.mjs"])
    execFileSync(process.execPath, [script], { env, stdio: "pipe" });
  for (const args of [
    ["server/index.mjs"],
    [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      String(webPort),
      "--strictPort",
    ],
  ]) {
    const child = spawn(process.execPath, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  }
  await wait(`http://127.0.0.1:${apiPort}/api/health`);
  await wait(`http://127.0.0.1:${webPort}`);
  execFileSync(
    process.execPath,
    ["tests/browser-flow.mjs", `http://localhost:${webPort}`],
    { env, stdio: "inherit" },
  );
} finally {
  for (const child of children) child.kill("SIGTERM");
  await Promise.all(
    children.map(
      (child) =>
        new Promise((resolve) => {
          if (child.exitCode !== null) return resolve();
          child.once("exit", resolve);
          setTimeout(() => {
            child.kill("SIGKILL");
            resolve();
          }, 3000).unref();
        }),
    ),
  );
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.end();
}
