/**
 * GUIA DE LEITURA — server/disec.mjs
 * Função: Rotas de metodologia DISEC, simulação, avaliações, histórico e ordem de abordagem.
 * Efeitos: Persiste versões e avaliações; valida papel, alocação, rascunho e conclusão.
 * Manutenção: Contratos e fluxo de avaliação. Regras matemáticas ficam em shared; versões concluídas
 *   permanecem imutáveis.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { randomUUID } from "node:crypto";
import {
  defaultMethod,
  validateMethod,
  calculateAssessment,
  calculatePillars,
  approachOrder,
} from "../shared/disec-method.mjs";
import { insist, DomainError } from "./domain.mjs";
import {
  transaction,
  mutation,
  event,
  getAnalysis,
  shape,
  text,
} from "./repository.mjs";
function checked(fn) {
  try {
    return fn();
  } catch (e) {
    throw new DomainError(422, "INVALID_METHODOLOGY", e.message);
  }
}
const methods = async (c) =>
  (await c.query("SELECT * FROM disec_method ORDER BY version DESC")).rows;
const empty = (m) => ({
  scores: m.criteria.map((c) => ({
    id: c.id,
    value: null,
    justification: "",
    evidence: "",
  })),
  primaryVertical: "",
  secondaryVerticals: [],
  verticalReason: "",
  interviewDate: "",
  participants: "",
  strengths: "",
  limitations: "",
});
// Reúne avaliações da empresa e as versões de metodologia; uma avaliação anterior continua disponível
// durante uma reavaliação.
async function history(c, id) {
  const a = await getAnalysis(c, id);
  const rows = (
    await c.query(
      "SELECT e.*,u.name evaluator_name,m.config method FROM disec_evaluation e JOIN disec_method m ON m.version=e.method_version JOIN app_user u ON u.id=e.evaluator WHERE e.startup_id=$1 ORDER BY e.created_at DESC,e.id",
      [a.startup_id],
    )
  ).rows;
  return {
    items: rows,
    analysisId: id,
    canCreate: a.archived_at === null && a.state === "EM_AUDITORIA",
    methods: await methods(c),
  };
}
// Despacha rotas DISEC. Simular não grava avaliação; ativar cria metodologia; concluir congela uma
// avaliação.
export async function handleDisec({
  path,
  req,
  res,
  actor,
  requestId,
  reply,
  bodyOf,
}) {
  insist(
    ["ADMIN", "ANALISTA"].includes(actor.role),
    403,
    "FORBIDDEN",
    "Avaliações internas exigem perfil de analista ou administrador.",
  );
  const match = path.match(/^\/api\/disec\/analyses\/([0-9a-f-]{36})$/i);
  const known =
    path === "/api/disec/methods" ||
    path === "/api/disec/simulate" ||
    path === "/api/disec/approach" ||
    match;
  insist(known, 404, "NOT_FOUND", "Recurso não encontrado.");
  if (req.method === "GET") {
    const data = await transaction(actor, async (c) => {
      if (path === "/api/disec/methods")
        return { items: await methods(c), initial: defaultMethod };
      if (match) return history(c, match[1]);
      if (path === "/api/disec/approach") {
        const current = (await methods(c))[0];
        const rows = (
          await c.query(
            `SELECT e.id,e.startup_id,s.name,e.result,e.completed_at,e.method_version FROM disec_evaluation e JOIN startup s ON s.id=e.startup_id WHERE s.archived_at IS NULL AND e.completed_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM disec_evaluation n WHERE n.startup_id=e.startup_id AND n.completed_at IS NOT NULL AND (n.created_at,n.id)>(e.created_at,e.id))`,
          )
        ).rows;
        // Scores from different methodologies are never silently ranked together.
        const groups = [];
        for (const m of await methods(c))
          groups.push({
            version: m.version,
            config: m.config,
            items: approachOrder(
              rows.filter((r) => r.method_version === m.version),
              m.config,
            ),
          });
        return { groups, currentVersion: current?.version ?? null };
      }
      throw new DomainError(405, "METHOD_NOT_ALLOWED", "Método não permitido.");
    });
    return reply(res, 200, data);
  }
  insist(
    req.method === "POST",
    405,
    "METHOD_NOT_ALLOWED",
    "Método não permitido.",
  );
  const body = await bodyOf(req);
  if (path === "/api/disec/simulate") {
    insist(
      actor.role === "ADMIN",
      403,
      "ADMIN_ONLY",
      "Somente administrador pode simular metodologias.",
    );
    shape(body, ["config", "notes"]);
    return reply(
      res,
      200,
      checked(() => calculatePillars(body.notes, validateMethod(body.config))),
    );
  }
  const response = await mutation(
    actor,
    req.method + " " + path,
    req.headers["idempotency-key"],
    body,
    requestId,
    async (c) => {
      if (path === "/api/disec/methods") {
        insist(
          actor.role === "ADMIN",
          403,
          "ADMIN_ONLY",
          "Somente administrador altera a metodologia.",
        );
        shape(body, ["config", "reason", "baseVersion"]);
        const config = checked(() => validateMethod(body.config));
        const reason = text(body.reason, "Justificativa", 2000, 10);
        await c.query(
          "SELECT pg_advisory_xact_lock(hashtext('adtis:disec-method'))",
        );
        const current = (await methods(c))[0];
        insist(
          body.baseVersion === (current?.version ?? 0),
          409,
          "STALE_METHOD",
          "Metodologia alterada. Recarregue antes de salvar.",
        );
        const version = (current?.version ?? 0) + 1;
        await c.query(
          "INSERT INTO disec_method(version,config,reason,created_by) VALUES($1,$2,$3,$4)",
          [version, config, reason, actor.id],
        );
        await event(
          c,
          actor,
          "DISEC_METHOD_ACTIVATED",
          String(version),
          requestId,
          { version: current?.version ?? 0 },
          { version, reason },
        );
        return { status: 201, data: { version, config } };
      }
      insist(match, 405, "METHOD_NOT_ALLOWED", "Método não permitido.");
      shape(body, ["action", "id", "revision", "methodVersion", "payload"]);
      const a = await getAnalysis(c, match[1], true);
      insist(
        a.assigned_to === actor.id &&
          !a.archived_at &&
          a.state === "EM_AUDITORIA",
        403,
        "NOT_ASSIGNED",
        "A avaliação exige startup ativa, auditoria iniciada e alocação ao avaliador.",
      );
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        "disec:" + a.startup_id,
      ]);
      if (body.action === "create") {
        const current = (await methods(c))[0];
        insist(
          current,
          409,
          "METHOD_REQUIRED",
          "O administrador precisa ativar a metodologia inicial.",
        );
        insist(
          body.methodVersion === current.version,
          409,
          "STALE_METHOD",
          "A metodologia mudou. Recarregue antes de iniciar.",
        );
        const previous = (
          await c.query(
            "SELECT * FROM disec_evaluation WHERE startup_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1",
            [a.startup_id],
          )
        ).rows[0];
        insist(
          !previous || previous.completed_at,
          409,
          "DRAFT_EXISTS",
          "Já existe uma avaliação em andamento.",
        );
        const id = randomUUID(),
          payload = empty(current.config),
          result = checked(() => calculateAssessment(payload, current.config));
        await c.query(
          "INSERT INTO disec_evaluation(id,startup_id,analysis_id,method_version,evaluator,supersedes,payload,result) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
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
        await event(c, actor, "DISEC_EVALUATION_CREATED", id, requestId, null, {
          version: current.version,
          supersedes: previous?.id ?? null,
        });
      } else {
        insist(
          ["save", "complete"].includes(body.action),
          422,
          "INVALID_ACTION",
          "Ação inválida.",
        );
        const row = (
          await c.query(
            "SELECT e.*,m.config FROM disec_evaluation e JOIN disec_method m ON m.version=e.method_version WHERE e.id=$1 AND e.startup_id=$2",
            [body.id, a.startup_id],
          )
        ).rows[0];
        insist(row, 404, "NOT_FOUND", "Avaliação não encontrada.");
        insist(
          row.evaluator === actor.id &&
            row.analysis_id === a.id &&
            !row.completed_at,
          409,
          "FROZEN",
          "Avaliação concluída ou pertencente a outro responsável.",
        );
        insist(
          body.revision === row.revision,
          409,
          "STALE_REVISION",
          "Avaliação alterada. Recarregue para continuar.",
        );
        const p = body.payload;
        shape(p, [
          "scores",
          "primaryVertical",
          "secondaryVerticals",
          "verticalReason",
          "interviewDate",
          "participants",
          "strengths",
          "limitations",
        ]);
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
        for (const s of p.scores)
          shape(s, ["id", "value", "justification", "evidence"]);
        const result = checked(() => calculateAssessment(p, row.config));
        insist(
          body.action !== "complete" || result.complete,
          422,
          "PENDING_CRITERIA",
          "Complete critérios, justificativas, evidências, verticais e entrevista antes de concluir.",
        );
        if (body.action !== "complete") {
          result.status = "Em avaliação";
          result.complete = false;
          result.final = null;
          result.contributions = null;
          result.route = null;
        }
        await c.query(
          "UPDATE disec_evaluation SET payload=$2,result=$3,revision=revision+1,completed_at=CASE WHEN $4 THEN now() ELSE NULL END WHERE id=$1",
          [
            row.id,
            {
              ...p,
              scores: row.config.criteria.map(
                (c) =>
                  p.scores.find((s) => s.id === c.id) ?? {
                    id: c.id,
                    value: null,
                    justification: "",
                    evidence: "",
                  },
              ),
            },
            result,
            body.action === "complete",
          ],
        );
        await event(
          c,
          actor,
          body.action === "complete"
            ? "DISEC_EVALUATION_COMPLETED"
            : "DISEC_EVALUATION_SAVED",
          row.id,
          requestId,
          { revision: row.revision, status: row.result.status },
          {
            revision: row.revision + 1,
            status: result.status,
            version: row.method_version,
          },
        );
      }
      return { status: 200, data: await history(c, a.id) };
    },
  );
  return reply(res, response.status, response.data);
}
