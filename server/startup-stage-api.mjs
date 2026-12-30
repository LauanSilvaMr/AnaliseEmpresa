/**
 * Protocolos de passagem de etapa do Dash Geral de Empresas (db/091_startup_stage_protocol.sql).
 *
 *  GET  /api/startups/{id}/stage-entries   protocolos já emitidos para a empresa;
 *  POST /api/startups/{id}/stage-entries   { stage: 'TRIAGEM' | 'ACOMPANHAMENTO', reason, filters? }
 *    (TRIAGEM exige os quatro filtros de entrada DISEC Meta 4: saúde, CNPJ, decisor e integridade)
 *
 * Toda passagem é uma decisão humana justificada: o servidor exige a justificativa, confere a
 * etapa atual da empresa, gera um número de protocolo único e guarda um retrato dos dados que
 * embasaram a decisão. O protocolo não altera a análise na Central de Análise.
 */
import { transaction, mutation, shape, text, event } from "./repository.mjs";
import { documentosDoMetodo, pedidosACriar } from "../shared/fluxo-enxuto.mjs";
import { WORKFLOW_VERSION, isMetodoCompleto } from "../shared/disec-completo.mjs";
import { insist } from "./domain.mjs";
import { evaluateTriage, checkTriageFilters } from "../shared/triage.mjs";
import { etapaInicial } from "../shared/analysis-flow.mjs";
import { PHASE_PROTOCOLS, phaseProtocolNumber } from "../shared/phase-protocols.mjs";

export const STAGES = {
  TRIAGEM: { code: "TRI", label: "Triagem" },
  ACOMPANHAMENTO: { code: "ACO", label: "Acompanhamento" },
};
const route = /^\/api\/startups\/([a-f0-9-]{36})\/stage-entries$/;
const phaseRoute = /^\/api\/startups\/([a-f0-9-]{36})\/protocols$/;

export function protocolNumber(stage, year, sequence) {
  return `ADTIS-${STAGES[stage].code}-${year}-${String(sequence).padStart(6, "0")}`;
}

/**
 * Emite e registra um protocolo de fase imutável vinculado à empresa (`startup_phase_protocol`).
 * Deve rodar dentro de uma transação autenticada pelo ator da operação.
 */
export async function issuePhaseProtocol(c, { startupId, analysisId = null, phase, origin = "AUTOMATIC", summary, metadata = {}, actor, requestId }) {
  insist(Object.hasOwn(PHASE_PROTOCOLS, phase), 422, "INVALID_PHASE", "Fase do protocolo inválida.");
  insist(origin === "AUTOMATIC" || origin === "MANUAL", 422, "INVALID_ORIGIN", "Origem do protocolo inválida.");
  const cleanSummary = text(summary, "Descrição do protocolo", 2000, 3).trim();
  const meta = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : {};
  const year = Number(new Date().toLocaleString("en-CA", { timeZone: "America/Fortaleza", year: "numeric" }));
  const seq = (await c.query("SELECT nextval('adtis.startup_phase_protocol_seq') n")).rows[0].n;
  const protocol = phaseProtocolNumber(phase, year, seq);
  const row = (await c.query(
    `INSERT INTO adtis.startup_phase_protocol(startup_id, analysis_reference, phase, protocol, origin, summary, metadata, created_by)
     VALUES($1, $2, $3, $4, $5, $6, $7, identity.actor())
     RETURNING id, created_at`,
    [startupId, analysisId, phase, protocol, origin, cleanSummary, meta],
  )).rows[0];
  const createdByName = (await c.query("SELECT name FROM adtis.app_user WHERE id=$1", [actor.id])).rows[0]?.name || actor.id;
  await event(c, actor, "STARTUP_PHASE_PROTOCOL_ISSUED", startupId, requestId, null, { protocol, phase, origin, analysisId });
  return {
    id: row.id,
    startupId,
    analysisId,
    phase,
    protocol,
    origin,
    summary: cleanSummary,
    metadata: meta,
    createdAt: row.created_at,
    createdBy: actor.id,
    createdByName,
    source: "PHASE_PROTOCOL",
  };
}

/** Regras de passagem. Devolve o retrato que fica guardado junto com o protocolo. */
export function stageDecision(stage, company, filters) {
  insist(STAGES[stage], 422, "INVALID_STAGE", "Etapa inválida.");
  const entries = company.entries || [];
  insist(
    !entries.some((e) => e.stage === stage),
    409,
    "STAGE_ALREADY_ENTERED",
    stage === "TRIAGEM"
      ? "Esta empresa já foi enviada para a triagem."
      : "Esta empresa já foi enviada para acompanhamento.",
  );
  if (stage === "TRIAGEM") {
    // Empresa "zerada" (análise em EM_TRIAGEM) ou que avançou na Central antes dos protocolos (regularização).
    // Reprovada ou sem análise vigente não entra.
    insist(
      Boolean(company.analysisState),
      409,
      "STAGE_NOT_AVAILABLE",
      "A empresa precisa ter uma análise vigente (não reprovada) para entrar na triagem.",
    );
    // Primeiro requisito da triagem: CNPJ. Sem ele, a equipe entra em contato e registra o CNPJ antes.
    insist(
      company.documentType === "CNPJ",
      409,
      "CNPJ_REQUIRED",
      "Registre o CNPJ da empresa antes de liberar para a triagem.",
    );
    // Filtros de entrada (Meta 4): só libera com os quatro em "passa"; não passa / descrição pendente bloqueiam.
    let checked;
    try { checked = checkTriageFilters(filters); } catch (e) { insist(false, 422, "INVALID_TRIAGE_FILTERS", e.message); }
    insist(checked.passed, 409, "TRIAGE_FILTERS_FAILED", "Filtros de entrada não atendidos: " + checked.blocking.join("; ") + ".");
    const triage = company.documentType
      ? evaluateTriage(company.documentType, company.profile || {}, company.profile?.registry)
      : null;
    return {
      filters: checked.filters,
      analysisState: company.analysisState,
      documentType: company.documentType || null,
      intakeOrigin: company.profile?.intakeOrigin || null,
      n1: triage
        ? { status: triage.status, pendingCount: triage.pendingCount, completion: triage.completion }
        : { status: "SEM_CADASTRO_LEGAL", pendingCount: 1, completion: 0 },
    };
  }
  insist(
    entries.some((e) => e.stage === "TRIAGEM"),
    409,
    "TRIAGE_REQUIRED",
    "Envie a empresa para a triagem antes do acompanhamento.",
  );
  // Só depois da publicação: a empresa já está na área, a equipe vê tudo e decide se acompanha.
  const result = company.approvedResult;
  insist(
    result && result.complete === true && company.publishedAt,
    409,
    "PUBLICATION_REQUIRED",
    "A avaliação DISEC precisa estar confirmada e publicada antes do acompanhamento.",
  );
  return {
    analysisState: company.analysisState,
    evaluationId: company.approvedEvaluationId,
    score: Number.isFinite(Number(result.final)) ? Number(result.final) : null,
    maturity: Number.isFinite(Number(result.notes?.maturity)) ? Number(result.notes.maturity) : null,
    route: result.status || null,
    approvedAt: company.approvedAt || null,
    publishedAt: company.publishedAt,
  };
}

async function companyState(c, startupId) {
  const r = await c.query(
    `SELECT s.id, s.name,
       (SELECT a.id FROM adtis.analysis a WHERE a.startup_id=s.id AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
         ORDER BY a.updated_at DESC, a.id DESC LIMIT 1) AS analysis_id,
       (SELECT a.state FROM adtis.analysis a WHERE a.startup_id=s.id AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
         ORDER BY a.updated_at DESC, a.id DESC LIMIT 1) AS analysis_state,
       li.document_type, li.profile,
       approved.id AS approved_id, approved.result AS approved_result, approved.approved_at, approved.published_at,
       coalesce((SELECT jsonb_agg(jsonb_build_object('stage', e.stage)) FROM adtis.startup_stage_entry e
         WHERE e.startup_id=s.id), '[]') AS entries
     FROM adtis.startup s
     LEFT JOIN adtis.startup_legal_identity li ON li.startup_id=s.id
     LEFT JOIN LATERAL (
       SELECT e.id, e.result, ap.approved_at,
         (SELECT max(r.published_at) FROM workflow.result_release r WHERE r.evaluation_id=e.id) AS published_at
       FROM adtis.disec_evaluation e
       JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id
       WHERE e.startup_id=s.id AND e.completed_at IS NOT NULL AND e.result->>'complete'='true'
       ORDER BY ap.approved_at DESC, e.created_at DESC, e.id DESC LIMIT 1
     ) approved ON true
     WHERE s.id=$1 AND s.archived_at IS NULL AND s.deleted_at IS NULL`,
    [startupId],
  );
  insist(r.rowCount, 404, "NOT_FOUND", "Empresa não encontrada ou arquivada.");
  const x = r.rows[0];
  return {
    id: x.id,
    name: x.name,
    analysisId: x.analysis_id,
    analysisState: x.analysis_state,
    documentType: x.document_type,
    profile: x.profile,
    approvedEvaluationId: x.approved_id,
    approvedResult: x.approved_result,
    approvedAt: x.approved_at,
    publishedAt: x.published_at || null,
    entries: x.entries,
  };
}

const listSql = `SELECT e.id, e.stage, e.protocol, e.reason, e.snapshot, e.created_at AS "createdAt",
  e.created_by AS "createdBy", u.name AS "createdByName", e.analysis_reference AS "analysisId"
  FROM adtis.startup_stage_entry e LEFT JOIN adtis.app_user u ON u.id=e.created_by
  WHERE e.startup_id=$1 ORDER BY e.created_at, e.id`;

const listProtocolsSql = `SELECT id, phase, protocol, origin, summary, metadata, analysisId, createdAt, createdBy, createdByName, source FROM (
  SELECT e.id, e.stage AS phase, e.protocol, 'STAGE_GATE'::text AS origin, e.reason AS summary, e.snapshot AS metadata,
         e.analysis_reference AS analysisId, e.created_at AS createdAt, e.created_by AS createdBy, u.name AS createdByName,
         'STAGE_ENTRY'::text AS source
    FROM adtis.startup_stage_entry e
    LEFT JOIN adtis.app_user u ON u.id=e.created_by
   WHERE e.startup_id=$1
  UNION ALL
  SELECT p.id, p.phase, p.protocol, p.origin, p.summary, p.metadata,
         p.analysis_reference AS analysisId, p.created_at AS createdAt, p.created_by AS createdBy, u.name AS createdByName,
         'PHASE_PROTOCOL'::text AS source
    FROM adtis.startup_phase_protocol p
    LEFT JOIN adtis.app_user u ON u.id=p.created_by
   WHERE p.startup_id=$1
) combined
ORDER BY createdAt DESC, id DESC`;

async function handlePhaseProtocols({ path, req, res, actor, reply, bodyOf, requestId }, startupId) {
  if (req.method === "GET") {
    reply(res, 200, await transaction(actor, async (c) => {
      await c.query("SELECT identity.require_permission('startup.read',$1)", [startupId]);
      const exists = (await c.query("SELECT id FROM adtis.startup WHERE id=$1 AND deleted_at IS NULL", [startupId])).rowCount;
      insist(exists, 404, "NOT_FOUND", "Empresa não encontrada.");
      const rows = (await c.query(listProtocolsSql, [startupId])).rows.map((r) => ({
        id: r.id,
        phase: r.phase,
        protocol: r.protocol,
        origin: r.origin,
        summary: r.summary,
        metadata: r.metadata,
        analysisId: r.analysisid,
        createdAt: r.createdat,
        createdBy: r.createdby,
        createdByName: r.createdbyname,
        source: r.source,
      }));
      return { items: rows };
    }));
    return true;
  }
  insist(req.method === "POST", 405, "METHOD_NOT_ALLOWED", "Método não permitido.");
  const body = await bodyOf(req);
  const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
    shape(body, ["phase", "summary", "reference"]);
    const def = Object.hasOwn(PHASE_PROTOCOLS, body.phase) ? PHASE_PROTOCOLS[body.phase] : null;
    insist(def, 422, "INVALID_PHASE", "Fase do protocolo inválida.");
    insist(def.manualAllowed, 422, "INVALID_PHASE", "O protocolo de Triagem é gerado somente pela liberação oficial da triagem.");
    const summary = text(body.summary, "Descrição do protocolo", 2000, 10).trim();
    let reference = "";
    if (body.reference !== undefined && body.reference !== null && body.reference !== "") {
      insist(typeof body.reference === "string" && body.reference.trim().length <= 240, 422, "INVALID_REFERENCE", "Referência inválida (máx. 240 caracteres).");
      reference = body.reference.trim();
    }
    const company = (await c.query(
      `SELECT s.id, s.name,
         (SELECT a.id FROM adtis.analysis a WHERE a.startup_id=s.id AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
           ORDER BY a.updated_at DESC, a.id DESC LIMIT 1) AS analysis_id
         FROM adtis.startup s WHERE s.id=$1 AND s.archived_at IS NULL AND s.deleted_at IS NULL`,
      [startupId],
    )).rows[0];
    insist(company, 404, "NOT_FOUND", "Empresa não encontrada ou arquivada.");
    const data = await issuePhaseProtocol(c, {
      startupId,
      analysisId: company.analysis_id || null,
      phase: body.phase,
      origin: "MANUAL",
      summary,
      metadata: { ...(reference ? { reference } : {}), companyName: company.name },
      actor,
      requestId,
    });
    return { status: 201, data };
  });
  reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
  return true;
}

export async function handleStartupStages({ path, req, res, actor, reply, bodyOf, requestId }) {
  if (!actor.v2) return false;
  const pm = path.match(phaseRoute);
  if (pm) return handlePhaseProtocols({ path, req, res, actor, reply, bodyOf, requestId }, pm[1]);
  const m = path.match(route);
  if (!m) return false;
  const startupId = m[1];
  if (req.method === "GET") {
    reply(res, 200, await transaction(actor, async (c) => {
      await c.query("SELECT identity.require_permission('startup.read',$1)", [startupId]);
      return { items: (await c.query(listSql, [startupId])).rows };
    }));
    return true;
  }
  insist(req.method === "POST", 405, "METHOD_NOT_ALLOWED", "Método não permitido.");
  const body = await bodyOf(req);
  const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
    shape(body, ["stage", "reason", "filters"]);
    const reason = text(body.reason, "Justificativa", 2000, 20).trim();
    const company = await companyState(c, startupId);
    const snapshot = stageDecision(body.stage, company, body.filters);
    const year = Number(new Date().toLocaleString("en-CA", { timeZone: "America/Fortaleza", year: "numeric" }));
    const seq = (await c.query("SELECT nextval('adtis.startup_stage_protocol_seq') n")).rows[0].n;
    const protocol = protocolNumber(body.stage, year, seq);
    let row;
    try {
      row = (await c.query(
        `INSERT INTO adtis.startup_stage_entry(startup_id,analysis_reference,stage,protocol,reason,snapshot,created_by)
         VALUES($1,$2,$3,$4,$5,$6,identity.actor()) RETURNING id, created_at`,
        [startupId, company.analysisId, body.stage, protocol, reason, snapshot],
      )).rows[0];
    } catch (e) {
      if (e?.code === "23505") insist(false, 409, "STAGE_ALREADY_ENTERED", "Esta etapa já tem protocolo para esta empresa.");
      throw e;
    }
    if (body.stage === "TRIAGEM" && company.analysisId) {
      // Na mesma transação, a empresa entra no fluxo da Central na etapa em que está (Dados, para uma empresa
      // nova), com o responsável da análise como analista — o mesmo que a Central já propõe —, para que o
      // botão da etapa abra direto. Responsável fora da lista de analistas: fica sem analista, como antes.
      // A versão da metodologia da análise fica gravada na entrada: fluxos da versão completa (2026.12.4) exigem o
      // termo assinado em toda passagem de etapa; fluxos anteriores seguem como estavam.
      const ativo = (await c.query("SELECT config FROM adtis.disec_method ORDER BY version DESC LIMIT 1")).rows[0]?.config;
      const versaoFluxo = isMetodoCompleto(ativo) ? WORKFLOW_VERSION : null;
      await c.query(
        // 5.6 · O fluxo grava o prazo com que a análise entrou (mudanças posteriores valem só para quem entrar depois).
        `INSERT INTO adtis.analysis_flow(analysis_id,startup_id,stage,analysts,data,updated_by)
         SELECT a.id,a.startup_id,$2,
           CASE WHEN a.assigned_to IN (SELECT id FROM adtis.analysis_flow_analysts()) THEN ARRAY[a.assigned_to] ELSE '{}'::text[] END,
           coalesce((SELECT jsonb_build_object('prazos', jsonb_build_object('versao', cfg.versao, 'dias', cfg.dias)) FROM adtis.stage_sla_config cfg WHERE cfg.id=1), '{}'::jsonb) || CASE WHEN $3::text IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('workflow', $3::text) END,
           identity.actor()
         FROM adtis.analysis a WHERE a.id=$1
         ON CONFLICT (analysis_id) DO NOTHING`,
        [company.analysisId, etapaInicial(company.analysisState, Boolean(company.publishedAt)), versaoFluxo],
      );
      // 5.1 · Coleta em paralelo: a lista curta de documentos opcionais do método é pedida de uma vez
      // (workflow.document_request), sem prazo: podem chegar depois da N1, até a N2.
      const metodo = ativo;
      const existentes = (await c.query("SELECT title FROM workflow.document_request WHERE startup_id=$1", [startupId])).rows;
      for (const d of pedidosACriar(documentosDoMetodo(metodo), existentes)) {
        const r = await c.query(
          "INSERT INTO workflow.document_request(startup_id,startup_reference,analysis_id,analysis_reference,title,reason,due_at,requested_by) VALUES($1,$1,$2,$2,$3,$4,NULL,$5) RETURNING id",
          [startupId, company.analysisId, d.title, d.reason, actor.id],
        );
        await event(c, actor, "DOCUMENT_REQUESTED", r.rows[0].id, requestId);
      }
    }
    const data = { id: row.id, startupId, startupName: company.name, stage: body.stage, protocol, reason, snapshot, createdAt: row.created_at, analysisId: company.analysisId };
    await event(c, actor, body.stage === "TRIAGEM" ? "STARTUP_SENT_TO_TRIAGE" : "STARTUP_SENT_TO_FOLLOWUP", startupId, requestId, null, { protocol, stage: body.stage });
    return { status: 201, data };
  });
  reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
  return true;
}
