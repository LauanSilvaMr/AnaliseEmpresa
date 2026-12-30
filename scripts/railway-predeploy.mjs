/**
 * Bootstrap seguro do banco vazio em ADTIS-TESTES (Railway).
 *
 * Instala somente o usuário administrativo original exigido pelo schema,
 * a metodologia DISEC oficial e as estruturas operacionais. Nunca importa
 * empresas fictícias, apaga registros nem modifica instalações existentes.
 */
import pg from "pg";
import { connection } from "../server/config.mjs";
import { migrate } from "./migrate.mjs";
import { migrateAnalytics } from "./migrate-analytics.mjs";
import { migrationNames } from "./migration-catalog.mjs";
import { hashPassword } from "../server/password.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";

if (
  process.env.ADTIS_TEST_INSTALLATION !== "1" ||
  !process.env.RAILWAY_PROJECT_ID ||
  process.env.DB_NAME !== "adtis_testes"
) {
  throw Error("TEST_INSTALLATION_ONLY: este bootstrap só pode executar no banco isolado adtis_testes do Railway.");
}

const client = new pg.Client(connection(true));
await client.connect();
try {
  const initial = (await client.query(
    "SELECT to_regclass('adtis.schema_migration') AS migrations",
  )).rows[0].migrations;

  if (!initial) {
    const existing = (await client.query(
      "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname IN ('adtis','identity','captacao','workflow','analytics')",
    )).rows[0].n;
    if (existing) {
      throw Error("UNSAFE_BOOTSTRAP_TARGET: existem tabelas sem histórico de migrações.");
    }
    await migrate(client, {
      appPassword: process.env.DB_APP_PASSWORD,
      authPassword: process.env.DB_AUTH_PASSWORD,
      through: 13,
    });
  }

  const versionRows = (await client.query(
    "SELECT version FROM adtis.schema_migration ORDER BY version",
  )).rows.map(row => row.version);
  const superadmin = (await client.query(
    "SELECT u.id, u.active, u.role, c.password_hash FROM adtis.app_user u LEFT JOIN adtis.admin_credential c ON c.user_id=u.id WHERE u.id='lsnADMIN'",
  )).rows[0];

  if (!superadmin) {
    if (
      versionRows.length !== 13 ||
      versionRows.some((version, index) => version !== migrationNames[index])
    ) {
      throw Error("UNSAFE_BOOTSTRAP_TARGET: histórico não corresponde às primeiras 13 migrações.");
    }
    const contents = await client.query(
      "SELECT (SELECT count(*)::int FROM adtis.app_user) AS users, (SELECT count(*)::int FROM adtis.admin_credential) AS credentials, (SELECT count(*)::int FROM adtis.startup) AS companies",
    );
    const { users, credentials, companies } = contents.rows[0];
    if (users !== 0 || credentials !== 0 || companies !== 0) {
      throw Error("UNSAFE_BOOTSTRAP_TARGET: banco contém identidades ou empresas existentes.");
    }

    const password = process.env.ADTIS_INITIAL_ADMIN_PASSWORD;
    if (
      typeof password !== "string" ||
      password.length < 16 ||
      Buffer.byteLength(password, "utf8") > 128 ||
      !/[A-Za-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      /[\r\n\0]/.test(password)
    ) {
      throw Error("INITIAL_ADMIN_PASSWORD_REQUIRED: configure senha forte somente no Railway.");
    }
    const passwordHash = await hashPassword(password);
    await client.query("BEGIN");
    try {
      await client.query("LOCK TABLE adtis.app_user IN SHARE ROW EXCLUSIVE MODE");
      const stillEmpty = (await client.query(
        "SELECT count(*)::int AS n FROM adtis.app_user",
      )).rows[0].n === 0;
      if (!stillEmpty) throw Error("UNSAFE_BOOTSTRAP_RACE: identidade criada durante o bootstrap.");
      await client.query(
        "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Super Administrador ADTIS','ADMIN',true)",
      );
      await client.query(
        "INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES('lsnADMIN',$1)",
        [passwordHash],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    console.log("Identidade administrativa original criada, sem revelar a credencial.");
  } else if (
    superadmin.role !== "ADMIN" ||
    !superadmin.active ||
    !superadmin.password_hash
  ) {
    throw Error("INVALID_SUPERADMIN_BASELINE: identidade original incompleta.");
  }

  const priorIdentity = (await client.query(
    "SELECT to_regclass('identity.authorization_mode') AS identity",
  )).rows[0].identity;

  await migrate(client, {
    appPassword: process.env.DB_APP_PASSWORD,
    authPassword: process.env.DB_AUTH_PASSWORD,
  });
  const analytics = await migrateAnalytics(client);

  await client.query("BEGIN");
  try {
    if (!priorIdentity) {
      await client.query(
        "UPDATE identity.authorization_mode SET mode='ENFORCED_V2' WHERE singleton=true",
      );
    }

    const methods = (await client.query(
      "SELECT count(*)::int AS n FROM adtis.disec_method",
    )).rows[0].n;
    if (methods === 0) {
      await client.query(
        "INSERT INTO adtis.disec_method(version,config,reason,created_by) VALUES(1,$1,'Metodologia DISEC inicial para ADTIS-TESTES','lsnADMIN')",
        [defaultMethod],
      );
    }

    const workerPassword = process.env.DB_WORKER_PASSWORD;
    if (workerPassword !== undefined) {
      if (!/^[a-f0-9]{64}$/.test(workerPassword)) {
        throw Error("INVALID_WORKER_PASSWORD: esperado hexadecimal de 32 bytes.");
      }
      const role = (await client.query(
        "SELECT rolcanlogin FROM pg_roles WHERE rolname='app_worker'",
      )).rows[0];
      if (role?.rolcanlogin === false) {
        await client.query("ALTER ROLE app_worker LOGIN PASSWORD '" + workerPassword + "'");
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  console.log("ADTIS_TEST_BOOTSTRAP_OK: banco preservado, DISEC e " + analytics.total + " migrações Analytics verificadas.");
  // Lote único. Não imprimir conteúdo, parâmetros SQL ou mensagens do provedor.
  if (process.env.ADTIS_IMPORT_18 || process.env.RAILWAY_SERVICE_ID === "2d5ed826-438a-4f78-9eb6-2188bfd1c991" &&
      process.env.RAILWAY_ENVIRONMENT_ID === "a89881d5-a16f-45b9-9884-6bf9d0d5255c") {
    if (process.env.RAILWAY_SERVICE_ID !== "2d5ed826-438a-4f78-9eb6-2188bfd1c991" || process.env.RAILWAY_ENVIRONMENT_ID !== "a89881d5-a16f-45b9-9884-6bf9d0d5255c") throw Error("IMPORT_TARGET_MISMATCH");
    const { gunzipSync } = await import("node:zlib");
    const { createHash } = await import("node:crypto");
    const { importStartups } = await import("./import-startups.mjs");
    const input = gunzipSync(Buffer.from(process.env.ADTIS_IMPORT_18 || "", "base64"), { maxOutputLength: 65536 });
    if (createHash("sha256").update(input).digest("hex") !== "10e197dbf903fb044228eafe1d0f0eac9a12c35d505e0ca46f9533ab9b16a092") throw Error("IMPORT_SOURCE_MISMATCH");
    try {
      const count = await importStartups(client,"83ff5bc9-fb13-4fb5-b338-c553794b78ec", JSON.parse(input), "lsnADMIN");
      if (count !== 18) throw Error("IMPORT_COUNT");
      console.log("STARTUP_IMPORT_VERIFIED",count);
    } catch (e) {
      throw Error(/^IMPORT_/.test(e.message) ? e.message : "IMPORT_FAILED_" + (e.code || "VALIDATION"));
    }
  }
} finally {
  await client.end();
}
