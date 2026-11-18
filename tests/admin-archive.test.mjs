/**
 * GUIA DE LEITURA — tests/admin-archive.test.mjs
 * Função: Verificações de regressão: admin exclusivo: arquivamento, restauração, concorrência, auditoria
 *   e revogação.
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
import { resolve } from "node:path";
import { connection } from "../server/config.mjs";
import { connectTestAdmin } from "./helpers/isolated-database.mjs";
await test("admin exclusivo: arquivamento, restauração, concorrência, auditoria e revogação", async () => {
  const root = await connectTestAdmin();
  const dbName = "adtis_admin_" + randomUUID().replaceAll("-", "");
  let server, pool, db;
  try {
    await root.query(`CREATE DATABASE "${dbName}"`);
    process.env.DB_NAME = dbName;
    for (const file of ["scripts/migrate.mjs", "scripts/seed.mjs"])
      execFileSync(process.execPath, [file], {
        env: process.env,
        stdio: "pipe",
      });
    db = new pg.Client(connection(true));
    await db.connect();
    await db.query("SET search_path=adtis,pg_catalog");
    const { createApp } = await import("../server/app.mjs");
    ({ pool } = await import("../server/repository.mjs"));
    process.env.NODE_ENV = "test";
    let registryState = "ATIVA",
      providerDown = false;
    server = createApp({
      frontendDirectory: resolve(import.meta.dirname, "../dist"),
      registryFetcher: async () => {
        if (providerDown) throw Error("timeout");
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              cnpj: "11222333000181",
              razao_social: "Empresa teste",
              situacao_cadastral: registryState === "ATIVA" ? 2 : 8,
              descricao_situacao_cadastral: registryState,
              cnae_fiscal: 6201501,
              municipio: "Fortaleza",
              uf: "CE",
              data_inicio_atividade: "2020-01-01",
            }),
        };
      },
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    process.env.APP_ORIGIN = new URL(base).origin;
    const page = await fetch(process.env.APP_ORIGIN);
    assert.equal(page.status, 200);
    const html = await page.text();
    const assetPath = html.match(/src="([^"]+\.js)"/)[1];
    const asset = await fetch(process.env.APP_ORIGIN + assetPath);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), /javascript/);
    assert.equal((await fetch(base + "/health")).status, 200);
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
    assert.equal((await request("/startups/archived")).status, 401);
    for (const profile of ["ANALISTA", "REVISOR", "USUÁRIO"])
      assert.equal(
        (await request("/demo/session", "POST", { profile })).status,
        403,
      );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM adtis.app_user WHERE active AND role<>'ADMIN'",
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (await request("/demo/session", "POST", { profile: "ADMIN" })).status,
      200,
    );
    const diagnostic = await request("/environment/database");
    assert.equal(diagnostic.status, 200);
    assert.equal(diagnostic.data.status, "healthy");
    assert.equal(diagnostic.data.tables.length, 13);
    assert.ok(diagnostic.data.tables.some((t) => t.name === "disec_approval"));
    assert.ok(
      diagnostic.data.tables.every(
        (t) => t.enabled && t.forced && t.owner === "app_migrator",
      ),
    );
    const { requireIsolatedDatabase } =
      await import("../server/database-status.mjs");
    await requireIsolatedDatabase(pool);
    await db.query("ALTER TABLE adtis.score DISABLE ROW LEVEL SECURITY");
    assert.equal(
      (await request("/environment/database")).data.status,
      "attention",
    );
    await assert.rejects(() => requireIsolatedDatabase(pool), /rls/);
    await db.query("ALTER TABLE adtis.score ENABLE ROW LEVEL SECURITY");
    assert.equal(
      (
        await request("/startups", "POST", {
          name: "Sem documento",
          city: "Fictícia",
          sector: "Medtech",
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request("/startups", "POST", {
          name: "CPF inválido",
          city: "Fictícia",
          sector: "Medtech",
          documentType: "CPF",
          document: "11111111111",
        })
      ).status,
      422,
    );
    assert.equal(
      (await request("/registry/cnpj", "POST", { document: "00000000000000" }))
        .status,
      422,
    );
    const lookupResponse = await request("/registry/cnpj", "POST", {
      document: "11222333000181",
    });
    assert.equal(lookupResponse.status, 200);
    assert.equal(lookupResponse.data.registry.legalName, "Empresa teste");
    assert.ok(lookupResponse.data.lookupToken);
    const foreignOrigin = await fetch(base + "/registry/cnpj", {
      method: "POST",
      headers: {
        Origin: "https://outro.example",
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ document: "11222333000181" }),
    });
    assert.equal(foreignOrigin.status, 403);
    const badFile = await request("/startups", "POST", {
      name: "Arquivo inválido",
      city: "Fortaleza, CE",
      sector: "Medtech",
      documentType: "CPF",
      document: "52998224725",
      profile: {
        supportingFiles: [
          {
            name: "teste.pdf",
            size: 10,
            type: "application/pdf",
            sha256: "inválido",
          },
        ],
      },
    });
    assert.equal(badFile.status, 422);
    assert.equal(badFile.data.code, "INVALID_FILES");
    const { lookupCompany } = await import("../server/startup-onboarding.mjs");
    const consulted = await lookupCompany(
      "11222333000181",
      "marina",
      async () => ({
        ok: true,
        text: async () =>
          JSON.stringify({
            cnpj: "11222333000181",
            razao_social: "Empresa teste",
            situacao_cadastral: 2,
            cnae_fiscal: 123,
            municipio: "Fortaleza",
            uf: "CE",
          }),
      }),
    );
    const created = await request("/startups", "POST", {
      name: "Remoção fictícia",
      lookupToken: consulted.lookupToken,
      documentType: "CNPJ",
      document: "11.222.333/0001-81",
      profile: {
        contactName: "Contato privado de teste",
        email: "interno@example.com",
        summary: "Solução fictícia para validar o cadastro e a triagem.",
        stage: "Validação",
        phone: "(85) 99999-1234",
        supportingFiles: [
          {
            name: "referencia-privada.pdf",
            size: 100,
            type: "application/pdf",
            sha256: "a".repeat(64),
          },
        ],
      },
      city: "Fortaleza, CE",
      sector: "Energias renováveis",
    });
    assert.equal(created.status, 201);
    const onboarding = (await request("/analyses/" + created.data.analysisId))
      .data.onboarding;
    assert.equal(onboarding.email, "interno@example.com");
    assert.equal(onboarding.phone, "+5585999991234");
    assert.equal(
      onboarding.supportingFiles[0].verification,
      "CLIENT_METADATA_NOT_SERVER_VERIFIED",
    );
    assert.equal(
      JSON.stringify((await request("/startups")).data).includes(
        "referencia-privada.pdf",
      ),
      false,
    );

    assert.equal(onboarding.registry.status, "ATIVA");
    assert.equal(onboarding.preTriage.requiresHumanReview, true);
    for (const path of ["/startups", "/audit-events", "/analyses"])
      assert.equal(
        JSON.stringify((await request(path)).data).includes(
          "interno@example.com",
        ),
        false,
      );

    const initialTriage = (
      await request("/analyses/" + created.data.analysisId)
    ).data;
    const triagePayload = {
      revision: initialTriage.revision,
      profile: {
        contactName: "Responsável ajustado",
        email: "ajustado@example.com",
        summary: "Solução demonstrativa com descrição completa para triagem.",
        stage: "Operação",
      },
    };
    const triageKey = randomUUID();
    const corrected = await request(
      "/analyses/" + created.data.analysisId + "/triage-save",
      "POST",
      triagePayload,
      triageKey,
    );
    assert.equal(corrected.status, 200, JSON.stringify(corrected.data));
    assert.equal(corrected.data.onboarding.contactName, "Responsável ajustado");
    assert.equal(corrected.data.revision, initialTriage.revision + 1);
    assert.equal(
      (
        await request(
          "/analyses/" + created.data.analysisId + "/triage-save",
          "POST",
          triagePayload,
          triageKey,
        )
      ).data.revision,
      corrected.data.revision,
    );
    assert.equal(
      (
        await request(
          "/analyses/" + created.data.analysisId + "/triage-save",
          "POST",
          triagePayload,
        )
      ).status,
      409,
    );
    const queued = (await request("/startups")).data.items.find(
      (s) => s.id === created.data.id,
    );
    assert.equal(queued.triageSummary.priority, "MEDIA");
    assert.equal(
      JSON.stringify((await request("/audit-events")).data).includes(
        "ajustado@example.com",
      ),
      false,
    );
    registryState = "BAIXADA";
    const blockedRefresh = await request(
      "/analyses/" + created.data.analysisId + "/triage-refresh",
      "POST",
      { revision: corrected.data.revision },
    );
    assert.equal(
      blockedRefresh.status,
      200,
      JSON.stringify(blockedRefresh.data),
    );
    assert.equal(
      blockedRefresh.data.onboarding.preTriage.status,
      "IMPEDIMENTO_CADASTRAL",
    );
    const blockedDecision = await request(
      "/analyses/" + created.data.analysisId + "/transition",
      "POST",
      {
        revision: blockedRefresh.data.revision,
        state: "EM_AUDITORIA",
        justification: "Tentativa de ignorar impedimento cadastral.",
        triage: {
          companyStatus: "ATIVA",
          legalName: "Empresa teste",
          cnae: "6201501",
        },
      },
    );
    assert.equal(blockedDecision.status, 422);
    const guardClient = await pool.connect();
    try {
      await guardClient.query("BEGIN");
      await guardClient.query(
        "SELECT set_config('adtis.actor_id','marina',true)",
      );
      await assert.rejects(
        () =>
          guardClient.query(
            "UPDATE analysis SET state='EM_AUDITORIA',triage='{\"approved\":true}' WHERE id=$1",
            [created.data.analysisId],
          ),
        (e) => e.code === "23514" && e.message.includes("Registry impediment"),
      );
      await guardClient.query("ROLLBACK");
    } finally {
      guardClient.release();
    }
    providerDown = true;
    const failure = await request(
      "/analyses/" + created.data.analysisId + "/triage-refresh",
      "POST",
      { revision: blockedRefresh.data.revision },
    );
    assert.equal(failure.status, 503);
    assert.equal(
      (await request("/analyses/" + created.data.analysisId)).data.revision,
      blockedRefresh.data.revision,
    );
    providerDown = false;
    registryState = "ATIVA";
    assert.equal(
      (
        await request(
          "/analyses/" + created.data.analysisId + "/triage-refresh",
          "POST",
          { revision: blockedRefresh.data.revision },
        )
      ).status,
      200,
    );
    const duplicate = await request("/startups", "POST", {
      name: "Duplicada",
      city: "Fictícia",
      sector: "Medtech",
      documentType: "CNPJ",
      document: "11222333000181",
    });
    assert.equal(duplicate.status, 409);
    const cpf = await request("/startups", "POST", {
      name: "CPF para teste de privacidade",
      city: "Fictícia",
      sector: "Tecnologia para apicultura",
      documentType: "CPF",
      document: "529.982.247-25",
    });
    assert.equal(cpf.status, 201);
    const bySector = (await request("/startups")).data.items;
    assert.equal(
      bySector.find((s) => s.id === created.data.id).sector,
      "Energias renováveis",
    );
    assert.equal(
      bySector.find((s) => s.id === cpf.data.id).sector,
      "Tecnologia para apicultura",
    );
    assert.equal(
      (
        await request("/startups", "POST", {
          name: "Setor inválido",
          city: "Fortaleza",
          documentType: "CNPJ",
          document: "11222333000181",
          sector: "<script>",
        })
      ).status,
      422,
    );

    const cpfAnalysis = (await request("/analyses/" + cpf.data.analysisId))
      .data;
    assert.equal(cpfAnalysis.legalIdentity.masked, "***.***.***-25");
    assert.equal(cpfAnalysis.legalIdentity.registryStatus, "NAO_CONSULTADO");
    const cpfRefresh = await request(
      "/analyses/" + cpf.data.analysisId + "/triage-refresh",
      "POST",
      { revision: cpfAnalysis.revision },
    );
    assert.equal(cpfRefresh.status, 200);
    assert.equal(
      cpfRefresh.data.onboarding.preTriage.requiresHumanReview,
      true,
    );

    const evidencePayload = {
      type: "VINCULO",
      title: "Comprovante restrito",
      reference: "Pasta privada de teste",
      status: "RECEBIDO",
      validUntil: "",
      note: "",
    };
    const evidenceKey = randomUUID();
    const addedEvidence = await request(
      "/analyses/" + cpf.data.analysisId + "/triage-evidence",
      "POST",
      {
        revision: cpfRefresh.data.revision,
        action: "add",
        evidence: evidencePayload,
      },
      evidenceKey,
    );
    assert.equal(addedEvidence.status, 200, JSON.stringify(addedEvidence.data));
    const evidenceId = addedEvidence.data.onboarding.evidence[0].id;
    const expiredEvidence = await request(
      "/analyses/" + cpf.data.analysisId + "/triage-evidence",
      "POST",
      {
        revision: addedEvidence.data.revision,
        action: "update",
        id: evidenceId,
        evidence: {
          ...evidencePayload,
          status: "VALIDADO",
          validUntil: "2020-01-01",
        },
      },
    );
    assert.equal(expiredEvidence.status, 200);
    assert.equal(
      expiredEvidence.data.onboarding.preTriage.documents.expired,
      1,
    );
    const archivedEvidence = await request(
      "/analyses/" + cpf.data.analysisId + "/triage-evidence",
      "POST",
      {
        revision: expiredEvidence.data.revision,
        action: "archive",
        id: evidenceId,
      },
    );
    assert.equal(archivedEvidence.data.onboarding.preTriage.documents.total, 0);
    const restoredEvidence = await request(
      "/analyses/" + cpf.data.analysisId + "/triage-evidence",
      "POST",
      {
        revision: archivedEvidence.data.revision,
        action: "restore",
        id: evidenceId,
      },
    );
    assert.equal(restoredEvidence.data.onboarding.preTriage.documents.total, 1);
    assert.equal(
      (
        await request(
          "/analyses/" + cpf.data.analysisId + "/triage-evidence",
          "POST",
          {
            revision: restoredEvidence.data.revision,
            action: "add",
            evidence: { ...evidencePayload, reference: "javascript:alert(1)" },
          },
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await request(
          "/analyses/" + cpf.data.analysisId + "/triage-evidence",
          "POST",
          {
            revision: cpfRefresh.data.revision,
            action: "archive",
            id: evidenceId,
          },
        )
      ).status,
      409,
    );
    assert.equal(
      JSON.stringify((await request("/audit-events")).data).includes(
        "Pasta privada de teste",
      ),
      false,
    );

    for (const path of [
      "/startups",
      "/analyses",
      "/audit-events",
      "/analyses/" + cpf.data.analysisId,
    ])
      assert.ok(
        !JSON.stringify((await request(path)).data).includes("52998224725") &&
          !JSON.stringify((await request(path)).data).includes(
            "529.982.247-25",
          ),
      );
    const legacy = (await request("/startups")).data.items.find(
      (s) =>
        s.state === "EM_TRIAGEM" &&
        s.id !== created.data.id &&
        s.id !== cpf.data.id,
    );
    const transition = {
      revision: legacy.revision,
      state: "EM_AUDITORIA",
      justification: "Triagem fictícia justificada.",
      triage: {
        companyStatus: "ATIVA",
        legalName: "Empresa fictícia",
        cnae: "Código fictício",
      },
    };
    assert.equal(
      (
        await request(
          "/analyses/" + legacy.analysisId + "/transition",
          "POST",
          transition,
        )
      ).data.code,
      "LEGAL_IDENTITY_REQUIRED",
    );
    assert.equal(
      (
        await request("/startups/" + legacy.id + "/identity", "POST", {
          documentType: "CNPJ",
          document: "12.ABC.345/01DE-35",
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await request(
          "/analyses/" + legacy.analysisId + "/transition",
          "POST",
          transition,
        )
      ).status,
      200,
    );
    const parallelInput = {
      name: "Concorrência documental",
      city: "Fictícia",
      sector: "Medtech",
      documentType: "CPF",
      document: "11144477735",
    };
    const parallel = await Promise.all([
      request("/startups", "POST", parallelInput),
      request("/startups", "POST", parallelInput),
    ]);
    assert.deepEqual(parallel.map((r) => r.status).sort(), [201, 409]);
    const id = created.data.id,
      aid = created.data.analysisId;
    let body = {
      confirmation: "Remoção fictícia",
      reason: "Arquivamento solicitado para teste.",
      revision: 0,
    };
    assert.equal(
      (
        await request(`/startups/${id}/archive`, "POST", {
          ...body,
          confirmation: "outro nome",
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request(`/startups/${id}/archive`, "POST", {
          ...body,
          revision: 99,
        })
      ).status,
      409,
    );
    const key = randomUUID();
    assert.equal(
      (await request(`/startups/${id}/archive`, "POST", body, key)).status,
      200,
    );
    assert.equal(
      (await request(`/startups/${id}/archive`, "POST", body, key)).status,
      200,
    );
    assert.ok(
      !(await request("/startups")).data.items.some((s) => s.id === id),
    );
    const archived = (await request("/startups/archived")).data.items.find(
      (s) => s.id === id,
    );
    assert.equal(archived.archiveRevision, 1);
    assert.ok(
      !(await request("/analyses")).data.items.some((a) => a.id === aid),
    );
    assert.equal(
      (
        await request(`/analyses/${aid}/comments`, "POST", {
          body: "Não pode editar arquivada.",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM adtis.analysis WHERE id=$1",
          [aid],
        )
      ).rows[0].n,
      1,
    );
    const asApp = async (actor, sql, params = []) => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('adtis.actor_id',$1,true)", [actor]);
        const r = await c.query(sql, params);
        await c.query("ROLLBACK");
        return r;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    };
    const unauthorizedStartup = randomUUID();
    await db.query(
      "INSERT INTO adtis.startup(id,name,sector,city) VALUES($1,'Outra alocação','Medtech','Fictícia')",
      [unauthorizedStartup],
    );
    await db.query(
      "INSERT INTO adtis.analysis(id,startup_id,assigned_to) VALUES($1,$2,'rafael')",
      [randomUUID(), unauthorizedStartup],
    );
    await assert.rejects(
      () =>
        asApp(
          "marina",
          "INSERT INTO startup_legal_identity(startup_id,document_type,document_value) VALUES($1,'CNPJ','04252011000110')",
          [unauthorizedStartup],
        ),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      () =>
        db.query(
          "INSERT INTO adtis.startup_legal_identity(startup_id,document_type,document_value,created_by) VALUES($1,'CPF','00000000000','marina')",
          [created.data.id],
        ),
      (e) => e.code === "23514",
    );
    await assert.rejects(() =>
      asApp("marina", "DELETE FROM startup_legal_identity"),
    );
    await assert.rejects(
      () =>
        asApp(
          "marina",
          "INSERT INTO startup(id,name,sector,city) VALUES('99999999-9999-4999-8999-999999999999','Sem identidade','Medtech','Fictícia'); SET CONSTRAINTS ALL IMMEDIATE;",
        ),
      (e) => e.code === "23514",
    );
    await assert.rejects(() =>
      asApp("marina", "ALTER TABLE adtis.startup DISABLE ROW LEVEL SECURITY"),
    );
    await assert.rejects(() => asApp("marina", "SET ROLE app_migrator"));
    await assert.rejects(() =>
      asApp("marina", "UPDATE analysis SET revision=revision+1 WHERE id=$1", [
        aid,
      ]),
    );
    await assert.rejects(() =>
      asApp("marina", "DELETE FROM startup WHERE id=$1", [id]),
    );
    await assert.rejects(() => asApp("marina", "DELETE FROM audit_event"));
    await db.query("UPDATE adtis.app_user SET active=true WHERE id='rafael'");
    assert.equal(
      (await asApp("rafael", "SELECT * FROM startup WHERE id=$1", [id]))
        .rowCount,
      0,
    );
    assert.equal(
      (
        await asApp(
          "rafael",
          "UPDATE startup SET archived_at=NULL WHERE id=$1",
          [id],
        )
      ).rowCount,
      0,
    );
    await db.query("UPDATE adtis.app_user SET active=false WHERE id='rafael'");
    assert.equal(
      (await request(`/startups/${id}/restore`, "POST", body)).status,
      409,
    );
    assert.equal(
      (
        await request(`/startups/${id}/restore`, "POST", {
          ...body,
          revision: 1,
        })
      ).status,
      200,
    );
    assert.ok((await request("/startups")).data.items.some((s) => s.id === id));
    // The database clock determines the deadline, independently of a browser or worker.
    await db.query(
      "UPDATE adtis.startup SET archived_at=now()-interval '30 days'+interval '1 hour',archive_revision=3 WHERE id=$1",
      [id],
    );
    assert.ok(
      (await request("/startups/archived")).data.items.some((s) => s.id === id),
    );
    assert.ok(
      !(await request("/startups/vault")).data.items.some((s) => s.id === id),
    );
    await db.query(
      "UPDATE adtis.startup SET archived_at=now()-interval '30 days' WHERE id=$1",
      [id],
    );
    assert.ok(
      !(await request("/startups/archived")).data.items.some(
        (s) => s.id === id,
      ),
    );
    const stored = (await request("/startups/vault")).data.items.find(
      (s) => s.id === id,
    );
    assert.equal(stored.storageState, "VAULT");
    assert.equal(
      (
        await request(`/startups/${id}/restore`, "POST", {
          ...body,
          revision: 3,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(`/startups/${id}/restore-vault`, "POST", {
          ...body,
          revision: 3,
        })
      ).status,
      200,
    );
    assert.ok((await request("/startups")).data.items.some((s) => s.id === id));
    assert.equal(
      (await request("/startups/vault")).data.items.some((s) => s.id === id),
      false,
    );
    const events = (await request("/audit-events")).data.items;
    assert.equal(
      events.filter((e) => e.action === "STARTUP_ARCHIVED" && e.target === id)
        .length,
      1,
    );
    assert.equal(
      events.filter((e) => e.action === "STARTUP_RESTORED" && e.target === id)
        .length,
      1,
    );
    // Trash expires into a read-only vault; retained identities do not block a fresh lifecycle.
    const retainedId = cpf.data.id;
    const retainedName = "CPF para teste de privacidade";
    const lifecycleBody = (revision) => ({
      confirmation: retainedName,
      reason: "Teste de ciclo de retenção e recadastro.",
      revision,
    });
    const trashKey = randomUUID();
    assert.equal(
      (
        await request(
          `/startups/${retainedId}/delete`,
          "POST",
          lifecycleBody(0),
          trashKey,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          `/startups/${retainedId}/delete`,
          "POST",
          lifecycleBody(0),
          trashKey,
        )
      ).status,
      200,
    );
    assert.ok(
      (await request("/startups/trash")).data.items.some(
        (s) => s.id === retainedId,
      ),
    );
    assert.ok(
      !(await request("/startups")).data.items.some((s) => s.id === retainedId),
    );
    assert.equal(
      (
        await request(
          `/startups/${retainedId}/restore-trash`,
          "POST",
          lifecycleBody(1),
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          `/startups/${retainedId}/delete`,
          "POST",
          lifecycleBody(2),
        )
      ).status,
      200,
    );
    await db.query(
      "UPDATE adtis.startup SET deleted_at=now()-interval '15 days'+interval '1 hour' WHERE id=$1",
      [retainedId],
    );
    assert.ok(
      (await request("/startups/trash")).data.items.some(
        (s) => s.id === retainedId,
      ),
    );
    const freshInput = {
      name: "Novo ciclo independente",
      city: "Fortaleza",
      sector: "Medtech",
      documentType: "CPF",
      document: "52998224725",
    };
    assert.equal(
      (
        await db.query(
          "SELECT reserved FROM adtis.startup_legal_identity WHERE startup_id=$1",
          [retainedId],
        )
      ).rows[0].reserved,
      false,
    );
    await db.query(
      "UPDATE adtis.startup SET deleted_at=now()-interval '15 days' WHERE id=$1",
      [retainedId],
    );
    assert.ok(
      !(await request("/startups/trash")).data.items.some(
        (s) => s.id === retainedId,
      ),
    );
    assert.ok(
      (await request("/startups/vault")).data.items.some(
        (s) => s.id === retainedId && s.vaultOrigin === "DELETED",
      ),
    );
    const blockedRestore = await request(
      `/startups/${retainedId}/restore-vault`,
      "POST",
      lifecycleBody(3),
    );
    assert.equal(blockedRestore.status, 409);
    assert.equal(blockedRestore.data.code, "VAULT_READ_ONLY");
    await assert.rejects(
      () =>
        asApp(
          "marina",
          "UPDATE startup SET archived_at=NULL,deleted_at=NULL WHERE id=$1",
          [retainedId],
        ),
      (e) => e.code === "23514",
    );
    // Simulate the clock expiring without any worker updating the reservation flag.
    await db.query(
      "UPDATE adtis.startup_legal_identity SET reserved=true WHERE startup_id=$1",
      [retainedId],
    );
    const freshResults = await Promise.all([
      request("/startups", "POST", freshInput),
      request("/startups", "POST", freshInput),
    ]);
    assert.deepEqual(freshResults.map((r) => r.status).sort(), [201, 409]);
    const fresh = freshResults.find((r) => r.status === 201).data;
    assert.notEqual(fresh.id, retainedId);
    const freshAnalysis = (await request(`/analyses/${fresh.analysisId}`)).data;
    assert.equal(freshAnalysis.onboarding.evidence?.length || 0, 0);
    assert.equal(
      (
        await request(`/startups/${fresh.id}/archive`, "POST", {
          ...lifecycleBody(0),
          confirmation: freshInput.name,
        })
      ).status,
      200,
    );
    // Archived records still reserve the identity until the 30-day deadline.
    assert.equal((await request("/startups", "POST", freshInput)).status, 409);
    await db.query(
      "UPDATE adtis.startup SET archived_at=now()-interval '30 days' WHERE id=$1",
      [fresh.id],
    );
    const available = (await request("/startups/vault")).data.items;
    assert.ok(available.some((s) => s.id === fresh.id));
    assert.ok(!available.some((s) => s.id === retainedId));
    assert.equal(
      (await request(`/analyses/${cpf.data.analysisId}`)).status,
      404,
    );
    assert.equal(
      (
        await request(
          `/analyses/${cpf.data.analysisId}/triage-evidence`,
          "POST",
          {
            revision: cpfRefresh.data.revision,
            action: "add",
            evidence: evidencePayload,
          },
          evidenceKey,
        )
      ).status,
      404,
    );

    assert.equal(
      (
        await request(`/startups/${fresh.id}/restore-vault`, "POST", {
          ...lifecycleBody(1),
          confirmation: freshInput.name,
        })
      ).status,
      200,
    );
    // A superseded copy must not reappear when the current copy is recovered.
    assert.ok(
      !(await request("/startups/vault")).data.items.some((s) =>
        [retainedId, fresh.id].includes(s.id),
      ),
    );
    // The archived copy may coexist with a new active registration, but cannot be restored over it.
    assert.equal(
      (
        await request(`/startups/${fresh.id}/archive`, "POST", {
          ...lifecycleBody(2),
          confirmation: freshInput.name,
        })
      ).status,
      200,
    );
    await db.query(
      "UPDATE adtis.startup SET archived_at=now()-interval '30 days' WHERE id=$1",
      [fresh.id],
    );
    const third = await request("/startups", "POST", freshInput);
    assert.equal(third.status, 201);
    const conflict = await request(
      `/startups/${fresh.id}/restore-vault`,
      "POST",
      { ...lifecycleBody(3), confirmation: freshInput.name },
    );
    assert.equal(conflict.status, 409);
    assert.equal(conflict.data.code, "DOCUMENT_ALREADY_REGISTERED");
    await db.query("UPDATE adtis.app_user SET active=true WHERE id='rafael'");
    assert.equal(
      (
        await asApp("rafael", "SELECT * FROM analysis WHERE id=$1", [
          cpf.data.analysisId,
        ])
      ).rowCount,
      0,
    );
    assert.equal(
      (
        await asApp(
          "rafael",
          "SELECT * FROM startup_legal_identity WHERE startup_id=$1",
          [retainedId],
        )
      ).rowCount,
      0,
    );
    const accessServer = createApp({ allowTestProfiles: true });
    try {
      await new Promise((r) => accessServer.listen(0, "127.0.0.1", r));
      const accessBase = `http://127.0.0.1:${accessServer.address().port}/api`;
      const login = await fetch(accessBase + "/demo/session", {
        method: "POST",
        headers: {
          Origin: process.env.APP_ORIGIN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ profile: "ANALISTA" }),
      });
      assert.equal(login.status, 200);
      const analystCookie = login.headers.get("set-cookie").split(";")[0];
      for (const path of [
        "/startups/vault",
        "/startups/trash",
        "/startups/archived",
      ])
        assert.equal(
          (
            await fetch(accessBase + path, {
              headers: { Cookie: analystCookie },
            })
          ).status,
          403,
        );
      assert.equal(
        (
          await fetch(accessBase + `/analyses/${cpf.data.analysisId}`, {
            headers: { Cookie: analystCookie },
          })
        ).status,
        404,
      );
    } finally {
      await new Promise((r) => accessServer.close(r));
      await db.query(
        "UPDATE adtis.app_user SET active=false WHERE id='rafael'",
      );
    }
    // All original data remain stored; superseded generations are unavailable through the product.
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int n FROM adtis.startup WHERE id=ANY($1::uuid[])",
          [[retainedId, fresh.id, third.data.id]],
        )
      ).rows[0].n,
      3,
    );

    // Published examples can leave the current view without deleting their payload/history.
    const published = (await request("/startups")).data.items.find(
      (s) => s.state === "PUBLICADA",
    );
    const initial = (await request("/metrics")).data;
    assert.equal(initial.published, 0, "Fixtures legadas não são aprovações DISEC");
    assert.equal(
      (
        await request(`/startups/${published.id}/archive`, "POST", {
          confirmation: published.name,
          reason: "Retirada fictícia do acompanhamento.",
          revision: 0,
        })
      ).status,
      200,
    );
    const afterArchive = (await request("/metrics")).data;
    assert.equal(afterArchive.startups, initial.startups - 1);
    assert.equal(afterArchive.published, 0);
    await db.query("UPDATE adtis.app_user SET active=false WHERE id='marina'");
    assert.equal((await request("/startups")).status, 401);
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (pool) await pool.end();
    if (db) await db.end();
    await root.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await root.end();
  }
});
