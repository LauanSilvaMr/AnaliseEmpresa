import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { join, resolve } from "node:path";

export async function unusedPort() {
  const socket = createServer();
  await new Promise((done, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", done);
  });
  const port = socket.address().port;
  await new Promise((done) => socket.close(done));
  return port;
}

export async function startIsolatedEnvironment({ v2 = false } = {}) {
  const root = resolve(import.meta.dirname, "..");
  const directory = mkdtempSync("/tmp/adtis-homolog-");
  chmodSync(directory, 0o700);
  const execute = (command, args) =>
    execFileSync(command, args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  const bin =
    process.env.PG_BINDIR || execute("pg_config", ["--bindir"]).trim();
  const data = join(directory, "pgdata"),
    key = join(directory, "server.key"),
    cert = join(directory, "server.crt");
  const password = randomBytes(32).toString("hex");
  const passwordFile = join(directory, "bootstrap-password");
  writeFileSync(passwordFile, password + "\n", { mode: 0o600 });
  let started = false;
  const stop = () => {
    if (!started) return;
    execute(join(bin, "pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"]);
    started = false;
  };
  try {
    execute(join(bin, "initdb"), [
      "-D",
      data,
      "-U",
      "adtis_test_root",
      "--auth-local=trust",
      "--auth-host=scram-sha-256",
      "--pwfile=" + passwordFile,
    ]);
    execute("openssl", [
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
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ]);
    chmodSync(key, 0o600);
    const port = await unusedPort();
    execute(join(bin, "pg_ctl"), [
      "-D",
      data,
      "-l",
      join(directory, "postgres.log"),
      "-o",
      `-p ${port} -h 127.0.0.1 -k ${directory} -c ssl=on -c ssl_cert_file=${cert} -c ssl_key_file=${key}`,
      "-w",
      "start",
    ]);
    started = true;
    const clusterId = execute(join(bin, "psql"), [
      "-XAt",
      "-h",
      directory,
      "-p",
      String(port),
      "-U",
      "adtis_test_root",
      "-d",
      "postgres",
      "-c",
      "SELECT system_identifier::text FROM pg_control_system()",
    ]).trim();
    const env = Object.fromEntries(
      [
        "PATH",
        "HOME",
        "LANG",
        "LC_ALL",
        "XDG_CACHE_HOME",
        "PLAYWRIGHT_BROWSERS_PATH",
        "CHROMIUM_PATH",
      ]
        .filter((k) => process.env[k] !== undefined)
        .map((k) => [k, process.env[k]]),
    );
    Object.assign(env, {
      NODE_ENV: "test",
      AUTH_MODE: "demo",
      DEMO_MODE: "true",
      RAILWAY_PROJECT_ID: "",
      RAILWAY_ENVIRONMENT_ID: "",
      VERCEL: "0",
      DB_HOST: "127.0.0.1",
      DB_PORT: String(port),
      DB_NAME: "postgres",
      DB_ADMIN_USER: "adtis_test_root",
      DB_ADMIN_PASSWORD: password,
      DB_APP_PASSWORD: randomBytes(32).toString("hex"),
      DB_AUTH_PASSWORD: randomBytes(32).toString("hex"),
      DB_CA_PATH: cert,
      DB_CA_CERT: "",
      DB_TLS_SERVERNAME: "localhost",
      APP_ORIGIN: "http://localhost:5173",
      ADTIS_TEST_DIRECTORY: directory,
      ADTIS_TEST_CLUSTER_ID: clusterId,
      ADTIS_V2_ENABLED: String(v2),
      IDENTITY_MFA_KEY: randomBytes(32).toString("hex"),
      ADTIS_MAIL_DIRECTORY: join(directory, "mail"),
      ADTIS_PRIVATE_STORAGE: join(directory, "documents"),
    });
    console.log(
      `Ambiente sintético: ${directory}, ${execute(join(bin, "postgres"), ["--version"]).trim()}, loopback:${port}`,
    );
    return { root, directory, env, stop, bin, clusterId };
  } catch (error) {
    stop();
    throw error;
  }
}
