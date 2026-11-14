import {startDeadlineWorker} from "../server/deadline-worker.mjs";
// Local synthetic workspace. Never opens an existing database or reads its data.
import { execFileSync } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createSyntheticMailbox } from "../server/synthetic-mailbox.mjs";
import { disposableTarget } from "../tests/disposable-target.mjs";
import { testRuntime } from "../tests/v2-test-runtime.mjs";
import { persistentDeliveryWorker } from "../server/delivery-worker.mjs";

process.chdir(resolve(import.meta.dirname, ".."));
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
docker("image", "inspect", "postgres:18-bookworm");
const id = docker(
  "run",
  "-d",
  "--name",
  "adtis-v2-disposable-" + randomUUID(),
  "--label",
  "adtis.disposable=true",
  "--network",
  "none",
  "--tmpfs",
  "/var/lib/postgresql:rw,size=512m",
  "--memory",
  "768m",
  "-e",
  "POSTGRES_HOST_AUTH_METHOD=trust",
  "-e",
  "POSTGRES_DB=adtis_v2_test",
  "postgres:18-bookworm",
);
let deadlineWorker, workerPool,
  ctx,
  inbox,
  timer,
  directory,
  stopped = false;
const shutdown = async () => {
  if (stopped) return;
  stopped = true;
  clearInterval(timer);
  await deadlineWorker?.stop();
  await workerPool?.end();
  await inbox?.close();
  if (ctx) await ctx.close();
  disposableTarget(id).inspect();
  docker("rm", "-f", id);
  if (directory) await rm(directory, { recursive: true, force: true });
};
try {
  disposableTarget(id).inspect();
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try {
      docker("exec", id, "pg_isready", "-h", "127.0.0.1", "-p", "5432", "-U", "postgres", "-d", "adtis_v2_test");
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  if (!ready) throw Error("PostgreSQL descartável não ficou disponível.");
  execFileSync(process.execPath, ["tests/v2-bootstrap.mjs", id], {
    stdio: "inherit",
  });
  await mkdir(".local", { recursive: true });
  directory = await mkdtemp(resolve(".local/synthetic-session-"));
  process.env.ADTIS_PRIVATE_STORAGE = resolve(directory, "files");
  process.env.ADTIS_SYNTHETIC_SESSION = "true";
  ctx = await testRuntime(id, { syntheticMailboxUrl: () => inbox?.url || null }, { realtime: true });
  workerPool=disposableTarget(id).pool("app_worker");
  deadlineWorker=startDeadlineWorker({query:(...args)=>workerPool.query(...args),intervalMs:5000,onError:code=>console.error(code)});
  inbox = await createSyntheticMailbox({ getOrigin: () => ctx.origin });
  const deliver = persistentDeliveryWorker({
    query: (...args) => workerPool.query(...args),
    key: process.env.ADTIS_DELIVERY_KEY,
    origin: ctx.origin,
    transport: inbox.deliver,
  });
  let delivering = false;
  timer = setInterval(async () => {
    if (delivering) return;
    delivering = true;
    try {
      await deliver();
    } catch {
      console.error("Falha na entrega local; a fila tentará novamente.");
    } finally {
      delivering = false;
    }
  }, 1500);
  console.log("\nADTIS — AMBIENTE SINTÉTICO DESCARTÁVEL");
  console.log("Aplicação: " + ctx.origin);
  console.log("Caixa de e-mail de testes: " + inbox.url);
  console.log("Login sintético: lsnADMIN / Synthetic-only-password-12345");
  console.log(
    "Os dados desta sessão ficam em memória descartável. Ctrl+C encerra somente esta instância. Uploads exigem ClamAV configurado; nenhuma inspeção é dispensada.",
  );
  await new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
} finally {
  await shutdown();
}
