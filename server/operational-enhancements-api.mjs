import { transaction, mutation, shape, text, event } from "./repository.mjs";
import { authorizeRoute } from "./authorization.mjs";
import { insist, DomainError } from "./domain.mjs";
import { PRAZOS_PADRAO, validarPrazos } from "../shared/prazos.mjs";
import { montarDevolutiva } from "../shared/devolutiva.mjs";
import { agregadoMotivos } from "../shared/motivos-saida.mjs";
import { montarPrevisaoMeta4 } from "../shared/meta4-previsao.mjs";

const UUID_RE = /^[a-f0-9-]{36}$/i;
const PUBLIC_EVIDENCES_RX = /^\/api\/startups\/([a-f0-9-]{36})\/public-evidences$/;
const PUBLIC_EVIDENCE_DECIDE_RX = /^\/api\/public-evidences\/([a-f0-9-]{36})\/decide$/;
const SLA_CONFIG_PATH = "/api/analysis-flow/sla-config";
const DEVOLUTIVA_RX = /^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva$/;
const DEVOLUTIVA_APPROVE_RX = /^\/api\/analyses\/([a-f0-9-]{36})\/devolutiva\/approve$/;
const EXIT_REASONS_PATH = "/api/analytics/exit-reasons";
const META4_TARGETS_PATH = "/api/analytics/meta4-targets";
const META4_FORECAST_PATH = "/api/analytics/meta4-forecast";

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
        const row = (await c.query("SELECT versao, dias, updated_by, updated_at FROM adtis.stage_sla_config WHERE id=1")).rows[0];
        let config = PRAZOS_PADRAO;
        try {
          if (row) config = validarPrazos({ versao: Number(row.versao), dias: row.dias });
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
