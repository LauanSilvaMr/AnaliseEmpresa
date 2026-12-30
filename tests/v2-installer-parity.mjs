import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { disposableTarget } from "./disposable-target.mjs";
import { migrate } from "../scripts/migrate.mjs";
import {
  latestMigration,
  migrationNames,
} from "../scripts/migration-catalog.mjs";
import { hashPassword } from "../server/password.mjs";
import { artifactPath } from "./artifacts.mjs";
const id = process.argv[2],
  target = disposableTarget(id, Number(process.argv[3] ?? 18)),
  proof = target.inspect(),
  results = [];
const docker = (args, input) => {
  target.inspect();
  return execFileSync("docker", args, {
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 8 * 1024 * 1024,
  });
};
const sql = (query, db = "adtis") =>
  docker(
    [
      "exec",
      "-i",
      id,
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
const install = (through) =>
  docker([
    "exec",
    id,
    "psql",
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    ...(through === undefined ? [] : ["-v", "adtis_install_through=" + through]),
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-f",
    "/package/db/instalar-postgres.sql",
  ]);
const root = await target.client();
try {
  docker(["exec", id, "mkdir", "-p", "/package"]);
  docker(["cp", resolve("db"), id + ":/package/db"]);
  install(13);
  assert.equal(sql("SELECT count(*) FROM adtis.schema_migration"), "13");
  assert.equal(sql("SELECT count(*) FROM adtis.app_user"), "0");
  const hash = await hashPassword("Synthetic-installer-password-only-12345");
  sql(
    "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Synthetic installer','ADMIN',true);INSERT INTO adtis.admin_credential(user_id,password_hash) VALUES('lsnADMIN','" +
      hash +
      "');INSERT INTO adtis.admin_session(token_hash,user_id,expires_at) VALUES('" +
      "e".repeat(64) +
      "','lsnADMIN',now()+interval '15 minutes'),('" +
      "f".repeat(64) +
      "','lsnADMIN',now()+interval '15 minutes');",
  );
  const protectedSQL =
    "SELECT json_build_object('user',(SELECT row_to_json(u) FROM adtis.app_user u WHERE id='lsnADMIN'),'credential',(SELECT row_to_json(c) FROM adtis.admin_credential c WHERE user_id='lsnADMIN'),'sessions',(SELECT json_agg(s ORDER BY token_hash) FROM adtis.admin_session s WHERE user_id='lsnADMIN'))";
  const before = sql(protectedSQL),
    appSecret = randomBytes(32).toString("hex"),
    authSecret = randomBytes(32).toString("hex");
  sql(
    "ALTER ROLE app_api LOGIN PASSWORD '" +
      appSecret +
      "';ALTER ROLE app_auth LOGIN PASSWORD '" +
      authSecret +
      "'",
  );
  const rolesBefore = sql(
    "SELECT json_agg(x ORDER BY rolname) FROM(SELECT rolname,rolpassword FROM pg_authid WHERE rolname IN ('app_api','app_auth')) x",
  );
  install(59);
  assert.equal(sql("SELECT count(*) FROM adtis.schema_migration"), "59");
  assert.equal(sql(protectedSQL), before);
  // A migração 092 torna permanentes apenas as sessões ativas.
  const expected = JSON.parse(before);
  for (const session of expected.sessions) session.expires_at = 'infinity';
  install(); // Main installer defaults to the latest catalogue.
  assert.equal(
    sql("SELECT count(*) FROM adtis.schema_migration"),
    String(latestMigration),
  );
  assert.deepEqual(JSON.parse(sql(protectedSQL)), expected);
  install(latestMigration);
  // Direct self-hosted entrypoints must default to the latest catalogue too.
  for (const script of ["10-aplicar-schema.sql", "20-verificar.sql"])
    docker(["exec", id, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "adtis", "-f", "/package/db/self-hosted/" + script]);
  assert.equal(sql("SELECT count(*) FROM adtis.schema_migration"), String(latestMigration));
  assert.deepEqual(JSON.parse(sql(protectedSQL)), expected);
  assert.equal(
    sql(
      "SELECT json_agg(x ORDER BY rolname) FROM(SELECT rolname,rolpassword FROM pg_authid WHERE rolname IN ('app_api','app_auth')) x",
    ),
    rolesBefore,
  );
  results.push({
    id: "PSQL_FRESH_013_UPGRADE_REAPPLY_PRESERVATION",
    result: "PASS",
    migrations: latestMigration,
  });
  const authCount = sql(
    "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','workflow','captacao') AND has_function_privilege('app_auth',p.oid,'EXECUTE')",
  );
  assert.equal(authCount, "13");
  assert.equal(sql("SELECT has_function_privilege('app_api','workflow.enterprise_evaluation_stage(uuid)','EXECUTE')"), "t");
  assert.equal(sql("SELECT has_function_privilege('app_auth','workflow.enterprise_evaluation_stage(uuid)','EXECUTE')"), "f");
  assert.equal(sql("SELECT has_function_privilege('app_worker','workflow.enterprise_evaluation_stage(uuid)','EXECUTE')"), "f");
  assert.equal(sql("SELECT has_table_privilege('app_api','workflow.institution_settings','SELECT')"), "f");
  assert.equal(sql("SELECT has_function_privilege('app_api','workflow.save_institution_settings(integer,text,text,uuid)','EXECUTE')"), "t");
  assert.equal(sql("SELECT has_function_privilege('app_worker','workflow.save_institution_settings(integer,text,text,uuid)','EXECUTE')"), "f");

  const credentials = {
    appPassword: randomBytes(32).toString("hex"),
    authPassword: randomBytes(32).toString("hex"),
  };
  if (
    !(await root.query("SELECT to_regclass('adtis.schema_migration') name"))
      .rows[0].name
  ) {
    await migrate(root, { ...credentials, through: 13 });
    await root.query(
      "INSERT INTO adtis.app_user(id,name,role,active) VALUES('lsnADMIN','Synthetic node','ADMIN',true)",
    );
  }
  await migrate(root, credentials);
  await migrate(root, credentials);
  await root.query("GRANT app_api TO app_auth");
  await assert.rejects(migrate(root,credentials),/UNSAFE_TECHNICAL_ROLE/);
  await root.query("REVOKE app_api FROM app_auth");
  results.push({id:"UNSAFE_EXISTING_ROLE_ABORTS_WITHOUT_REPAIRING_OR_ROTATING_SECRETS",result:"PASS"});
  const metadata = `WITH objects AS(
 SELECT 'table' kind,n.nspname schema,c.relname name,c.relrowsecurity::text||':'||c.relforcerowsecurity||':'||pg_get_userbyid(c.relowner) value FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('adtis','identity','captacao','workflow') AND c.relkind='r'
 UNION ALL SELECT 'policy',schemaname,tablename||':'||policyname,roles::text||':'||coalesce(qual,'')||':'||coalesce(with_check,'') FROM pg_policies WHERE schemaname IN ('adtis','identity','captacao','workflow')
 UNION ALL SELECT 'function',n.nspname,p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',p.prosecdef::text||':'||p.provolatile::text||':'||md5(pg_get_functiondef(p.oid))||':'||pg_get_userbyid(p.proowner)||':'||has_function_privilege('app_api',p.oid,'EXECUTE')||':'||has_function_privilege('app_auth',p.oid,'EXECUTE') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('adtis','identity','captacao','workflow')
 UNION ALL SELECT 'column',n.nspname,c.relname||':'||a.attname,format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull||':'||coalesce(pg_get_expr(d.adbin,d.adrelid),'') FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname IN ('adtis','identity','captacao','workflow') AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT 'constraint',n.nspname,c.relname||':'||x.conname,pg_get_constraintdef(x.oid) FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('adtis','identity','captacao','workflow')
 UNION ALL SELECT 'index',schemaname,indexname,indexdef FROM pg_indexes WHERE schemaname IN ('adtis','identity','captacao','workflow')
 UNION ALL SELECT 'trigger',n.nspname,c.relname||':'||t.tgname,pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND n.nspname IN ('adtis','identity','captacao','workflow')
 UNION ALL SELECT 'grant',table_schema,table_name||':'||grantee||':'||privilege_type,is_grantable::text FROM information_schema.role_table_grants WHERE table_schema IN ('adtis','identity','captacao','workflow') AND grantee IN ('app_api','app_auth','app_worker')
 ) SELECT coalesce(json_agg(x ORDER BY kind,schema,name,value),'[]') data FROM objects x`;
  const node = (await root.query(metadata)).rows[0].data,
    psql = JSON.parse(sql(metadata));
  assert.deepEqual(psql, node);
  results.push({
    id: "NODE_PSQL_OBJECT_POLICY_FUNCTION_AND_GRANT_PARITY",
    result: "PASS",
    objects: node.length,
  });
  const applied = JSON.parse(
    sql(
      "SELECT json_agg(version ORDER BY version) FROM adtis.schema_migration",
    ),
  );
  assert.deepEqual(applied, migrationNames);
  assert.throws(() =>
    sql("SET ROLE app_auth;SELECT * FROM adtis.admin_credential;"),
  );
  assert.throws(() =>
    sql("SET ROLE app_api;SELECT workflow.process_deadlines();"),
  );
  results.push({ id: "INSTALLER_NEGATIVE_PRIVILEGES", result: "PASS" });
  console.log("PASS INSTALLER_PARITY", node.length);
} finally {
  await root.end();
  await writeFile(
    artifactPath("instaladores-paridade.json"),
    JSON.stringify({ proof, results }, null, 2),
  );
}
