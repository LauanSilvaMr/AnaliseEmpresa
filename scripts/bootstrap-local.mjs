/**
 * Safe, two-stage local initialization for a NEW Docker PostgreSQL 16.
 * NEVER resets/migrates an existing user database; no synthetic startups.
 * Password supplied via stdin, not shell history or CLI arguments.
 */
import pg from "pg";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { localDbProfile, assertProfileEnvironment } from "./local-db-profile.mjs";
import { resolve } from "node:path";
import { migrate } from "./migrate.mjs";
import { migrateAnalytics } from "./migrate-analytics.mjs";
import { latestMigration, migrationNames } from "./migration-catalog.mjs";
import { connection } from "../server/config.mjs";
import { hashPassword } from "../server/password.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";

process.chdir(resolve(import.meta.dirname, ".."));
const profile = localDbProfile(process.argv.slice(2));
function refuse(message) { throw new Error("LOCAL_BOOTSTRAP_REFUSED: " + message); }
function verifyLocalDockerTarget(config) {
  if (!["localhost", "127.0.0.1"].includes(config.host) ||
      config.port !== profile.port || config.database !== profile.database ||
      config.user !== "adtis_bootstrap" || process.env.NODE_ENV === "production" ||
      process.env.VERCEL || process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_ENVIRONMENT_ID)
    refuse("alvo deve corresponder ao perfil local selecionado.");
  let info;
  try {
    info = JSON.parse(execFileSync("docker",
      ["--host=unix:///var/run/docker.sock", "inspect", profile.name],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    ))[0];
  } catch { refuse("contêiner do perfil selecionado ausente. Execute db:up com o mesmo perfil."); }
  const binds = info.HostConfig?.PortBindings?.["5432/tcp"];
  const mounts = info.Mounts || [];
  if (info.Name !== `/${profile.name}` || info.Config?.Image !== "postgres:16-bookworm" ||
      info.State?.Running !== true || !Array.isArray(binds) || binds.length !== 1 ||
      binds[0].HostIp !== "127.0.0.1" || binds[0].HostPort !== String(profile.port) ||
      mounts.length !== 2 ||
      !mounts.some(m => m.Type === "volume" && m.Name === profile.volume && m.Destination === "/var/lib/postgresql/data") ||
      !mounts.some(m => m.Type === "bind" && m.Source === resolve(profile.certDir) && m.Destination === "/run/dev-certs"))
    refuse("contêiner, volume ou porta não correspondem ao banco local esperado.");
}
async function passwordFromStdin() {
  if (process.stdin.isTTY) refuse("transmita a senha via stdin, nunca em argumento.");
  let password = "";
  for await (const part of process.stdin) {
    password += String(part);
    if (Buffer.byteLength(password) > 1024) refuse("senha acima do limite.");
  }
  if (password.endsWith("\n")) password = password.slice(0, -1);
  if (password.length < 16 || Buffer.byteLength(password) > 128 ||
      /[\r\n\0]/.test(password) || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password))
    refuse("use senha com no mínimo 16 caracteres, letras e números, máximo 128 bytes.");
  return password;
}
function credentialsFromEnv() {
  const appPassword = process.env.DB_APP_PASSWORD;
  const authPassword = process.env.DB_AUTH_PASSWORD;
  if (![appPassword, authPassword].every(s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s)))
    refuse("DB_APP_PASSWORD e DB_AUTH_PASSWORD inválidos; confira o ambiente gerado por db:up.");
  return { appPassword, authPassword };
}
async function verifyFreshOr013(client) {
  const info = (await client.query(
    "SELECT current_database() db,current_user username,current_setting('server_version_num')::int/10000 major,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) tls"
  )).rows[0];
  if (info.db !== profile.database || info.username !== "adtis_bootstrap" ||
      info.major !== 16 || info.tls !== true)
    refuse("conexão não corresponde ao PostgreSQL 16 local com TLS.");
  const other = (await client.query(
    "SELECT count(*)::int n FROM pg_namespace WHERE nspname IN ('identity','captacao','workflow')"
  )).rows[0].n;
  if (other) refuse("esquemas de identidade, captação ou workflow já existem.");
  const present = (await client.query("SELECT to_regclass('adtis.schema_migration') name")).rows[0].name;
  if (!present) {
    const count = (await client.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='adtis'")).rows[0].n;
    if (count) refuse("schema ADTIS já contém tabelas; nenhuma alteração feita.");
    return "empty";
  }
  const versions = (await client.query(
    "SELECT version FROM adtis.schema_migration ORDER BY version"
  )).rows.map(row => row.version);
  if (versions.length !== 13 || versions.some((version,i) => version !== migrationNames[i]))
    refuse("banco já migrado parcialmente ou além da 013; nenhuma alteração feita.");
  for (const table of ["app_user", "admin_credential", "admin_session", "startup", "analysis", "audit_event"]) {
    const n = (await client.query("SELECT count(*)::int n FROM adtis." + table)).rows[0].n;
    if (n !== 0) refuse("dados já existem em adtis." + table + "; nenhuma alteração feita.");
  }
  return "013";
}

const config = connection(true);
if (!existsSync(resolve(".env.local")))
  refuse(".env.local não encontrado: execute npm run db:up.");
assertProfileEnvironment(profile, parseEnv(readFileSync(resolve(".env.local"), "utf8")), process.env);
verifyLocalDockerTarget(config);
const credentials = credentialsFromEnv();
const workerPassword = process.env.DB_WORKER_PASSWORD;
if (workerPassword !== undefined && !/^[a-f0-9]{64}$/.test(workerPassword))
  refuse("DB_WORKER_PASSWORD inválida; confira o ambiente gerado por db:up.");
const password = await passwordFromStdin();
const hash = await hashPassword(password);
// pg_isready inside Docker can succeed on the temporary init socket before
// the final TLS/TCP process binds the published port. Wait for the *actual*
// configured app endpoint, but only retry transient startup errors.
async function connectLocalWithRetry() {
  const transient = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "57P03"]);
  for (let attempt = 1; attempt <= 25; attempt++) {
    const client = new pg.Client(config);
    try {
      await client.connect();
      return client;
    } catch (error) {
      try { await client.end(); } catch {}
      if (!transient.has(error.code) || attempt === 25) throw error;
      await new Promise(resolve => setTimeout(resolve, 700));
    }
  }
}
const client = await connectLocalWithRetry();
try {
  const state = await verifyFreshOr013(client);
  if (state === "empty") {
    console.log("Banco novo validado. Executando migrações 001 a 013...");
    await migrate(client, { ...credentials, through: 13 });
  }
  await client.query("BEGIN");
  try {
    await client.query("LOCK TABLE adtis.app_user IN SHARE ROW EXCLUSIVE MODE");
    const count = (await client.query("SELECT count(*)::int n FROM adtis.app_user")).rows[0].n;
    if (count) refuse("usuário já cadastrado enquanto a instalação iniciava.");
    await client.query(
      "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Super Administrador ADTIS','ADMIN',true)"
    );
    await client.query(
      "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES('lsnADMIN',$1)", [hash]
    );
    await client.query("COMMIT");
  } catch (e) { await client.query("ROLLBACK"); throw e; }
  const lastVersion = String(latestMigration).padStart(3, "0");
  console.log(`lsnADMIN criado com senha protegida. Executando migrações 014 a ${lastVersion}...`);
  await migrate(client, credentials);
  const analytics = await migrateAnalytics(client);
  await client.query("BEGIN");
  try {
    const state = (await client.query(
      "SELECT mode FROM identity.authorization_mode WHERE singleton=true"
    )).rows[0]?.mode;
    if (!["LEGACY_ADMIN_ONLY", "ENFORCED_V2"].includes(state))
      refuse("modo de identidade inesperado.");
    const count = (await client.query("SELECT count(*)::int n FROM adtis.disec_method")).rows[0].n;
    if (count) refuse("metodologia DISEC já possui registros; operação cancelada.");
    if (workerPassword) {
      const worker = (await client.query("SELECT rolcanlogin FROM pg_roles WHERE rolname='app_worker'")).rows[0];
      if (worker?.rolcanlogin === false)
        await client.query("ALTER ROLE app_worker LOGIN PASSWORD '" + workerPassword + "'");
    }
    await client.query("UPDATE identity.authorization_mode SET mode='ENFORCED_V2' WHERE singleton=true");
    await client.query(
      "INSERT INTO adtis.disec_method(version,config,reason,created_by) VALUES(1,$1,'Metodologia inicial para desenvolvimento local','lsnADMIN')",
      [defaultMethod]
    );
    await client.query("COMMIT");
  } catch (e) { await client.query("ROLLBACK"); throw e; }
  console.log(`BOOTSTRAP_LOCAL_OK: migrações 001–${lastVersion}, superadmin original ativo, permissões v2 e DISEC inicial.`);
  console.log(`Web Analytics: ${analytics.total} migrações verificadas.`);
  console.log("Sem startups ou empresas fictícias. Próximo passo: npm run db:check.");
} finally { await client.end(); }
