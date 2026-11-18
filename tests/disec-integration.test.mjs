/**
 * GUIA DE LEITURA — tests/disec-integration.test.mjs
 * Função: Verificações de regressão: DISEC HTTP/PostgreSQL: permissões, simulação, versões, pendências,
 *   concorrência e histórico imutável.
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
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
await test("DISEC HTTP/PostgreSQL: permissões, simulação, versões, pendências, concorrência e histórico imutável", async () => {
  const root = await connectTestAdmin();
  const dbName = "adtis_disec_" + randomUUID().replaceAll("-", "");
  let server, pool, db;
  try {
    await root.query(`CREATE DATABASE "${dbName}"`);
    process.env.DB_NAME = dbName;
    for (const script of ["scripts/migrate.mjs", "scripts/seed.mjs"])
      execFileSync(process.execPath, [script], {
        env: process.env,
        stdio: "pipe",
      });
    db = new pg.Client(connection(true));
    await db.connect();
    await db.query("SET search_path=adtis,pg_catalog");
    await db.query("UPDATE app_user SET active=true WHERE id='rafael'");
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
      method = "GET",
      body,
      key = randomUUID(),
      origin = base,
    ) {
      const r = await fetch(base + "/api" + path, {
        method,
        headers: {
          Origin: origin,
          Cookie: cookie,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (r.headers.get("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      return { status: r.status, data: await r.json() };
    }
    assert.equal((await req("/disec/methods")).status, 401);
    await req("/demo/session", "POST", { profile: "ADMIN" });
    const initial = await req("/disec/methods");
    assert.equal(initial.data.items.length, 0);
    const config = structuredClone(defaultMethod),
      activation = {
        config,
        reason: "Ativação da metodologia DISEC aprovada.",
        baseVersion: 0,
      };
    assert.equal(
      (
        await req(
          "/disec/methods",
          "POST",
          activation,
          randomUUID(),
          "https://outra.example",
        )
      ).status,
      403,
    );
    const key = randomUUID();
    assert.equal(
      (await req("/disec/methods", "POST", activation, key)).status,
      201,
    );
    assert.equal(
      (await req("/disec/methods", "POST", activation, key)).status,
      201,
    );
    assert.equal((await req("/disec/methods", "POST", activation)).status, 409);
    const invalid = structuredClone(config);
    invalid.weights.maturity = 50;
    assert.equal(
      (
        await req("/disec/methods", "POST", {
          ...activation,
          baseVersion: 1,
          config: invalid,
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await req("/disec/simulate", "POST", {
          config,
          notes: { maturity: 60, alignment: 60, readiness: 0 },
        })
      ).data.status,
      "Converter",
    );
    const a = (
      await db.query(
        "SELECT * FROM analysis WHERE state='EM_AUDITORIA' AND assigned_to='marina' LIMIT 1",
      )
    ).rows[0];
    assert.ok(a);
    const path = "/disec/analyses/" + a.id;
    let response = await req(path, "POST", {
      action: "create",
      methodVersion: 1,
    });
    assert.equal(response.status, 200);
    let row = response.data.items[0];


    // Uma avaliação em rascunho não pode ser aprovada.
    const pendingApproval = await req(
      `/disec/evaluations/${row.id}/approve`,
      "POST",
      {
        revision: row.revision,
        justification:
          "Tentativa de aprovação de uma avaliação incompleta.",
      },
    );

    assert.equal(
      pendingApproval.status,
      409,
      JSON.stringify(pendingApproval.data),
    );

    assert.equal(row.result.status, "Em avaliação");
    assert.ok(row.payload.scores.every((s) => s.value === null));
    assert.equal(
      (await req(path, "POST", { action: "create", methodVersion: 1 })).status,
      409,
    );
    const payload = {
      ...row.payload,
      scores: row.payload.scores.map((s) => ({
        ...s,
        value: 3,
        justification: "Condição estruturada conforme análise.",
        evidence: "Documento de teste, página 1.",
      })),
      primaryVertical: "V4",
      secondaryVerticals: ["V5"],
      verticalReason: "Solução de saúde para Atenção Primária.",
      interviewDate: "2026-11-05",
      participants: "Administrador e decisor",
    };
    const pending = structuredClone(payload);
    pending.scores[0].value = null;
    assert.equal(
      (
        await req(path, "POST", {
          action: "complete",
          id: row.id,
          revision: 1,
          payload: pending,
        })
      ).status,
      422,
    );
    response = await req(path, "POST", {
      action: "save",
      id: row.id,
      revision: 1,
      payload: pending,
    });
    assert.equal(response.status, 200);
    assert.equal(response.data.items[0].result.notes.maturity, null);
    assert.equal(
      (
        await req(path, "POST", {
          action: "save",
          id: row.id,
          revision: 1,
          payload,
        })
      ).status,
      409,
    );
    response = await req(path, "POST", {
      action: "complete",
      id: row.id,
      revision: 2,
      payload,
    });
    assert.equal(response.status, 200);
    row = response.data.items[0];
    assert.equal(row.result.status, "Converter");
    assert.equal(row.result.final, 60);

    // Aprovação administrativa DISEC.
    const approvalPath =
      `/disec/evaluations/${row.id}/approve`;

    const approvalBody = {
      revision: row.revision,
      justification:
        "Avaliação DISEC concluída e validada pelo administrador.",
    };

    // Administrador aprova a avaliação concluída.
    const approval = await req(
      approvalPath,
      "POST",
      approvalBody,
    );

    assert.equal(
      approval.status,
      201,
      JSON.stringify(approval.data),
    );

    assert.equal(
      approval.data.approval.approved_by,
      "marina",
    );

    // A aprovação deve aparecer no histórico.
    const approvedHistory = await req(path);

    const approvedItem =
      approvedHistory.data.items.find(
        (item) => item.id === row.id,
      );

    assert.ok(approvedItem.approved_at);
    assert.equal(
      approvedItem.approved_by,
      "marina",
    );


    // Confirma que a listagem de startups recebe
    // a avaliação DISEC oficialmente aprovada.
    const startupList = await req("/startups");

    assert.equal(
      startupList.status,
      200,
      JSON.stringify(startupList.data),
    );

    const approvedStartup = startupList.data.items.find(
      (startup) => startup.id === row.startup_id,
    );

    assert.ok(
      approvedStartup,
      "Startup não encontrada na listagem.",
    );

    assert.ok(
      approvedStartup.disecApproved,
      "A API não retornou a avaliação DISEC aprovada.",
    );

    assert.equal(
      approvedStartup.disecApproved.evaluationId,
      row.id,
    );

    assert.equal(
      approvedStartup.disecApproved.result.final,
      row.result.final,
    );

    assert.equal(
      approvedStartup.disecApproved.approvedBy,
      "marina",
    );
    const metrics = await req("/metrics");
    assert.equal(metrics.status, 200);
    assert.equal(metrics.data.published, 1);
    assert.equal(metrics.data.average, Math.round(row.result.final));
    assert.equal(metrics.data.evaluation.source, "disec-approved");
    assert.equal(metrics.data.bands.find(b => b.name === row.result.status)?.count, 1);
    assert.equal(metrics.data.bands.reduce((n, b) => n + b.count, 0), 1);

    // Uma segunda aprovação deve ser recusada.
    const duplicateApproval = await req(
      approvalPath,
      "POST",
      approvalBody,
    );

    assert.equal(
      duplicateApproval.status,
      409,
    );

    assert.equal(
      (
        await req(path, "POST", {
          action: "save",
          id: row.id,
          revision: 3,
          payload,
        })
      ).status,
      409,
    );
    await assert.rejects(
      db.query(
        "UPDATE disec_evaluation SET result=$2,revision=revision+1 WHERE id=$1",
        [row.id, { complete: true, status: "Nutrir" }],
      ),
      (e) => e.code === "23514",
    );
    const changed = structuredClone(config);
    changed.weights = { maturity: 50, alignment: 40, readiness: 10 };
    changed.thresholds.maturity = 70;
    assert.equal(
      (
        await req("/disec/methods", "POST", {
          config: changed,
          baseVersion: 1,
          reason: "Novo corte e novos pesos aprovados.",
        })
      ).status,
      201,
    );
    response = await req(path);
    assert.equal(response.data.items[0].method_version, 1);
    assert.equal(response.data.items[0].method.thresholds.maturity, 60);
    assert.equal(response.data.items[0].result.status, "Converter");
    response = await req(path, "POST", { action: "create", methodVersion: 2 });
    assert.equal(response.status, 200);
    assert.equal(response.data.items.length, 2);
    assert.equal(response.data.items[0].supersedes, row.id);
    const approach = await req("/disec/approach");
    assert.equal(approach.status, 200);
    assert.equal(
      approach.data.groups.find((g) => g.version === 1).items.length,
      1,
    );
    await req("/demo/session", "POST", { profile: "ANALISTA" });


    // Analistas não podem aprovar avaliações DISEC.
    const analystApproval = await req(
      `/disec/evaluations/${row.id}/approve`,
      "POST",
      {
        revision: row.revision,
        justification:
          "Tentativa de aprovação por um perfil sem autorização.",
      },
    );

    assert.equal(
      analystApproval.status,
      403,
      JSON.stringify(analystApproval.data),
    );

    assert.equal((await req("/disec/methods")).status, 200);
    assert.equal(
      (await req("/disec/methods", "POST", { ...activation, baseVersion: 2 }))
        .status,
      403,
    );
    assert.equal(
      (
        await req("/disec/simulate", "POST", {
          config,
          notes: { maturity: 60, alignment: 60, readiness: 60 },
        })
      ).status,
      403,
    );
    assert.equal(
      (await req(path, "POST", { action: "create", methodVersion: 2 })).status,
      403,
    );
    const audit = (
      await db.query(
        "SELECT count(*)::int n FROM audit_event WHERE action LIKE 'DISEC_%'",
      )
    ).rows[0].n;
    assert.ok(audit >= 5);
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (pool) await pool.end();
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await root.end();
  }
});
