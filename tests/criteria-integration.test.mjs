/**
 * GUIA DE LEITURA — tests/criteria-integration.test.mjs
 * Função: Verificações de regressão: catálogos versionados: administração, avaliações variáveis,
 *   histórico e isolamento.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { connection } from "../server/config.mjs";
await test("catálogos versionados: administração, avaliações variáveis, histórico e isolamento", async () => {
  const root = new pg.Client(connection(true));
  await root.connect();
  const dbName = "adtis_criteria_" + randomUUID().replaceAll("-", "");
  let server, pool, db;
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
    const { createApp } = await import("../server/app.mjs");
    ({ pool } = await import("../server/repository.mjs"));
    server = createApp();
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    process.env.APP_ORIGIN = new URL(base).origin;
    let cookie = "";
    async function request(path, method = "GET", body, key = randomUUID()) {
      const response = await fetch(base + path, {
        method,
        headers: {
          Origin: process.env.APP_ORIGIN,
          Cookie: cookie,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (response.headers.get("set-cookie"))
        cookie = response.headers.get("set-cookie").split(";")[0];
      return { status: response.status, data: await response.json() };
    }
    assert.equal((await request("/criteria")).status, 401);
    await request("/demo/session", "POST", { profile: "ADMIN" });
    const initial = (await request("/criteria")).data.versions[0];
    assert.equal(initial.items.length, 33);
    const legacy = (await request("/startups")).data.items.find(
      (s) => s.analysisId,
    );
    const old = (await request("/analyses/" + legacy.analysisId)).data;
    const added = {
      criterion: 34,
      dimension: 0,
      name: "Ensaios clínicos",
      description: "Relatório clínico e evidências.",
    };
    let items = [...initial.items, added];
    const key = randomUUID();
    const payload = {
      baseVersion: initial.version,
      items,
      reason: "Inclusão de novo critério de validação.",
    };
    const created = await request("/criteria", "POST", payload, key);
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.items.length, 34);
    assert.equal(
      (await request("/criteria", "POST", payload, key)).data.version,
      created.data.version,
    );
    assert.equal((await request("/criteria")).data.versions.length, 2);
    assert.equal((await request("/criteria", "POST", payload)).status, 409);
    const preserved = (await request("/analyses/" + legacy.analysisId)).data;
    assert.equal(preserved.catalog.length, 33);
    assert.deepEqual(preserved.result, old.result);
    assert.equal(
      (
        await request("/criteria", "POST", {
          ...payload,
          baseVersion: created.data.version,
          items: items.filter((c) => c.dimension !== 0),
        })
      ).status,
      422,
    );
    const startup = await request("/startups", "POST", {
      name: "Empresa teste catálogo",
      sector: "Biotecnologia",
      city: "Fortaleza",
      documentType: "CNPJ",
      document: "11.222.333/0001-81",
    });
    assert.equal(startup.status, 201, JSON.stringify(startup.data));
    const aid = startup.data.analysisId;
    let a = (await request("/analyses/" + aid)).data;
    assert.equal(a.catalog.length, 34);
    assert.equal(a.criteria_version, created.data.version);
    a = (
      await request("/analyses/" + aid + "/transition", "POST", {
        revision: a.revision,
        state: "EM_AUDITORIA",
        justification: "Validação manual em cenário de teste.",
        triage: {
          companyStatus: "ATIVA",
          legalName: "Empresa teste catálogo",
          cnae: "Teste",
        },
      })
    ).data;
    const scores = items.map((c) => ({
      criterion: c.criterion,
      value: 4,
      evidence: "Documento de teste válido.",
    }));
    const saved = await request("/analyses/" + aid + "/scores", "POST", {
      revision: a.revision,
      scores,
      justification: "Avaliação com catálogo de 34 critérios.",
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    a = saved.data;
    assert.equal(a.result.denominator, 34);
    assert.equal(a.result.index, 80);
    assert.equal(
      (await request("/metrics")).data.evaluation.points.find(
        (p) => p.analysisId === aid,
      ).index,
      80,
    );
    const edited = items
      .filter((c) => c.criterion !== 2)
      .map((c) =>
        c.criterion === 34
          ? { ...c, name: "Evidências clínicas", dimension: 1 }
          : c,
      );
    const updated = await request("/criteria", "POST", {
      baseVersion: created.data.version,
      items: edited,
      reason: "Remoção, mudança de dimensão e ajuste do nome.",
    });
    assert.equal(updated.status, 201);
    assert.equal(updated.data.items.length, 33);
    const fixed = (await request("/analyses/" + aid)).data;
    assert.equal(fixed.catalog.length, 34);
    assert.equal(
      fixed.catalog.find((c) => c.criterion === 34).name,
      "Ensaios clínicos",
    );
    assert.equal(fixed.result.index, 80);
    assert.equal(
      (await request("/audit-events")).data.items.filter(
        (e) => e.action === "CRITERIA_VERSION_CREATED",
      ).length,
      2,
    );
    // Runtime SQL also denies mutation of old versions and criteria outside an analysis.
    await db.query("UPDATE adtis.app_user SET active=true WHERE id='rafael'");
    const runtime = new pg.Client(connection());
    await runtime.connect();
    try {
      await runtime.query("BEGIN");
      await runtime.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
      await assert.rejects(() =>
        runtime.query(
          "UPDATE criteria_catalog SET items='[]' WHERE version='demo-1.0'",
        ),
      );
      await runtime.query("ROLLBACK");
      await runtime.query("BEGIN");
      await runtime.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
      await assert.rejects(() =>
        runtime.query(
          "INSERT INTO score(analysis_id,criterion,value,evidence) VALUES($1,999,1,'Documento')",
          [aid],
        ),
      );
      await runtime.query("ROLLBACK");
      await runtime.query("BEGIN");
      await runtime.query("SELECT set_config('adtis.actor_id','lsnADMIN',true)");
      await assert.rejects(() =>
        runtime.query(
          "INSERT INTO criteria_catalog(version,revision,items,reason,created_by) VALUES('broken',99,'[]','Teste de estrutura inválida','lsnADMIN')",
        ),
      );
      await runtime.query("ROLLBACK");
      await runtime.query("BEGIN");
      await runtime.query("SELECT set_config('adtis.actor_id','rafael',true)");
      await assert.rejects(() =>
        runtime.query(
          "INSERT INTO criteria_catalog(version,revision,items,reason,created_by) VALUES('forbidden',99,$1,'Tentativa por outro perfil','rafael')",
          [JSON.stringify(initial.items)],
        ),
      );
      await runtime.query("ROLLBACK");
    } finally {
      await runtime.end();
    }
    const racing = await Promise.all(
      ["Atualização simultânea um.", "Atualização simultânea dois."].map(
        (reason) =>
          request("/criteria", "POST", {
            baseVersion: updated.data.version,
            items: initial.items,
            reason,
          }),
      ),
    );
    assert.deepEqual(racing.map((r) => r.status).sort(), [201, 409]);
    await db.query(
      "UPDATE adtis.app_user SET role='ANALISTA' WHERE id='lsnADMIN'",
    );
    assert.equal((await request("/criteria")).status, 403);
    assert.equal(
      (
        await request("/criteria", "POST", {
          baseVersion: updated.data.version,
          items: initial.items,
          reason: "Tentativa sem perfil administrador.",
        })
      ).status,
      403,
    );
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (pool) await pool.end();
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await root.end();
  }
});
