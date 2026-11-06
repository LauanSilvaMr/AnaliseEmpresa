/**
 * GUIA DE LEITURA — scripts/test-postgres-installer.mjs
 * Função: Teste de instalação limpa e repetição do instalador PostgreSQL.
 * Efeitos: Cria recursos temporários de teste e verifica migrações, isolamento e permissões negativas.
 * Manutenção: Número esperado de migrações e casos de atualização; não apontar o teste para um banco de
 *   trabalho real.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const name = "adtis-install-test-" + randomUUID().slice(0, 8);
const dockerEnv = {
  ...process.env,
  POSTGRES_PASSWORD: randomBytes(32).toString("hex"),
};
for (const k of [
  "DOCKER_HOST",
  "DOCKER_CONTEXT",
  "DOCKER_TLS",
  "DOCKER_TLS_VERIFY",
  "DOCKER_CERT_PATH",
])
  delete dockerEnv[k];
function docker(args, input) {
  return execFileSync(
    "docker",
    ["--host=unix:///var/run/docker.sock", ...args],
    {
      env: dockerEnv,
      input,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      maxBuffer: 4 * 1024 * 1024,
    },
  );
}
function sql(query, db = "adtis") {
  return docker(
    [
      "exec",
      "-i",
      name,
      "psql",
      "-X",
      "-qAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      db,
    ],
    query,
  ).trim();
}
function install() {
  return docker([
    "exec",
    name,
    "psql",
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-f",
    "/package/db/instalar-postgres.sql",
  ]);
}
try {
  docker(["info", "--format", "{{.ServerVersion}}"]);
  docker([
    "run",
    "--rm",
    "-d",
    "--name",
    name,
    "--network",
    "none",
    "--memory",
    "512m",
    "--cpus",
    "1",
    "--tmpfs",
    "/var/lib/postgresql/data:rw,size=256m",
    "--mount",
    `type=bind,src=${resolve("db")},dst=/package/db,readonly`,
    "-e",
    "POSTGRES_PASSWORD",
    "postgres:16-bookworm",
  ]);
  let ready = false;
  for (let n = 0; n < 80; n++) {
    try {
      docker(["exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  assert.ok(ready, "PostgreSQL temporário não iniciou");
  install();
  assert.equal(sql("SELECT count(*) FROM adtis.schema_migration"), "10");
  assert.equal(sql("SELECT count(*) FROM adtis.app_user"), "0");
  assert.equal(sql("SELECT count(*) FROM adtis.startup"), "0");
  assert.equal(
    sql("SELECT rolcanlogin FROM pg_roles WHERE rolname='app_api'"),
    "f",
  );
  assert.equal(
    sql(
      "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='adtis'",
    ),
    "app_migrator",
  );
  // Test fixtures exist only inside this throwaway container and are never packaged.
  sql(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES('test-preservar','Registro de teste','ADMIN',true); INSERT INTO adtis.startup(id,name,sector,city,payload) VALUES('11111111-1111-4111-8111-111111111111','Teste preservado','Medtech','Fictícia','{}');",
  );
  const secret = randomBytes(32).toString("hex");
  sql(
    `SET password_encryption='scram-sha-256'; ALTER ROLE app_api PASSWORD '${secret}'; ALTER ROLE app_api LOGIN;`,
    "postgres",
  );
  install();
  assert.equal(
    sql("SELECT name FROM adtis.app_user WHERE id='test-preservar'"),
    "Registro de teste",
  );
  assert.equal(sql("SELECT count(*) FROM adtis.startup"), "1");
  assert.equal(
    sql("SELECT rolcanlogin FROM pg_roles WHERE rolname='app_api'"),
    "t",
  );
  assert.equal(
    sql(
      "SELECT rolpassword IS NOT NULL FROM pg_authid WHERE rolname='app_api'",
    ),
    "t",
  );
  assert.equal(
    sql("SET ROLE app_api; SELECT count(*) FROM adtis.startup;"),
    "0",
  );
  assert.equal(
    sql(
      "BEGIN; SET LOCAL ROLE app_api; SELECT set_config('adtis.actor_id','test-preservar',true); SELECT count(*) FROM adtis.startup; ROLLBACK;",
    )
      .split("\n")
      .at(-1),
    "1",
  );
  assert.throws(() =>
    sql(
      "SET ROLE app_api; ALTER TABLE adtis.startup DISABLE ROW LEVEL SECURITY;",
    ),
  );
  assert.throws(() => sql("SET ROLE app_api; DELETE FROM adtis.audit_event;"));
  // The optional admin script must refuse to create a second active admin.
  assert.throws(() =>
    docker(
      [
        "exec",
        "-i",
        name,
        "psql",
        "-X",
        "-U",
        "postgres",
        "-d",
        "adtis",
        "-f",
        "/package/db/self-hosted/30-admin-opcional.sql",
      ],
      "Outro nome\n",
    ),
  );
  console.log(
    "OK · instalação limpa, 10 migrações, banco vazio, senha manual, repetição sem perda de dados, RLS e permissões negativas.",
  );
} catch (error) {
  console.error("Falha no teste do instalador.");
  if (error.stderr) console.error(String(error.stderr));
  else console.error(error.message);
  process.exitCode = 1;
} finally {
  try {
    docker(["rm", "-f", name]);
  } catch {
    /* Only this test container is removed. */
  }
}
