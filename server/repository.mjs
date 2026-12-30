/**
 * GUIA DE LEITURA — server/repository.mjs
 * Função: Acesso ao banco, auditoria, idempotência e montagem das respostas de empresas e análises.
 * Efeitos: Abre transações com o usuário da operação; controla concorrência e visibilidade das cópias do
 *   Baú.
 * Manutenção: Consultas e campos retornados. Preserve isolamento, travas, revisão e proteção de
 *   respostas repetidas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { authorizeRoute } from "./authorization.mjs";
import { evaluateTriage } from "../shared/triage.mjs";
import pg from "pg";
import { randomUUID, createHash } from "node:crypto";
import { connection, isHosted } from "./config.mjs";
import { DomainError, insist, calculate, assertTransition } from "./domain.mjs";
import { legalIdentitySummary } from "./legal-identity.mjs";
export let pool = new pg.Pool(connection());
export function useDisposableDatabaseForTests(testPool) {
  if (
    process.env.NODE_ENV !== "test" ||
    !testPool.disposableProof ||
    testPool.disposableProof.network !== "none" ||
    !/^[a-f0-9]{64}$/.test(testPool.disposableProof.id)
  )
    throw Error("DISPOSABLE_TEST_POOL_REQUIRED");
  pool = testPool;
}
// Idle connection errors must not crash the API or serialize a pg Client (credentials).
pool.on("error", (error) =>
  console.error(
    JSON.stringify({
      level: "error",
      event: "DATABASE_POOL_ERROR",
      code: error.code || "UNKNOWN",
    }),
  ),
);
// Executa uma unidade de trabalho: identifica o usuário no PostgreSQL e confirma tudo ou desfaz tudo em
// caso de erro.
export async function transaction(
  actor,
  fn,
  { authorizationWrite = false } = {},
) {
  const c = await pool.connect();
  let broken = false;
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('adtis.actor_id',$1,true)", [actor.id]);
    if (actor.v2 || actor.mfaAuthenticated) {
      await c.query(
        authorizationWrite
          ? "SELECT pg_advisory_xact_lock(hashtext('adtis:authorization'))"
          : "SELECT pg_advisory_xact_lock_shared(hashtext('adtis:authorization'))",
      );
      await c.query("SELECT set_config('adtis.session_hash',$1,true)", [
        actor.sessionHash,
      ]);
      const active = await c.query("SELECT identity.actor() AS id");
      insist(
        active.rows[0]?.id === actor.id,
        401,
        "SESSION_REQUIRED",
        "Entre novamente para continuar.",
      );
    }
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    try {
      await c.query("ROLLBACK");
    } catch {
      broken = true;
    }
    throw e;
  } finally {
    c.release(broken);
  }
}
// Registra quem fez a ação e os resumos anterior/posterior. Não enviar senhas, documentos completos ou
// conteúdo privado desnecessário.
export async function audit(
  c,
  actor,
  action,
  target,
  requestId,
  before = null,
  after = null,
) {
  await c.query(
    "INSERT INTO audit_event(actor_id,role,action,target,before_data,after_data,request_id) VALUES($1,CASE WHEN $8 THEN adtis.actor_role() ELSE $2 END,$3,$4,$5,$6,$7)",
    [actor.id, actor.role, action, target, before, after, requestId, !!actor.v2],
  );
}
// Impede duplicação por repetição de requisição. A mesma chave exige o mesmo conteúdo e a consulta em
// cache respeita a visibilidade atual.
export async function mutation(actor, route, key, body, requestId, fn) {
  insist(
    typeof key === "string" &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        key,
      ),
    400,
    "IDEMPOTENCY_REQUIRED",
    "Envie uma chave Idempotency-Key UUID válida.",
  );
  const hash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return transaction(
    actor,
    async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `${actor.id}:${route}:${key}`,
      ]);
      let authorizationContext = null;
      if (actor.v2) {
        await authorizeRoute(c, route, body);
        authorizationContext = (await c.query("SELECT identity.snapshot() s"))
          .rows[0].s.activeContext;
      }
      const cached = actor.v2
        ? await c.query("SELECT (r).* FROM identity.cached_response($1,$2) r", [route, key])
        : await c.query("SELECT * FROM idempotency_record WHERE actor_id=$1 AND route=$2 AND key=$3", [actor.id, route, key]);
      if (cached.rowCount) {
        // Cached responses must not bypass current visibility or expose a replaced vault copy.
        const analysisRoute = route.match(
          / \/api\/(?:disec\/)?analyses\/([a-f0-9-]{36})(?:\/|$)/i,
        );
        const cachedData = cached.rows[0].response;
        if (actor.v2) await authorizeRoute(c, route, body, cachedData);
        if (analysisRoute) await getAnalysis(c, analysisRoute[1]);
        else if (cachedData?.startup_id && cachedData?.id)
          await getAnalysis(c, cachedData.id);
        if (actor.v2 && cached.rows[0].authorization_context)
          insist(
            JSON.stringify(cached.rows[0].authorization_context) ===
              JSON.stringify(authorizationContext),
            409,
            "IDEMPOTENCY_CONFLICT",
            "A chave pertence a outro contexto.",
          );
        insist(
          cached.rows[0].request_hash === hash,
          409,
          "IDEMPOTENCY_CONFLICT",
          "A chave já foi usada para outro conteúdo.",
        );
        return {
          status: cached.rows[0].status,
          data: cached.rows[0].response,
          replayed: true,
        };
      }
      const response = await fn(c);
      if (actor.v2)
        await c.query(
          "INSERT INTO adtis.idempotency_record(actor_id,route,key,request_hash,response,status,authorization_context) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            actor.id,
            route,
            key,
            hash,
            response.data,
            response.status,
            authorizationContext,
          ],
        );
      else
        await c.query(
          "INSERT INTO adtis.idempotency_record(actor_id,route,key,request_hash,response,status) VALUES($1,$2,$3,$4,$5,$6)",
          [actor.id, route, key, hash, response.data, response.status],
        );
      return response;
    },
    {
      authorizationWrite:
        / \/api\/enterprise\/.*(?:delegations)/.test(route) ||
        / \/api\/identity\/(?:registrations|mailbox-requests|grants|accounts|memberships|teams|analyses|startups)/.test(route) || / \/api\/captacao\/submissions\/[a-f0-9-]{36}\/convert$/.test(route) || / \/api\/portal\/startups\/[^/]+\/collaborators\//.test(route) || / \/api\/journey\/submissions\/[^/]+\/assign$/.test(route),
    },
  );
}
// Documento para listagens: CNPJ formatado (dado público da empresa); CPF mascarado.
export function displayDocument(type, value) {
  const d = String(value || "").replace(/\D/g, "");
  if (type === "CNPJ" && d.length === 14)
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (type === "CPF" && d.length === 11) return `***.***.***-${d.slice(-2)}`;
  return null;
}
// Grava auditoria e evento operacional na mesma transação. A outbox registra intenção; não significa que
// já exista entrega de notificações.
export async function event(
  c,
  actor,
  action,
  target,
  requestId,
  before,
  after,
) {
  await audit(c, actor, action, target, requestId, before, after);
  await c.query(
    "INSERT INTO outbox_event(id,event_type,target,payload) VALUES($1,$2,$3,$4)",
    [randomUUID(), action, target, { requestId }],
  );
}
// Only the newest inert lifecycle for an identity can be consulted or restored.
// Compara a última entrada no Baú; uma versão substituída não reaparece quando a mais recente é recuperada.
export const currentVaultSQL = `NOT EXISTS (
 SELECT 1 FROM startup_legal_identity own_li JOIN startup_legal_identity other_li
 ON other_li.document_type=own_li.document_type AND other_li.document_value=own_li.document_value
 JOIN startup newer ON newer.id=other_li.startup_id
 WHERE own_li.startup_id=s.id AND startup_vault_date(newer) IS NOT NULL
 AND (startup_vault_date(newer),newer.id) > (startup_vault_date(s),s.id))`;
// Lista empresas por estado de armazenamento. O Baú disponibiliza só a versão atual por documento; a
// lista ativa alimenta os indicadores.
/**
 * Empresas no estado pedido. Com central=true, só as liberadas para a triagem (protocolo TRIAGEM em
 * startup_stage_entry): toda empresa, do cadastro interno ou do formulário, começa só no Dash Empresas.
 */
// O banco da demonstração 013 precede os módulos de captação, protocolos e publicação.
export async function legacyDemo(c) {
  if (isHosted() || process.env.DEMO_MODE !== "true") return false;
  return (await c.query("SELECT count(*)=13 AND max(version)='013_admin_auth' AS legacy FROM adtis.schema_migration")).rows[0].legacy;
}

export async function startups(c, state = "ACTIVE", { central = false } = {}) {
  const legacy = await legacyDemo(c);
  const r = await c.query(legacy ? `
    SELECT s.*,startup_vault_date(s) AS vault_at,startup_storage_state(s) AS storage_state,
      a.id AS analysis_id,a.state AS analysis_state,a.revision,a.assigned_to,u.name AS assigned_name,
      a.result,a.updated_at AS analysis_updated_at,li.profile AS onboarding_private,
      li.document_type AS identity_type,li.startup_id AS identity_startup_id,li.document_value AS identity_document,
      li.created_at AS identity_created_at,creator.name AS identity_created_by_name,
      (SELECT count(*)::int FROM red_flag WHERE analysis_id=a.id AND NOT resolved) AS analysis_flags,
      d.id AS disec_approved_id,d.analysis_id AS disec_approved_analysis_id,d.result AS disec_approved_result,
      d.method_version AS disec_approved_method_version,d.approved_at AS disec_approved_at,d.approved_by AS disec_approved_by
    FROM startup s
    LEFT JOIN LATERAL (SELECT * FROM analysis WHERE startup_id=s.id ORDER BY updated_at DESC,id DESC LIMIT 1) a ON true
    LEFT JOIN app_user u ON u.id=a.assigned_to
    LEFT JOIN startup_legal_identity li ON li.startup_id=s.id
    LEFT JOIN app_user creator ON creator.id=li.created_by
    LEFT JOIN LATERAL (SELECT e.*,ap.approved_at,ap.approved_by FROM disec_evaluation e
      JOIN disec_approval ap ON ap.evaluation_id=e.id WHERE e.startup_id=s.id ORDER BY ap.approved_at DESC LIMIT 1) d ON true
    WHERE startup_storage_state(s)=$1 AND ($1 NOT IN ('TRASH','VAULT') OR ${currentVaultSQL}) AND NOT $2::boolean
    ORDER BY s.created_at,s.id` :
    `SELECT
      s.*,
      coalesce(
        s.deleted_at + interval '15 days',
        s.archived_at + interval '30 days'
      ) AS vault_at,
      startup_storage_state(s) AS storage_state,
      a.id AS analysis_id,
      a.state AS analysis_state,
      a.revision,
      a.assigned_to,
      assigned_user.name AS assigned_name,
      a.result,
      a.updated_at AS analysis_updated_at,
      li.profile AS onboarding_private,
      li.document_type AS identity_type,
      li.startup_id AS identity_startup_id,
      li.document_value AS identity_document,
      li.created_at AS identity_created_at,
      identity_creator.name AS identity_created_by_name,
      stage_entries.items AS stage_entries,
      phase_protocols.items AS phase_protocols,

      (
        SELECT count(*)::int
        FROM red_flag f
        WHERE f.analysis_id = a.id
          AND NOT f.resolved
      ) AS analysis_flags,

      approved_disec.id AS disec_approved_id,
      approved_disec.analysis_id AS disec_approved_analysis_id,
      approved_disec.published_at AS disec_approved_published_at,
      approved_disec.result AS disec_approved_result,
      approved_disec.method_version AS disec_approved_method_version,
      approved_disec.approved_at AS disec_approved_at,
      approved_disec.approved_by AS disec_approved_by,

      published_disec.id AS disec_published_id,
      published_disec.analysis_id AS disec_published_analysis_id,
      published_disec.result AS disec_published_result,
      published_disec.method_version AS disec_published_method_version,
      published_disec.vertical AS disec_published_vertical,
      published_disec.published_at AS disec_published_at,
      capture.campaign_name,
      capture.capture_stage,
      capture.capture_responsible_id,
      capture.capture_responsible_name,
      capture.interview_at,
      capture.interview_completed_at,
      operational.pending_documents,
      operational.document_due_at,
      operational.pending_revisions,
      operational.open_tasks,
      operational.task_due_at,
      operational.active_plans,
      operational.plan_owner_id,
      operational.plan_owner_name,
      operational.plan_route,
      operational.next_meeting_at,
      latest_disec.evaluation_id AS latest_disec_id,
      latest_disec.completed_at AS latest_disec_completed_at,
      latest_disec.approved_at AS latest_disec_approved_at,
      latest_disec.published_at AS latest_disec_published_at,
      stage.history AS stage_history

    FROM startup s

    LEFT JOIN LATERAL (
      SELECT *
      FROM analysis
      WHERE startup_id = s.id
      ORDER BY
        (superseded_by IS NULL) DESC,
        (state NOT IN ('SUBSTITUIDA', 'REPROVADA_TRIAGEM')) DESC,
        updated_at DESC,
        id DESC
      LIMIT 1
    ) a ON true

    -- Datas reais de entrada em cada estado da análise atual (db/089_analysis_stage_history.sql).
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('state', h.state, 'at', h.entered_at) ORDER BY h.entered_at, h.id) AS history
      FROM analysis_stage_history h
      WHERE h.analysis_id = a.id
    ) stage ON true

    LEFT JOIN app_user assigned_user
      ON assigned_user.id = a.assigned_to

    LEFT JOIN startup_legal_identity li
      ON li.startup_id = s.id

    LEFT JOIN app_user identity_creator
      ON identity_creator.id = li.created_by

    -- Protocolos de passagem de etapa do Dash Geral (db/091_startup_stage_protocol.sql).
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('stage', e.stage, 'protocol', e.protocol, 'reason', e.reason,
        'createdAt', e.created_at, 'createdBy', e.created_by, 'createdByName', creator.name, 'snapshot', e.snapshot)
        ORDER BY e.created_at, e.id) AS items
      FROM startup_stage_entry e
      LEFT JOIN app_user creator ON creator.id = e.created_by
      WHERE e.startup_id = s.id
    ) stage_entries ON true

    -- Protocolos por fase vinculados ao perfil da empresa (db/113_startup_phase_protocols.sql).
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'id', pp.id, 'phase', pp.phase, 'protocol', pp.protocol, 'origin', pp.origin,
        'summary', pp.summary, 'metadata', pp.metadata, 'analysisId', pp.analysis_reference,
        'createdAt', pp.created_at, 'createdBy', pp.created_by, 'createdByName', pcreator.name,
        'source', 'PHASE_PROTOCOL'
      ) ORDER BY pp.created_at DESC, pp.id DESC) AS items
      FROM startup_phase_protocol pp
      LEFT JOIN app_user pcreator ON pcreator.id = pp.created_by
      WHERE pp.startup_id = s.id
    ) phase_protocols ON true

    LEFT JOIN LATERAL (
      SELECT
        e.id,
        e.result,
        e.method_version,
        e.analysis_id,
        (SELECT max(release.published_at) FROM workflow.result_release release WHERE release.evaluation_id=e.id) AS published_at,
        ap.approved_at,
        ap.approved_by
      FROM disec_evaluation e
      JOIN disec_approval ap
        ON ap.evaluation_id = e.id
      WHERE e.startup_id = s.id
        AND e.completed_at IS NOT NULL
        AND e.result->>'complete' = 'true'
      ORDER BY
        ap.approved_at DESC,
        e.created_at DESC,
        e.id DESC
      LIMIT 1
    ) approved_disec ON true

    LEFT JOIN LATERAL (
      SELECT e.id,e.analysis_id,e.result,e.method_version,e.payload->>'primaryVertical' AS vertical,max(release.published_at) AS published_at
      FROM disec_evaluation e JOIN disec_approval approval ON approval.evaluation_id=e.id
      JOIN workflow.result_release release ON release.evaluation_id=e.id
      WHERE e.startup_id=s.id AND e.completed_at IS NOT NULL AND e.result->>'complete'='true'
      GROUP BY e.id ORDER BY max(release.published_at) DESC,e.created_at DESC,e.id DESC LIMIT 1
    ) published_disec ON true

    LEFT JOIN LATERAL (
      SELECT
        campaign.name AS campaign_name,
        process.stage AS capture_stage,
        process.responsible_id AS capture_responsible_id,
        responsible.name AS capture_responsible_name,
        interview.starts_at AS interview_at,
        interview.completed_at AS interview_completed_at
      FROM captacao.submission submission
      LEFT JOIN captacao.process process ON process.submission_id = submission.id
      LEFT JOIN captacao.campaign campaign ON campaign.publication_id = submission.publication_id
      LEFT JOIN app_user responsible ON responsible.id = process.responsible_id
      LEFT JOIN LATERAL (
        SELECT starts_at, completed_at
        FROM captacao.interview
        WHERE submission_id = submission.id AND booking_state IN ('SCHEDULED','CONFIRMED')
        ORDER BY starts_at DESC, id DESC
        LIMIT 1
      ) interview ON true
      WHERE submission.startup_id = s.id
      ORDER BY submission.created_at DESC, submission.id DESC
      LIMIT 1
    ) capture ON true

    LEFT JOIN LATERAL (
      SELECT
        (SELECT count(*)::int FROM workflow.document_request d
          WHERE d.startup_id=s.id AND d.state NOT IN ('APPROVED','UNLINKED')) AS pending_documents,
        (SELECT min(d.due_at) FROM workflow.document_request d
          WHERE d.startup_id=s.id AND d.state NOT IN ('APPROVED','UNLINKED')) AS document_due_at,
        (SELECT count(*)::int FROM workflow.evaluation_revision r
          WHERE r.startup_id=s.id AND r.state IN ('REQUESTED','AUTHORIZED')) AS pending_revisions,
        (SELECT count(*)::int FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id
          WHERE p.startup_id=s.id AND t.state NOT IN ('DONE','CANCELLED')) AS open_tasks,
        (SELECT min(t.due_at) FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id
          WHERE p.startup_id=s.id AND t.state NOT IN ('DONE','CANCELLED')) AS task_due_at,
        (SELECT count(*)::int FROM workflow.plan p
          WHERE p.startup_id=s.id AND p.state='ACTIVE') AS active_plans,
        (SELECT p.owner_id FROM workflow.plan p
          WHERE p.startup_id=s.id AND p.state='ACTIVE' ORDER BY p.created_at DESC,p.id DESC LIMIT 1) AS plan_owner_id,
        (SELECT u.name FROM workflow.plan p JOIN app_user u ON u.id=p.owner_id
          WHERE p.startup_id=s.id AND p.state='ACTIVE' ORDER BY p.created_at DESC,p.id DESC LIMIT 1) AS plan_owner_name,
        (SELECT p.route FROM workflow.plan p
          WHERE p.startup_id=s.id AND p.state='ACTIVE' ORDER BY p.created_at DESC,p.id DESC LIMIT 1) AS plan_route,
        (SELECT min(m.starts_at) FROM workflow.meeting m JOIN workflow.plan p ON p.id=m.plan_id
          WHERE p.startup_id=s.id AND m.state='SCHEDULED') AS next_meeting_at
    ) operational ON true

    LEFT JOIN LATERAL (
      SELECT e.id AS evaluation_id,e.completed_at,approval.approved_at,
        (SELECT max(release.published_at) FROM workflow.result_release release WHERE release.evaluation_id=e.id) AS published_at
      FROM disec_evaluation e
      LEFT JOIN disec_approval approval ON approval.evaluation_id=e.id
      WHERE e.startup_id=s.id AND e.analysis_id=a.id
      ORDER BY e.created_at DESC,e.id DESC
      LIMIT 1
    ) latest_disec ON true

    WHERE startup_storage_state(s) = $1
      AND (
        $1 NOT IN ('TRASH', 'VAULT')
        OR ${currentVaultSQL}
      )
      AND (NOT $2::boolean OR EXISTS (
        SELECT 1 FROM startup_stage_entry triage WHERE triage.startup_id = s.id AND triage.stage = 'TRIAGEM'))

    ORDER BY
      (s.payload->>'state' = 'PUBLICADA') DESC,
      (s.payload->>'index')::integer DESC NULLS LAST,
      s.created_at,
      s.id`,
    [state, central === true],
  );

  return r.rows.map((row) => {
    const dueSeverity = (value) => {
      if (!value) return "NORMAL";
      const remaining = new Date(value).getTime() - Date.now();
      if (remaining < 0) return "HIGH";
      return remaining <= 7 * 86400000 ? "ATTENTION" : "NORMAL";
    };
    const owner =
      row.capture_responsible_name || row.assigned_name || row.plan_owner_name || null;
    const ownerId =
      row.capture_responsible_id || row.assigned_to || row.plan_owner_id || null;
    const pendingItems = [];
    const addPending = (type, label, options = {}) =>
      pendingItems.push({
        id: `${row.id}:${type}:${pendingItems.length}`,
        type,
        label,
        status: options.status || "PENDING",
        severity: options.severity || dueSeverity(options.dueAt),
        blocking: options.blocking === true,
        responsible: options.responsible || owner,
        responsibleId: options.responsibleId || ownerId,
        dueAt: options.dueAt || null,
        ...(options.createdAt ? { createdAt: options.createdAt } : {}),
        route: options.route || "supervision",
      });
    if (
      row.capture_stage &&
      !["ADMITTED", "NOT_ADMITTED", "CLOSED"].includes(row.capture_stage)
    )
      addPending("CAPTURE", `Captação em ${row.capture_stage}`, {
        blocking: ["COMPLEMENT_REQUIRED", "AWAITING_DECISION"].includes(
          row.capture_stage,
        ),
      });
    if (row.interview_at && !row.interview_completed_at)
      addPending("INTERVIEW", "Entrevista agendada e ainda não concluída", {
        dueAt: row.interview_at,
        blocking: true,
      });
    if (!row.analysis_id)
      addPending("EVALUATION", "Avaliação DISEC ainda não iniciada", {
        responsible: row.capture_responsible_name,
        responsibleId: row.capture_responsible_id,
      });
    else if (row.analysis_state === "EM_TRIAGEM")
      addPending("TRIAGE", "Concluir triagem cadastral", { blocking: true });
    else if (row.analysis_state === "EM_AUDITORIA" && !row.latest_disec_completed_at)
      addPending("EVALUATION", "Completar notas e evidências DISEC", {
        blocking: true,
      });
    else if (row.analysis_state === "EM_REVISAO")
      addPending("REVIEW", "Revisão independente da análise atual", {
        blocking: true,
      });
    if (row.latest_disec_completed_at && !row.latest_disec_approved_at)
      addPending("APPROVAL", "Avaliação concluída aguardando aprovação", {
        blocking: true,
        createdAt: row.latest_disec_completed_at,
      });
    if (row.latest_disec_approved_at && !row.latest_disec_published_at)
      addPending("PUBLICATION", "Resultado aprovado aguardando liberação", {
        blocking: true,
      });
    if (row.pending_documents > 0)
      addPending(
        "DOCUMENT",
        `${row.pending_documents} solicitação(ões) documental(is) pendente(s)`,
        { dueAt: row.document_due_at, blocking: true },
      );
    if (row.pending_revisions > 0)
      addPending(
        "REEVALUATION",
        `${row.pending_revisions} reavaliação(ões) aguardando decisão`,
        { blocking: true },
      );
    if (row.open_tasks > 0)
      addPending("TASK", `${row.open_tasks} tarefa(s) em aberto`, {
        dueAt: row.task_due_at,
        responsible: row.plan_owner_name,
        responsibleId: row.plan_owner_id,
      });
    if (row.active_plans > 0 && !row.plan_route)
      addPending("PLAN", "Plano ativo aguardando classificação DISEC", {
        responsible: row.plan_owner_name,
        responsibleId: row.plan_owner_id,
      });
    if (row.next_meeting_at)
      addPending("MENTORING", "Mentoria ou reunião agendada", {
        dueAt: row.next_meeting_at,
        responsible: row.plan_owner_name,
        responsibleId: row.plan_owner_id,
      });
    return {
    ...row.payload,
    id: row.id,
    name: row.name,
    sector: row.sector,
    city: row.city,
    state: row.analysis_state || row.payload.state || "EM_TRIAGEM",
    initials:
      row.payload.initials ||
      row.name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join(""),
    color: row.payload.color || "blue",
    date:
      row.payload.date ||
      new Date(row.analysis_updated_at || row.created_at).toISOString().slice(0, 10),
    createdAt: row.created_at,
    responsible: owner,
    responsibleId: ownerId,
    activePlans: row.active_plans ?? 0,
    vertical: [row.disec_published_vertical,row.onboarding_private?.verticals,row.payload.vertical]
      .find(value => typeof value === "string" && /^V[1-6]$/.test(value)) ?? null,
    campaignOrigin: row.campaign_name || null,
    evaluationLabel: !row.analysis_id ? "Sem avaliação DISEC" : row.latest_disec_published_at ? "DISEC atual publicado" : row.latest_disec_approved_at ? "DISEC atual aprovado — aguardando publicação" : row.latest_disec_completed_at ? "DISEC atual concluído — aguardando aprovação" : row.analysis_state === "EM_TRIAGEM" ? "Triagem da análise atual" : row.latest_disec_id ? "DISEC atual em preenchimento" : "DISEC da análise atual ainda não iniciado",
    currentEvaluationId: row.latest_disec_id || null,
    currentAnalysisState: row.analysis_state || null,
    stageHistory: Array.isArray(row.stage_history) ? row.stage_history : [],
    currentPublishedAt: row.latest_disec_published_at || null,
    // Etapas DISEC da análise atual (Dash Geral): avaliação concluída e confirmação (aprovação).
    currentEvaluationCompletedAt: row.latest_disec_completed_at || null,
    currentEvaluationApprovedAt: row.latest_disec_approved_at || null,
    independentReviewPending: row.analysis_state === "EM_REVISAO",
    evaluationStatus: row.analysis_id
      ? row.analysis_state
      : "NOT_EVALUATED",
    publicationStatus: row.latest_disec_published_at
      ? "PUBLISHED"
      : row.latest_disec_approved_at
        ? "APPROVED_NOT_PUBLISHED"
        : "NOT_PUBLISHED",
    nextAction: pendingItems[0]?.label || "Sem ação pendente",
    pendingItems,

    // Resultado oficial DISEC: somente avaliações aprovadas.
    disecApproved: row.disec_approved_id
      ? {
          evaluationId: row.disec_approved_id,
          analysisId: row.disec_approved_analysis_id,
          currentAnalysis: row.disec_approved_analysis_id === row.analysis_id,
          publishedAt: row.disec_approved_published_at,
          result: row.disec_approved_result,
          methodVersion: row.disec_approved_method_version,
          approvedAt: row.disec_approved_at,
          approvedBy: row.disec_approved_by,
        }
      : null,

    disecPublished: row.disec_published_id ? {
      evaluationId: row.disec_published_id,
      analysisId: row.disec_published_analysis_id,
      currentAnalysis: row.disec_published_analysis_id === row.analysis_id,
      result: row.disec_published_result,
      methodVersion: row.disec_published_method_version,
      publishedAt: row.disec_published_at,
    } : null,

    // Identifica a origem das notas antigas.
    legacyResultSource:
      row.result?.index != null
        ? "LEGACY_SAVED"
        : row.payload?.index != null
          ? "LEGACY_DEMO"
          : null,

    index: row.result?.index ?? row.payload.index,
    maturity: row.result?.maturity ?? row.payload.maturity,
    dimensions:
      row.result?.dimensions?.map((d) => d.index) ?? row.payload.dimensions,
    flags: row.analysis_id ? row.analysis_flags : row.payload.flags,
    triageSummary:
      row.identity_startup_id && row.analysis_state === "EM_TRIAGEM"
        ? (() => {
            const t = evaluateTriage(
              row.identity_type,
              row.onboarding_private,
              row.onboarding_private?.registry,
            );
            return {
              status: t.status,
              priority: t.priority,
              pendingCount: t.pendingCount,
              completion: t.completion,
            };
          })()
        : null,
    // Dash Geral: documento, origem e contatos principais do cadastro. A identidade legal só é lida com
    // evaluation.read (RLS); sem ela, todos estes campos ficam nulos. CNPJ é dado público da empresa e vai
    // formatado; CPF de pessoa física continua mascarado. O restante do cadastro fica no perfil autorizado.
    documentType: row.identity_type || null,
    document: row.identity_type ? displayDocument(row.identity_type, row.identity_document) : null,
    // Origem e contatos vêm do registro de identidade, que existe mesmo sem documento (formulário, db/094).
    intakeOrigin: row.identity_startup_id ? (row.onboarding_private?.intakeOrigin || null) : null,
    contactName: !legacy && row.identity_startup_id ? (row.onboarding_private?.contactName || null) : null,
    contactEmail: !legacy && row.identity_startup_id ? (row.onboarding_private?.email || null) : null,
    contactPhone: !legacy && row.identity_startup_id ? (row.onboarding_private?.phone || null) : null,
    registeredAt: row.identity_created_at || null,
    registeredByName: row.identity_created_by_name || null,
    stageEntries: row.stage_entries || [],
    phaseProtocols: row.phase_protocols || [],
    analysisId: row.analysis_id,
    revision: row.revision,
    assignedTo: row.assigned_to,
    assignedName: row.assigned_name || null,
    archivedAt: row.archived_at,
    vaultAt: row.vault_at,
    storageState: row.storage_state,
    deletedAt: row.deleted_at,
    vaultOrigin: row.deleted_at ? "DELETED" : "ARCHIVED",
    archiveRevision: row.archive_revision,
    };
  });
}
// Carrega identidade mascarada, catálogo, notas, alertas e comentários. Com lock, serializa alterações
// da mesma empresa.
export async function getAnalysis(c, id, lock = false) {
  if (lock) {
    const owner = await c.query("SELECT startup_id FROM analysis WHERE id=$1", [
      id,
    ]);
    if (owner.rowCount)
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        "startup:" + owner.rows[0].startup_id,
      ]);
  }
  const r = await c.query(
    `SELECT a.*,s.name,s.sector,s.city,s.archived_at,s.deleted_at,startup_storage_state(s) AS storage_state,u.name assigned_name FROM analysis a JOIN startup s ON s.id=a.startup_id JOIN app_user u ON u.id=a.assigned_to WHERE a.id=$1${lock ? " FOR UPDATE OF a" : ""}`,
    [id],
  );
  insist(r.rowCount, 404, "NOT_FOUND", "Análise não encontrada.");
  const a = r.rows[0];
  if (["TRASH", "VAULT"].includes(a.storage_state)) {
    const current = await c.query(
      `SELECT 1 FROM startup s WHERE s.id=$1 AND ${currentVaultSQL}`,
      [a.startup_id],
    );
    insist(
      current.rowCount,
      404,
      "VAULT_VERSION_REPLACED",
      "Esta cópia foi substituída pela versão inativa mais recente.",
    );
  }
  const catalog = (
    await c.query("SELECT items FROM criteria_catalog WHERE version=$1", [
      a.criteria_version,
    ])
  ).rows[0].items;
  const identity = (
    await c.query(
      "SELECT document_type,document_value,profile FROM startup_legal_identity WHERE startup_id=$1",
      [a.startup_id],
    )
  ).rows[0];
  // Diagnóstico de origem (Sistema Filho): traz respostas, telemetria e contatos da captação; só sai para quem
  // também pode ler a captação, a mesma regra do formulário de origem (captacao.read em contexto interno).
  if (identity?.profile?.childOrigin) {
    const capture = (await c.query(
      "SELECT CASE WHEN coalesce(current_setting('adtis.session_hash',true),'')<>'' THEN identity.context()='INTERNAL' AND identity.can('captacao.read') ELSE false END AS allowed",
    )).rows[0]?.allowed;
    if (!capture) {
      const rest = { ...identity.profile };
      delete rest.childOrigin;
      identity.profile = rest;
    }
  }
  const scores = await c.query(
    "SELECT criterion,value,evidence,origin FROM score WHERE analysis_id=$1 ORDER BY criterion",
    [id],
  );
  const flags = await c.query(
    "SELECT * FROM red_flag WHERE analysis_id=$1 ORDER BY id",
    [id],
  );
  const comments = await c.query(
    "SELECT ac.id,ac.body,ac.created_at,u.name actor_name FROM analysis_comment ac JOIN app_user u ON u.id=ac.actor_id WHERE ac.analysis_id=$1 ORDER BY ac.created_at",
    [id],
  );
  return {
    ...a,
    legalIdentity: legalIdentitySummary(identity),
    onboarding: identity
      ? {
          ...identity.profile,
          preTriage:
            a.state === "EM_TRIAGEM"
              ? evaluateTriage(
                  identity.document_type,
                  identity.profile,
                  identity.profile?.registry,
                )
              : identity.profile.preTriage,
        }
      : {},
    catalog,
    scores: catalog.map(
      (item) =>
        scores.rows.find((s) => s.criterion === item.criterion) || {
          criterion: item.criterion,
          value: 0,
          evidence: "",
          origin: "HUMANO",
        },
    ),
    flags: flags.rows,
    comments: comments.rows,
  };
}
// Valida alocação e etapa editável e recusa empresas inativas; esconder botões na tela não substitui
// esta verificação.
export function editable(a, actor) {
  insist(
    !a.archived_at &&
      a.assigned_to === actor.id &&
      ["EM_TRIAGEM", "EM_AUDITORIA"].includes(a.state),
    403,
    "NOT_ASSIGNED",
    "A análise não está alocada a você ou não está editável.",
  );
}
// Recusa gravação de revisão antiga para evitar que uma edição sobrescreva outra silenciosamente.
export function version(a, revision) {
  insist(
    Number.isInteger(revision),
    422,
    "REVISION_REQUIRED",
    "Informe a versão da análise.",
  );
  insist(
    a.revision === revision,
    409,
    "STALE_REVISION",
    "A análise foi alterada. Recarregue antes de continuar.",
  );
}
// Aceita somente campos previstos pelo contrato, recusando objetos inválidos e propriedades adicionais.
export function shape(value, keys) {
  insist(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => keys.includes(k)),
    422,
    "INVALID_BODY",
    "Conteúdo inválido ou campos não permitidos.",
  );
}
// Normaliza texto obrigatório e aplica limites de comprimento antes de persistir.
export function text(value, name, max = 2000, min = 1) {
  insist(
    typeof value === "string" &&
      value.trim().length >= min &&
      value.trim().length <= max,
    422,
    "INVALID_FIELD",
    `${name}: informe entre ${min} e ${max} caracteres.`,
  );
  return value.trim();
}

// Separate transaction: business rollback must not erase the denial record.
export async function recordDeniedRequest(actor, target, requestId) {
  const c = await pool.connect();
  let broken = false;
  try {
    await c.query("BEGIN");
    await c.query(
      "SELECT set_config('adtis.actor_id',$1,true),set_config('adtis.session_hash',$2,true)",
      [actor.id, actor.sessionHash],
    );
    await c.query("SELECT identity.record_api_event($1,$2,$3)", [
      "REQUEST_DENIED",
      target,
      requestId,
    ]);
    await c.query("COMMIT");
  } catch (e) {
    try {
      await c.query("ROLLBACK");
    } catch {
      broken = true;
    }
    throw e;
  } finally {
    c.release(broken);
  }
}
