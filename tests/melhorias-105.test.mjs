import { test } from "node:test";
import assert from "node:assert/strict";
import { routeContract } from "../server/authorization.mjs";
import { communicationCatalog, communicationMessage } from "../server/communication-message.mjs";
import { HourlySchedulerService } from "../server/analytics/bundle.mjs";
import { DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA } from "../shared/disec-suggestion.mjs";
import { alertasCoerencia } from "../shared/disec-coherence.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";
import { validarPrazos, PRAZOS_PADRAO } from "../shared/prazos.mjs";

const UUID1 = "11111111-1111-4111-8111-111111111111";

test("contratos de autorização 105 cobrem 4.1, 4.2, 4.3, 5.1 e 5.2 sem cair no fallback", () => {
  assert.deepEqual(routeContract(`GET /api/startups/${UUID1}/public-evidences`), {
    action: "evaluation.read",
    startupId: UUID1,
  });
  assert.deepEqual(routeContract(`POST /api/public-evidences/${UUID1}/decide`), {
    action: "evaluation.triage",
    any: true,
  });
  assert.deepEqual(routeContract("GET /api/analysis-flow/sla-config"), {
    action: "evaluation.read",
    any: true,
  });
  assert.deepEqual(routeContract("PUT /api/analysis-flow/sla-config"), {
    action: "superadmin.manage",
    global: true,
  });
  assert.deepEqual(routeContract(`GET /api/analyses/${UUID1}/devolutiva`), {
    action: "evaluation.read",
    analysisId: UUID1,
  });
  assert.deepEqual(routeContract(`POST /api/analyses/${UUID1}/devolutiva`), {
    action: "evaluation.disec.edit",
    alternatives: ["evaluation.approve", "superadmin.manage"],
    analysisId: UUID1,
  });
  assert.deepEqual(routeContract(`POST /api/analyses/${UUID1}/devolutiva/approve`), {
    action: "evaluation.approve",
    alternatives: ["superadmin.manage"],
    analysisId: UUID1,
  });
  assert.deepEqual(routeContract("GET /api/analytics/exit-reasons"), {
    action: "reports.read",
    any: true,
  });
  assert.deepEqual(routeContract("GET /api/analytics/meta4-targets"), {
    action: "reports.read",
    any: true,
  });
  assert.deepEqual(routeContract("PUT /api/analytics/meta4-targets"), {
    action: "superadmin.manage",
    global: true,
  });
});

test("catálogo de comunicação inclui DEVOLUTIVA_RESULTADO e gera mensagem válida", () => {
  const entry = communicationCatalog.find((e) => e.kind === "DEVOLUTIVA_RESULTADO");
  assert.ok(entry, "DEVOLUTIVA_RESULTADO presente no catálogo");
  assert.equal(entry.category, "DISEC");
  assert.equal(entry.version, 1);
  const msg = communicationMessage({
    kind: "DEVOLUTIVA_RESULTADO",
    metadata: {},
    origin: "https://sistema.adtis.app.br",
  });
  assert.match(msg.subject, /Devolutiva de resultado DISEC/);
  assert.equal(msg.url, "https://sistema.adtis.app.br/pages/portal-empresa.html");
});

test("agendador usa scheduler_sla_snapshot com prazos editáveis e mantém evidências públicas desligadas no resumo diário", async () => {
  const customCfg = validarPrazos({ versao: 3, dias: { DADOS: 2, N1: 3, N2: 5, PUBLICACAO: 2 } });
  const oldDate = new Date(Date.now() - 20 * 86400_000).toISOString();
  const nowIso = new Date().toISOString();
  const pool = {
    async query(sql) {
      if (sql.includes("FROM analytics.scheduled_jobs")) {
        return {
          rows: [
            { job_key: "hourly_sla_scan", name: "SLA", description: "", interval_minutes: 60, enabled: true, last_status: "IDLE", last_run_at: null, next_run_at: nowIso, last_summary: "", last_duration_ms: null, updated_by: "system", updated_at: nowIso },
            { job_key: "daily_health_digest", name: "Digest", description: "", interval_minutes: 1440, enabled: true, last_status: "IDLE", last_run_at: null, next_run_at: nowIso, last_summary: "", last_duration_ms: null, updated_by: "system", updated_at: nowIso },
          ],
        };
      }
      if (sql.includes("scheduler_sla_snapshot")) {
        return {
          rows: [
            {
              snap: {
                openCount: 2,
                overSlaCount: 1,
                config: customCfg,
                rows: [
                  { stage: 2, stage_log: { "1": oldDate }, created_at: oldDate },
                  { stage: 1, stage_log: {}, created_at: nowIso },
                ],
              },
            },
          ],
        };
      }
      return { rows: [] };
    },
  };
  const svc = new HourlySchedulerService({ pool });
  const slaRun = await svc.runJob("hourly_sla_scan", { triggerMode: "MANUAL", triggeredBy: "test" });
  assert.equal(slaRun.metrics.open_analyses, 2);
  assert.equal(slaRun.metrics.over_sla_count, 1);
  assert.equal(slaRun.metrics.late_by_stage_count, 1, "usou prazo editado para detectar atraso");

  const dailyRun = await svc.runJob("daily_health_digest", { triggerMode: "MANUAL", triggeredBy: "test" });
  assert.equal(dailyRun.metrics.public_evidence_active, false);
  assert.equal(dailyRun.metrics.public_evidence_candidates, 0);
  assert.ok(PRAZOS_PADRAO.dias.N1 > 0);
});

test("faixa de coerência DISEC e comparativo sugerida -> confirmada detectam divergência na Revisão", () => {
  const payload = {
    phase: "interview",
    primaryVertical: "V1",
    verticalFit: "direct",
    verticalReason: "Solução clínica direta no SUS.",
    scores: defaultMethod.criteria.map((c) => {
      if (c.id === "technology") {
        return {
          id: c.id,
          value: 5,
          filledBy: "analyst",
          evidence: "Comprovado",
          justification: "Pilotagem confirmada em hospital",
          suggested: { value: 2, rule: "formulario-diagnostico", version: "2026.12.1", source: "Formulário", at: "2026-12-01T00:00:00Z" },
        };
      }
      if (c.id === "regulatory") {
        return { id: c.id, value: 4, filledBy: "analyst", evidence: "Produto em validação" };
      }
      return { id: c.id, value: 3, filledBy: "analyst" };
    }),
  };
  const s = payload.scores.find((x) => x.id === "technology");
  assert.ok(Math.abs(s.value - s.suggested.value) > DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA);
  const alertas = alertasCoerencia(payload, defaultMethod, { uf: "SP" });
  assert.ok(alertas.some((a) => a.code === "COH-A4-EVID"), "coerência emite aviso COH-A4-EVID");
});
