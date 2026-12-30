/** Exclusão por cópia: valida permissões, limpeza completa e preservação de recadastro. */
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { connection } from "../server/config.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
await test("expurgo administrativo: recadastro na lixeira, cópia única, congelados, cache e isolamento", async () => {
  const root = new pg.Client(connection(true));
  await root.connect();
  const dbName = "adtis_purge_" + randomUUID().replaceAll("-", "");
  let db, server, pool;
  try {
    await root.query(`CREATE DATABASE "${dbName}"`);
    process.env.DB_NAME = dbName;
    process.env.DEMO_MODE = "true";
    for (const file of [["scripts/migrate.mjs", "--through-013"], ["scripts/seed.mjs"]])
      execFileSync(process.execPath, file, {
        env: process.env,
        stdio: "pipe",
      });
    db = new pg.Client(connection(true));
    await db.connect();
    await db.query("SET search_path=adtis,pg_catalog");
    process.env.NODE_ENV = "test";
    const { createApp } = await import("../server/app.mjs");
    ({ pool } = await import("../server/repository.mjs"));
    server = createApp({ allowTestProfiles: true });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    process.env.APP_ORIGIN = base;
    let cookie = "";
    async function req(
      path,
      body,
      key = randomUUID(),
      cookieOverride = cookie,
    ) {
      const r = await fetch(base + "/api" + path, {
        method: body ? "POST" : "GET",
        headers: {
          Origin: base,
          Cookie: cookieOverride,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (r.headers.get("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      return { status: r.status, data: await r.json() };
    }
    await req("/demo/session", { profile: "ADMIN" });
    const input = {
      name: "Nome privado da cópia anterior",
      city: "Fortaleza",
      sector: "Medtech",
      documentType: "CPF",
      document: "52998224725",
    };
    const createKey = randomUUID();
    const old = (await req("/startups", input, createKey)).data;
    const body = (name, revision, extra = {}) => ({
      confirmation: name,
      revision,
      reason: "Teste da exclusão definitiva da cópia.",
      ...extra,
    });
    const permanent = (name, revision) =>
      body(name, revision, {
        permanentConfirmation: "EXCLUIR DEFINITIVAMENTE",
      });
    assert.equal(
      (
        await req(
          `/startups/${old.id}/permanent-delete`,
          permanent(input.name, 0),
        )
      ).status,
      409,
    );
    await db.query("SELECT set_config('adtis.actor_id','lsnADMIN',false)");
    await db.query(
      "UPDATE analysis SET state='EM_AUDITORIA',triage='{\"approved\":true}' WHERE id=$1",
      [old.analysisId],
    );
    await db.query(
      "INSERT INTO score(analysis_id,criterion,value,evidence) SELECT $1,n,1,'EVIDENCIA_PRIVADA_EXPURGO' FROM generate_series(1,33) n",
      [old.analysisId],
    );
    const flag = randomUUID(),
      comment = randomUUID();
    await db.query(
      "INSERT INTO red_flag(id,analysis_id,severity,title) VALUES($1,$2,'MEDIO','ALERTA_PRIVADO_EXPURGO')",
      [flag, old.analysisId],
    );
    await db.query(
      "INSERT INTO analysis_comment(id,analysis_id,actor_id,body) VALUES($1,$2,'lsnADMIN','COMENTARIO_PRIVADO_EXPURGO')",
      [comment, old.analysisId],
    );
    await req("/disec/methods", {
      config: defaultMethod,
      reason: "Método inicial aprovado para teste de retenção.",
      baseVersion: 0,
    });
    let assessment = (
      await req(`/disec/analyses/${old.analysisId}`, {
        action: "create",
        methodVersion: 1,
      })
    ).data.items[0];
    const payload = {
      scores: defaultMethod.criteria.map((c) => ({
        id: c.id,
        value: 3,
        filledBy: "analyst",
        justification: "JUSTIFICATIVA_PRIVADA_EXPURGO",
        evidence: "DOCUMENTO_PRIVADO_EXPURGO",
      })),
      primaryVertical: "V4",
      verticalFit: "direct",
      secondaryVerticals: [],
      verticalReason: "Solução digital de saúde.",
      interviewDate: "2026-11-06",
      participants: "PESSOA_PRIVADA_EXPURGO",
      strengths: "PONTO_PRIVADO_EXPURGO",
      limitations: "",
    };
    const complete = await req(`/disec/analyses/${old.analysisId}`, {
      action: "complete",
      id: assessment.id,
      revision: assessment.revision,
      payload,
    });
    assert.equal(complete.status, 200, JSON.stringify(complete.data));
    const secondEvaluation = await req(`/disec/analyses/${old.analysisId}`, {
      action: "create",
      methodVersion: 1,
    });
    assert.equal(secondEvaluation.status, 200);
    const evaluationIds = secondEvaluation.data.items.map((e) => e.id);
    await db.query(
      "INSERT INTO outbox_event(id,event_type,target,payload) VALUES($1,'TEST',$2,'{\"private\":\"OUTBOX_PRIVADO_EXPURGO\"}')",
      [randomUUID(), old.analysisId],
    );
    await db.query(
      "INSERT INTO audit_event(actor_id,role,action,target,before_data,request_id) VALUES('lsnADMIN','ADMIN','TEST',$1,'{\"private\":\"AUDIT_PRIVADO_EXPURGO\"}',$2)",
      [old.analysisId, randomUUID()],
    );
    const trash = await req(`/startups/${old.id}/delete`, body(input.name, 0));
    assert.equal(trash.status, 200);
    const freshInput = { ...input, name: "Cadastro novo independente" };
    const concurrent = await Promise.all([
      req("/startups", freshInput),
      req("/startups", freshInput),
    ]);
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 409]);
    const fresh = concurrent.find((r) => r.status === 201).data;
    assert.equal(
      (await req(`/startups/${old.id}/restore-trash`, body(input.name, 1)))
        .status,
      409,
    );
    assert.equal(
      (await req(`/startups/${old.id}/permanent-delete`, body(input.name, 1)))
        .status,
      422,
    );
    assert.equal(
      (
        await req(
          `/startups/${old.id}/permanent-delete`,
          permanent("Nome errado", 1),
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await req(
          `/startups/${old.id}/permanent-delete`,
          permanent(input.name, 99),
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await req(
          `/startups/${old.id}/permanent-delete`,
          permanent(input.name, 1),
          randomUUID(),
          "",
        )
      ).status,
      401,
    );
    const adminCookie = cookie;
    await db.query("UPDATE app_user SET active=true WHERE id='rafael'");
    await req("/demo/session", { profile: "ANALISTA" });
    assert.equal(
      (
        await req(
          `/startups/${old.id}/permanent-delete`,
          permanent(input.name, 1),
        )
      ).status,
      403,
    );
    cookie = adminCookie;
    await req("/demo/session", { profile: "ADMIN" });
    const raw = await pool.connect();
    try {
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
      await assert.rejects(
        () =>
          raw.query("SELECT purge_retained_copy($1,$2)", [
            old.id,
            randomUUID(),
          ]),
        (e) => e.code === "42501",
      );
      await raw.query("ROLLBACK");
      await raw.query("BEGIN");
      await raw.query("SELECT set_config('adtis.actor_id','rafael',true)");
      await assert.rejects(
        () =>
          raw.query("SELECT permanently_delete_startup($1,$2,$3,$4)", [
            old.id,
            input.name,
            1,
            randomUUID(),
          ]),
        (e) => e.code === "42501",
      );
      await raw.query("ROLLBACK");
    } finally {
      raw.release();
    }
    const purgeKey = randomUUID();
    const purged = await req(
      `/startups/${old.id}/permanent-delete`,
      permanent(input.name, 1),
      purgeKey,
    );
    assert.equal(purged.status, 200, JSON.stringify(purged.data));
    assert.equal(
      (
        await req(
          `/startups/${old.id}/permanent-delete`,
          permanent(input.name, 1),
          purgeKey,
        )
      ).status,
      200,
    );
    assert.equal((await req("/startups", input, createKey)).status, 410);
    assert.ok(
      (await req("/startups")).data.items.some((s) => s.id === fresh.id),
    );
    assert.equal(
      (
        await db.query("SELECT count(*)::int n FROM startup WHERE id=$1", [
          old.id,
        ])
      ).rows[0].n,
      0,
    );
    for (const table of [
      "analysis",
      "startup_legal_identity",
      "disec_evaluation",
    ])
      assert.equal(
        (
          await db.query(
            `SELECT count(*)::int n FROM ${table} WHERE startup_id=$1`,
            [old.id],
          )
        ).rows[0].n,
        0,
      );
    for (const table of ["score", "red_flag", "analysis_comment"])
      assert.equal(
        (
          await db.query(
            `SELECT count(*)::int n FROM ${table} WHERE analysis_id=$1`,
            [old.analysisId],
          )
        ).rows[0].n,
        0,
      );
    const targets = [old.id, old.analysisId, flag, comment, ...evaluationIds];
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM outbox_event WHERE target=ANY($1)",
          [targets],
        )
      ).rows[0].n,
      0,
    );
    const audit = (
      await db.query("SELECT * FROM audit_event WHERE target=ANY($1)", [
        targets,
      ])
    ).rows;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, "STARTUP_PERMANENTLY_DELETED");
    assert.equal(audit[0].before_data, null);
    assert.equal(audit[0].after_data, null);
    const cached = JSON.stringify(
      (await db.query("SELECT response FROM idempotency_record")).rows,
    );
    for (const marker of [input.name, "PRIVADO_EXPURGO"])
      assert.equal(cached.includes(marker), false);
    // Repetir exclusões substitui fisicamente a cópia anterior, sem tocar no cadastro em uso.
    assert.equal(
      (await req(`/startups/${fresh.id}/delete`, body(freshInput.name, 0)))
        .status,
      200,
    );
    const third = (await req("/startups", { ...input, name: "Terceiro ciclo" }))
      .data;
    assert.equal(
      (await req(`/startups/${third.id}/delete`, body("Terceiro ciclo", 0)))
        .status,
      200,
    );
    assert.equal(
      (
        await db.query("SELECT count(*)::int n FROM startup WHERE id=$1", [
          fresh.id,
        ])
      ).rows[0].n,
      0,
    );
    assert.deepEqual(
      (await req("/startups/trash")).data.items.map((s) => s.id),
      [third.id],
    );
    await db.query(
      "UPDATE startup SET deleted_at=now()-interval '15 days' WHERE id=$1",
      [third.id],
    );
    const fourth = (
      await req("/startups", { ...input, name: "Quarto ciclo ativo" })
    ).data;
    assert.ok(
      (await req("/startups/vault")).data.items.some((s) => s.id === third.id),
    );
    assert.equal(
      (
        await req(
          `/startups/${third.id}/permanent-delete`,
          permanent("Terceiro ciclo", 1),
        )
      ).status,
      200,
    );
    assert.ok(
      (await req("/startups")).data.items.some((s) => s.id === fourth.id),
    );
    assert.equal(
      (await req("/startups/vault")).data.items.some((s) => s.id === third.id),
      false,
    );
    // Falha no meio do expurgo deve restaurar tudo, inclusive notas e cache.
    const rollbackInput = {
      ...input,
      name: "Cópia para teste de rollback",
      document: "11144477735",
    };
    const rollbackCopy = (await req("/startups", rollbackInput)).data;
    await db.query(
      "UPDATE analysis SET state='EM_AUDITORIA',triage='{\"approved\":true}' WHERE id=$1",
      [rollbackCopy.analysisId],
    );
    await db.query(
      "INSERT INTO score(analysis_id,criterion,value,evidence) VALUES($1,1,1,'Evidência que deve sobreviver à falha')",
      [rollbackCopy.analysisId],
    );
    assert.equal(
      (
        await req(
          `/startups/${rollbackCopy.id}/delete`,
          body(rollbackInput.name, 0),
        )
      ).status,
      200,
    );
    await db.query(
      `CREATE FUNCTION test_purge_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.startup_id='${rollbackCopy.id}'::uuid THEN RAISE EXCEPTION 'injected test failure'; END IF; RETURN OLD; END $$`,
    );
    await db.query(
      "CREATE TRIGGER test_purge_rollback BEFORE DELETE ON analysis FOR EACH ROW EXECUTE FUNCTION test_purge_rollback()",
    );
    const rollbackKey = randomUUID();
    assert.equal(
      (
        await req(
          `/startups/${rollbackCopy.id}/permanent-delete`,
          permanent(rollbackInput.name, 1),
          rollbackKey,
        )
      ).status,
      500,
    );
    assert.equal(
      (
        await db.query("SELECT count(*)::int n FROM startup WHERE id=$1", [
          rollbackCopy.id,
        ])
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM score WHERE analysis_id=$1",
          [rollbackCopy.analysisId],
        )
      ).rows[0].n,
      1,
    );
    await db.query("DROP TRIGGER test_purge_rollback ON analysis");
    await db.query("DROP FUNCTION test_purge_rollback()");
    assert.equal(
      (
        await req(
          `/startups/${rollbackCopy.id}/permanent-delete`,
          permanent(rollbackInput.name, 1),
          rollbackKey,
        )
      ).status,
      200,
    );
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (pool) await pool.end();
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await root.end();
  }
});
