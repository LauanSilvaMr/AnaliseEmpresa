// Baseline source is extracted verbatim. Only the pg package is a transport shim pinned to this new disposable container.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { disposableTarget } from "./disposable-target.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { hashPassword } from "../server/password.mjs";
import { artifactPath } from "./artifacts.mjs";
const target = disposableTarget(process.argv[2]),
  proof = target.inspect(),
  root = await target.client();
await mkdir(".local", { recursive: true });
const directory = await mkdtemp(resolve(".local/baseline-compatibility-"));
const pools = [],
  results = [];
let server;
Object.assign(process.env, {
  NODE_ENV: "test",
  AUTH_MODE: "admin",
  DB_HOST: "never-connect.invalid",
  DB_NAME: "never_connect",
  DB_APP_PASSWORD: randomBytes(32).toString("hex"),
  DB_AUTH_PASSWORD: randomBytes(32).toString("hex"),
  APP_ORIGIN: "http://127.0.0.1",
  ADTIS_V2_ENABLED: "false",
});
const digest = (s) => createHash("sha256").update(s).digest("hex");
const secret = randomBytes(32).toString("hex"),
  second = randomBytes(32).toString("hex"),
  password = "Synthetic-old-binary-password-only-12345";
const credentials = {
  appPassword: randomBytes(32).toString("hex"),
  authPassword: randomBytes(32).toString("hex"),
};
try {
  const archive = execFileSync(
    "git",
    ["-C", execFileSync("git",["rev-parse","--show-toplevel"],{encoding:"utf8"}).trim(), "archive", "a5c207408f81b458c50fe3e4c41fb83fd162c06c"],
    { maxBuffer: 20 * 1024 * 1024 },
  );
  execFileSync("tar", ["-x", "-C", directory], { input: archive });
  await mkdir(resolve(directory, "node_modules/pg"), { recursive: true });
  await writeFile(
    resolve(directory, "node_modules/pg/package.json"),
    JSON.stringify({ name: "pg", type: "module", exports: "./index.js" }),
  );
  await writeFile(
    resolve(directory, "node_modules/pg/index.js"),
    "export default {Pool:class {constructor(config){return globalThis.__adtisBaselinePool(config)}}};",
  );
  globalThis.__adtisBaselinePool = (config) => {
    const p = target.pool(config.user === "app_auth" ? "app_auth" : "app_api");
    pools.push(p);
    return p;
  };
  await migrate(root, { ...credentials, through: 13 });
  const hash = await hashPassword(password);
  await root.query(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Synthetic original root','ADMIN',true),('historical-admin','Synthetic historical admin','ADMIN',true)",
  );
  await root.query(
    "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES('lsnADMIN',$1),('historical-admin',$1)",
    [hash],
  );
  await root.query(
    "INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES($1,'lsnADMIN',now()+interval '15 minutes'),($2,'lsnADMIN',now()+interval '15 minutes')",
    [digest(secret), digest(second)],
  );
  const snapshotSQL =
    "SELECT (SELECT row_to_json(u) FROM adtis.app_user u WHERE id='lsnADMIN') u,(SELECT row_to_json(c) FROM adtis.admin_credential c WHERE user_id='lsnADMIN') c,(SELECT json_agg(s ORDER BY token_hash) FROM adtis.admin_session s WHERE user_id='lsnADMIN') s";
  const before = (await root.query(snapshotSQL)).rows[0];
  const old = await import(pathToFileURL(resolve(directory, "server/app.mjs")));
  const start = async () => {
    server = old.createApp();
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    process.env.APP_ORIGIN = "http://127.0.0.1:" + server.address().port;
  };
  const request = async (
    path,
    { method = "GET", body, cookie = "adtis_session=" + secret } = {},
  ) => {
    const response = await fetch(process.env.APP_ORIGIN + "/api" + path, {
      method,
      headers: {
        origin: process.env.APP_ORIGIN,
        cookie,
        "Content-Type": "application/json",
        ...(method !== "GET" ? { "Idempotency-Key": randomUUID() } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json();
    return { status: response.status, json };
  };
  const stop = async () => {
    await new Promise((r) => server.close(r));
    server = null;
  };
  // Exercise real baseline mutations as well as reads. Every database is new and
  // pinned to the disposable target; no operational credentials are provisioned.
  const mutationRounds = [];
  const exerciseMutations = async (label, document) => {
    const cells = [];
    const call = async (path, body, expected) => {
      const r = await request(path, { method: "POST", body });
      cells.push({ method: "POST", path: path.replace(/[0-9a-f-]{36}/g, ":id"), expected, actual: r.status });
      assert.equal(r.status, expected, label + " " + path + " " + JSON.stringify(r.json));
      return r.json;
    };
    const name = "Synthetic baseline " + label;
    const created = await call("/startups", { name, city: "Fortaleza", sector: "Saúde digital", documentType: "CPF", document }, 201);
    const detail = await request("/analyses/" + created.analysisId);
    assert.equal(detail.status, 200);
    await call("/analyses/" + created.analysisId + "/comments", { body: "Comentário sintético de compatibilidade do binário original" }, 201);
    await call("/analyses/" + created.analysisId + "/scores", { revision: 1, scores: [], justification: "Estado ainda não permite notas" }, 409);
    const retention = async (action, expected = 200, extra = {}) => {
      const row = (await root.query("SELECT archive_revision FROM adtis.startup WHERE id=$1", [created.id])).rows[0];
      return call("/startups/" + created.id + "/" + action, { confirmation: name, reason: "Verificação sintética de retenção e compatibilidade", revision: row.archive_revision, ...extra }, expected);
    };
    await retention("archive");
    if (label === "schemaLatest") {
      const api = await target.client("app_api");
      const beforeRow = (await root.query("SELECT to_jsonb(a) value FROM adtis.analysis a WHERE id=$1", [created.analysisId])).rows[0].value;
      try {
        await api.query("BEGIN");
        await api.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
        assert.equal((await api.query("SELECT id FROM adtis.analysis WHERE id=$1 FOR UPDATE", [created.analysisId])).rowCount, 1);
        await assert.rejects(api.query("UPDATE adtis.analysis SET revision=revision+1 WHERE id=$1", [created.analysisId]), error => error.code === "42501" || error.code === "23514");
      } finally {
        await api.query("ROLLBACK");
        await api.end();
      }
      assert.deepEqual((await root.query("SELECT to_jsonb(a) value FROM adtis.analysis a WHERE id=$1", [created.analysisId])).rows[0].value, beforeRow);
    }
    await call("/analyses/" + created.analysisId + "/comments", { body: "Empresa arquivada não pode ser alterada" }, 409);
    await retention("archive", 409);
    await retention("restore");
    await retention("delete");
    await retention("restore-trash");
    await retention("delete");
    await retention("permanent-delete", 422);
    await retention("permanent-delete", 200, { permanentConfirmation: "EXCLUIR DEFINITIVAMENTE" });
    assert.equal((await root.query("SELECT count(*)::int n FROM adtis.startup WHERE id=$1", [created.id])).rows[0].n, 0);
    mutationRounds.push({ label, cells, result: "PASS" });
  };
  await start();
  await exerciseMutations("schema013", "52998224725");
  const routes = [
    "/session",
    "/startups",
    "/startups/archived",
    "/startups/trash",
    "/startups/vault",
    "/analyses",
    "/metrics",
    "/criteria",
    "/audit-events",
    "/disec/methods",
    "/disec/approach",
  ];
  const baseline = [];
  for (const path of routes) baseline.push({ path, ...(await request(path)) });
  assert.ok(baseline.every((x) => x.status === 200));
  await stop();
  await migrate(root, credentials);
  const afterMigration=(await root.query(snapshotSQL)).rows[0];
  assert.deepEqual(afterMigration.u,before.u);
  assert.deepEqual(afterMigration.c,before.c);
  const withoutExpiry=rows=>rows.map(({expires_at,...rest})=>rest);
  assert.deepEqual(withoutExpiry(afterMigration.s),withoutExpiry(before.s),'identidade e revogação das sessões são preservadas');
  assert.ok(afterMigration.s.every(s=>s.expires_at==='infinity'),'a migração 092 torna persistentes as sessões ativas');
  await start();
  for (const prev of baseline) {
    const actual = await request(prev.path);
    assert.equal(actual.status, prev.status, prev.path);
    if(actual.json.actor && Object.hasOwn(actual.json.actor,'mfa_required')){
      assert.equal(actual.json.actor.mfa_required,false,'compatibilidade legada não exige MFA inesperado');
      const {mfa_required,...actor}=actual.json.actor;actual.json.actor=actor;
    }
    assert.deepEqual(actual.json, prev.json, prev.path);
  }
  results.push({
    id: "F06_01_08_OLD_BINARY_013_TO_LATEST_READ_ROUTES",
    result: "PASS",
    routes,
  });
  await exerciseMutations("schemaLatest", "11144477735");
  assert.deepEqual(mutationRounds[0].cells.map(c => [c.method, c.path, c.expected, c.actual]), mutationRounds[1].cells.map(c => [c.method, c.path, c.expected, c.actual]));
  results.push({ id: "F06_01_08_BASELINE_MUTATIONS_AND_RETENTION", result: "PASS", rounds: mutationRounds });
  // Restart recognizes both original 013 session digests with no security metadata.
  assert.equal(
    (
      await root.query(
        "SELECT count(*)::int n FROM identity.session_security WHERE token_hash=ANY($1)",
        [[digest(secret), digest(second)]],
      )
    ).rows[0].n,
    0,
  );
  await stop();
  await start();
  for (const token of [secret, second])
    assert.equal(
      (await request("/session", { cookie: "adtis_session=" + token })).status,
      200,
    );
  const historical = await request("/auth/login", {
    method: "POST",
    cookie: "",
    body: { username: "historical-admin", password },
  });
  assert.equal(historical.status, 401);
  const login = await request("/auth/login", {
    method: "POST",
    cookie: "",
    body: { username: "lsnADMIN", password },
  });
  assert.equal(login.status, 200);
  assert.deepEqual((await root.query(snapshotSQL)).rows[0].u, before.u);
  assert.deepEqual((await root.query(snapshotSQL)).rows[0].c, before.c);
  results.push({
    id: "F06_09_RESTART_013_SESSIONS_AND_LEGACY_ONLY_LOGIN",
    result: "PASS",
  });
  await root.query("UPDATE identity.authorization_mode SET mode='ENFORCED_V2'");
  const invalid = await request("/startups");
  assert.equal(invalid.status, 200);
  assert.deepEqual(invalid.json.items, []); // Old runtime supplies no digest: RLS never grants v2 data.
  await root.query(
    "UPDATE identity.authorization_mode SET mode='LEGACY_ADMIN_ONLY'",
  );
  assert.equal((await request("/session")).status, 200);
  results.push({
    id: "F06_08_GATE_SWITCH_AND_ROLLBACK_WITHOUT_DELETING_SESSIONS",
    result: "PASS",
  });
  console.log("PASS BASELINE_COMPATIBILITY", routes.length);
} finally {
  if (server) await new Promise((r) => server.close(r));
  await Promise.allSettled(pools.map((p) => p.end()));
  await root.end();
  delete globalThis.__adtisBaselinePool;
  await writeFile(
    artifactPath("compatibilidade-binario-original.json"),
    JSON.stringify(
      {
        proof,
        baseline: "a5c207408f81b458c50fe3e4c41fb83fd162c06c",
        transport:
          "pg package shim only; baseline application sources unchanged",
        results,
      },
      null,
      2,
    ),
  );
  await rm(directory, { recursive: true, force: true });
}
