import { createHash } from "node:crypto";
import { childUuid } from "./child-payload.mjs";
import { DomainError, insist } from "./domain.mjs";
import { shape, text, transaction } from "./repository.mjs";

const route = /^\/api\/filho\/oportunidades\/([a-z0-9][a-z0-9_-]{0,39})\/([a-f0-9-]{36})$/;
const states = new Set(["IDENTIFIED","TRIAGE","CONTACT","ANALYSIS","CONVERTED","DISCARDED"]);
const channels = new Set(["EMAIL", "PHONE", "WHATSAPP", "MEETING", "OTHER"]);

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function changes(body) {
  shape(body, ["revision", "reason", "state", "ownerId", "companyId", "nextAction", "dueOn", "interested", "contactChannel"]);
  insist(Number.isInteger(body.revision) && body.revision > 0 && body.revision <= 2_147_483_647 &&
    (body.state === undefined || states.has(body.state)) &&
    (body.ownerId == null || typeof body.ownerId === "string" && /^[A-Za-z0-9._@-]{1,200}$/.test(body.ownerId)) &&
    (body.companyId == null || typeof body.companyId === "string" && childUuid.test(body.companyId)) &&
    (body.dueOn == null || validDate(body.dueOn)) &&
    (body.interested == null || typeof body.interested === "boolean") &&
    (body.contactChannel == null || channels.has(body.contactChannel)),
  422, "INVALID_CHILD_OPPORTUNITY", "Confira a etapa, a revisão e os vínculos da oportunidade.");
  const result = { ...body, reason: text(body.reason, "Justificativa", 1000, 8) };
  if (body.nextAction !== undefined) result.nextAction = text(body.nextAction, "Próxima ação", 500, 0);
  return result;
}

export async function handleChildOpportunity({ path, req, res, actor, requestId, reply, bodyOf }) {
  if (req.method === "GET" && path === "/api/filho/responsaveis") {
    const { rows } = await transaction(actor, c => c.query("SELECT captacao.child_opportunity_owners() data"));
    reply(res, 200, { items: rows[0].data });
    return true;
  }
  if (req.method === "GET" && path === "/api/filho/empresas") {
    const query = new URL(req.url, "http://localhost").searchParams.get("busca");
    const filter = text(query, "Busca de empresa", 120, 2);
    const { rows } = await transaction(actor, c => c.query("SELECT captacao.child_opportunity_company_search($1) data", [filter]));
    reply(res, 200, { items: rows[0].data });
    return true;
  }
  const match = route.exec(path);
  if (!match) return false;
  const [, instance, person] = match;
  insist(childUuid.test(person), 404, "NOT_FOUND", "Oportunidade indisponível.");
  if (req.method === "GET") {
    const { rows } = await transaction(actor, c => c.query("SELECT captacao.child_opportunity_view($1,$2) data", [instance, person]));
    reply(res, 200, rows[0].data);
    return true;
  }
  insist(req.method === "POST", 405, "METHOD_NOT_ALLOWED", "Método não permitido.");
  const patch = changes(await bodyOf(req));
  const idempotency = req.headers["idempotency-key"];
  insist(typeof idempotency === "string" && childUuid.test(idempotency),
    400, "IDEMPOTENCY_REQUIRED", "Envie uma chave Idempotency-Key UUID válida.");
  const hash = createHash("sha256").update(JSON.stringify(patch,Object.keys(patch).sort())).digest("hex");
  try {
    const { rows } = await transaction(actor, c => c.query(
      "SELECT captacao.update_child_opportunity($1,$2,$3,$4,$5,$6) data",
      [instance, person, patch, requestId, idempotency, hash],
    ));
    reply(res, 200, rows[0].data);
  } catch (error) {
    if (error.code === "P0002") throw new DomainError(404, "NOT_FOUND", "Oportunidade indisponível.");
    const messages = {
      CHILD_OPPORTUNITY_NEEDS_COMPANY: "Vincule uma empresa antes de converter.",
      INVALID_CHILD_OPPORTUNITY_STATE: "Avance a oportunidade na ordem da triagem.",
      INVALID_CHILD_OPPORTUNITY_OWNER: "Selecione um responsável autorizado.",
      CHILD_OPPORTUNITY_CONVERTED: "A oportunidade já foi convertida.",
      CHILD_OPPORTUNITY_REPLAY_CONFLICT: "A chave de idempotência já foi usada com outros dados.",
    };
    if (messages[error.message]) throw new DomainError(409, error.message, messages[error.message]);
    throw error;
  }
  return true;
}
