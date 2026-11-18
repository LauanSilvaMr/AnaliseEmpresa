import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
import { connection } from "../server/config.mjs";
import { migrate } from "../scripts/migrate.mjs";
import { buildInternalRanking } from "../server/internal-ranking.mjs";

await test("scoped ranking projects private incomplete/preliminary results without exposing raw legacy data", async () => {
  const root = await connectTestAdmin(),
    name = "adtis_rank_" + randomUUID().replaceAll("-", "");
  let db;
  try {
    await root.query(`CREATE DATABASE "${name}"`);
    db = new pg.Client({ ...connection(true), database: name });
    await db.connect();
    await migrate(db, {
      appPassword: randomBytes(32).toString("hex"),
      authPassword: randomBytes(32).toString("hex"),
    });
    await db.query("SET search_path=adtis,pg_catalog");
    await db.query(
      "INSERT INTO app_user(id,name,role) VALUES('rank_super','Super','ADMIN'),('rank_manager','Manager','USUARIO')",
    );
    await db.query(
      `INSERT INTO v2_account(user_id,access_role,permissions) VALUES('rank_super','SUPERADMIN','["*"]'),('rank_manager','MANAGER','["ranking.read"]')`,
    );
    const own = randomUUID(),
      other = randomUUID(),
      analysis = randomUUID(),
      evaluation = randomUUID();
    await db.query(
      "INSERT INTO startup(id,name,sector,city) VALUES($1,'Own private','TI','City'),($2,'Other private','TI','City')",
      [own, other],
    );
    await db.query(
      "INSERT INTO v2_membership VALUES('rank_manager',$1,false)",
      [own],
    );
    await db.query("SELECT set_config('adtis.actor_id','rank_super',false)");
    await db.query(
      "INSERT INTO analysis(id,startup_id,assigned_to) VALUES($1,$2,'rank_super')",
      [analysis, own],
    );
    await db.query(
      `UPDATE analysis SET state='EM_AUDITORIA',triage='{"approved":true,"companyStatus":"ATIVA","legalName":"Own private","cnae":"Synthetic","justification":"Synthetic triage for integration"}' WHERE id=$1`,
      [analysis],
    );
    await db.query(
      "INSERT INTO disec_method(version,config,reason,created_by) VALUES(1,'{}','Synthetic configuration','rank_super')",
    );
    await db.query(
      `INSERT INTO disec_evaluation(id,startup_id,analysis_id,method_version,evaluator,payload,result,completed_at) VALUES($1,$2,$3,1,'rank_super','{}','{"complete":true,"final":95,"status":"Converter"}',now())`,
      [evaluation, own, analysis],
    );
    await db.query(
      "INSERT INTO red_flag(id,analysis_id,severity,title) VALUES($1,$2,'ALTO','Private internal note')",
      [randomUUID(), analysis],
    );
    const read = async (id) => {
      await db.query("BEGIN");
      try {
        await db.query("SET LOCAL ROLE app_api");
        await db.query("SELECT set_config('adtis.actor_id',$1,true)", [id]);
        const raw = await db.query("SELECT * FROM startup");
        const summaries = await db.query(
          "SELECT v2_internal_ranking() AS summary",
        );
        await db.query("COMMIT");
        return {
          raw: raw.rows,
          items: buildInternalRanking(
            summaries.rows.map((x) => ({
              id: x.summary.id,
              name: x.summary.name,
              state: x.summary.state,
              flags: x.summary.flags,
              evaluation: x.summary.evaluation_id
                ? {
                    id: x.summary.evaluation_id,
                    methodVersion: x.summary.method_version,
                    result: x.summary.evaluation_result,
                    approved: x.summary.approved,
                  }
                : null,
            })),
          ),
          summaries: summaries.rows,
        };
      } catch (e) {
        await db.query("ROLLBACK");
        throw e;
      }
    };
    const manager = await read("rank_manager");
    assert.equal(manager.raw.length, 0);
    assert.equal(manager.items.length, 1);
    assert.equal(manager.items[0].id, own);
    assert.equal(manager.items[0].score, 95);
    assert.equal(manager.items[0].status, "PENDENCIA");
    assert.equal(manager.items[0].approved, false);
    assert.equal(
      JSON.stringify(manager.summaries).includes("Private internal note"),
      false,
    );
    const all = await read("rank_super");
    assert.equal(all.items.length, 2);
    assert.equal(all.items.find((x) => x.id === other).status, "INCOMPLETO");
    await db.query(
      "UPDATE v2_account SET permissions='[]' WHERE user_id='rank_manager'",
    );
    assert.equal((await read("rank_manager")).items.length, 0);
  } finally {
    await db?.end();
    await root.query(`DROP DATABASE IF EXISTS "${name}" WITH(FORCE)`);
    await root.end();
  }
});
