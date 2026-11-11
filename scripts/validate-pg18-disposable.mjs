// Explicit, destructive-to-empty-test-schema validation. Never invoked by start/build.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { Duplex } from "node:stream";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import pg from "pg";
import { migrate } from "./migrate.mjs";
import { provisionAdmin } from "./provision-admin.mjs";

const name = "adtis-pg18-teste";
const id = process.argv[process.argv.indexOf("--container-id") + 1];
assert.match(
  id || "",
  /^[a-f0-9]{64}$/,
  "Supply the inspected full --container-id",
);
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
function inspect() {
  const info = JSON.parse(docker("inspect", name))[0];
  assert.equal(info.Id, id);
  assert.equal(info.Name, "/" + name);
  assert.equal(info.Config.Image, "postgres:18-bookworm");
  assert.equal(info.HostConfig.NetworkMode, "none");
  assert.equal(info.State.Running, true);
  assert.equal(
    info.Mounts.length,
    0,
    "Refusing any mounted volume or bind mount",
  );
  assert.deepEqual(info.HostConfig.PortBindings || {}, {});
  assert.deepEqual(info.NetworkSettings.Ports || {}, {});
}
function psql(sql) {
  inspect();
  return docker(
    "exec",
    id,
    "psql",
    "-X",
    "-U",
    "postgres",
    "-d",
    "adtis_test",
    "-v",
    "ON_ERROR_STOP=1",
    "-At",
    "-c",
    sql,
  ).trim();
}
inspect();
const initial = JSON.parse(
  psql(
    `SELECT json_build_object('database',current_database(), 'version',current_setting('server_version'), 'major',current_setting('server_version_num')::int/10000, 'system_id',(SELECT system_identifier::text FROM pg_control_system()), 'tables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','p','v','m','S','f')))`,
  ),
);
assert.equal(initial.database, "adtis_test");
assert.equal(initial.major, 18);
if (!process.argv.includes("--resume")) {
  assert.equal(
    initial.tables,
    0,
    "Database must be empty; --resume only for this test's schema",
  );
  assert.equal(
    psql(
      "SELECT count(*) FROM pg_roles WHERE rolname IN ('app_api','app_auth','app_migrator')",
    ),
    "0",
  );
} else {
  assert.equal(
    psql("SELECT count(*) FROM adtis.app_user WHERE id<>'lsnADMIN'"),
    "0",
  );
  assert.equal(psql("SELECT count(*) FROM adtis.startup"), "0");
}
console.log(
  "TARGET CONFIRMED",
  JSON.stringify({ container: name, id, ...initial }),
);
const guardSQL = `SELECT current_database()='adtis_test' AND current_setting('server_version_num')::int/10000=18 AND (SELECT system_identifier::text FROM pg_control_system())='${initial.system_id}' AS target_ok`;
function guardedPsql(script) {
  inspect();
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      id,
      "psql",
      "-X",
      "-U",
      "postgres",
      "-d",
      "adtis_test",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    {
      input: `${guardSQL} \n\\gset\n\\if :target_ok\n${script}\n\\else\n\\quit 9\n\\endif\n`,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}
// Unique temporary key/certificate, retained for inspection. No volumes mounted.
const work = mkdtempSync(join(tmpdir(), "adtis-pg18-"));
const key = join(work, "server.key"),
  cert = join(work, "server.crt");
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "2",
    "-keyout",
    key,
    "-out",
    cert,
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=DNS:localhost",
    "-addext",
    "extendedKeyUsage=serverAuth",
  ],
  { stdio: "pipe" },
);
const remote = "/tmp/" + work.split("/").at(-1);
inspect();
docker("exec", id, "mkdir", "-m", "700", remote);
docker("cp", key, `${id}:${remote}/server.key`);
docker("cp", cert, `${id}:${remote}/server.crt`);
docker("exec", id, "chown", "-R", "postgres:postgres", remote);
docker("exec", id, "chmod", "600", `${remote}/server.key`);
// Require real SCRAM passwords for runtime roles, even on container loopback.
const hba = psql("SHOW hba_file");
assert.match(hba, /^\/var\/lib\/postgresql\//);
const oldHba = docker("exec", id, "cat", hba)
  .split("\n")
  .filter(
    (line) =>
      !/^host(?:ssl|nossl) adtis_test app_api,app_auth 127\.0\.0\.1\/32 (?:scram-sha-256|reject)$/.test(
        line,
      ),
  )
  .join("\n");
assert.equal(psql(guardSQL).split("|")[0], "t");
inspect();
execFileSync("docker", ["exec", "-i", id, "tee", hba], {
  input: `hostssl adtis_test app_api,app_auth 127.0.0.1/32 scram-sha-256\nhostnossl adtis_test app_api,app_auth 127.0.0.1/32 reject\n${oldHba}`,
  stdio: ["pipe", "pipe", "pipe"],
});
guardedPsql(
  `ALTER SYSTEM SET ssl='on';\nALTER SYSTEM SET ssl_cert_file='${remote}/server.crt';\nALTER SYSTEM SET ssl_key_file='${remote}/server.key';\nSELECT pg_reload_conf();`,
);

// Byte transport into this exact Docker ID. No host TCP socket or published port.
class DockerStream extends Duplex {
  setNoDelay() {}
  setKeepAlive() {}
  ref() {}
  unref() {}
  connect() {
    inspect();
    this.child = spawn(
      "docker",
      [
        "exec",
        "-i",
        id,
        "bash",
        "-c",
        'exec 3<>/dev/tcp/127.0.0.1/5432; cat <&3 & reader=$!; cat >&3; kill "$reader" 2>/dev/null; wait "$reader" 2>/dev/null',
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    this.child.stdout.on("data", (data) => {
      if (!this.push(data)) this.child.stdout.pause();
    });
    this.child.stdout.on("end", () => this.push(null));
    this.child.on("error", (error) => this.destroy(error));
    this.child.stdin.on("error", (error) => {
      if (!this.destroyed) this.destroy(error);
    });
    this.child.once("spawn", () => this.emit("connect"));
  }
  _read() {
    this.child?.stdout.resume();
  }
  _write(chunk, encoding, done) {
    this.child.stdin.write(chunk, encoding, done);
  }
  _final(done) {
    this.child.stdin.end(done);
  }
  _destroy(error, done) {
    this.child?.kill();
    // Let TLSSocket emit its verification error before the transport close.
    setImmediate(() => done(error));
  }
}
const appPassword = randomBytes(32).toString("hex"),
  authPassword = randomBytes(32).toString("hex");
let adminPassword = randomBytes(32).toString("hex");
const ca = readFileSync(cert, "utf8");
const config = (user) => ({
  host: "localhost",
  port: 5432,
  database: "adtis_test",
  user,
  password: user === "app_api" ? appPassword : authPassword,
  ssl: { ca, rejectUnauthorized: true },
  stream: () => new DockerStream(),
  connectionTimeoutMillis: 10000,
});
const clients = [];
async function clientFor(user) {
  const client = new pg.Client(config(user));
  await client.connect();
  clients.push(client);
  assert.equal(client.connection.stream.authorized, true);
  const raw = client.query.bind(client);
  const {
    rows: [target],
  } = await raw(
    "SELECT current_database() AS db,current_setting('server_version_num')::int/10000 AS major,inet_server_addr()::text AS address,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls",
  );
  assert.deepEqual(target, {
    db: "adtis_test",
    major: 18,
    address: "127.0.0.1/32",
    tls: true,
  });
  if (user === "postgres") {
    assert.equal(
      (
        await raw(
          "SELECT system_identifier::text AS id FROM pg_control_system()",
        )
      ).rows[0].id,
      initial.system_id,
    );
  }
  // PostgreSQL cannot switch databases on an established connection. Recheck
  // the pinned Docker identity and verified TLS channel before every query;
  // do not query pg_stat_ssl under SET ROLE or inside an aborted transaction.
  client.query = async (...args) => {
    inspect();
    assert.equal(client.connection.stream.authorized, true);
    return raw(...args);
  };
  await client.query("SELECT 1");
  return client;
}
try {
  const root = await clientFor("postgres");
  await migrate(root, { appPassword, authPassword });
  assert.equal(
    (await root.query("SELECT count(*)::int AS n FROM adtis.schema_migration"))
      .rows[0].n,
    13,
  );
  await migrate(root, { appPassword, authPassword });
  const expectedMigrations = readdirSync(new URL("../db/", import.meta.url))
    .filter((file) => /^0(?:0[1-9]|1[0-3])_.*\.sql$/.test(file))
    .map((file) => file.slice(0, -4))
    .sort();
  assert.equal(expectedMigrations.length, 13);
  assert.deepEqual(
    (
      await root.query(
        "SELECT version FROM adtis.schema_migration ORDER BY version",
      )
    ).rows.map((row) => row.version),
    expectedMigrations,
  );
  console.log("PASS migrations 001–013 + idempotent rerun");
  await provisionAdmin(root, adminPassword);
  const api = await clientFor("app_api"),
    authClient = await clientFor("app_auth");
  for (const [overrides, predicate] of [
    [
      { password: randomBytes(32).toString("hex") },
      (error) => error.code === "28P01",
    ],
    [
      { host: "untrusted.invalid" },
      (error) => error.code === "ERR_TLS_CERT_ALTNAME_INVALID",
    ],
    [
      { ssl: { rejectUnauthorized: true } },
      (error) =>
        ["DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN"].includes(
          error.code,
        ),
    ],
  ]) {
    const rejected = new pg.Client({ ...config("app_auth"), ...overrides });
    try {
      await assert.rejects(rejected.connect(), predicate);
    } finally {
      await rejected.end();
    }
  }
  console.log(
    "PASS TLS/SCRAM negative tests: wrong password, hostname and untrusted CA rejected",
  );
  const denied = async (client, sql, args) =>
    assert.rejects(client.query(sql, args), (e) => e.code === "42501");
  const roles = (
    await root.query(
      "SELECT rolname,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit,rolcanlogin FROM pg_roles WHERE rolname IN ('app_api','app_auth','app_migrator') ORDER BY rolname",
    )
  ).rows;
  for (const role of roles) {
    for (const key of [
      "rolsuper",
      "rolcreatedb",
      "rolcreaterole",
      "rolreplication",
      "rolbypassrls",
      "rolinherit",
    ])
      assert.equal(role[key], false);
    assert.equal(role.rolcanlogin, role.rolname !== "app_migrator");
  }
  assert.equal(
    (
      await root.query(
        "SELECT count(*)::int AS n FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('app_api','app_auth')",
      )
    ).rows[0].n,
    0,
  );
  for (const client of [api, authClient]) {
    await denied(client, "SELECT * FROM adtis.admin_credential");
    await denied(client, "SELECT * FROM adtis.admin_session");
    await denied(client, "SET ROLE app_migrator");
    await denied(client, "CREATE TABLE adtis.forbidden(id int)");
    await denied(client, "SELECT adtis.cleanup_admin_sessions()");
  }
  await denied(api, "SELECT * FROM adtis.auth_credential('lsnADMIN')");
  await denied(authClient, "SELECT * FROM adtis.startup");
  await denied(authClient, "SELECT adtis.actor_role()");
  const executable = (
    await authClient.query(
      "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' AND has_function_privilege(current_user,p.oid,'EXECUTE') ORDER BY p.proname",
    )
  ).rows.map((row) => row.proname);
  assert.deepEqual(executable, [
    "auth_create_session",
    "auth_credential",
    "auth_revoke_session",
    "auth_session",
  ]);
  // Future functions must also exclude PUBLIC, rather than only repairing today's ACLs.
  await root.query("BEGIN");
  try {
    await root.query("SET LOCAL ROLE app_migrator");
    await root.query(
      "CREATE FUNCTION adtis.disposable_acl_probe() RETURNS integer LANGUAGE sql AS 'SELECT 1'",
    );
    const defaults = (
      await root.query(
        "SELECT has_function_privilege('app_auth','adtis.disposable_acl_probe()','EXECUTE') AS auth,has_function_privilege('app_api','adtis.disposable_acl_probe()','EXECUTE') AS api",
      )
    ).rows[0];
    assert.deepEqual(defaults, { auth: false, api: false });
  } finally {
    await root.query("ROLLBACK");
  }
  assert.equal(
    (
      await root.query(
        "SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='adtis' AND c.relkind='r' AND has_table_privilege('app_auth',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')",
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await root.query(
        "SELECT has_database_privilege('app_migrator',current_database(),'CREATE') AS allowed",
      )
    ).rows[0].allowed,
    false,
  );
  const owners = (
    await root.query(
      "SELECT DISTINCT r.rolname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='adtis' AND c.relkind IN ('r','p','S')",
    )
  ).rows;
  assert.deepEqual(owners, [{ rolname: "app_migrator" }]);
  console.log(
    "PASS role flags, ownership, no escalation, direct table/function denial",
  );
  const protectedTables = (
    await root.query(
      "SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='adtis' AND c.relkind='r' ORDER BY c.relname",
    )
  ).rows;
  for (const table of protectedTables.filter(
    (t) =>
      ![
        "schema_migration",
        "app_user",
        "admin_credential",
        "admin_session",
      ].includes(t.relname),
  )) {
    assert.equal(table.relrowsecurity, true, table.relname);
    assert.equal(table.relforcerowsecurity, true, table.relname);
  }
  for (const name of ["admin_credential", "admin_session"])
    assert.equal(
      protectedTables.find((t) => t.relname === name).relrowsecurity,
      true,
    );
  await api.query("BEGIN");
  try {
    assert.equal(
      (await api.query("SELECT * FROM adtis.criteria_catalog")).rowCount,
      0,
    );
    await api.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
    assert.ok(
      (await api.query("SELECT * FROM adtis.criteria_catalog")).rowCount > 0,
    );
  } finally {
    await api.query("ROLLBACK");
  }
  await denied(
    api,
    "INSERT INTO adtis.startup(id,name,sector,city) VALUES(gen_random_uuid(),'Denied test','Test','Test')",
  );
  console.log(
    "PASS RLS: anonymous reads filtered, actor context scoped, anonymous insert denied",
  );
  const { requireIsolatedDatabase } =
    await import("../server/database-status.mjs");
  const diagnostic = await requireIsolatedDatabase({
    connect: async () => ({
      query: api.query.bind(api),
      connection: api.connection,
      release() {},
    }),
  });
  assert.equal(diagnostic.postgresMajor, 18);
  console.log("PASS startup database isolation diagnostic", diagnostic.status);
  // Explicit safe configuration before importing modules that load config.
  process.env.NODE_ENV = "test";
  process.env.RAILWAY_PROJECT_ID = "disposable-validation";
  process.env.DB_HOST = "localhost";
  process.env.DB_NAME = "adtis_test";
  process.env.DB_PORT = "5432";
  process.env.DB_APP_PASSWORD = appPassword;
  process.env.DB_AUTH_PASSWORD = authPassword;
  process.env.DB_CA_CERT = ca;
  process.env.APP_ORIGIN = "https://adtis-private.invalid";
  const { createAuth, sessionCookie } = await import("../server/auth.mjs");
  const auth = createAuth(authClient.query.bind(authClient));
  const credentials = () => ({ username: "lsnADMIN", password: adminPassword });
  const empty = { headers: {} };
  await assert.rejects(
    auth.login({ username: "lsnADMIN", password: "wrong" }, empty),
    (e) => e.status === 401,
  );
  const logged = await auth.login(credentials(), empty);
  const req = { headers: { cookie: sessionCookie(logged.token) } };
  assert.match(req.headers.cookie, /^__Host-adtis_session=.*; Secure$/);
  const tokenHash = createHash("sha256").update(logged.token).digest("hex");
  const session = (
    await root.query(
      "SELECT token_hash,expires_at>now() AS valid FROM adtis.admin_session WHERE token_hash=$1",
      [tokenHash],
    )
  ).rows[0];
  assert.equal(session.valid, true);
  assert.notEqual(session.token_hash, logged.token);
  const restartedClient = await clientFor("app_auth");
  const restarted = createAuth(restartedClient.query.bind(restartedClient));
  assert.equal((await restarted.identity(req)).id, "lsnADMIN");
  await restarted.logout(req);
  await assert.rejects(auth.identity(req), (e) => e.status === 401);
  const expired = await auth.login(credentials(), empty);
  await root.query(
    "UPDATE adtis.admin_session SET expires_at=now()-interval '1 second' WHERE token_hash=$1",
    [createHash("sha256").update(expired.token).digest("hex")],
  );
  await assert.rejects(
    auth.identity({ headers: { cookie: sessionCookie(expired.token) } }),
    (e) => e.status === 401,
  );
  const live = await auth.login(credentials(), empty),
    liveReq = { headers: { cookie: sessionCookie(live.token) } };
  await root.query(
    "UPDATE adtis.app_user SET active=false WHERE id='lsnADMIN'",
  );
  await assert.rejects(auth.identity(liveReq), (e) => e.status === 401);
  await assert.rejects(
    auth.login(credentials(), empty),
    (e) => e.status === 401,
  );
  await root.query(
    "UPDATE adtis.app_user SET active=true,role='ANALISTA' WHERE id='lsnADMIN'",
  );
  await assert.rejects(auth.identity(liveReq), (e) => e.status === 401);
  await root.query(
    "UPDATE adtis.app_user SET role='ADMIN' WHERE id='lsnADMIN'",
  );
  adminPassword = randomBytes(32).toString("hex");
  await provisionAdmin(root, adminPassword);
  await assert.rejects(auth.identity(liveReq), (e) => e.status === 401);
  assert.equal((await auth.login(credentials(), empty)).actor.id, "lsnADMIN");
  console.log(
    "PASS real DB auth: SCRAM, scrypt, token hash, new connection persistence, logout, expiry, disabled account, role revocation, password rotation",
  );
  // Real HTTP handler, in memory: no listening port and no business DB fallback.
  const { createApp } = await import("../server/app.mjs");
  // Fail closed if a future added test route tries to use the default pool.
  const { pool } = await import("../server/repository.mjs");
  pool.connect = async () => {
    throw Error("Default DB connection prohibited in disposable validation");
  };
  pool.query = async () => {
    throw Error("Default DB connection prohibited in disposable validation");
  };
  const { Readable } = await import("node:stream");
  const app = createApp({ authQuery: authClient.query.bind(authClient) });
  const request = (
    path,
    method = "GET",
    body = {},
    cookie = "",
    origin = process.env.APP_ORIGIN,
  ) =>
    new Promise((resolve) => {
      const req = Readable.from([Buffer.from(JSON.stringify(body))]);
      Object.assign(req, {
        url: path,
        method,
        headers: { origin, cookie, "content-type": "application/json" },
        socket: { remoteAddress: "127.0.0.1" },
      });
      const headers = {};
      const res = {
        setHeader(k, v) {
          headers[k] = v;
        },
        writeHead(status, h) {
          this.status = status;
          Object.assign(headers, h);
        },
        end(data) {
          resolve({ status: this.status, headers, body: JSON.parse(data) });
        },
      };
      app.emit("request", req, res);
    });
  assert.equal((await request("/api/demo/session", "POST")).status, 404);
  assert.equal((await request("/api/session")).status, 401);
  assert.equal(
    (
      await request(
        "/api/auth/login",
        "POST",
        credentials(),
        "",
        "https://evil.invalid",
      )
    ).status,
    403,
  );
  const login = await request("/api/auth/login", "POST", credentials());
  assert.equal(login.status, 200);
  const cookie = login.headers["Set-Cookie"];
  assert.equal((await request("/api/session", "GET", {}, cookie)).status, 200);
  assert.equal(
    (await request("/api/auth/logout", "POST", {}, cookie)).status,
    200,
  );
  assert.equal((await request("/api/session", "GET", {}, cookie)).status, 401);
  console.log(
    "PASS HTTP + real PostgreSQL: login/session/logout, origin check, hosted demo denial",
  );
  await root.query(
    "UPDATE adtis.admin_session SET revoked_at=now() WHERE revoked_at IS NULL",
  );
  const finalState = (
    await root.query(
      "SELECT (SELECT count(*)::int FROM adtis.schema_migration) AS migrations,(SELECT count(*)::int FROM adtis.app_user) AS users,(SELECT count(*)::int FROM adtis.startup) AS startups,(SELECT count(*)::int FROM adtis.admin_session WHERE revoked_at IS NULL AND expires_at>now()) AS active_sessions",
    )
  ).rows[0];
  assert.deepEqual(finalState, {
    migrations: 13,
    users: 1,
    startups: 0,
    active_sessions: 0,
  });
  inspect();
  console.log("FINAL STATE", JSON.stringify(finalState));
  console.log(
    "SUCCESS; retained test container and temporary certificates; no seed, no published ports, no existing volumes",
  );
} finally {
  await Promise.allSettled(clients.map((client) => client.end()));
}
