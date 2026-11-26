/**
 * GUIA DE LEITURA — scripts/dev-db.mjs
 * Função: Preparação do PostgreSQL local de desenvolvimento com Docker e certificados.
 * Efeitos: Pode criar configuração local, certificados, contêiner e credenciais de desenvolvimento.
 * Manutenção: Parâmetros do ambiente local; não tratar este script como provisionamento de produção nem
 *   publicar arquivos gerados com segredos.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { localDbProfile, profileSettings, assertProfileEnvironment } from "./local-db-profile.mjs";
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const profile = localDbProfile(process.argv.slice(2));
const envPath = resolve(".env.local"), dir = resolve(profile.certDir);
assertProfileEnvironment(profile, existsSync(envPath) ? parseEnv(readFileSync(envPath, "utf8")) : null, process.env);
if (profile.id !== "default") {
  const hasCert = existsSync(resolve(dir, "server.crt")), hasKey = existsSync(resolve(dir, "server.key"));
  if (hasCert !== hasKey || (!existsSync(envPath) && (hasCert || hasKey)))
    throw Error("LOCAL_DB_REFUSED: certificados locais incompletos ou sem configuração correspondente.");
}
// Inspect the fixed Docker resources BEFORE generating any credentials or certificates.
const localDockerEnv = { ...process.env };
for (const key of ["DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH"])
  delete localDockerEnv[key];
const inspectLocal = (args) => execFileSync("docker", ["--host=unix:///var/run/docker.sock", ...args], {
  env: localDockerEnv, encoding: "utf8", stdio: ["ignore","pipe","pipe"],
});
const existing = inspectLocal(["container","ls","-a","--filter",`name=^/${profile.name}/**
 * GUIA DE LEITURA — scripts/dev-db.mjs
 * Função: Preparação do PostgreSQL local de desenvolvimento com Docker e certificados.
 * Efeitos: Pode criar configuração local, certificados, contêiner e credenciais de desenvolvimento.
 * Manutenção: Parâmetros do ambiente local; não tratar este script como provisionamento de produção nem
 *   publicar arquivos gerados com segredos.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { localDbProfile, profileSettings, assertProfileEnvironment } from "./local-db-profile.mjs";
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const profile = localDbProfile(process.argv.slice(2));
const envPath = resolve(".env.local"), dir = resolve(profile.certDir);
assertProfileEnvironment(profile, existsSync(envPath) ? parseEnv(readFileSync(envPath, "utf8")) : null, process.env);
if (profile.id !== "default") {
  const hasCert = existsSync(resolve(dir, "server.crt")), hasKey = existsSync(resolve(dir, "server.key"));
  if (hasCert !== hasKey || (!existsSync(envPath) && (hasCert || hasKey)))
    throw Error("LOCAL_DB_REFUSED: certificados locais incompletos ou sem configuração correspondente.");
}
// Inspect the fixed Docker resources BEFORE generating any credentials or certificates.
const localDockerEnv = { ...process.env };
for (const key of ["DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH"])
  delete localDockerEnv[key];
const inspectLocal = (args) => execFileSync("docker", ["--host=unix:///var/run/docker.sock", ...args], {
  env: localDockerEnv, encoding: "utf8", stdio: ["ignore","pipe","pipe"],
});
const existing = inspectLocal(["container","ls","-a","--filter",,"--format","{{.Names}}"])
  .trim().split(/\r?\n/).includes(profile.name);
function refuse(message) { throw Error("LOCAL_DB_REFUSED: " + message); }
if (existing) {
  const info = JSON.parse(inspectLocal(["container","inspect",profile.name]))[0];
  const mounts = info.Mounts || [];
  const binds = info.HostConfig?.PortBindings?.["5432/tcp"];
  if (info.Name !== `/${profile.name}` || info.Config?.Image !== "postgres:16-bookworm" ||
      binds?.length !== 1 || binds[0].HostIp !== "127.0.0.1" || binds[0].HostPort !== String(profile.port) ||
      mounts.length !== 2 ||
      !mounts.some(m => m.Type === "bind" && m.Source === dir && m.Destination === "/run/dev-certs") ||
      !mounts.some(m => m.Type === "volume" && m.Name === profile.volume && m.Destination === "/var/lib/postgresql/data"))
    refuse("contêiner existente pertence a outra instalação ou configuração. Use a configuração original; não remova volumes.");
  if (![envPath, resolve(dir,"server.crt"), resolve(dir,"server.key")].every(existsSync))
    refuse("credenciais ou certificados originais ausentes. Restaure a configuração original antes de iniciar.");
} else {
  const volumes = inspectLocal(["volume","ls","--filter",`name=^${profile.volume}/**
 * GUIA DE LEITURA — scripts/dev-db.mjs
 * Função: Preparação do PostgreSQL local de desenvolvimento com Docker e certificados.
 * Efeitos: Pode criar configuração local, certificados, contêiner e credenciais de desenvolvimento.
 * Manutenção: Parâmetros do ambiente local; não tratar este script como provisionamento de produção nem
 *   publicar arquivos gerados com segredos.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { localDbProfile, profileSettings, assertProfileEnvironment } from "./local-db-profile.mjs";
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const profile = localDbProfile(process.argv.slice(2));
const envPath = resolve(".env.local"), dir = resolve(profile.certDir);
assertProfileEnvironment(profile, existsSync(envPath) ? parseEnv(readFileSync(envPath, "utf8")) : null, process.env);
if (profile.id !== "default") {
  const hasCert = existsSync(resolve(dir, "server.crt")), hasKey = existsSync(resolve(dir, "server.key"));
  if (hasCert !== hasKey || (!existsSync(envPath) && (hasCert || hasKey)))
    throw Error("LOCAL_DB_REFUSED: certificados locais incompletos ou sem configuração correspondente.");
}
// Inspect the fixed Docker resources BEFORE generating any credentials or certificates.
const localDockerEnv = { ...process.env };
for (const key of ["DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH"])
  delete localDockerEnv[key];
const inspectLocal = (args) => execFileSync("docker", ["--host=unix:///var/run/docker.sock", ...args], {
  env: localDockerEnv, encoding: "utf8", stdio: ["ignore","pipe","pipe"],
});
const existing = inspectLocal(["container","ls","-a","--filter",`name=^/${profile.name}/**
 * GUIA DE LEITURA — scripts/dev-db.mjs
 * Função: Preparação do PostgreSQL local de desenvolvimento com Docker e certificados.
 * Efeitos: Pode criar configuração local, certificados, contêiner e credenciais de desenvolvimento.
 * Manutenção: Parâmetros do ambiente local; não tratar este script como provisionamento de produção nem
 *   publicar arquivos gerados com segredos.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { localDbProfile, profileSettings, assertProfileEnvironment } from "./local-db-profile.mjs";
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const profile = localDbProfile(process.argv.slice(2));
const envPath = resolve(".env.local"), dir = resolve(profile.certDir);
assertProfileEnvironment(profile, existsSync(envPath) ? parseEnv(readFileSync(envPath, "utf8")) : null, process.env);
if (profile.id !== "default") {
  const hasCert = existsSync(resolve(dir, "server.crt")), hasKey = existsSync(resolve(dir, "server.key"));
  if (hasCert !== hasKey || (!existsSync(envPath) && (hasCert || hasKey)))
    throw Error("LOCAL_DB_REFUSED: certificados locais incompletos ou sem configuração correspondente.");
}
// Inspect the fixed Docker resources BEFORE generating any credentials or certificates.
const localDockerEnv = { ...process.env };
for (const key of ["DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH"])
  delete localDockerEnv[key];
const inspectLocal = (args) => execFileSync("docker", ["--host=unix:///var/run/docker.sock", ...args], {
  env: localDockerEnv, encoding: "utf8", stdio: ["ignore","pipe","pipe"],
});
const existing = inspectLocal(["container","ls","-a","--filter",,"--format","{{.Names}}"])
  .trim().split(/\r?\n/).includes(profile.name);
function refuse(message) { throw Error("LOCAL_DB_REFUSED: " + message); }
if (existing) {
  const info = JSON.parse(inspectLocal(["container","inspect",profile.name]))[0];
  const mounts = info.Mounts || [];
  const binds = info.HostConfig?.PortBindings?.["5432/tcp"];
  if (info.Name !== `/${profile.name}` || info.Config?.Image !== "postgres:16-bookworm" ||
      binds?.length !== 1 || binds[0].HostIp !== "127.0.0.1" || binds[0].HostPort !== String(profile.port) ||
      !mounts.some(m => m.Type === "bind" && m.Source === dir && m.Destination === "/run/dev-certs") ||
      !mounts.some(m => m.Type === "volume" && m.Name === profile.volume && m.Destination === "/var/lib/postgresql/data"))
    refuse("contêiner existente pertence a outra instalação ou configuração. Use a configuração original; não remova volumes.");
  if (![envPath, resolve(dir,"server.crt"), resolve(dir,"server.key")].every(existsSync))
    refuse("credenciais ou certificados originais ausentes. Restaure a configuração original antes de iniciar.");
} else {
  const volumes = inspectLocal(["volume","ls","--filter",,"--format","{{.Name}}"]).trim().split(/\r?\n/);
  if (volumes.includes(profile.volume))
    refuse("volume do perfil selecionado já existe sem o contêiner original. Preserve os dados e recupere a configuração antes de iniciar.");
}
mkdirSync(dir, { recursive: true });
if (!existsSync(envPath))
  writeFileSync(
    envPath,
    Object.entries({
      ...profileSettings(profile),
      DB_ADMIN_PASSWORD: randomBytes(32).toString("hex"),
      DB_APP_PASSWORD: randomBytes(32).toString("hex"),
      DB_AUTH_PASSWORD: randomBytes(32).toString("hex"),
      DB_WORKER_PASSWORD: randomBytes(32).toString("hex"),
      ADTIS_DELIVERY_KEY: randomBytes(32).toString("hex"),
      DEMO_MODE: profile.id === "default" ? "true" : "false",
      API_PORT: "3001",
      APP_ORIGIN: profile.id === "default" ? "http://localhost:5173" : "http://localhost:3000",
    }).map(([key,value]) => key+"="+value).join("\n")+"\n",
    { mode: 0o600, flag: "wx" },
  );
assertProfileEnvironment(profile, parseEnv(readFileSync(envPath, "utf8")), process.env);
process.loadEnvFile(envPath);
chmodSync(envPath, 0o600);
if (!existsSync(`${dir}/server.crt`))
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      `${dir}/server.key`,
      "-out",
      `${dir}/server.crt`,
      "-days",
      "365",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
chmodSync(`${dir}/server.key`, 0o600);
const dockerEnv = {
  ...process.env,
  POSTGRES_PASSWORD: process.env.DB_ADMIN_PASSWORD,
};
for (const k of [
  "DOCKER_HOST",
  "DOCKER_CONTEXT",
  "DOCKER_TLS",
  "DOCKER_TLS_VERIFY",
  "DOCKER_CERT_PATH",
])
  delete dockerEnv[k];
const docker = (args) =>
  execFileSync("docker", ["--host=unix:///var/run/docker.sock", ...args], {
    env: dockerEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
if (existing) {
  docker(["start", profile.name]);
} else {
  docker([
    "run",
    "-d",
    "--name",
    profile.name,
    "--restart",
    "unless-stopped",
    "-p",
    `127.0.0.1:${profile.port}:5432`,
    "--mount",
    `type=bind,src=${dir},dst=/run/dev-certs,readonly`,
    "-v",
    `${profile.volume}:/var/lib/postgresql/data`,
    "-e",
    "POSTGRES_USER=adtis_bootstrap",
    "-e",
    `POSTGRES_DB=${profile.database}`,
    "-e",
    "POSTGRES_PASSWORD",
    "postgres:16-bookworm",
    "bash",
    "-c",
    "cp /run/dev-certs/server.crt /tmp/server.crt && cp /run/dev-certs/server.key /tmp/server.key && chown postgres:postgres /tmp/server.key /tmp/server.crt && chmod 600 /tmp/server.key && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/server.crt -c ssl_key_file=/tmp/server.key",
  ]);
}
let ready = false;
for (let i = 0; i < 30; i++) {
  try {
    docker([
      "exec",
      profile.name,
      "pg_isready",
      "-U",
      "adtis_bootstrap",
      "-d",
      profile.database,
    ]);
    ready = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
  }
}
if (!ready)
  throw Error(
    "PostgreSQL não ficou pronto. Inspecione o contêiner do perfil selecionado.",
  );
console.log(
  `PostgreSQL 16 disponível em localhost:${profile.port}, perfil ${profile.id}, com TLS. Credenciais locais em .env.local (não versionadas).`,
);
