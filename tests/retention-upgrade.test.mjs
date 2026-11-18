/** Atualização 010→011: consolida somente cópias substituídas e preserva cadastro ativo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
await test("upgrade da retenção preserva ativo e cópia atual; repetição não perde dados", async () => {
  const root = await connectTestAdmin();
  const dbName = "adtis_purge_upgrade_" + randomUUID().replaceAll("-", "");
  let db;
  try {
    await root.query(`CREATE DATABASE "${dbName}"`);
    const env = { ...process.env, DB_NAME: dbName };
    // Exercise the actual migrator; do not splice its source to emulate an older version.
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import pg from 'pg';
      import { connection } from './server/config.mjs';
      import { migrate } from './scripts/migrate.mjs';
      const client = new pg.Client(connection(true));
      await client.connect();
      try {
        await migrate(client, { appPassword: process.env.DB_APP_PASSWORD, authPassword: process.env.DB_AUTH_PASSWORD, through: 10 });
      } finally { await client.end(); }
    `,
      ],
      {
        env,
        stdio: "pipe",
      },
    );
    db = new pg.Client({ ...connection(true), database: dbName });
    await db.connect();
    await db.query("SET search_path=adtis,pg_catalog");
    await db.query(
      "INSERT INTO app_user(id,name,role) VALUES('marina','Admin teste','ADMIN')",
    );
    const oldest = randomUUID(),
      current = randomUUID(),
      active = randomUUID(),
      trash = randomUUID();
    for (const [id, name, archived] of [
      [oldest, "Cópia antiga", 45],
      [current, "Cópia retida atual", 40],
      [active, "Empresa ativa", 0],
      [trash, "Lixeira a liberar", 0],
    ]) {
      await db.query(
        "INSERT INTO startup(id,name,sector,city,archived_at,deleted_at) VALUES($1,$2,'Medtech','Fortaleza',CASE WHEN $3>0 THEN now()-make_interval(days=>$3) WHEN $4 THEN now()-interval '2 days' ELSE NULL END,CASE WHEN $4 THEN now()-interval '2 days' ELSE NULL END)",
        [id, name, archived, id === trash],
      );
      await db.query(
        "INSERT INTO startup_legal_identity(startup_id,document_type,document_value,created_by) VALUES($1,'CPF',$2,'marina')",
        [id, id === trash ? "11144477735" : "52998224725"],
      );
    }
    assert.equal(
      (await db.query("SELECT count(*)::int n FROM schema_migration")).rows[0]
        .n,
      10,
    );
    for (let n = 0; n < 2; n++)
      execFileSync(process.execPath, ["scripts/migrate.mjs"], {
        env,
        stdio: "pipe",
      });
    assert.equal(
      (await db.query("SELECT count(*)::int n FROM schema_migration")).rows[0]
        .n,
      15,
    );
    assert.equal(
      (
        await db.query("SELECT count(*)::int n FROM startup WHERE id=$1", [
          oldest,
        ])
      ).rows[0].n,
      0,
    );
    for (const id of [current, active, trash])
      assert.equal(
        (
          await db.query("SELECT count(*)::int n FROM startup WHERE id=$1", [
            id,
          ])
        ).rows[0].n,
        1,
      );
    assert.equal(
      (
        await db.query(
          "SELECT reserved FROM startup_legal_identity WHERE startup_id=$1",
          [active],
        )
      ).rows[0].reserved,
      true,
    );
    assert.equal(
      (
        await db.query(
          "SELECT reserved FROM startup_legal_identity WHERE startup_id=$1",
          [trash],
        )
      ).rows[0].reserved,
      false,
    );
    const audit = (
      await db.query("SELECT * FROM audit_event WHERE target=$1", [oldest])
    ).rows;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].before_data, null);
    assert.equal(audit[0].after_data, null);
    assert.equal(audit[0].action, "STARTUP_RETAINED_COPY_REPLACED");
  } finally {
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await root.end();
  }
});
