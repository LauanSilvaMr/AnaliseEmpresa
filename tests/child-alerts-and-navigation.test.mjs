import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { ChildAlertsService, createAnalyticsHandler } from "../server/analytics/bundle.mjs";
import { routeContract } from "../server/authorization.mjs";

function makeReq({ method = "GET", url = "/", body, headers = {} } = {}) {
  const payload =
    body === undefined ? [] : [Buffer.from(typeof body === "string" ? body : JSON.stringify(body))];
  const req = Readable.from(payload);
  req.method = method;
  req.url = url;
  req.headers = { ...headers };
  req.setTimeout = () => req;
  return req;
}

function makeRes() {
  let statusCode = 200;
  const chunks = [];
  return {
    setTimeout() { return this; },
    writeHead(status) { statusCode = status; },
    write(chunk) { chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); },
    end(chunk) { if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); },
    get statusCode() { return statusCode; },
    json() { return JSON.parse(Buffer.concat(chunks).toString("utf8")); },
  };
}

test("Contrato centralizado de navegação (shared/navigationContract.ts) preserva 8 rotas únicas e abas horizontais", async () => {
  const src = await readFile(new URL("../shared/navigationContract.ts", import.meta.url), "utf8");
  const ids = [
    ...src.matchAll(
      /id:\s*'(visao|analises|pessoas|ranking|acompanhamento|diagnostico|analytics|administracao)'/g,
    ),
  ].map((m) => m[1]);
  assert.deepEqual(ids, [
    "visao",
    "analises",
    "pessoas",
    "ranking",
    "acompanhamento",
    "diagnostico",
    "analytics",
    "administracao",
  ]);
  assert.ok(src.includes("global_analytics"));
  assert.ok(src.includes("child_diagnostics"));
  assert.ok(src.includes("people_governance"));
  assert.ok(src.includes("admin_disec"));
});

test("Alertas do Sistema Filho: criação deduplicada, leitura, mudança de status e auditoria", async () => {
  const analytics = createAnalyticsHandler();
  const actor = { id: "sa-alerts", login: "superadmin@adtis.org.br" };
  try {
    const dedup = `DIAGNOSTICO_CONCLUIDO:inst-1:p-${Date.now()}`;
    const c1 = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-alerts",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/child-alerts",
        body: {
          alertType: "DIAGNOSTICO_CONCLUIDO",
          dedupKey: dedup,
          instanceId: "inst-1",
          personId: "11111111-1111-4111-8111-111111111111",
          organizationName: "Empresa Teste Filho",
          externalLevel: "Maduro",
          priority: "alta",
          notes: "Concluiu etapa 5.",
        },
      }),
      res: c1,
      actor,
    });
    assert.equal(c1.statusCode, 201);
    assert.equal(c1.json().created, true);
    const alertId = c1.json().alert.alert_id;

    // Envio repetido com mesma dedupKey não duplica
    const c2 = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-alerts",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/child-alerts",
        body: {
          alertType: "DIAGNOSTICO_CONCLUIDO",
          dedupKey: dedup,
          instanceId: "inst-1",
        },
      }),
      res: c2,
      actor,
    });
    assert.equal(c2.statusCode, 200);
    assert.equal(c2.json().created, false);
    assert.equal(c2.json().alert.alert_id, alertId);

    // Marcar como lido
    const readRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/child-alerts/${alertId}/read`,
      req: makeReq({ method: "POST", url: `/api/analytics/child-alerts/${alertId}/read` }),
      res: readRes,
      actor,
    });
    assert.equal(readRes.statusCode, 200);
    assert.equal(readRes.json().alert.status, "LIDO");
    assert.ok(readRes.json().alert.read_at);

    // Atualizar status para RESOLVIDO
    const stRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/child-alerts/${alertId}/status`,
      req: makeReq({
        method: "POST",
        url: `/api/analytics/child-alerts/${alertId}/status`,
        body: { status: "RESOLVIDO", ownerId: "analista@adtis.org.br", notes: "Contato realizado." },
      }),
      res: stRes,
      actor,
    });
    assert.equal(stRes.statusCode, 200);
    assert.equal(stRes.json().alert.status, "RESOLVIDO");
    assert.ok(analytics.store.auditLogs.some((a) => a.action === "child_alert_status_updated"));
  } finally {
    await analytics.close();
  }
});

test("Live PostgreSQL 16: persistência em analytics.child_alerts, deduplicação e bloqueio de DELETE", async (t) => {
  if (process.env.ANALYTICS_LIVE_PG !== "1") {
    t.skip("Requer ANALYTICS_LIVE_PG=1 com PostgreSQL migrado (003_child_alerts).");
    return;
  }

  const { connection } = await import("../server/config.mjs");
  const pool = new pg.Pool(connection(false));
  const svc = new ChildAlertsService(pool);

  try {
    const key = `LIVE_ALERT:${crypto.randomUUID()}`;
    const first = await svc.createAlert({
      alertType: "SOLICITACAO_CONTATO",
      dedupKey: key,
      instanceId: "inst-live-pg",
      contactChannel: "WHATSAPP",
      priority: "alta",
      notes: "Teste ao vivo PostgreSQL 16.",
    });
    assert.equal(first.created, true);

    const dup = await svc.createAlert({
      alertType: "SOLICITACAO_CONTATO",
      dedupKey: key,
      instanceId: "inst-live-pg",
    });
    assert.equal(dup.created, false);
    assert.equal(dup.alert.alert_id, first.alert.alert_id);

    const read = await svc.markRead(first.alert.alert_id, "sa-live");
    assert.equal(read?.status, "LIDO");

    const updated = await svc.updateStatus(first.alert.alert_id, {
      status: "EM_ATENDIMENTO",
      ownerId: "analista@adtis.org.br",
    });
    assert.equal(updated?.status, "EM_ATENDIMENTO");

    const syncRes = await svc.syncFromCaptacao();
    assert.equal(syncRes.source, "database");

    // app_api não pode apagar alertas persistidos
    await assert.rejects(
      () => pool.query("DELETE FROM analytics.child_alerts WHERE alert_id = $1::uuid", [first.alert.alert_id]),
      (err) => err.code === "42501" || /permission denied|permissão negada/i.test(err.message),
    );
  } finally {
    await pool.end();
  }
});

test("Sistema Filho interativo (/diagnostico) existe, usa ponte segura e rota pública validada", async () => {
  const html = await readFile(new URL("../frontend/pages/sistema-filho.html", import.meta.url), "utf8");
  const syncSrc = await readFile(new URL("../frontend/src/child/adtis-sync.js", import.meta.url), "utf8");
  assert.ok(html.includes('/src/child/adtis-sync.js'));
  assert.ok(syncSrc.includes('/api/filho/public-diagnostic'));
  assert.ok(syncSrc.includes('/api/analytics/events'));
  assert.equal(syncSrc.includes('?r='), false, 'Não deve gravar nem ler token de retomada em URL');
  assert.equal(routeContract('POST /api/filho/public-diagnostic'), null);
  assert.equal(routeContract('GET /api/filho/questions'), null);
});

test("CRUD completo de perguntas do Sistema Filho (criar, listar, editar, arquivar, restaurar)", async () => {
  const analytics = createAnalyticsHandler();
  const actor = { id: "sa-crud", login: "superadmin@adtis.org.br" };
  try {
    // 1. Lista inicial possui 16 perguntas oficiais
    const listRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-questions",
      req: makeReq({ method: "GET", url: "/api/analytics/child-questions" }),
      res: listRes,
      actor,
    });
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.json().items.length, 16);

    // 2. Criar pergunta múltipla escolha customizada
    const createRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-questions",
      req: makeReq({
        method: "POST",
        url: "/api/analytics/child-questions",
        body: {
          stage: 3,
          dimension_index: 2,
          kind: "ck",
          sort_order: 99,
          prompt: "Quais controles financeiros semanais existem?",
          options: [
            ["Fluxo de caixa semanal", "Atualizar fluxo toda sexta-feira."],
            ["Conciliação bancária", "Conferir extrato bancário semanalmente."],
          ],
        },
      }),
      res: createRes,
      actor,
    });
    assert.equal(createRes.statusCode, 201);
    const createdId = createRes.json().question.question_id;

    // 3. Editar pergunta criada
    const updRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/child-questions/${createdId}`,
      req: makeReq({
        method: "PUT",
        url: `/api/analytics/child-questions/${createdId}`,
        body: { prompt: "Quais controles financeiros diários existem?" },
      }),
      res: updRes,
      actor,
    });
    assert.equal(updRes.statusCode, 200);
    assert.equal(updRes.json().question.prompt, "Quais controles financeiros diários existem?");

    // 4. Arquivar (soft-delete)
    const delRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: `/api/analytics/child-questions/${createdId}`,
      req: makeReq({ method: "DELETE", url: `/api/analytics/child-questions/${createdId}` }),
      res: delRes,
      actor,
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.json().question.active, false);

    // 5. Reset restaura as 16 ativas padrão
    const resetRes = makeRes();
    await analytics.handleProtectedAnalytics({
      path: "/api/analytics/child-questions/reset",
      req: makeReq({ method: "POST", url: "/api/analytics/child-questions/reset" }),
      res: resetRes,
      actor,
    });
    assert.equal(resetRes.statusCode, 200);
    assert.equal(resetRes.json().items.length, 16);
  } finally {
    await analytics.close();
  }
});
