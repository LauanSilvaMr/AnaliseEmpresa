/**
 * GUIA DE LEITURA — tests/integration.test.mjs
 * Função: Verificações de regressão: API + PostgreSQL 16: permissões, RLS, revisão, idempotência e
 *   trilha append-only.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
await test("API + PostgreSQL 16: permissões, RLS, revisão, idempotência e trilha append-only", async () => {
  const dbName = "adtis_test_" + randomUUID().replaceAll("-", "");
  const bootstrap = await connectTestAdmin();
  let appPool, server, adminDb;
  try {
    await bootstrap.query(`CREATE DATABASE "${dbName}"`);
    process.env.DB_NAME = dbName;
    execFileSync(process.execPath, ["scripts/migrate.mjs"], {
      stdio: "pipe",
      env: process.env,
    });
    execFileSync(process.execPath, ["scripts/seed.mjs"], {
      stdio: "pipe",
      env: process.env,
    });
    const testDb = new pg.Client(connection(true));
    await testDb.connect();
    await testDb.query("UPDATE adtis.app_user SET active=true");
    await testDb.end();
    process.env.NODE_ENV = "test";
    const { createApp } = await import("../server/app.mjs");
    const { pool } = await import("../server/repository.mjs");
    appPool = pool;
    server = createApp({ allowTestProfiles: true });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const origin = process.env.APP_ORIGIN;
    let cookie = "";
    async function request(path, method = "GET", body, key = randomUUID()) {
      const r = await fetch(base + "/api" + path, {
        method,
        headers: {
          Origin: origin,
          ...(body ? { "Content-Type": "application/json" } : {}),
          Cookie: cookie,
          "Idempotency-Key": key,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const set = r.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0];
      return {
        status: r.status,
        data: await r.json(),
        replayed: r.headers.get("idempotency-replayed"),
      };
    }
    async function login(profile) {
      const r = await request("/demo/session", "POST", { profile });
      assert.equal(r.status, 200);
      return r.data.actor;
    }
    assert.equal((await request("/startups")).status, 401);
    await login("USUÁRIO");
    assert.equal((await request("/startups")).data.items.length, 5);
    assert.equal((await request("/analyses")).status, 403);
    assert.equal((await request("/audit-events")).status, 403);
    assert.equal(
      (
        await request("/startups", "POST", {
          name: "Forbidden",
          sector: "Medtech",
          city: "Fictícia",
        })
      ).status,
      403,
    );
    await login("ANALISTA");
    const key = randomUUID(),
      input = {
        name: "Integração fictícia",
        documentType: "CNPJ",
        document: "11.222.333/0001-81",
        sector: "Medtech",
        city: "Fortaleza, CE",
      };
    const created = await request("/startups", "POST", input, key);
    assert.equal(created.status, 201);
    const aid = created.data.analysisId;
    const replay = await request("/startups", "POST", input, key);
    assert.equal(replay.data.id, created.data.id);
    assert.equal(replay.replayed, "true");
    assert.equal(
      (await request("/startups", "POST", { ...input, name: "Outro" }, key))
        .status,
      409,
    );
    let a = (await request("/analyses/" + aid)).data;
    assert.equal(a.state, "EM_TRIAGEM");
    assert.equal(
      (
        await request(`/analyses/${aid}/transition`, "POST", {
          revision: a.revision,
          state: "PUBLICADA",
          justification: "Tentativa de pular o fluxo.",
        })
      ).status,
      409,
    );
    const triage = {
      revision: a.revision,
      state: "EM_AUDITORIA",
      justification: "Validação manual com dados inteiramente fictícios.",
      triage: {
        companyStatus: "ATIVA",
        legalName: "Empresa fictícia",
        cnae: "Fictício",
      },
    };
    a = (await request(`/analyses/${aid}/transition`, "POST", triage)).data;
    assert.equal(a.state, "EM_AUDITORIA");
    const scores = Array.from({ length: 33 }, (_, i) => ({
      criterion: i + 1,
      value: 4,
      evidence: "Relatório fictício, página " + (i + 1),
    }));
    scores[0].evidence = "";
    let saved = await request(`/analyses/${aid}/scores`, "POST", {
      revision: a.revision,
      scores,
      justification: "Revisão fictícia de todos os critérios.",
    });
    assert.equal(saved.status, 200);
    a = saved.data;
    assert.equal(a.scores[0].value, 0);
    assert.equal(a.result.warnings.length, 1);
    assert.equal(a.result.index, 78);
    const metrics = (await request("/metrics?months=6")).data;
    assert.equal(metrics.evaluation.source, "disec-approved");
    assert.equal(metrics.evaluation.count, 0);
    const chart = metrics.legacyEvaluation;
    assert.equal(
      chart.points.find((p) => p.analysisId === aid).index,
      a.result.index,
    );
    assert.equal(chart.source, "saved-analysis-results");
    assert.equal((await request("/metrics?months=12")).status, 200);
    assert.equal((await request("/metrics?months=1")).status, 422);

    assert.equal(
      (
        await request(`/analyses/${aid}/scores`, "POST", {
          revision: 1,
          scores,
          justification: "Tentativa com versão desatualizada.",
        })
      ).status,
      409,
    );
    await login("REVISOR");
    assert.equal(
      (
        await request(`/analyses/${aid}/scores`, "POST", {
          revision: a.revision,
          scores,
          justification: "Não estou alocada a esta análise.",
        })
      ).status,
      403,
    );
    await login("ANALISTA");
    a = (
      await request(`/analyses/${aid}/flags`, "POST", {
        revision: a.revision,
        title: "Pendência regulatória fictícia",
        severity: "CRITICO",
      })
    ).data;
    assert.equal(a.result.criticalOpen, true);
    const flaggedChart = (await request("/metrics?months=6")).data.legacyEvaluation;
    assert.ok(flaggedChart.openFlags > 0);
    assert.equal(
      flaggedChart.points.find((p) => p.analysisId === aid).index,
      a.result.index,
    );

    const flag = a.flags[0];
    a = (
      await request(`/analyses/${aid}/flags`, "POST", {
        revision: a.revision,
        id: flag.id,
        resolution: "Documento fictício revisado e pendência resolvida.",
      })
    ).data;
    assert.equal(a.result.criticalOpen, false);
    const comment = await request(`/analyses/${aid}/comments`, "POST", {
      body: "Pendência registrada para discussão.",
    });
    assert.equal(comment.status, 201);
    a = (
      await request(`/analyses/${aid}/transition`, "POST", {
        revision: a.revision,
        state: "EM_REVISAO",
        justification: "Avaliação pronta para revisão independente.",
      })
    ).data;
    assert.equal(a.state, "EM_REVISAO");
    assert.equal(
      (
        await request(`/analyses/${aid}/transition`, "POST", {
          revision: a.revision,
          state: "CONCLUIDA",
          justification: "Tentativa de autoaprovação indevida.",
        })
      ).status,
      403,
    );
    await login("REVISOR");
    a = (
      await request(`/analyses/${aid}/transition`, "POST", {
        revision: a.revision,
        state: "EM_AUDITORIA",
        justification: "Corrigir a evidência ausente no primeiro critério.",
      })
    ).data;
    assert.equal(a.state, "EM_AUDITORIA");
    await login("ANALISTA");
    a = (
      await request(`/analyses/${aid}/transition`, "POST", {
        revision: a.revision,
        state: "EM_REVISAO",
        justification: "Nota zerada, revisão solicitada novamente.",
      })
    ).data;
    await login("REVISOR");
    a = (
      await request(`/analyses/${aid}/transition`, "POST", {
        revision: a.revision,
        state: "CONCLUIDA",
        justification: "Notas e evidências fictícias revisadas.",
      })
    ).data;
    assert.equal(a.state, "CONCLUIDA");
    assert.equal(a.reviewed_by, "beatriz");
    const publication = await request(`/analyses/${aid}/transition`, "POST", {
      revision: a.revision,
      state: "PUBLICADA",
      justification: "Teste de bloqueio por regras não aprovadas.",
    });
    assert.equal(publication.status, 409);
    assert.equal(publication.data.code, "RULES_PENDING");
    assert.equal(
      (
        await request(`/analyses/${aid}/scores`, "POST", {
          revision: a.revision,
          scores,
          justification: "Tentativa de alterar análise congelada.",
        })
      ).status,
      403,
    );
    // Validate protections by direct SQL using the non-superuser application role.
    async function asActor(actor, query, params = []) {
      const c = await appPool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('adtis.actor_id',$1,true)", [actor]);
        const r = await c.query(query, params);
        await c.query("ROLLBACK");
        return r;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    }
    assert.equal(
      (await asActor("lucas", "SELECT * FROM analysis")).rowCount,
      0,
    );
    assert.equal((await asActor("lucas", "SELECT * FROM score")).rowCount, 0);
    assert.equal((await asActor("lucas", "SELECT * FROM startup")).rowCount, 5);
    const other = (
      await asActor(
        "rafael",
        "SELECT id FROM analysis WHERE state='EM_TRIAGEM' LIMIT 1",
      )
    ).rows[0].id;
    await assert.rejects(() =>
      asActor("rafael", "UPDATE analysis SET state='PUBLICADA' WHERE id=$1", [
        other,
      ]),
    );
    await assert.rejects(() =>
      asActor(
        "beatriz",
        "INSERT INTO score(analysis_id,criterion,value,evidence) VALUES($1,1,5,'fictícia')",
        [other],
      ),
    );
    await assert.rejects(() =>
      asActor(
        "rafael",
        "INSERT INTO score(analysis_id,criterion,value,evidence) VALUES($1,1,5,'fictícia')",
        [aid],
      ),
    );
    await assert.rejects(() =>
      asActor("marina", "UPDATE audit_event SET action='tamper'"),
    );
    await assert.rejects(() => asActor("marina", "DELETE FROM audit_event"));
    await login("ADMIN");
    const events = (await request("/audit-events")).data.items;
    assert.ok(events.some((e) => e.action === "REQUEST_DENIED"));
    assert.ok(events.some((e) => e.action === "SCORES_SAVED"));
    assert.ok(events.some((e) => e.action === "ANALYSIS_TRANSITIONED"));
    const unsafe = await fetch(base + "/api/demo/session", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profile: "ADMIN" }),
    });
    assert.equal(unsafe.status, 403);
    assert.equal((await request("/health")).data.tlsVerified, true);
    const r = await appPool.query(
      "SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user",
    );
    assert.equal(r.rows[0].rolsuper, false);
    assert.equal(r.rows[0].rolbypassrls, false);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (appPool) await appPool.end();
    // pg Pool.end() can resolve before PostgreSQL observes the TCP close.
    // Wait for the backend sessions to disappear rather than terminating an idle client.
    for (let attempt = 0; attempt < 40; attempt++) {
      const remaining = await bootstrap.query(
        "SELECT count(*)::int n FROM pg_stat_activity WHERE datname=$1",
        [dbName],
      );
      if (remaining.rows[0].n === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await bootstrap.query(`DROP DATABASE IF EXISTS "${dbName}"`);
    await bootstrap.end();
  }
});
