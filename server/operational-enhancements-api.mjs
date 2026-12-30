import { transaction, mutation, shape, text, event } from "./repository.mjs";
import { authorizeRoute } from "./authorization.mjs";
import { insist, DomainError } from "./domain.mjs";
import { PRAZOS_PADRAO, validarPrazos } from "../shared/prazos.mjs";
import { FAIXA_N2B_PADRAO, saudeDoFluxo } from "../shared/saude-fluxo.mjs";
import { montarDevolutiva } from "../shared/devolutiva.mjs";
import { agregadoMotivos } from "../shared/motivos-saida.mjs";
import { montarPrevisaoMeta4 } from "../shared/meta4-previsao.mjs";
import { MARCO_DO_RADAR, cruzarTrilhaMarcos, painelEquidade, validarMarco } from "../shared/disec-acompanhamento.mjs";
import { AMOSTRA_MAXIMA, distribuirRevisores, relatorioConcordancia, sortearAmostra, trimestreDe } from "../shared/disec-concordancia.mjs";

const UUID_RE = /^[a-f0-9-]{36}$/i;
const PUBLIC_EVIDENCES_RX = /^\/api\/startups\/([a-f0-9-]{36})\/public-evidences$/;
const PUBLIC_EVIDENCE_DECIDE_RX = /^\/api\/public-evidences\/([a-f0-9-]{36})\/decide$/;
const SLA_CONFIG_PATH = "/api/analysis-flow/sla-config";
const DEVOLUTIVA_RX = /^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva$/;
const DEVOLUTIVA_APPROVE_RX = /^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva\/approve$/;
const EXIT_REASONS_PATH = "/api/analytics/exit-reasons";
const META4_TARGETS_PATH = "/api/analytics/meta4-targets";
const META4_FORECAST_PATH = "/api/analytics/meta4-forecast";
const AGREEMENT_REPORT_PATH = "/api/analytics/disec-agreement";
const AGREEMENT_MINE_PATH = "/api/analytics/disec-agreement/mine";
const AGREEMENT_SAMPLE_PATH = "/api/analytics/disec-agreement/sample";
const AGREEMENT_ITEM_RX = /^\/api\/analytics\/disec-agreement\/([a-f0-9-]{36})$/;
const QUARTER_RE = /^\d{4}-T[1-4]$/;
const MILESTONES_RX = /^\/api\/startups\/([a-f0-9-]{36})\/milestones$/;
const OUTCOMES_PATH = "/api/analytics/disec-outcomes";
const FLOW_HEALTH_PATH = "/api/analytics/flow-health";
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Notas da segunda avaliação: { criterionId: 1..5 | null }, só critérios do método e dentro da escala. */
function lerNotasCegas(scores, method) {
  insist(scores && typeof scores === "object" && !Array.isArray(scores), 422, "INVALID_AGREEMENT_SCORES", "Informe as notas da segunda avaliação.");
  const out = {};
  for (const [id, v] of Object.entries(scores)) {
    insist((method.criteria || []).some((c) => c.id === id), 422, "INVALID_AGREEMENT_SCORES", "Critério desconhecido na segunda avaliação.");
    insist(v === null || (Number.isInteger(v) && v >= method.scaleMin && v <= method.scaleMax), 422, "INVALID_AGREEMENT_SCORES", `Nota fora da escala de ${method.scaleMin} a ${method.scaleMax}.`);
    out[id] = v;
  }
  return out;
}
const notasDoPayload = (payload) => Object.fromEntries((payload?.scores || []).map((s) => [s.id, typeof s.value === "number" ? s.value : null]));

function planoDeResultado(metodo, payload, resultado) {
  const cutMat = Number(metodo?.thresholds?.maturity ?? 60);
  const cutAli = Number(metodo?.thresholds?.alignment ?? 60);
  const p = resultado?.pillars || {};
  const mat = Number(p.maturity ?? 0);
  const ali = Number(p.alignment ?? 0);
  const status = String(resultado?.status ?? "Nutrir").toUpperCase();
  const nextTrack =
    status === "CONVERTER"
      ? null
      : status === "NUTRIR"
        ? mat >= ali
          ? "DESENVOLVER"
          : "CONECTAR"
        : "CONVERTER";
  const strongestLever =
    status === "DESENVOLVER" || (status === "NUTRIR" && mat >= ali)
      ? "maturity"
      : "alignment";
  const gapToNext = nextTrack
    ? Number(Math.max(0, strongestLever === "maturity" ? cutMat - mat : cutAli - ali).toFixed(2))
    : 0;
  const leverLabel = strongestLever === "maturity" ? "Maturidade" : "Alinhamento DISEC";
  const verticalCode = payload?.primaryVertical || "";
  return {
    next_track: nextTrack,
    gap_to_next_track: gapToNext,
    strongest_lever: strongestLever,
    action_plan_30_60_90: [
      {
        horizon: "30 dias",
        focus: `Diagnóstico de lacunas em ${leverLabel}`,
        deliverable:
          status === "CONVERTER"
            ? "Validação documental completa e matriz de evidências anexada."
            : `Plano tático para elevar ${leverLabel} até o corte de ${strongestLever === "maturity" ? cutMat : cutAli}.`,
      },
      {
        horizon: "60 dias",
        focus: verticalCode ? `Alinhamento técnico à vertical ${verticalCode}` : "Alinhamento técnico DISEC",
        deliverable: "Sessão de mentoria DISEC dedicada com comprovação de piloto ou entregas produtivas.",
      },
      {
        horizon: "90 dias",
        focus: nextTrack ? `Transição para trilha ${nextTrack}` : "Consolidação na trilha CONVERTER",
        deliverable: "Nova avaliação oficial no Ranking Geral com comparação histórica.",
      },
    ],
  };
}

function validateMeta4Targets(input) {
  insist(input && typeof input === "object" && !Array.isArray(input), 422, "INVALID_META4_TARGETS", "Informe um objeto de metas válido.");
  const entries = Object.entries(input);
  insist(entries.length <= 100, 422, "INVALID_META4_TARGETS", "Limite de chaves de metas excedido.");
  const out = {};
  for (const [k, v] of entries) {
    insist(/^(?:\d{4}-\d{2}|V[1-6]|global|mensal|verticais)$/.test(k), 422, "INVALID_META4_TARGETS", `Chave de meta não suportada: ${k}.`);
    if (k === "mensal" || k === "verticais") {
      out[k] = validateMeta4Targets(v);
    } else {
      insist(typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100000, 422, "INVALID_META4_TARGETS", `Valor de meta inválido para ${k}.`);
      out[k] = Number.isInteger(v) ? v : Number(v.toFixed(2));
    }
  }
  return out;
}

async function loadDevolutivaContext(c, analysisId) {
  const aRes = await c.query(
    `SELECT a.id, a.startup_id, s.name AS startup_name
     FROM adtis.analysis a
     JOIN adtis.startup s ON s.id=a.startup_id
     WHERE a.id=$1`,
    [analysisId],
  );
  insist(aRes.rowCount, 404, "NOT_FOUND", "Análise não encontrada.");
  const analysis = aRes.rows[0];
  const eRes = await c.query(
    `SELECT e.*, m.config AS method_config
     FROM adtis.disec_evaluation e
     JOIN adtis.disec_method m ON m.version=e.method_version
     WHERE e.analysis_id=$1
     ORDER BY e.created_at DESC
     LIMIT 1`,
    [analysisId],
  );
  const evalRow = eRes.rows[0] || null;
  const draftRes = await c.query("SELECT * FROM adtis.devolutiva_draft WHERE analysis_id=$1", [analysisId]);
  const draft = draftRes.rows[0] || null;
  const preview = evalRow
    ? montarDevolutiva({
        empresa: analysis.startup_name,
        metodo: evalRow.method_config,
        versaoMetodo: evalRow.method_version,
        payload: evalRow.payload,
        resultado: evalRow.result,
        plano: planoDeResultado(evalRow.method_config, evalRow.payload, evalRow.result),
      })
    : null;
  return { analysis, evalRow, draft, preview };
}

export async function handleOperationalEnhancements({ path, req, res, actor, requestId, reply, bodyOf }) {
  if (!actor.v2) return false;
  let m;

  // 4.1 · Evidências públicas por startup
  if ((m = path.match(PUBLIC_EVIDENCES_RX)) && req.method === "GET") {
    const startupId = m[1];
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const items = (
          await c.query(
            `SELECT id, startup_id, source, source_name, evidence_key, identifier, title, summary,
                    criteria, data_date, consulted_at, source_url, rule_name, rule_version,
                    state, decided_by, decided_at, decision_note, updated_at
             FROM adtis.public_evidence
             WHERE startup_id=$1
             ORDER BY consulted_at DESC, created_at DESC`,
            [startupId],
          )
        ).rows;
        return { items };
      }),
    );
    return true;
  }

  if ((m = path.match(PUBLIC_EVIDENCE_DECIDE_RX)) && req.method === "POST") {
    const evidenceId = m[1];
    const body = await bodyOf(req);
    const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, ["state", "note"]);
      insist(["CONFIRMADA", "DESCARTADA"].includes(body.state), 422, "INVALID_EVIDENCE_STATE", "Escolha Confirmada ou Descartada.");
      const note = body.note === undefined || body.note === null ? null : text(String(body.note), "Observação", 500, 0) || null;
      const curRes = await c.query("SELECT * FROM adtis.public_evidence WHERE id=$1 FOR UPDATE", [evidenceId]);
      insist(curRes.rowCount, 404, "NOT_FOUND", "Evidência pública não encontrada.");
      const cur = curRes.rows[0];
      await c.query("SELECT identity.require_permission('evaluation.triage', $1)", [cur.startup_id]);
      const updated = (
        await c.query(
          `UPDATE adtis.public_evidence
           SET state=$2, decided_by=identity.actor(), decided_at=now(), decision_note=$3, updated_at=now()
           WHERE id=$1
           RETURNING id, startup_id, source, source_name, evidence_key, identifier, title, summary,
                     criteria, data_date, consulted_at, source_url, rule_name, rule_version,
                     state, decided_by, decided_at, decision_note, updated_at`,
          [evidenceId, body.state, note],
        )
      ).rows[0];
      await event(
        c,
        actor,
        `PUBLIC_EVIDENCE_${body.state}`,
        cur.startup_id,
        requestId,
        { id: evidenceId, state: cur.state },
        { id: evidenceId, state: body.state, source: cur.source },
      );
      return { status: 200, data: { item: updated } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  // 4.2 · Prazos editáveis pelo Superadmin + pendências por startup para Minha Fila
  if (path === SLA_CONFIG_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const row = (await c.query("SELECT versao, dias, updated_by, updated_at, to_jsonb(cfg)->'anterior' AS anterior FROM adtis.stage_sla_config cfg WHERE id=1")).rows[0];
        let config = PRAZOS_PADRAO;
        try {
          if (row) config = validarPrazos({ versao: Number(row.versao), dias: row.dias });
        } catch {}
        // 5.6 · Prazo anterior (fluxos sem data.prazos entraram antes da 2026.12.2 e mantêm esse prazo).
        try {
          if (row?.anterior) config = { ...config, anterior: validarPrazos(row.anterior) };
        } catch {}
        let pendingEvidencesByStartup = {};
        try {
          const evRows = (
            await c.query(
              "SELECT startup_id, count(*)::int AS pending FROM adtis.public_evidence WHERE state='SUGERIDA' GROUP BY startup_id",
            )
          ).rows;
          pendingEvidencesByStartup = Object.fromEntries(evRows.map((r) => [r.startup_id, Number(r.pending)]));
        } catch {}
        return { config, updatedAt: row?.updated_at ?? null, pendingEvidencesByStartup };
      }),
    );
    return true;
  }

  if (path === SLA_CONFIG_PATH && (req.method === "PUT" || req.method === "POST")) {
    const body = await bodyOf(req);
    const result = await mutation(actor, `${req.method} ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      let valid;
      try {
        valid = validarPrazos(body);
      } catch (err) {
        throw new DomainError(422, "INVALID_SLA_CONFIG", err.message);
      }
      const saved = (
        await c.query(
          `UPDATE adtis.stage_sla_config
           SET versao=$1, dias=$2::jsonb, updated_by=identity.actor(), updated_at=now()
           WHERE id=1
           RETURNING versao, dias, updated_by, updated_at`,
          [valid.versao, JSON.stringify(valid.dias)],
        )
      ).rows[0];
      await event(c, actor, "STAGE_SLA_UPDATED", "stage_sla_config", requestId, null, valid);
      return { status: 200, data: { config: { versao: Number(saved.versao), dias: saved.dias }, updatedAt: saved.updated_at } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  // 5.1 · Rascunho e aprovação da devolutiva DISEC
  if ((m = path.match(DEVOLUTIVA_RX)) && req.method === "GET") {
    const analysisId = m[1];
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const { draft, preview } = await loadDevolutivaContext(c, analysisId);
        return { draft, preview };
      }),
    );
    return true;
  }

  if ((m = path.match(DEVOLUTIVA_RX)) && req.method === "POST") {
    const analysisId = m[1];
    const body = await bodyOf(req);
    const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, ["title", "sections", "bodyText", "plano"]);
      const { analysis, evalRow, preview } = await loadDevolutivaContext(c, analysisId);
      insist(evalRow, 422, "DISEC_EVALUATION_REQUIRED", "É necessário registrar a avaliação DISEC antes de gerar a devolutiva.");
      const base = body.plano
        ? montarDevolutiva({
            empresa: analysis.startup_name,
            metodo: evalRow.method_config,
            versaoMetodo: evalRow.method_version,
            payload: evalRow.payload,
            resultado: evalRow.result,
            plano: body.plano,
          })
        : preview;
      const title = body.title !== undefined ? text(body.title, "Título da devolutiva", 200, 3) : base.titulo;
      const sections = body.sections !== undefined ? body.sections : base.secoes;
      insist(Array.isArray(sections), 422, "INVALID_DEVOLUTIVA", "Seções da devolutiva inválidas.");
      const bodyText = body.bodyText !== undefined ? text(body.bodyText, "Texto da devolutiva", 30000, 10) : base.texto;
      const saved = (
        await c.query(
          `INSERT INTO adtis.devolutiva_draft(analysis_id, startup_id, version, title, sections, body_text, state, prepared_by)
           VALUES($1, $2, 1, $3, $4::jsonb, $5, 'RASCUNHO', identity.actor())
           ON CONFLICT(analysis_id) DO UPDATE
             SET title=EXCLUDED.title, sections=EXCLUDED.sections, body_text=EXCLUDED.body_text,
                 state='RASCUNHO', approved_by=NULL, approved_at=NULL,
                 revision=adtis.devolutiva_draft.revision+1, updated_at=now()
           RETURNING *`,
          [analysisId, analysis.startup_id, title, JSON.stringify(sections), bodyText],
        )
      ).rows[0];
      await event(c, actor, "DEVOLUTIVA_SAVED", analysisId, requestId, null, { state: saved.state, revision: saved.revision });
      return { status: 200, data: { draft: saved } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  if ((m = path.match(DEVOLUTIVA_APPROVE_RX)) && req.method === "POST") {
    const analysisId = m[1];
    const body = await bodyOf(req);
    const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, []);
      const row = (await c.query("SELECT identity.approve_devolutiva($1, $2::uuid) AS draft", [analysisId, UUID_RE.test(requestId || "") ? requestId : "00000000-0000-4000-8000-000000000000"])).rows[0];
      await event(c, actor, "DEVOLUTIVA_APPROVED", analysisId, requestId, null, { state: "APROVADA" });
      return { status: 200, data: { draft: row.draft } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  // 5.2 · Relatório agregado de motivos de não seguimento (supressão < 5; sem texto livre)
  if (path === EXIT_REASONS_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const rows = (
          await c.query(
            `SELECT exit_reason_code AS motivo, coalesce(nullif(trim(sector), ''), 'SEM_VERTICAL') AS vertical
             FROM adtis.startup
             WHERE exit_reason_code IS NOT NULL`,
          )
        ).rows;
        return agregadoMotivos(rows);
      }),
    );
    return true;
  }

  // 1.2 · Previsão da Meta 4 e mapa de lacunas (leitura; conta aberta em shared/meta4-previsao.mjs)
  if (path === META4_FORECAST_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        // Admissão = resultado DISEC publicado (uma por startup, a primeira publicação).
        const publicacoes = (
          await c.query(
            `SELECT min(published_at) AS published_at FROM workflow.result_release
             WHERE startup_id IS NOT NULL GROUP BY startup_id`,
          )
        ).rows.map((r) => new Date(r.published_at).toISOString());
        // Vertical: a da avaliação DISEC mais recente; sem avaliação, a sugerida na captação.
        const linhas = (
          await c.query(
            `SELECT f.stage AS etapa,
                    coalesce(nullif((SELECT e.payload->>'primaryVertical' FROM adtis.disec_evaluation e
                                      WHERE e.analysis_id=f.analysis_id ORDER BY e.created_at DESC, e.id DESC LIMIT 1), ''),
                             li.profile->'childOrigin'->'pontuacao'->'vertical'->>'codigo', 'VERIFICAR') AS vertical
               FROM adtis.analysis_flow f
               JOIN adtis.startup s ON s.id=f.startup_id AND s.archived_at IS NULL
               LEFT JOIN adtis.startup_legal_identity li ON li.startup_id=f.startup_id`,
          )
        ).rows.map((r) => ({ etapa: Number(r.etapa), vertical: r.vertical }));
        const targets = (await c.query("SELECT targets FROM adtis.meta4_targets WHERE id=1")).rows[0]?.targets ?? {};
        return montarPrevisaoMeta4({ publicacoes, linhas, targets, hoje: new Date() });
      }),
    );
    return true;
  }

  // 2.6 · Concordância entre analistas: amostra às cegas (Superadmin), segunda avaliação e relatório.
  if (path === AGREEMENT_MINE_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        // Às cegas: só nome da empresa e critérios do método; nunca as notas da primeira avaliação.
        const rows = (await c.query("SELECT * FROM adtis.disec_agreement_mine()")).rows;
        return {
          items: rows.map((r) => ({
            id: r.id, quarter: r.quarter, startupName: r.startup_name, scores: r.scores, submittedAt: r.submitted_at,
            scaleMin: r.method.scaleMin, scaleMax: r.method.scaleMax,
            criteria: (r.method.criteria || []).map((k) => ({ id: k.id, code: k.code, name: k.name, question: k.question, anchors: k.anchors })),
          })),
        };
      }),
    );
    return true;
  }

  if (path === AGREEMENT_SAMPLE_PATH && req.method === "POST") {
    const body = await bodyOf(req);
    const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, ["size", "reviewers", "quarter"]);
      const quarter = body.quarter ?? trimestreDe(new Date());
      insist(QUARTER_RE.test(quarter), 422, "INVALID_QUARTER", "Trimestre inválido (ex.: 2026-T4).");
      insist(Number.isInteger(body.size) && body.size >= 1 && body.size <= AMOSTRA_MAXIMA, 422, "INVALID_SAMPLE", `Amostra de 1 a ${AMOSTRA_MAXIMA} avaliações.`);
      insist(Array.isArray(body.reviewers) && body.reviewers.length >= 1 && body.reviewers.length <= 50 && body.reviewers.every((r) => typeof r === "string" && r.length <= 80), 422, "INVALID_REVIEWERS", "Escolha os segundos analistas.");
      const reviewers = [...new Set(body.reviewers)];
      const known = (await c.query("SELECT id FROM adtis.app_user WHERE id = ANY($1::text[]) AND active", [reviewers])).rows.map((r) => r.id);
      insist(known.length === reviewers.length, 422, "INVALID_REVIEWERS", "Segundo analista desconhecido ou inativo.");
      // Avaliações concluídas e vigentes (a mais recente da análise), de empresas ativas, ainda fora da amostra do trimestre.
      const elegiveis = (await c.query(
        `SELECT e.id, e.evaluator FROM adtis.disec_evaluation e
         JOIN adtis.startup s ON s.id=e.startup_id AND s.archived_at IS NULL AND s.deleted_at IS NULL
         WHERE e.completed_at IS NOT NULL AND (e.result->>'complete')::boolean IS TRUE
           AND NOT EXISTS(SELECT 1 FROM adtis.disec_evaluation n WHERE n.analysis_id=e.analysis_id AND (n.created_at,n.id)>(e.created_at,e.id))
           AND NOT EXISTS(SELECT 1 FROM adtis.disec_agreement_review r WHERE r.evaluation_id=e.id AND r.quarter=$1)`,
        [quarter],
      )).rows;
      const ja = Number((await c.query("SELECT count(*) n FROM adtis.disec_agreement_review WHERE quarter=$1", [quarter])).rows[0].n);
      const seed = `${quarter}:${ja}`;
      const sorteadas = new Set(sortearAmostra(elegiveis.map((e) => e.id), body.size, seed));
      const itens = distribuirRevisores(elegiveis.filter((e) => sorteadas.has(e.id)).sort((a, b) => a.id.localeCompare(b.id)).map((e) => ({ evaluationId: e.id, evaluator: e.evaluator })), reviewers);
      for (const it of itens)
        await c.query(
          "INSERT INTO adtis.disec_agreement_review(evaluation_id,quarter,reviewer,seed,created_by) VALUES($1,$2,$3,$4,identity.actor())",
          [it.evaluationId, quarter, it.reviewer, seed],
        );
      await event(c, actor, "DISEC_AGREEMENT_SAMPLED", "disec_agreement_review", requestId, null, { quarter, seed, size: itens.length });
      return { status: 201, data: { quarter, seed, sampled: itens.length, eligible: elegiveis.length } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  const agreementItem = path.match(AGREEMENT_ITEM_RX);
  if (agreementItem && req.method === "POST") {
    const body = await bodyOf(req);
    const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, ["scores", "submit"]);
      insist(body.submit === undefined || typeof body.submit === "boolean", 422, "INVALID_AGREEMENT_SCORES", "Envio inválido.");
      const row = (await c.query("SELECT id, submitted_at, method FROM adtis.disec_agreement_mine() WHERE id=$1", [agreementItem[1]])).rows[0];
      insist(row, 404, "NOT_FOUND", "Segunda avaliação não encontrada.");
      insist(!row.submitted_at, 409, "AGREEMENT_SUBMITTED", "Esta segunda avaliação já foi enviada.");
      const scores = lerNotasCegas(body.scores, row.method);
      if (body.submit === true)
        insist(Object.values(scores).some((v) => v !== null), 422, "INVALID_AGREEMENT_SCORES", "Dê ao menos uma nota antes de enviar.");
      const saved = (await c.query(
        `UPDATE adtis.disec_agreement_review SET scores=$2::jsonb, submitted_at=CASE WHEN $3 THEN now() END, updated_at=now()
         WHERE id=$1 RETURNING id, scores, submitted_at`,
        [row.id, JSON.stringify(scores), body.submit === true],
      )).rows[0];
      if (body.submit === true) await event(c, actor, "DISEC_AGREEMENT_SUBMITTED", saved.id, requestId, null, { criteria: Object.keys(scores).length });
      return { status: 200, data: { id: saved.id, scores: saved.scores, submittedAt: saved.submitted_at } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  if (path === AGREEMENT_REPORT_PATH && req.method === "GET") {
    const quarter = new URL(req.url, "http://localhost").searchParams.get("quarter") || trimestreDe(new Date());
    insist(QUARTER_RE.test(quarter), 422, "INVALID_QUARTER", "Trimestre inválido (ex.: 2026-T4).");
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const rows = (await c.query(
          `SELECT r.id, r.reviewer, r.scores, r.submitted_at, e.evaluator, e.payload, e.method_version, m.config AS method, s.name AS startup_name
           FROM adtis.disec_agreement_review r
           JOIN adtis.disec_evaluation e ON e.id=r.evaluation_id
           JOIN adtis.disec_method m ON m.version=e.method_version
           JOIN adtis.startup s ON s.id=e.startup_id
           WHERE r.quarter=$1 ORDER BY r.created_at`,
          [quarter],
        )).rows;
        const enviadas = rows.filter((r) => r.submitted_at);
        const metodo = enviadas.reduce((a, r) => (!a || r.method_version > a.v ? { v: r.method_version, m: r.method } : a), null)?.m ?? rows[0]?.method ?? { criteria: [] };
        // Só leitura: nenhuma nota publicada é alterada por este relatório.
        return {
          quarter,
          total: rows.length,
          enviadas: enviadas.length,
          itens: rows.map((r) => ({ id: r.id, startupName: r.startup_name, reviewer: r.reviewer, submittedAt: r.submitted_at })),
          relatorio: relatorioConcordancia(enviadas.map((r) => ({ primeira: notasDoPayload(r.payload), segunda: r.scores })), metodo),
        };
      }),
    );
    return true;
  }

  // 2.7 · Marcos depois da avaliação (equipe) e relatório trilha × marcos + painel de equidade.
  const milestones = path.match(MILESTONES_RX);
  if (milestones && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const equipe = (await c.query(
          "SELECT id, kind, occurred_on::text AS occurred_on, source, created_at FROM adtis.startup_milestone WHERE startup_id=$1 ORDER BY occurred_on DESC, created_at DESC",
          [milestones[1]],
        )).rows.map((r) => ({ ...r, origin: "EQUIPE" }));
        const radar = (await c.query(
          "SELECT id, source, identifier, data_date, decided_at FROM adtis.public_evidence WHERE startup_id=$1 AND state='CONFIRMADA' ORDER BY decided_at DESC",
          [milestones[1]],
        )).rows
          .filter((r) => MARCO_DO_RADAR[r.source])
          .map((r) => ({ id: r.id, kind: MARCO_DO_RADAR[r.source], occurred_on: DATA_ISO.test(r.data_date ?? "") ? r.data_date : new Date(r.decided_at).toISOString().slice(0, 10), source: `${r.source} · ${r.identifier}`, origin: "RADAR" }));
        return { items: [...equipe, ...radar] };
      }),
    );
    return true;
  }
  if (milestones && req.method === "POST") {
    const body = await bodyOf(req);
    const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, ["kind", "occurredOn", "source"]);
      let marco;
      try { marco = validarMarco(body); } catch (e) { insist(false, 422, e.code || "INVALID_MILESTONE", e.message); }
      const row = (await c.query(
        "INSERT INTO adtis.startup_milestone(startup_id,kind,occurred_on,source,created_by) VALUES($1,$2,$3,$4,identity.actor()) RETURNING id, kind, occurred_on::text AS occurred_on, source",
        [milestones[1], marco.kind, marco.occurredOn, marco.source],
      )).rows[0];
      await event(c, actor, "STARTUP_MILESTONE_RECORDED", milestones[1], requestId, null, { kind: marco.kind, occurredOn: marco.occurredOn });
      return { status: 201, data: { ...row, origin: "EQUIPE" } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }
  // 5.7 · Saúde do fluxo: só contagens e médias; grupos com menos de 5 aparecem como "menos de 5".
  if (path === FLOW_HEALTH_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const linhas = (await c.query(
          `SELECT f.stage, f.stage_log, f.created_at, f.data, (s.archived_at IS NOT NULL) AS arquivada
             FROM adtis.analysis_flow f JOIN adtis.startup s ON s.id=f.startup_id
            WHERE s.deleted_at IS NULL`,
        )).rows.map((r) => ({ stage: Number(r.stage), stage_log: r.stage_log, created_at: new Date(r.created_at).toISOString(), data: r.data, arquivada: r.arquivada }));
        const cfg = (await c.query("SELECT versao, dias, to_jsonb(cfg)->'anterior' AS anterior FROM adtis.stage_sla_config cfg WHERE id=1")).rows[0];
        let prazos = PRAZOS_PADRAO;
        try { if (cfg) prazos = { ...validarPrazos({ versao: Number(cfg.versao), dias: cfg.dias }), ...(cfg.anterior ? { anterior: validarPrazos(cfg.anterior) } : {}) }; } catch {}
        // Faixa de referência da N2b: configurável no método vigente (`n2bReferenceBand`), padrão 10% a 30%.
        const metodo = (await c.query("SELECT config FROM adtis.disec_method ORDER BY version DESC LIMIT 1")).rows[0]?.config;
        const faixa = Array.isArray(metodo?.n2bReferenceBand) && metodo.n2bReferenceBand.length === 2 && metodo.n2bReferenceBand.every((x) => Number.isFinite(x) && x >= 0 && x <= 100) ? metodo.n2bReferenceBand : FAIXA_N2B_PADRAO;
        return saudeDoFluxo(linhas, { hoje: new Date(), prazos, faixaN2b: faixa });
      }),
    );
    return true;
  }

  if (path === OUTCOMES_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        // Última publicação de cada empresa ativa: trilha, nota, vertical, município e porte (Dados da Central).
        const pub = (await c.query(
          `SELECT DISTINCT ON (e.startup_id) e.startup_id, e.result->>'status' AS trilha, (e.result->>'final')::float8 AS nota,
             rel.published_at, e.payload->>'primaryVertical' AS vertical,
             coalesce(nullif(f.data->'dados'->'campos'->>'municipio',''), s.city) AS municipio,
             f.data->'dados'->'campos'->>'porte' AS porte
           FROM workflow.result_release rel
           JOIN adtis.disec_evaluation e ON e.id=rel.evaluation_id
           JOIN adtis.startup s ON s.id=e.startup_id AND s.archived_at IS NULL AND s.deleted_at IS NULL
           LEFT JOIN adtis.analysis_flow f ON f.analysis_id=e.analysis_id
           ORDER BY e.startup_id, rel.published_at DESC`,
        )).rows;
        const equipe = (await c.query("SELECT startup_id, kind, occurred_on::text AS d FROM adtis.startup_milestone")).rows.map((r) => ({ startupId: r.startup_id, tipo: r.kind, data: r.d }));
        const radar = (await c.query("SELECT startup_id, source, data_date, decided_at FROM adtis.public_evidence WHERE state='CONFIRMADA'")).rows
          .filter((r) => MARCO_DO_RADAR[r.source])
          .map((r) => ({ startupId: r.startup_id, tipo: MARCO_DO_RADAR[r.source], data: DATA_ISO.test(r.data_date ?? "") ? r.data_date : r.decided_at }));
        return {
          geradoEm: new Date().toISOString(),
          cruzamento: cruzarTrilhaMarcos({ publicadas: pub.map((p) => ({ startupId: p.startup_id, trilha: p.trilha, publicadaEm: p.published_at })), marcos: [...equipe, ...radar] }),
          equidade: painelEquidade(pub.map((p) => ({ vertical: p.vertical, municipio: p.municipio, porte: p.porte, nota: p.nota, trilha: p.trilha }))),
        };
      }),
    );
    return true;
  }

  // 4.3 · Metas configuráveis de previsão (padrão vazio {})
  if (path === META4_TARGETS_PATH && req.method === "GET") {
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        await authorizeRoute(c, `GET ${path}`, {});
        const row = (await c.query("SELECT targets, updated_by, updated_at FROM adtis.meta4_targets WHERE id=1")).rows[0];
        return { targets: row?.targets ?? {}, updatedAt: row?.updated_at ?? null };
      }),
    );
    return true;
  }

  if (path === META4_TARGETS_PATH && (req.method === "PUT" || req.method === "POST")) {
    const body = await bodyOf(req);
    const result = await mutation(actor, `${req.method} ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
      shape(body, ["targets"]);
      const targets = validateMeta4Targets(body.targets);
      const saved = (
        await c.query(
          `UPDATE adtis.meta4_targets
           SET targets=$1::jsonb, updated_by=identity.actor(), updated_at=now()
           WHERE id=1
           RETURNING targets, updated_at`,
          [JSON.stringify(targets)],
        )
      ).rows[0];
      await event(c, actor, "META4_TARGETS_UPDATED", "meta4_targets", requestId, null, { keys: Object.keys(targets) });
      return { status: 200, data: { targets: saved.targets, updatedAt: saved.updated_at } };
    });
    reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
    return true;
  }

  return false;
}
