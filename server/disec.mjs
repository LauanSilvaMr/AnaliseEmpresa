
/**
 * GUIA DE LEITURA — server/disec.mjs
 * Função: Rotas da metodologia DISEC, simulação, avaliações,
 * histórico, ordem de abordagem e aprovação administrativa.
 * As regras matemáticas permanecem em shared/disec-method.mjs.
 */

import { randomUUID } from "node:crypto";
import { publicEvaluationEvidence, pendingAssessmentMessage, validateEvidenceValidations } from "../shared/disec-provenance.mjs";
import { evidenceCoverage } from "../shared/disec-evidence-coverage.mjs";
import { simulatePublishedPortfolio, PortfolioImpactError } from "./disec-portfolio-api.mjs";
import { publishedCompanyRanking } from "../shared/ranking.mjs";
import { filterRanking } from "../shared/ranking-filters.mjs";
import { bloqueioSugestoes, sugestaoValida } from "../shared/disec-suggestion.mjs";
import { alertasCoerencia, mensagemBloqueio } from "../shared/disec-coherence.mjs";
import { consultasValidas } from "../shared/kit-pesquisa.mjs";
import { roteiroValido } from "../shared/n2-roteiro.mjs";
import { documentosValidos } from "../shared/fluxo-enxuto.mjs";
import { camposCriterioValidos, finalidadeValida, planoValido } from "../shared/parecer-curto.mjs";
import { explicarResultado } from "../shared/disec-explanation.mjs";
import { calibrationError, validateDecisionDetails } from "../shared/disec-decision-policy.mjs";
import {completeEvaluationContext} from './disec-completo-context.mjs';

import {
  defaultMethod,
  validateMethod,
  calculateAssessment,
  calculatePillars,
  approachOrder,
  isMeta4,
} from "../shared/disec-method.mjs";

import { insist, DomainError } from "./domain.mjs";

import {
  transaction,
  mutation,
  event,
  getAnalysis,
  legacyDemo,
  shape,
  text,
} from "./repository.mjs";

// O chamador valida a revisão e a autorização antes da escrita na mesma transação.
export async function recordApproval(c,actor,evaluation,justification,requestId) {
  insist(evaluation.evaluator!==actor.id,403,"SELF_APPROVAL_FORBIDDEN","A revisão exige outra pessoa.");
  insist(evaluation.completed_at && evaluation.result?.complete,409,"NOT_COMPLETED","Conclua a avaliação antes de aprovar.");
  // Registra a aprovação administrativa.
  const approval = await c.query(
    `INSERT INTO disec_approval (
       evaluation_id,
       approved_by,
       justification
     )
     VALUES ($1, $2, $3)
     ON CONFLICT (evaluation_id)
     DO NOTHING
     RETURNING
       evaluation_id,
       approved_by,
       approved_at,
       approval_mode`,
    [
      evaluation.id,
      actor.id,
      justification,
    ],
  );

  // Evita aprovação duplicada.
  insist(
    approval.rowCount === 1,
    409,
    "ALREADY_APPROVED",
    "Esta avaliação DISEC já foi aprovada.",
  );

  // Registra o evento na auditoria.
  await event(
    c,
    actor,
    "DISEC_ADMIN_APPROVED",
    evaluation.id,
    requestId,
    null,
    {
      approvalMode: "ADMIN_SINGLE",
      methodVersion:
        evaluation.method_version,
    },
  );

  return approval;
}

// Converte erros de validação da metodologia em erros da API.
function checked(fn) {
  try {
    return fn();
  } catch (e) {
    throw new DomainError(422, "INVALID_METHODOLOGY", e.message);
  }
}

// Consulta versões da metodologia, da mais recente para a mais antiga.
const methods = async (c) =>
  (
    await c.query(
      "SELECT * FROM disec_method ORDER BY version DESC",
    )
  ).rows;

// Cria a estrutura inicial de uma avaliação DISEC.
const empty = (m) => ({
  scores: m.criteria.map((c) => ({
    id: c.id,
    value: null,
    filledBy: null,
    justification: "",
    evidence: "",
  })),
  phase: "desk",
  priority: "",
  primaryVertical: "",
  secondaryVerticals: [],
  verticalFit: "",
  verticalReason: "",
  interviewDate: "",
  participants: "",
  strengths: "",
  limitations: "",
});

// Recupera as avaliações e metodologias de uma startup.
// As avaliações anteriores permanecem disponíveis no histórico.

async function history(c, id) {
  const legacy = await legacyDemo(c);
  const a = await getAnalysis(c, id);

  const rows = (
    await c.query(
      `SELECT
         e.*,
         ${legacy ? 'false' : "(identity.context()='INTERNAL' AND identity.can('captacao.read') AND identity.can_analysis('evaluation.read',e.analysis_id))"} AS source_access,
         u.name AS evaluator_name,
         m.config AS method,
         ap.approved_at,
         ap.approved_by,
         ap.justification AS approval_justification,
         ap.approval_mode,
         au.name AS approver_name,
         ${legacy ? 'NULL' : '(SELECT max(rel.published_at) FROM workflow.result_release rel WHERE rel.evaluation_id=e.id)'} AS published_at
       FROM disec_evaluation e
       JOIN disec_method m
         ON m.version = e.method_version
       JOIN app_user u
         ON u.id = e.evaluator
       LEFT JOIN disec_approval ap
         ON ap.evaluation_id = e.id
       LEFT JOIN app_user au
         ON au.id = ap.approved_by
       WHERE e.startup_id = $1
       ORDER BY e.created_at DESC, e.id DESC`,
      [a.startup_id],
    )
  ).rows;

  const { rows: [source] } = legacy ? {rows:[{items:[]}]} : await c.query(
    "SELECT captacao.disec_child_evidence($1) AS items",
    [id],
  );
  const canReadCapture = !legacy && (await c.query("SELECT identity.context()='INTERNAL' AND identity.can('captacao.read') AND identity.can_analysis('evaluation.read',$1) AS allowed",[id])).rows[0].allowed;
  const captureSubmissions = canReadCapture ? (await c.query(`SELECT s.id,s.revision,s.state,s.triage_state,p.stage,p.responsible_id,
    EXISTS(SELECT 1 FROM captacao.interview i WHERE i.submission_id=s.id AND i.completed_at IS NOT NULL) AS interview_completed
    FROM captacao.child_submission cs JOIN captacao.submission s ON s.id=cs.submission_id
    JOIN captacao.process p ON p.submission_id=s.id WHERE s.startup_id=$1 ORDER BY s.created_at,s.id`,[a.startup_id])).rows : [];
  return {
    captureSubmissions,
    items: rows.map(row => ({...publicEvaluationEvidence(row), evidenceCoverage: evidenceCoverage(row.payload, row.method)})),
    childEvidence: source.items,
    analysisId: id,
    canCreate:
      !a.archived_at &&
      a.state === "EM_AUDITORIA" &&
      captureSubmissions.every(s=>s.interview_completed),
    methods: await methods(c),
  };
}

/**
 * Explicação de uma avaliação (a indicada em ?evaluation= ou a mais recente da análise). Só lê o que a
 * avaliação gravou e não devolve dados de usuários. A vertical sugerida na captação só entra para quem
 * pode ler a captação (mesma regra do diagnóstico de origem).
 */
async function explanation(c, id, evaluationId) {
  const a = await getAnalysis(c, id);
  insist(!evaluationId || /^[0-9a-f-]{36}$/i.test(evaluationId), 422, "INVALID_EVALUATION", "Avaliação inválida.");
  const row = (
    await c.query(
      `SELECT e.id, e.payload, e.result, e.completed_at, e.method_version, m.config AS method
         FROM disec_evaluation e JOIN disec_method m ON m.version = e.method_version
        WHERE e.analysis_id = $1 AND ($2::uuid IS NULL OR e.id = $2::uuid)
        ORDER BY e.created_at DESC, e.id DESC LIMIT 1`,
      [id, evaluationId || null],
    )
  ).rows[0];
  insist(row, 404, "EVALUATION_NOT_FOUND", "Nenhuma avaliação DISEC nesta análise.");
  const vertical = (
    await c.query(
      `SELECT CASE WHEN identity.context()='INTERNAL' AND identity.can('captacao.read')
                   THEN profile->'childOrigin'->'pontuacao'->'vertical' END AS vertical,
              profile->'childOrigin'->>'capturadoEm' AS captured_at
         FROM startup_legal_identity WHERE startup_id = $1`,
      [a.startup_id],
    )
  ).rows[0];
  const v = vertical?.vertical;
  return {
    analysisId: id,
    evaluationId: row.id,
    ...explicarResultado(row, {
      verticalCaptacao: v?.codigo ? { codigo: v.codigo, regra: v.regra, versao: v.versao, data: vertical.captured_at } : null,
    }),
  };
}

// Controlador principal das rotas DISEC.
export async function handleDisec({
  path,
  req,
  res,
  actor,
  requestId,
  reply,
  bodyOf,
}) {
  // Somente perfis internos podem acessar a avaliação DISEC.
  insist(
    actor.v2 || ["ADMIN", "ANALISTA"].includes(actor.role),
    403,
    "FORBIDDEN",
    "Avaliações internas exigem perfil de analista ou administrador.",
  );

  // Rota de avaliação existente.
  const match = path.match(
    /^\/api\/disec\/analyses\/([0-9a-f-]{36})$/i,
  );

  // "Por que este resultado?" (LGPD art. 20): explicação das sugestões automáticas de uma avaliação.
  const explanationMatch = path.match(
    /^\/api\/disec\/analyses\/([0-9a-f-]{36})\/explicacao$/i,
  );

  // Nova rota: aprovação administrativa DISEC.
  const approvalMatch = path.match(
    /^\/api\/disec\/evaluations\/([0-9a-f-]{36})\/approve$/i,
  );

  // Reconhece apenas rotas permitidas.
  const known =
    path === "/api/disec/methods" ||
    path === "/api/disec/simulate" ||
    path === "/api/disec/simulate-portfolio" ||
    path === "/api/disec/approach" ||
    match ||
    explanationMatch ||
    approvalMatch;

  insist(
    known,
    404,
    "NOT_FOUND",
    "Recurso não encontrado.",
  );

  // ==========================================================
  // CONSULTAS GET
  // ==========================================================

  if (req.method === "GET") {
    const data = await transaction(actor, async (c) => {
      // Retorna as metodologias registradas.
      if (path === "/api/disec/methods") {
        return {
          items: await methods(c),
          initial: defaultMethod,
        };
      }

      // Retorna histórico da análise solicitada.
      if (match) {
        return history(c, match[1]);
      }

      if (explanationMatch) {
        return explanation(c, explanationMatch[1], new URL(req.url, "http://local").searchParams.get("evaluation"));
      }

      // Ordem de abordagem DISEC.
      if (path === "/api/disec/approach") {
        const current = (await methods(c))[0];

        const rows = (
          await c.query(
            `SELECT
               e.id,
               e.startup_id,
               s.name,
               e.result,
               e.completed_at,
               e.method_version
             FROM disec_evaluation e
             JOIN startup s
               ON s.id = e.startup_id
             WHERE
               s.archived_at IS NULL
               AND e.completed_at IS NOT NULL
               AND NOT EXISTS (
                 SELECT 1
                 FROM disec_evaluation n
                 WHERE
                   n.startup_id = e.startup_id
                   AND n.completed_at IS NOT NULL
                   AND (n.created_at, n.id) >
                       (e.created_at, e.id)
               )`,
          )
        ).rows;

        // Mantém versões diferentes separadas.
        const groups = [];

        // Só a metodologia Meta 4 entra na ordem de abordagem.
        for (const m of (await methods(c)).filter((x) => isMeta4(x.config))) {
          groups.push({
            version: m.version,
            config: m.config,
            items: approachOrder(
              rows.filter(
                (r) =>
                  r.method_version === m.version,
              ),
              m.config,
            ),
          });
        }

        return {
          groups,
          currentVersion: current?.version ?? null,
        };
      }

      throw new DomainError(
        405,
        "METHOD_NOT_ALLOWED",
        "Método não permitido.",
      );
    });

    return reply(res, 200, data);
  }

  // ==========================================================
  // MUTAÇÕES POST
  // ==========================================================

  insist(
    req.method === "POST",
    405,
    "METHOD_NOT_ALLOWED",
    "Método não permitido.",
  );

  const body = await bodyOf(req);

  if (path === "/api/disec/simulate-portfolio") {
    try {
      const result = await simulatePublishedPortfolio(actor, body, {transaction, validateMethod, project: publishedCompanyRanking, filter: filterRanking,requestId});
      return reply(res, 200, result);
    } catch (error) {
      if (error instanceof PortfolioImpactError) throw new DomainError(error.status, error.code, error.message);
      throw error;
    }
  }

  // Simulação da metodologia.
  // Não grava avaliações no banco.
  if (path === "/api/disec/simulate") {
    insist(
      (actor.v2 || actor.role === "ADMIN"),
      403,
      "ADMIN_ONLY",
      "Somente administrador pode simular metodologias.",
    );

    shape(body, ["config", "notes"]);
    if(actor.v2)await transaction(actor,c=>c.query("SELECT identity.require_permission($1,$2)",["methodology.simulate",null]));

    return reply(
      res,
      200,
      checked(() =>
        calculatePillars(
          body.notes,
          validateMethod(body.config),
        ),
      ),
    );
  }

  // Controla transação, idempotência e auditoria.
  const response = await mutation(
    actor,
    req.method + " " + path,
    req.headers["idempotency-key"],
    body,
    requestId,

    async (c) => {
      // ======================================================
      // ATIVAÇÃO DE METODOLOGIA
      // ======================================================

      if (path === "/api/disec/methods") {
        insist(
          (actor.v2 || actor.role === "ADMIN"),
          403,
          "ADMIN_ONLY",
          "Somente administrador altera a metodologia.",
        );

        shape(body, [
          "config",
          "reason",
          "baseVersion",
        ]);

        const config = checked(() =>
          validateMethod(body.config),
        );
        const calibrationPending = calibrationError(config);
        insist(!calibrationPending, 422, 'METHOD_CALIBRATION_REQUIRED', calibrationPending);
        // 3.5 · Roteiro da N2 configurável no método (partes, minutos e critérios sem repetição).
        insist(roteiroValido(config.meetingScript, config), 422, "INVALID_METHOD", "Roteiro da reunião inválido: partes com título, minutos e critérios do método, sem repetição.");
        // 5.1 · Lista curta de documentos opcionais da coleta em paralelo.
        insist(documentosValidos(config.documentList, config), 422, "INVALID_METHOD", "Lista de documentos inválida: até 8 itens com título, motivo e critérios do método.");

        const reason = text(
          body.reason,
          "Justificativa",
          2000,
          10,
        );

        await c.query(
          "SELECT pg_advisory_xact_lock(hashtext('adtis:disec-method'))",
        );

        const current = (await methods(c))[0];

        insist(
          body.baseVersion ===
            (current?.version ?? 0),
          409,
          "STALE_METHOD",
          "Metodologia alterada. Recarregue antes de salvar.",
        );

        const version =
          (current?.version ?? 0) + 1;

        await c.query(
          `INSERT INTO disec_method
             (version, config, reason, created_by)
           VALUES ($1, $2, $3, $4)`,
          [
            version,
            config,
            reason,
            actor.id,
          ],
        );

        await event(
          c,
          actor,
          "DISEC_METHOD_ACTIVATED",
          String(version),
          requestId,
          {
            version:
              current?.version ?? 0,
          },
          {
            version,
            reason,
          },
        );

        return {
          status: 201,
          data: {
            version,
            config,
          },
        };
      }

      // ======================================================
      // NOVA FUNÇÃO: APROVAÇÃO ADMINISTRATIVA DISEC
      // ======================================================

      if (approvalMatch) {
        // Somente o administrador poderá aprovar.
        insist(
          (actor.v2 || actor.role === "ADMIN"),
          403,
          "ADMIN_ONLY",
          "Somente o administrador pode aprovar uma avaliação DISEC.",
        );

        // Campos aceitos na solicitação.
        shape(body, [
          "revision",
          "justification",
        ]);

        // A aprovação exige justificativa.
        const justification = text(
          body.justification,
          "Justificativa da aprovação",
          2000,
          10,
        );

        const evaluationId = approvalMatch[1];

        // Descobre a startup da avaliação.
        const found = await c.query(
          `SELECT startup_id
           FROM disec_evaluation
           WHERE id = $1`,
          [evaluationId],
        );

        insist(
          found.rowCount === 1,
          404,
          "NOT_FOUND",
          "Avaliação DISEC não encontrada.",
        );

        const startupId =
          found.rows[0].startup_id;

        // Bloqueios de concorrência.
        // Mesma ordem do fluxo existente:
        // primeiro startup, depois DISEC.
        await c.query(
          "SELECT pg_advisory_xact_lock(hashtext($1))",
          ["startup:" + startupId],
        );

        await c.query(
          "SELECT pg_advisory_xact_lock(hashtext($1))",
          ["disec:" + startupId],
        );

        // Recupera a avaliação de forma protegida.
        const evaluation = (
          await c.query(
            `SELECT
               e.*,
               s.archived_at
             FROM disec_evaluation e
             JOIN startup s
               ON s.id = e.startup_id
             WHERE e.id = $1
            `,
            [evaluationId],
          )
        ).rows[0];

        // Não permite aprovar uma startup inativa.
        insist(
          evaluation &&
            !evaluation.archived_at,
          409,
          "INACTIVE_STARTUP",
          "Não é possível aprovar a avaliação de uma startup inativa.",
        );

        insist(evaluation.evaluator !== actor.id,403,"SELF_APPROVAL_FORBIDDEN","A revisão exige uma pessoa diferente de quem realizou a avaliação.");

        // A avaliação precisa estar concluída.
        insist(
          evaluation.completed_at &&
            evaluation.result?.complete === true,
          409,
          "NOT_COMPLETED",
          "Conclua a avaliação DISEC antes de aprovar.",
        );

        // Verifica se o conteúdo mudou.
        insist(
          body.revision ===
            evaluation.revision,
          409,
          "STALE_REVISION",
          "A avaliação foi alterada. Atualize os dados antes de aprovar.",
        );

        // Não permite aprovar uma avaliação antiga
        // quando já existe outra mais recente.
        
        // Compara as datas diretamente no PostgreSQL,
        // preservando a precisão de microssegundos.
        const newer = await c.query(
          `SELECT 1
           FROM disec_evaluation n
           JOIN disec_evaluation atual
             ON atual.id = $1
           WHERE n.startup_id = atual.startup_id
             AND n.id <> atual.id
             AND (n.created_at, n.id) >
                 (atual.created_at, atual.id)
           LIMIT 1`,
          [evaluation.id],
        );

        insist(
          newer.rowCount === 0,
          409,
          "NEWER_EVALUATION",
          "Já existe uma avaliação DISEC mais recente para esta startup.",
        );

        const governed=await legacyDemo(c) ? {rowCount:0} : await c.query(`SELECT 1 FROM adtis.disec_method m LEFT JOIN adtis.analysis_flow f ON f.analysis_id=$2
          WHERE m.version=$1 AND (m.config #>> '{workflowPolicy,version}'='2026.12.4' OR f.data->>'workflow'='2026.12.4')`,[evaluation.method_version,evaluation.analysis_id]);
        insist(!governed.rowCount,409,'FLOW_CONFIRMATION_REQUIRED','Aprove pela Confirmação da Central de Análises.');
        const approval = await recordApproval(c,actor,evaluation,justification,requestId);

        // Retorna os dados da aprovação.
        return {
          status: 201,
          data: {
            approval: approval.rows[0],
          },
        };
      }

      // ======================================================
      // FLUXO EXISTENTE DE AVALIAÇÃO DISEC
      // ======================================================

      insist(
        match,
        405,
        "METHOD_NOT_ALLOWED",
        "Método não permitido.",
      );

      shape(body, [
        "action",
        "id",
        "revision",
        "methodVersion",
        "flowRevision",
        "payload",
      ]);

      const a = await getAnalysis(
        c,
        match[1],
        true,
      );

      insist(
        a.assigned_to === actor.id &&
          !a.archived_at &&
          a.state === "EM_AUDITORIA",
        403,
        "NOT_ASSIGNED",
        "A avaliação exige startup ativa, auditoria iniciada e alocação ao avaliador.",
      );

      await c.query(
        "SELECT pg_advisory_xact_lock(hashtext($1))",
        ["disec:" + a.startup_id],
      );

      // Serializa o rascunho da N1 com a troca de fase e a assinatura do termo.
      if (body.flowRevision !== undefined) {
        insist(body.action === "save" && body.payload?.phase === "desk", 422, "INVALID_PHASE", "Revisão de fluxo exclusiva da N1.");
        await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["analysis-flow:" + a.id]);
        const flow = (await c.query("SELECT stage,revision FROM adtis.analysis_flow WHERE analysis_id=$1", [a.id])).rows[0];
        insist(flow?.stage === 2 && Number(flow.revision) === body.flowRevision, 409, "STALE_REVISION",
          "O fluxo mudou. Confira as alterações antes de salvar a pesquisa.");
      }

      // ======================================================
      // CRIAÇÃO DE AVALIAÇÃO
      // ======================================================

      if (body.action === "create") {
        const current = (await methods(c))[0];

        insist(
          current && isMeta4(current.config),
          409,
          "METHOD_REQUIRED",
          "O administrador precisa ativar a metodologia DISEC Meta 4.",
        );

        insist(
          body.methodVersion ===
            current.version,
          409,
          "STALE_METHOD",
          "A metodologia mudou. Recarregue antes de iniciar.",
        );

        const previous = (
          await c.query(
            `SELECT *
             FROM disec_evaluation
             WHERE startup_id = $1
             ORDER BY created_at DESC, id DESC
             LIMIT 1`,
            [a.startup_id],
          )
        ).rows[0];

        insist(
          !previous ||
            previous.completed_at,
          409,
          "DRAFT_EXISTS",
          "Já existe uma avaliação em andamento.",
        );

        const bridged = await legacyDemo(c) ? {rowCount:0} : await c.query(`SELECT cs.submission_id FROM captacao.child_submission cs
          JOIN captacao.submission s ON s.id=cs.submission_id WHERE s.startup_id=$1
          AND NOT EXISTS(SELECT 1 FROM captacao.interview i WHERE i.submission_id=s.id AND i.completed_at IS NOT NULL)`,[a.startup_id]);
        insist(bridged.rowCount === 0,422,"CHILD_INTERVIEW_REQUIRED","Conclua a entrevista DISEC da submissão importada do Sistema Filho antes de iniciar a avaliação.");

        const id = randomUUID();

        const payload = empty(current.config);

        const result = checked(() =>
          calculateAssessment(
            payload,
            current.config,
          ),
        );

        await c.query(
          `INSERT INTO disec_evaluation (
             id,
             startup_id,
             analysis_id,
             method_version,
             evaluator,
             supersedes,
             payload,
             result
           )
           VALUES (
             $1, $2, $3, $4,
             $5, $6, $7, $8
           )`,
          [
            id,
            a.startup_id,
            a.id,
            current.version,
            actor.id,
            previous?.id ?? null,
            payload,
            result,
          ],
        );

        await event(
          c,
          actor,
          "DISEC_EVALUATION_CREATED",
          id,
          requestId,
          null,
          {
            version: current.version,
            supersedes: previous?.id ?? null,
          },
        );
      } else {
        // ====================================================
        // SALVAR OU CONCLUIR AVALIAÇÃO
        // ====================================================

        insist(
          ["save", "complete"].includes(
            body.action,
          ),
          422,
          "INVALID_ACTION",
          "Ação inválida.",
        );

        const row = (
          await c.query(
            `SELECT
               e.*,
               m.config
             FROM disec_evaluation e
             JOIN disec_method m
               ON m.version = e.method_version
             WHERE
               e.id = $1
               AND e.startup_id = $2`,
            [
              body.id,
              a.startup_id,
            ],
          )
        ).rows[0];

        insist(
          row,
          404,
          "NOT_FOUND",
          "Avaliação não encontrada.",
        );

        // Não permite modificar avaliações concluídas.
        insist(
          row.evaluator === actor.id &&
            row.analysis_id === a.id &&
            !row.completed_at,
          409,
          "FROZEN",
          "Avaliação concluída ou pertencente a outro responsável.",
        );

        // Proteção de concorrência.
        insist(
          body.revision === row.revision,
          409,
          "STALE_REVISION",
          "Avaliação alterada. Recarregue para continuar.",
        );

        let p = body.payload;

        shape(p, [
          "scores",
          "phase",
          "priority",
          "primaryVertical",
          "secondaryVerticals",
          "verticalFit",
          "verticalReason",
          "interviewDate",
          "participants",
          "strengths",
          "limitations",
          "evidenceValidations",
          // Proposta revisada (1ª entrega): finalidade declarada e plano do parecer curto, ambos opcionais.
          "finalidade",
          "plano",
          "decision",
          "trl",
          "pesquisa",
          "reuniao",
        ]);
        const decisionError = validateDecisionDetails(p, row.config);
        insist(!decisionError, 422, 'INVALID_DECISION_DETAILS', decisionError);
        insist(finalidadeValida(p.finalidade), 422, "INVALID_FIELD", "Finalidade inválida: desenvolvimento, piloto ou parceria.");
        insist(planoValido(p.plano), 422, "INVALID_FIELD", "Plano inválido: até 5 ações com entrega, evidência de conclusão, responsável (função) e prazo.");

        insist(
          typeof p.strengths === "string" &&
            p.strengths.length <= 4000 &&
            typeof p.limitations === "string" &&
            p.limitations.length <= 4000,
          422,
          "INVALID_FIELD",
          "Pontos fortes e limitações devem ter até 4000 caracteres.",
        );

        insist(
          Array.isArray(p.scores),
          422,
          "INVALID_SCORES",
          "Informe a lista de critérios.",
        );

        for (const s of p.scores) {
          shape(s, [
            "id",
            "value",
            "filledBy",
            "justification",
            "evidence",
            ...(s && Object.hasOwn(s,'answers')?['answers']:[]),
            ...(s && Object.hasOwn(s,'suggested')?['suggested']:[]),
            ...(s && Object.hasOwn(s,'forca')?['forca']:[]),
            ...(s && Object.hasOwn(s,'consultas')?['consultas']:[]),
            ...(s && Object.hasOwn(s,'incerteza')?['incerteza']:[]),
            ...(s && Object.hasOwn(s,'naoAplica')?['naoAplica']:[]),
            ...(s && Object.hasOwn(s,'deskResearch')?['deskResearch']:[]),
          ]);
          // Incerteza por critério e "não se aplica" justificado (só em critério não obrigatório, sem nota).
          const erroCampos = camposCriterioValidos(s, row.config);
          insist(!erroCampos, 422, "INVALID_SCORES", erroCampos);
          // 3.3 · Fontes consultadas na pesquisa de mesa: fonte e data da consulta.
          insist(consultasValidas(s?.consultas),422,"INVALID_CONSULTAS","Fontes consultadas inválidas: informe a fonte e a data (AAAA-MM-DD).");
          // Sugestão automática: guarda regra, versão, fonte e data (LGPD art. 20).
          insist(!Object.hasOwn(s,'suggested') || sugestaoValida(s.suggested,row.config),422,"INVALID_SUGGESTION","Sugestão de nota inválida: informe nota, regra, versão, fonte e data.");
        }
        p=await completeEvaluationContext(c,a,p,row.config,{concluding:body.action==='complete',evaluation:row});
        // Nota sugerida exige confirmação do analista; divergência > 1 ponto exige justificativa.
        const sugestaoPendente = body.action === "complete" ? bloqueioSugestoes(p.scores,row.config) : null;
        insist(!sugestaoPendente,422,sugestaoPendente?.code,sugestaoPendente?.message);
        if (body.action === "complete") {
          // Alertas de coerência: a UF da sede vem dos Dados da Central (fluxo da análise), quando existir.
          const uf = await legacyDemo(c) ? undefined : (await c.query("SELECT data->'dados'->'campos'->>'uf' AS uf FROM adtis.analysis_flow WHERE analysis_id=$1",[row.analysis_id])).rows[0]?.uf;
          const bloqueio = mensagemBloqueio(alertasCoerencia(p,row.config,{ uf }));
          insist(!bloqueio,422,"COHERENCE_BLOCK",bloqueio);
        }

        if(body.payload.evidenceValidations?.length) {
          const allowed=(await c.query("SELECT identity.context()='INTERNAL' AND identity.can('captacao.read') AND identity.can_analysis('evaluation.read',$1) AS allowed",[row.analysis_id])).rows[0].allowed;
          insist(allowed,403,"CAPTURE_EVIDENCE_FORBIDDEN","A validação de fontes exige permissão de leitura da captação.");
        }
        const evidenceValidations = checked(() => validateEvidenceValidations(p.evidenceValidations, row.evidence_context, row.config));

        // Calcula a avaliação no servidor.
        const result = checked(() =>
          calculateAssessment(p, row.config),
        );

        const contestedRequired = evidenceValidations.filter(v=>v.state==='CONTESTED' && row.config.criteria.some(criterion=>criterion.id===v.criterionId && criterion.required));
        insist(body.action !== "complete" || contestedRequired.length === 0,422,"CONTESTED_EVIDENCE",`Resolva a evidência contestada antes de concluir: ${contestedRequired.map(v=>v.criterionId + " / " + v.sourceRef).join(", ")}.`);

        // Exige todos os requisitos para concluir.
        insist(
          body.action !== "complete" ||
            result.complete,
          422,
          "PENDING_CRITERIA",
          pendingAssessmentMessage(p,row.config),
        );

        // Rascunhos não possuem resultado definitivo.
        if (body.action !== "complete") {
          result.status = "Em avaliação";
          result.complete = false;
          result.final = null;
          result.contributions = null;
          result.route = null;
        }

        await c.query(
          `UPDATE disec_evaluation
           SET
             payload = $2,
             result = $3,
             revision = revision + 1,
             completed_at =
               CASE
                 WHEN $4 THEN now()
                 ELSE NULL
               END
           WHERE id = $1`,
          [
            row.id,
            {
              ...p,
              evidenceValidations,
              scores: row.config.criteria.map(
                (c) =>
                  p.scores.find(
                    (s) => s.id === c.id,
                  ) ?? {
                    id: c.id,
                    value: null,
                    filledBy: null,
                    justification: "",
                    evidence: "",
                  },
              ),
            },
            result,
            body.action === "complete",
          ],
        );

        // Registra a alteração na auditoria.
        await event(
          c,
          actor,
          body.action === "complete"
            ? "DISEC_EVALUATION_COMPLETED"
            : "DISEC_EVALUATION_SAVED",
          row.id,
          requestId,
          {
            revision: row.revision,
            status: row.result.status,
          },
          {
            revision: row.revision + 1,
            status: result.status,
            version: row.method_version,
          },
        );
      }

      // Retorna o histórico atualizado.
      return {
        status: 200,
        data: await history(c, a.id),
      };
    },
  );

  return reply(
    res,
    response.status,
    response.data,
  );
}
