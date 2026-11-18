/** Local V2 demonstration backed exclusively by a new disposable cluster. */
import {
  startIsolatedEnvironment,
  unusedPort,
} from "./isolated-environment.mjs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const environment = await startIsolatedEnvironment({ v2: true });
Object.assign(process.env, environment.env);
let server, pool, closeAuthPool;
try {
  const { connectTestAdmin } =
    await import("../tests/helpers/isolated-database.mjs");
  const admin = await connectTestAdmin();
  try {
    await admin.query("CREATE DATABASE adtis_demo_v2");
  } finally {
    await admin.end();
  }
  process.env.DB_NAME = "adtis_demo_v2";
  for (const script of ["scripts/migrate.mjs", "scripts/seed.mjs"])
    execFileSync(process.execPath, [script], {
      env: process.env,
      stdio: "inherit",
    });
  const pg = (await import("pg")).default;
  const { connection } = await import("../server/config.mjs");
  const db = new pg.Client(connection(true));
  await db.connect();
  const password = randomBytes(24).toString("base64url");
  try {
    const { provisionAdmin } = await import("./provision-admin.mjs");
    await provisionAdmin(db, password);
    await db.query(`INSERT INTO adtis.v2_account(user_id,access_role,permissions,email)
      SELECT id,'SUPERADMIN','["*"]'::jsonb,id||'@example.test' FROM adtis.app_user
      WHERE id IN ('marina','lsnADMIN') ON CONFLICT(user_id) DO NOTHING`);
  } finally {
    await db.end();
  }
  writeFileSync(
    join(environment.directory, "synthetic-access.json"),
    JSON.stringify({ username: "lsnADMIN", password }),
    { mode: 0o600 },
  );
  process.env.VITE_STATIC_DEMO = "false";
  const frontendDirectory = join(environment.directory, "frontend");
  const { build } = await import("vite");
  await build({ build: { outDir: frontendDirectory, emptyOutDir: true } });
  const { createApp } = await import("../server/app.mjs");
  ({ pool } = await import("../server/repository.mjs"));
  ({ closeAuthPool } = await import("../server/auth.mjs"));
  const port = await unusedPort();
  process.env.APP_ORIGIN = `http://127.0.0.1:${port}`;
  server = createApp({ frontendDirectory, allowTestProfiles: true });
  await new Promise((done, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", done);
  });
  console.log(
    `\nDemonstração ADTIS 2.0: ${process.env.APP_ORIGIN}\nAbra a página inicial e use o acesso demonstrativo; sessão local de 8 horas.\nMódulos novos: ${process.env.APP_ORIGIN}/v2\nCredencial exclusivamente sintética: ${join(environment.directory, "synthetic-access.json")}\nCtrl+C encerra este servidor e seu banco isolado.`,
  );
  await new Promise((done) => {
    process.once("SIGINT", done);
    process.once("SIGTERM", done);
  });
} finally {
  if (server) {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
  await pool?.end();
  await closeAuthPool?.();
  environment.stop();
}
