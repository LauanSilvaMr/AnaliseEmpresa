/**
 * GUIA DE LEITURA — server/repository.mjs
 * Função: Acesso ao banco, auditoria, idempotência e montagem das respostas de empresas e análises.
 * Efeitos: Abre transações com o usuário da operação; controla concorrência e visibilidade das cópias do
 *   Baú.
 * Manutenção: Consultas e campos retornados. Preserve isolamento, travas, revisão e proteção de
 *   respostas repetidas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { evaluateTriage } from "../shared/triage.mjs";
import pg from "pg";
import { randomUUID, createHash } from "node:crypto";
import { connection } from "./config.mjs";
import { DomainError, insist, calculate, assertTransition } from "./domain.mjs";
import { legalIdentitySummary } from "./legal-identity.mjs";
export const pool = new pg.Pool(connection());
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
export async function transaction(actor, fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('adtis.actor_id',$1,true)", [actor.id]);
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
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
    "INSERT INTO audit_event(actor_id,role,action,target,before_data,after_data,request_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [actor.id, actor.role, action, target, before, after, requestId],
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
  return transaction(actor, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `${actor.id}:${route}:${key}`,
    ]);
    const cached = await c.query(
      "SELECT * FROM idempotency_record WHERE actor_id=$1 AND route=$2 AND key=$3",
      [actor.id, route, key],
    );
    if (cached.rowCount) {
      // Cached responses must not bypass current visibility or expose a replaced vault copy.
      const analysisRoute = route.match(
        / \/api\/(?:disec\/)?analyses\/([a-f0-9-]{36})(?:\/|$)/i,
      );
      const cachedData = cached.rows[0].response;
      if (analysisRoute) await getAnalysis(c, analysisRoute[1]);
      else if (cachedData?.startup_id && cachedData?.id)
        await getAnalysis(c, cachedData.id);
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
    await c.query(
      "INSERT INTO idempotency_record(actor_id,route,key,request_hash,response,status) VALUES($1,$2,$3,$4,$5,$6)",
      [actor.id, route, key, hash, response.data, response.status],
    );
    return response;
  });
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
export async function startups(c, state = "ACTIVE") {
  
  const r = await c.query(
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
      a.result,
      a.updated_at AS analysis_updated_at,
      li.profile AS onboarding_private,
      li.document_type AS identity_type,

      (
        SELECT count(*)::int
        FROM red_flag f
        WHERE f.analysis_id = a.id
          AND NOT f.resolved
      ) AS analysis_flags,

      approved_disec.id AS disec_approved_id,
      approved_disec.result AS disec_approved_result,
      approved_disec.method_version AS disec_approved_method_version,
      approved_disec.approved_at AS disec_approved_at,
      approved_disec.approved_by AS disec_approved_by

    FROM startup s

    LEFT JOIN LATERAL (
      SELECT *
      FROM analysis
      WHERE startup_id = s.id
      ORDER BY
        (state NOT IN ('SUBSTITUIDA', 'REPROVADA_TRIAGEM')) DESC,
        updated_at DESC,
        id DESC
      LIMIT 1
    ) a ON true

    LEFT JOIN startup_legal_identity li
      ON li.startup_id = s.id

    LEFT JOIN LATERAL (
      SELECT
        e.id,
        e.result,
        e.method_version,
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

    WHERE startup_storage_state(s) = $1
      AND (
        $1 NOT IN ('TRASH', 'VAULT')
        OR ${currentVaultSQL}
      )

    ORDER BY
      (s.payload->>'state' = 'PUBLICADA') DESC,
      (s.payload->>'index')::integer DESC NULLS LAST,
      s.created_at,
      s.id`,
    [state],
  );

  return r.rows.map((row) => ({
    ...row.payload,
    id: row.id,
    name: row.name,
    sector: row.sector,
    city: row.city,
    state: row.analysis_state || row.payload.state || "EM_TRIAGEM",

    // Resultado oficial DISEC: somente avaliações aprovadas.
    disecApproved: row.disec_approved_id
      ? {
          evaluationId: row.disec_approved_id,
          result: row.disec_approved_result,
          methodVersion: row.disec_approved_method_version,
          approvedAt: row.disec_approved_at,
          approvedBy: row.disec_approved_by,
        }
      : null,

    // Identifica a origem das notas antigas.
    legacyResultSource: row.result?.index != null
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
      row.identity_type && row.analysis_state === "EM_TRIAGEM"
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
    analysisId: row.analysis_id,
    revision: row.revision,
    assignedTo: row.assigned_to,
    archivedAt: row.archived_at,
    vaultAt: row.vault_at,
    storageState: row.storage_state,
    deletedAt: row.deleted_at,
    vaultOrigin: row.deleted_at ? "DELETED" : "ARCHIVED",
    archiveRevision: row.archive_revision,
  }));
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
