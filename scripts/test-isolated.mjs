/** Run homologation in a fresh native PostgreSQL cluster, never .env.local's DB. */
import { spawn } from "node:child_process";
import { startIsolatedEnvironment } from "./isolated-environment.mjs";
import {
  writeFileSync,
  existsSync,
  cpSync,
  appendFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const environment = await startIsolatedEnvironment();
const { directory, env } = environment;
const results = [];
let interrupted = false;
let activeChild;
const interrupt = () => {
  interrupted = true;
  if (activeChild?.pid) {
    try {
      process.kill(-activeChild.pid, "SIGTERM");
    } catch {}
  }
};
process.once("SIGINT", interrupt);
process.once("SIGTERM", interrupt);
const hadDist = existsSync("dist");
if (hadDist)
  cpSync("dist", join(directory, "dist-before"), { recursive: true });

async function run(label, command, args, env) {
  const log = join(directory, label + ".log");
  writeFileSync(log, "", { mode: 0o600 });
  const start = Date.now();
  const result = await new Promise((resolveResult) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeChild = child;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }, 120000);
    child.stdout.on("data", (chunk) => appendFileSync(log, chunk));
    child.stderr.on("data", (chunk) => appendFileSync(log, chunk));
    child.once("error", (error) => {
      activeChild = undefined;
      clearTimeout(timeout);
      appendFileSync(log, error.message);
      resolveResult({ status: "FAIL", exitCode: null });
    });
    child.once("close", (code) => {
      activeChild = undefined;
      clearTimeout(timeout);
      resolveResult({
        status: code === 0 && !timedOut ? "PASS" : "FAIL",
        exitCode: code,
        timedOut,
      });
    });
  });
  results.push({ label, ...result, durationMs: Date.now() - start, log });
  console.log(`${result.status} ${label} (${Date.now() - start}ms) — ${log}`);
}

try {
  const commands = [
    ["unit", "npm", ["test"]],
    ["auth", "npm", ["run", "test:auth"]],
    ["v2-unit", "npm", ["run", "test:v2"]],
    [
      "v2-questionnaires",
      process.execPath,
      ["tests/questionnaires-v2-integration.test.mjs"],
    ],
    [
      "v2-identity",
      process.execPath,
      ["tests/identity-v2-integration.test.mjs"],
    ],
    [
      "v2-ranking",
      process.execPath,
      ["tests/internal-ranking-integration.test.mjs"],
    ],
    ["hosting", "npm", ["run", "test:hosting"]],
    ["integration", "npm", ["run", "test:integration"]],
    ["auth-integration", process.execPath, ["tests/auth-integration.test.mjs"]],
    ["preview", "npm", ["run", "test:preview"]],
    ["build-integrated", "npm", ["run", "build"]],
  ];
  if (!process.argv.includes("--without-browser"))
    commands.push(
      ["analysis-browser", process.execPath, ["tests/analysis-browser.mjs"]],
      ["retention-browser", process.execPath, ["tests/retention-browser.mjs"]],
      ["legacy-browser", "npm", ["run", "test:browser"]],
      ["v2-browser", process.execPath, ["tests/v2-browser.mjs"]],
    );
  for (const [label, command, args] of commands) {
    if (interrupted) break;
    const only = process.argv
      .find((x) => x.startsWith("--only="))
      ?.slice(7)
      .split(",");
    if (only && !only.includes(label)) continue;
    await run(
      label,
      command,
      args,
      label.startsWith("v2-") ? { ...env, ADTIS_V2_ENABLED: "true" } : env,
    );
  }
  if (interrupted) process.exitCode = 130;
} catch (error) {
  // Do not print environment or child options containing synthetic secrets.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  try {
    environment.stop();
  } catch {
    console.error("Falha ao encerrar cluster temporário.");
    process.exitCode = 1;
  }
  // Preserve the pre-existing local build, and retain the tested build for review.
  writeFileSync(
    join(directory, "results.json"),
    JSON.stringify({ directory, results }, null, 2),
    { mode: 0o600 },
  );
  if (existsSync("dist")) {
    cpSync("dist", join(directory, "dist-tested"), { recursive: true });
    rmSync("dist", { recursive: true });
  }
  if (hadDist)
    cpSync(join(directory, "dist-before"), "dist", { recursive: true });
  console.log("Resultados: " + join(directory, "results.json"));
  if (results.some((r) => r.status !== "PASS")) process.exitCode = 1;
}
