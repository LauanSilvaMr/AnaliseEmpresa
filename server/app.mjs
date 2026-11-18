import {
  createAuth,
  realAuthEnabled,
  validateAuthConfig,
  sessionCookie,
  authPool,
} from "./auth.mjs";
/**
 * GUIA DE LEITURA — server/app.mjs
 * Função: Entrada HTTP da API: sessões administrativas e demonstrativas, cadastro, triagem, análises e retenção.
 * Efeitos: Lê e grava no PostgreSQL por transações; valida origem, permissões, corpo e revisões.
 * Manutenção: Novas rotas e contratos passam aqui; cálculo DISEC fica em shared/disec-method.mjs. Não
 *   habilita publicação de avaliações. Autenticação hospedada em auth.mjs.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { handleDisec } from "./disec.mjs";
import { validateEvidence } from "../shared/triage-evidence.mjs";
import { normalizeSector } from "../shared/sectors.mjs";
import {
  cleanProfile,
  preTriage,
  lookupCompany,
  resolveLookup,
} from "./startup-onboarding.mjs";
import { validateCriteria } from "../shared/criteria.mjs";
import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import {
  pool,
  transaction,
  audit,
  mutation,
  event,
  startups,
  currentVaultSQL,
  getAnalysis,
  editable,
  version,
  shape,
  text,
} from "./repository.mjs";
import {
  DomainError,
  insist,
  calculate,
  assertTransition,
  DEMO_RULES,
} from "./domain.mjs";
import { databaseStatus } from "./database-status.mjs";
import { validateLegalIdentity } from "./legal-identity.mjs";

import {
  evaluationMetrics,
  disecEvaluationMetrics,
} from "./evaluation-metrics.mjs";

import { frontendHandler } from "./frontend.mjs";
import { sessionDurationSeconds } from "./session-policy.mjs";
import {
  createIdentityService,
  legacyIdentityActor,
  identityCookie,
} from "./identity.mjs";
import { dispatchQuestionnaires } from "./questionnaires.mjs";
import { internalRanking } from "./internal-ranking.mjs";
const actors = {
  ADMIN: "marina",
  ANALISTA: "rafael",
  REVISOR: "beatriz",
  USUÁRIO: "lucas",
};
const sessions = new Map();
const limits = new Map();
// Padroniza JSON, cabeçalhos e ausência de cache. Os erros da API continuam JSON, inclusive quando o
// frontend está integrado.
function reply(res, status, data, headers = {}) {
  res.writeHead(status, {
    "Content-Type":
      status >= 400
        ? "application/problem+json; charset=utf-8"
        : "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...headers,
  });
  res.end(JSON.stringify(data));
}
// Lê e valida o corpo JSON dentro dos limites permitidos; protege a API antes de chegar às regras de
// negócio.
async function bodyOf(req, maxBytes = 128 * 1024) {
  insist(
    (req.headers["content-type"] || "").split(";")[0] === "application/json",
    415,
    "JSON_REQUIRED",
    "Envie conteúdo JSON.",
  );
  let size = 0,
    chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    insist(
      size <= maxBytes,
      413,
      "BODY_TOO_LARGE",
      "Conteúdo acima do limite.",
    );
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new DomainError(400, "INVALID_JSON", "JSON inválido.");
  }
}
// Resolve a sessão demonstrativa e consulta o perfil ativo. Não é autenticação adequada para produção.
async function identity(req) {
  const token = (req.headers.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("adtis_demo="))
    ?.slice(11);
  const s = token && sessions.get(token);
  if (!s || s.expires < Date.now()) {
    if (token) sessions.delete(token);
    throw new DomainError(
      401,
      "SESSION_REQUIRED",
      "Sua sessão expirou. Reconecte para continuar; mantenha esta página aberta para preservar o preenchimento.",
    );
  }
  const current = await pool.query(
    "SELECT id,name,role FROM app_user WHERE id=$1 AND active",
    [s.actor.id],
  );
  if (!current.rowCount) {
    sessions.delete(token);
    throw new DomainError(401, "SESSION_REVOKED", "A conta foi desativada.");
  }
  return current.rows[0];
}
// Restringe mutações aos perfis internos previstos pelo fluxo.
function internal(actor) {
  insist(
    ["ADMIN", "ANALISTA"].includes(actor.role),
    403,
    "FORBIDDEN",
    "Seu perfil não permite esta ação.",
  );
}
// Valida identificadores antes de consultar ou alterar registros.
function uuid(value) {
  insist(
    /^[0-9a-f-]{36}$/i.test(value),
    404,
    "NOT_FOUND",
    "Recurso não encontrado.",
  );
  return value;
}
// Cria o servidor HTTP. Sessões, origem e limites são verificados antes das rotas; mutações usam
// transações e idempotência.
export function createApp({
  allowTestProfiles = false,
  registryFetcher,
  authQuery,
  frontendDirectory,
} = {}) {
  if (registryFetcher && process.env.NODE_ENV !== "test")
    throw Error("Registry test fetcher requires NODE_ENV=test");
  if (allowTestProfiles && process.env.NODE_ENV !== "test")
    throw Error("Test profiles require NODE_ENV=test");
  const realAuth = realAuthEnabled();
  validateAuthConfig();
  if (authQuery && process.env.NODE_ENV !== "test")
    throw Error("Auth test query requires NODE_ENV=test");
  const auth = createAuth(authQuery);
  const v2Enabled = process.env.ADTIS_V2_ENABLED === "true";
  const v2Identity = v2Enabled
    ? createIdentityService({
        authQuery: authQuery || ((...args) => authPool().query(...args)),
      })
    : null;
  let loginWindow = 0,
    loginAttempts = 0;
  const originalIdentity = realAuth ? auth.identity : identity;
  const resolveIdentity = async (req) => {
    if (
      v2Identity &&
      (req.headers.cookie || "").includes("adtis_v2_session=")
    ) {
      const current = await v2Identity.identity(req);
      insist(
        current?.accessRole === "SUPERADMIN",
        403,
        "V2_ONLY",
        "Use os módulos autorizados da ADTIS 2.0.",
      );
      return current;
    }
    return originalIdentity(req);
  };
  const v2LoginLimits = new Map();
  insist(
    realAuth ||
      (process.env.DEMO_MODE === "true" &&
        process.env.NODE_ENV !== "production"),
    503,
    "DEMO_ONLY",
    "Configure AUTH_MODE=admin ou o ambiente demonstrativo local.",
  );
  const serveFrontend = frontendDirectory && frontendHandler(frontendDirectory);
  return createServer(async (req, res) => {
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);
    let actor;
    try {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      if (serveFrontend && (await serveFrontend(req, res, path))) return;
      const modifying = !["GET", "HEAD"].includes(req.method);
      if (path !== "/api/demo/session" && path !== "/api/health") {
        try {
          actor = await resolveIdentity(req);
        } catch {}
      }
      const ip = req.socket.remoteAddress;
      const window = Math.floor(Date.now() / 60000);
      if (limits.size > 2000) limits.clear();
      const rate = limits.get(ip);
      const count = rate?.window === window ? rate.count + 1 : 1;
      limits.set(ip, { window, count });
      insist(
        count <= 240,
        429,
        "RATE_LIMIT",
        "Muitas requisições. Tente novamente em um minuto.",
      );
      if (modifying) {
        insist(
          req.headers.origin === process.env.APP_ORIGIN,
          403,
          "ORIGIN_FORBIDDEN",
          "Origem da requisição não permitida.",
        );
      }
      if (path.startsWith("/api/v2/")) {
        insist(
          v2Enabled,
          404,
          "NOT_FOUND",
          "Módulos ADTIS 2.0 não estão ativados neste ambiente.",
        );
        if (
          ["/api/v2/auth/login", "/api/v2/auth/recover"].includes(path) &&
          modifying
        ) {
          const attempts = v2LoginLimits.get(ip);
          const value = attempts?.window === window ? attempts.count + 1 : 1;
          if (v2LoginLimits.size > 2000) v2LoginLimits.clear();
          v2LoginLimits.set(ip, { window, count: value });
          insist(
            value <= 10,
            429,
            "RATE_LIMIT",
            "Aguarde um minuto antes de tentar novamente.",
          );
        }
        const publicRoute =
          path.startsWith("/api/v2/public/forms/") ||
          [
            "/api/v2/auth/login",
            "/api/v2/auth/recover",
            "/api/v2/auth/reset",
            "/api/v2/auth/accept-invitation",
            "/api/v2/auth/logout",
          ].includes(path);
        let current = null;
        if (!publicRoute) {
          current = await v2Identity.identity(req);
          if (!current && legacyIdentityActor(actor)) {
            const query = authQuery || ((...args) => authPool().query(...args));
            const live = await query(
              "SELECT adtis.v2_auth_actor($1) AS actor",
              [actor.id],
            );
            current = live.rows[0]?.actor || null;
          }
        }
        const documentUpload =
          req.method === "POST" &&
          /^\/api\/v2\/portal\/companies\/[^/]+\/documents$/.test(path);
        const data = modifying
          ? await bodyOf(req, documentUpload ? 7 * 1024 * 1024 : 256 * 1024)
          : {};
        const context = {
          path,
          method: req.method,
          body: data,
          req,
          actor: current,
          requestId,
        };
        let result = await v2Identity.dispatch(context);
        if (result && path === "/api/v2/auth/logout") {
          const demoToken = (req.headers.cookie || "")
            .split(";")
            .map((x) => x.trim())
            .find((x) => x.startsWith("adtis_demo="))
            ?.slice(11);
          if (demoToken) sessions.delete(demoToken);
          result.headers = {
            ...result.headers,
            "Set-Cookie": [
              identityCookie(),
              sessionCookie(),
              "adtis_demo=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0",
            ],
          };
          if (realAuth) await auth.logout(req);
        }
        if (!result && path === "/api/v2/ranking" && req.method === "GET")
          result = {
            status: 200,
            data: await internalRanking(current, url.searchParams),
          };
        if (!result) result = await dispatchQuestionnaires(context);
        insist(result, 404, "NOT_FOUND", "Recurso ADTIS 2.0 não encontrado.");
        return reply(res, result.status, result.data, result.headers);
      }
      if (path === "/api/auth/login" && req.method === "POST") {
        insist(realAuth, 404, "NOT_FOUND", "Recurso não encontrado.");
        const minute = Math.floor(Date.now() / 60000);
        if (minute !== loginWindow) {
          loginWindow = minute;
          loginAttempts = 0;
        }
        insist(
          ++loginAttempts <= 10,
          429,
          "RATE_LIMIT",
          "Aguarde um minuto antes de tentar novamente.",
        );
        if (v2Identity) {
          const response = await v2Identity.dispatch({
            path: "/api/v2/auth/login",
            method: "POST",
            body: await bodyOf(req),
            req,
            requestId,
          });
          return reply(res, response.status, response.data, response.headers);
        }
        const result = await auth.login(await bodyOf(req), req);
        return reply(
          res,
          200,
          { actor: result.actor, mode: "PRIVATE_TEST" },
          { "Set-Cookie": sessionCookie(result.token) },
        );
      }
      if (path === "/api/auth/logout" && req.method === "POST") {
        insist(realAuth, 404, "NOT_FOUND", "Recurso não encontrado.");
        await auth.logout(req);
        if (v2Identity)
          await v2Identity.dispatch({
            path: "/api/v2/auth/logout",
            method: "POST",
            req,
            requestId,
          });
        return reply(
          res,
          200,
          { ok: true },
          {
            "Set-Cookie": v2Identity
              ? [sessionCookie(), identityCookie()]
              : sessionCookie(),
          },
        );
      }
      if (path === "/api/health" && req.method === "GET") {
        const db = await pool.query("SELECT version() AS version");
        return reply(res, 200, {
          status: "ok",
          mode: realAuth ? "PRIVATE_TEST" : "DEMONSTRACAO",
          database: db.rows[0].version.split(" ").slice(0, 2).join(" "),
          tlsVerified: true,
          features: { v2: process.env.ADTIS_V2_ENABLED === "true" },
          rules: DEMO_RULES,
        });
      }
      if (path === "/api/demo/session" && req.method === "POST") {
        insist(!realAuth, 404, "NOT_FOUND", "Recurso não encontrado.");
        const b = await bodyOf(req);
        shape(b, ["profile"]);
        insist(
          b.profile === "ADMIN" || allowTestProfiles,
          403,
          "ADMIN_ONLY",
          "Somente o perfil Administrador está disponível nesta etapa.",
        );
        const id = actors[b.profile];
        insist(id, 422, "INVALID_PROFILE", "Perfil inválido.");
        const u = await pool.query(
          "SELECT id,name,role FROM app_user WHERE id=$1 AND active",
          [id],
        );
        insist(
          u.rowCount,
          503,
          "SEED_REQUIRED",
          "Execute a preparação do banco.",
        );
        const old = (req.headers.cookie || "")
          .split(";")
          .map((s) => s.trim())
          .find((s) => s.startsWith("adtis_demo="))
          ?.slice(11);
        if (old) sessions.delete(old);
        const token = randomBytes(32).toString("hex");
        if (sessions.size > 1000) {
          for (const [key, s] of sessions)
            if (s.expires < Date.now()) sessions.delete(key);
          insist(
            sessions.size < 1000,
            429,
            "SESSION_LIMIT",
            "Limite de sessões demonstrativas.",
          );
        }
        sessions.set(token, {
          actor: u.rows[0],
          expires:
            Date.now() + sessionDurationSeconds({ demonstration: true }) * 1000,
        });
        await transaction(u.rows[0], (c) =>
          audit(c, u.rows[0], "DEMO_SESSION_STARTED", id, requestId),
        );
        return reply(
          res,
          200,
          { actor: u.rows[0], mode: "DEMONSTRACAO" },
          {
            "Set-Cookie": `adtis_demo=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${sessionDurationSeconds({ demonstration: true })}${process.env.APP_ORIGIN?.startsWith("https://") ? "; Secure" : ""}`,
          },
        );
      }
      actor = await resolveIdentity(req);
      if (path.startsWith("/api/disec/"))
        return await handleDisec({
          path,
          req,
          res,
          actor,
          requestId,
          reply,
          bodyOf,
        });
      insist(
        actor.role === "ADMIN" || (!realAuth && allowTestProfiles),
        403,
        "ADMIN_ONLY",
        "Somente Administrador está habilitado.",
      );
      if (path === "/api/environment/database" && req.method === "GET") {
        insist(
          actor.role === "ADMIN",
          403,
          "FORBIDDEN",
          "Somente o administrador consulta o diagnóstico do ambiente.",
        );
        return reply(res, 200, await databaseStatus(pool));
      }
      if (
        [
          "/api/startups/archived",
          "/api/startups/vault",
          "/api/startups/trash",
        ].includes(path) &&
        req.method === "GET"
      ) {
        insist(
          actor.role === "ADMIN",
          403,
          "FORBIDDEN",
          "Somente administradores acessam Arquivadas, Lixeira e Baú.",
        );
        return reply(
          res,
          200,
          await transaction(actor, async (c) => ({
            items: await startups(
              c,
              path.endsWith("/vault")
                ? "VAULT"
                : path.endsWith("/trash")
                  ? "TRASH"
                  : "ARCHIVED",
            ),
          })),
        );
      }
      if (path === "/api/session" && req.method === "GET")
        return reply(res, 200, {
          actor,
          mode: realAuth ? "PRIVATE_TEST" : "DEMONSTRACAO",
          features: { v2: process.env.ADTIS_V2_ENABLED === "true" },
        });
      if (path === "/api/startups" && req.method === "GET")
        return reply(
          res,
          200,
          await transaction(actor, async (c) => ({ items: await startups(c) })),
        );
      if (path === "/api/analyses" && req.method === "GET") {
        internal(actor);
        return reply(
          res,
          200,
          await transaction(actor, async (c) => ({
            items: (
              await c.query(
                "SELECT a.*,s.name,s.sector,u.name assigned_name FROM analysis a JOIN startup s ON s.id=a.startup_id JOIN app_user u ON u.id=a.assigned_to WHERE s.archived_at IS NULL ORDER BY a.updated_at DESC",
              )
            ).rows,
          })),
        );
      }
      if (path === "/api/audit-events" && req.method === "GET") {
        insist(
          actor.role === "ADMIN",
          403,
          "FORBIDDEN",
          "Somente administradores consultam auditoria.",
        );
        return reply(
          res,
          200,
          await transaction(actor, async (c) => ({
            items: (
              await c.query(
                "SELECT a.*,u.name actor_name FROM audit_event a LEFT JOIN app_user u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 100",
              )
            ).rows,
          })),
        );
      }
      if (path === "/api/metrics" && req.method === "GET") {
        const months = Number(url.searchParams.get("months") || 6);
        insist(
          [6, 12].includes(months),
          422,
          "INVALID_PERIOD",
          "Escolha 6 ou 12 meses.",
        );
        return reply(
          res,
          200,
          await transaction(actor, async (c) => {
            const list = await startups(c),
              pub = list.filter(
                (s) =>
                  s.disecApproved?.evaluationId &&
                  Number.isFinite(s.disecApproved?.result?.final),
              );

            const evaluation = await disecEvaluationMetrics(c, months);
            const legacyEvaluation =
              actor.role === "USUARIO"
                ? undefined
                : await evaluationMetrics(c, months);

            const pendingApprovalResult = await c.query(`
  SELECT count(*)::int AS total
  FROM disec_evaluation e
  JOIN startup s
    ON s.id = e.startup_id
  WHERE e.completed_at IS NOT NULL
    AND s.archived_at IS NULL
    AND s.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM disec_approval ap
      WHERE ap.evaluation_id = e.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM disec_evaluation newer
      WHERE newer.startup_id = e.startup_id
        AND (
          newer.created_at,
          newer.id
        ) > (
          e.created_at,
          e.id
        )
    )
`);

            const pendingApprovals = pendingApprovalResult.rows[0].total;

            return {
              evaluation,
              legacyEvaluation,
              pendingApprovals,
              startups: list.length,
              published: pub.length,
              inProgress: list.filter((s) =>
                ["EM_TRIAGEM", "EM_AUDITORIA", "EM_REVISAO"].includes(s.state),
              ).length,
              inReview: list.filter((s) => s.state === "EM_REVISAO").length,

              average: pub.length
                ? Math.round(
                    pub.reduce(
                      (total, startup) =>
                        total + startup.disecApproved.result.final,
                      0,
                    ) / pub.length,
                  )
                : null,

              flags: pub.reduce((n, s) => n + (s.flags || 0), 0),
              flagged: pub.filter((s) => s.flags > 0).length,
              bands: evaluation.bands.map(({ name }) => ({
                name,
                count: pub.filter((s) => s.disecApproved.result.status === name)
                  .length,
                percent: pub.length
                  ? Math.round(
                      (pub.filter((s) => s.disecApproved.result.status === name)
                        .length /
                        pub.length) *
                        100,
                    )
                  : 0,
              })),
            };
          }),
        );
      }
      if (path === "/api/criteria" && req.method === "GET") {
        insist(
          actor.role === "ADMIN",
          403,
          "ADMIN_ONLY",
          "Somente o administrador pode gerenciar critérios.",
        );
        return reply(
          res,
          200,
          await transaction(actor, async (c) => ({
            versions: (
              await c.query(
                "SELECT * FROM criteria_catalog ORDER BY revision DESC",
              )
            ).rows,
          })),
        );
      }
      if (path === "/api/registry/cnpj" && req.method === "POST") {
        internal(actor);
        const data = await bodyOf(req);
        shape(data, ["document"]);
        return reply(
          res,
          200,
          await lookupCompany(data.document, actor.id, registryFetcher),
        );
      }
      const match = path.match(
        /^\/api\/analyses\/([^/]+)(?:\/(scores|transition|flags|comments))?$/,
      );
      if (match && req.method === "GET" && !match[2]) {
        internal(actor);
        return reply(
          res,
          200,
          await transaction(actor, (c) => getAnalysis(c, uuid(match[1]))),
        );
      }
      if (modifying) {
        internal(actor);
        const body = await bodyOf(req);
        const response = await mutation(
          actor,
          `${req.method} ${path}`,
          req.headers["idempotency-key"],
          body,
          requestId,
          async (c) => {
            if (path === "/api/criteria" && req.method === "POST") {
              insist(
                actor.role === "ADMIN",
                403,
                "ADMIN_ONLY",
                "Somente o administrador pode gerenciar critérios.",
              );
              shape(body, ["baseVersion", "items", "reason"]);
              const reason = text(body.reason, "Justificativa", 1000, 10);
              let items;
              try {
                items = validateCriteria(body.items);
              } catch (e) {
                throw new DomainError(422, "INVALID_CRITERIA", e.message);
              }
              await c.query(
                "SELECT pg_advisory_xact_lock(hashtext('adtis:criteria'))",
              );
              const current = (
                await c.query(
                  "SELECT * FROM criteria_catalog ORDER BY revision DESC LIMIT 1",
                )
              ).rows[0];
              insist(
                body.baseVersion === current.version,
                409,
                "STALE_CATALOG",
                "O catálogo mudou. Recarregue antes de salvar.",
              );
              const revision = current.revision + 1,
                version = "catalog-" + revision;
              await c.query(
                "INSERT INTO criteria_catalog(version,revision,items,reason,created_by) VALUES($1,$2,$3,$4,$5)",
                [version, revision, JSON.stringify(items), reason, actor.id],
              );
              await event(
                c,
                actor,
                "CRITERIA_VERSION_CREATED",
                version,
                requestId,
                { version: current.version, items: current.items },
                { version, items, reason },
              );
              return { status: 201, data: { version, revision, items } };
            }
            const triageMatch = path.match(
              /^\/api\/analyses\/([^/]+)\/triage-(refresh|save|evidence)$/,
            );
            if (triageMatch && req.method === "POST") {
              const a = await getAnalysis(c, uuid(triageMatch[1]), true);
              editable(a, actor);
              version(a, body.revision);
              insist(
                a.state === "EM_TRIAGEM" && !a.archived_at,
                409,
                "TRIAGE_FROZEN",
                "A triagem não está editável.",
              );
              shape(
                body,
                triageMatch[2] === "refresh"
                  ? ["revision"]
                  : triageMatch[2] === "save"
                    ? ["revision", "profile"]
                    : ["revision", "action", "id", "evidence"],
              );
              const identity = (
                await c.query(
                  "SELECT document_type,document_value,profile FROM startup_legal_identity WHERE startup_id=$1",
                  [a.startup_id],
                )
              ).rows[0];
              insist(
                identity,
                422,
                "LEGAL_IDENTITY_REQUIRED",
                "Cadastre primeiro o documento da startup.",
              );
              let profile = { ...identity.profile },
                registry = profile.registry;
              let evidenceEvent = null,
                evidenceMeta = null;
              if (triageMatch[2] === "evidence") {
                insist(
                  ["add", "update", "archive", "restore"].includes(body.action),
                  422,
                  "INVALID_EVIDENCE_ACTION",
                  "Ação de documento inválida.",
                );
                const records = [...(profile.evidence || [])];
                let record;
                if (body.action === "add") {
                  insist(
                    records.length < 200,
                    422,
                    "EVIDENCE_LIMIT",
                    "Limite de 200 referências por cadastro.",
                  );
                  let clean;
                  try {
                    clean = validateEvidence(body.evidence);
                  } catch (e) {
                    throw new DomainError(422, "INVALID_EVIDENCE", e.message);
                  }
                  record = {
                    ...clean,
                    id: randomUUID(),
                    createdBy: actor.id,
                    createdAt: new Date().toISOString(),
                  };
                  records.push(record);
                } else {
                  const index = records.findIndex((e) => e.id === body.id);
                  insist(
                    index >= 0,
                    404,
                    "NOT_FOUND",
                    "Referência não encontrada.",
                  );
                  record = { ...records[index] };
                  if (body.action === "update") {
                    insist(
                      !record.archivedAt,
                      409,
                      "EVIDENCE_ARCHIVED",
                      "Restaure a referência antes de editar.",
                    );
                    let clean;
                    try {
                      clean = validateEvidence(body.evidence);
                    } catch (e) {
                      throw new DomainError(422, "INVALID_EVIDENCE", e.message);
                    }
                    record = { ...record, ...clean };
                  } else {
                    insist(
                      body.action === "archive"
                        ? !record.archivedAt
                        : !!record.archivedAt,
                      409,
                      "EVIDENCE_STATE",
                      "A referência já está nesse estado.",
                    );
                    record.archivedAt =
                      body.action === "archive"
                        ? new Date().toISOString()
                        : null;
                  }
                  record.updatedAt = new Date().toISOString();
                  record.updatedBy = actor.id;
                  records[index] = record;
                }
                profile.evidence = records;
                evidenceEvent = "TRIAGE_EVIDENCE_" + body.action.toUpperCase();
                evidenceMeta = {
                  id: record.id,
                  type: record.type,
                  status: record.status,
                  validUntil: record.validUntil,
                  archived: !!record.archivedAt,
                };
              } else if (triageMatch[2] === "refresh") {
                if (identity.document_type === "CNPJ")
                  registry = (
                    await lookupCompany(
                      identity.document_value,
                      actor.id,
                      registryFetcher,
                    )
                  ).registry;
                if (registry)
                  profile = {
                    ...profile,
                    registry,
                    legalName: registry.legalName,
                    state: registry.state,
                    foundationDate: registry.foundationDate,
                  };
              } else profile = { ...profile, ...cleanProfile(body.profile) };
              profile.preTriage = preTriage(
                identity.document_type,
                profile,
                registry,
              );
              await c.query(
                "UPDATE startup_legal_identity SET profile=$2 WHERE startup_id=$1",
                [a.startup_id, profile],
              );
              await c.query(
                "UPDATE analysis SET revision=revision+1,updated_at=now() WHERE id=$1",
                [a.id],
              );
              await event(
                c,
                actor,
                evidenceEvent ||
                  (triageMatch[2] === "refresh"
                    ? "TRIAGE_REFRESHED"
                    : "TRIAGE_PROFILE_SAVED"),
                a.id,
                requestId,
                {
                  status: a.onboarding.preTriage?.status,
                  registryStatus: a.onboarding.registry?.status,
                  cnae: a.onboarding.registry?.cnae,
                  queriedAt: a.onboarding.registry?.queriedAt,
                },
                {
                  status: profile.preTriage.status,
                  pendingCount: profile.preTriage.pendingCount,
                  rulesVersion: profile.preTriage.version,
                  evidence: evidenceMeta,
                  registryStatus: registry?.status,
                  cnae: registry?.cnae,
                  checks: profile.preTriage.checks.map(
                    ({ code, ok, blocking }) => ({
                      code,
                      ok,
                      blocking: !!blocking,
                    }),
                  ),
                  source: registry?.source || "MANUAL",
                  queriedAt: registry?.queriedAt,
                },
              );
              return { status: 200, data: await getAnalysis(c, a.id) };
            }
            const identityMatch = path.match(
              /^\/api\/startups\/([^/]+)\/identity$/,
            );
            if (identityMatch && req.method === "POST") {
              shape(body, ["documentType", "document"]);
              const identity = validateLegalIdentity(
                body.documentType,
                body.document,
              );
              const id = uuid(identityMatch[1]);
              await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                "identity:" + identity.type + ":" + identity.document,
              ]);
              await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                "startup:" + id,
              ]);
              const a = (
                await c.query(
                  "SELECT a.* FROM analysis a JOIN startup s ON s.id=a.startup_id WHERE s.id=$1 AND s.archived_at IS NULL AND a.state='EM_TRIAGEM' FOR UPDATE OF a",
                  [id],
                )
              ).rows[0];
              insist(
                a,
                409,
                "IDENTITY_NOT_EDITABLE",
                "O documento só pode ser completado em uma startup ativa em triagem.",
              );
              editable(a, actor);
              insist(
                !(
                  await c.query(
                    "SELECT 1 FROM startup_legal_identity li JOIN startup s ON s.id=li.startup_id WHERE li.startup_id=$1 OR (li.document_type=$2 AND li.document_value=$3 AND startup_identity_reserved(s))",
                    [id, identity.type, identity.document],
                  )
                ).rowCount,
                409,
                "DOCUMENT_ALREADY_REGISTERED",
                "A startup ou o documento já possui cadastro de identidade.",
              );
              await c.query(
                "INSERT INTO startup_legal_identity(startup_id,document_type,document_value) VALUES($1,$2,$3)",
                [id, identity.type, identity.document],
              );
              await event(
                c,
                actor,
                "LEGAL_IDENTITY_REGISTERED",
                id,
                requestId,
                null,
                { documentType: identity.type, formatValidated: true },
              );
              return { status: 201, data: await getAnalysis(c, a.id) };
            }
            // Retenção: arquivar mantém 30 dias; excluir mantém 15 dias na lixeira; o Baú preserva dados fora da operação.
            // Documentos no Baú não bloqueiam recadastro. Recuperação exige versão disponível e ausência de cadastro concorrente.
            const archiveMatch = path.match(
              /^\/api\/startups\/([^/]+)\/(archive|delete|restore|restore-trash|restore-vault|permanent-delete)$/,
            );
            if (archiveMatch && req.method === "POST") {
              insist(
                actor.role === "ADMIN",
                403,
                "FORBIDDEN",
                "Somente administradores removem ou restauram startups.",
              );
              shape(
                body,
                archiveMatch[2] === "permanent-delete"
                  ? [
                      "confirmation",
                      "reason",
                      "revision",
                      "permanentConfirmation",
                    ]
                  : ["confirmation", "reason", "revision"],
              );
              const id = uuid(archiveMatch[1]);
              const lockIdentity = (
                await c.query(
                  "SELECT document_type,document_value FROM startup_legal_identity WHERE startup_id=$1",
                  [id],
                )
              ).rows[0];
              if (lockIdentity)
                await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                  "identity:" +
                    lockIdentity.document_type +
                    ":" +
                    lockIdentity.document_value,
                ]);
              await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                "startup:" + id,
              ]);
              const found = await c.query(
                `SELECT s.*,startup_storage_state(s) AS storage_state,${currentVaultSQL} AS current_vault FROM startup s WHERE s.id=$1 FOR UPDATE`,
                [id],
              );
              insist(
                found.rowCount,
                404,
                "NOT_FOUND",
                "Startup não encontrada.",
              );
              const row = found.rows[0];
              insist(
                body.confirmation === row.name,
                422,
                "CONFIRMATION_REQUIRED",
                "Digite o nome exato da startup para confirmar.",
              );
              const reason = text(body.reason, "Justificativa", 500, 8);
              insist(
                Number.isInteger(body.revision) &&
                  body.revision === row.archive_revision,
                409,
                "STALE_REVISION",
                "O registro mudou. Atualize a lista antes de continuar.",
              );
              const action = archiveMatch[2];
              const archived = action === "archive" || action === "delete";
              const state = row.storage_state;
              insist(
                !["TRASH", "VAULT"].includes(state) || row.current_vault,
                409,
                "VAULT_VERSION_REPLACED",
                "Somente a cópia inativa mais recente pode ser usada.",
              );
              if (action === "permanent-delete") {
                insist(
                  body.permanentConfirmation === "EXCLUIR DEFINITIVAMENTE",
                  422,
                  "PERMANENT_CONFIRMATION_REQUIRED",
                  "Confirme que esta exclusão é definitiva e não permite restauração pelo sistema.",
                );
                insist(
                  ["TRASH", "VAULT"].includes(state),
                  409,
                  "PURGE_STATE",
                  "A exclusão definitiva está disponível somente na Lixeira ou no Baú.",
                );
                await c.query(
                  "SELECT permanently_delete_startup($1,$2,$3,$4)",
                  [id, body.confirmation, body.revision, requestId],
                );
                return { status: 200, data: { id, purged: true } };
              }
              if (action === "archive")
                insist(
                  state === "ACTIVE",
                  409,
                  "ARCHIVE_STATE",
                  "Somente empresas ativas podem ser arquivadas.",
                );
              else if (action === "delete")
                insist(
                  ["ACTIVE", "ARCHIVED"].includes(state),
                  409,
                  "ARCHIVE_STATE",
                  "Somente empresas ativas ou arquivadas podem ir para a lixeira.",
                );
              else {
                insist(
                  !(state === "VAULT" && row.deleted_at),
                  409,
                  "VAULT_READ_ONLY",
                  "Empresas excluídas no Baú são somente para consulta. Crie um novo cadastro.",
                );
                const expected =
                  state === "VAULT"
                    ? "restore-vault"
                    : state === "TRASH"
                      ? "restore-trash"
                      : "restore";
                insist(
                  state !== "ACTIVE" && action === expected,
                  409,
                  "STORAGE_STATE_CHANGED",
                  "O registro mudou de lista ou prazo. Atualize antes de restaurar.",
                );
                const identity = (
                  await c.query(
                    "SELECT document_type,document_value FROM startup_legal_identity WHERE startup_id=$1",
                    [id],
                  )
                ).rows[0];
                if (identity) {
                  await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                    "identity:" +
                      identity.document_type +
                      ":" +
                      identity.document_value,
                  ]);
                  const conflict = await c.query(
                    `SELECT 1 FROM startup_legal_identity li JOIN startup s ON s.id=li.startup_id WHERE li.document_type=$1 AND li.document_value=$2 AND s.id<>$3 AND startup_identity_reserved(s)`,
                    [identity.document_type, identity.document_value, id],
                  );
                  insist(
                    !conflict.rowCount,
                    409,
                    "DOCUMENT_ALREADY_REGISTERED",
                    "Existe outro cadastro em uso com esse documento. A cópia inativa permanece preservada.",
                  );
                }
              }
              await c.query(
                "UPDATE startup SET archived_at=CASE WHEN $2 THEN coalesce(archived_at,now()) ELSE NULL END,archived_by=CASE WHEN $2 THEN $3 ELSE NULL END,deleted_at=CASE WHEN $5 THEN now() ELSE NULL END,deleted_by=CASE WHEN $5 THEN $3 ELSE NULL END,archive_reason=$4,archive_revision=archive_revision+1 WHERE id=$1",
                [id, archived, actor.id, reason, action === "delete"],
              );
              await event(
                c,
                actor,
                action === "delete"
                  ? "STARTUP_TRASHED"
                  : action === "archive"
                    ? "STARTUP_ARCHIVED"
                    : state === "VAULT"
                      ? "STARTUP_RECOVERED_FROM_VAULT"
                      : state === "TRASH"
                        ? "STARTUP_RESTORED_FROM_TRASH"
                        : "STARTUP_RESTORED",
                id,
                requestId,
                { storageState: state },
                { archived, reason },
              );
              return {
                status: 200,
                data: {
                  id,
                  archived,
                  archiveRevision: row.archive_revision + 1,
                },
              };
            }
            if (path === "/api/startups" && req.method === "POST") {
              shape(body, [
                "name",
                "sector",
                "city",
                "documentType",
                "document",
                "profile",
                "lookupToken",
              ]);
              const identity = validateLegalIdentity(
                body.documentType,
                body.document,
              );
              const profile = cleanProfile(body.profile);
              if (body.profile)
                insist(
                  profile.contactName &&
                    profile.email &&
                    profile.stage &&
                    profile.summary.length >= 30,
                  422,
                  "PROFILE_INCOMPLETE",
                  "Informe responsável, e-mail, estágio e descrição da solução com ao menos 30 caracteres.",
                );
              const registry = resolveLookup(
                body.lookupToken,
                identity,
                actor.id,
              );
              const onboarding = {
                ...profile,
                registry,
                preTriage: preTriage(identity.type, profile, registry),
              };
              const name = text(body.name, "Nome", 80),
                city = text(body.city, "Cidade", 80),
                sector = normalizeSector(body.sector);
              insist(
                sector,
                422,
                "INVALID_SECTOR",
                "Selecione ou informe um setor válido de até 80 caracteres.",
              );
              await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                "identity:" + identity.type + ":" + identity.document,
              ]);
              insist(
                !(
                  await c.query(
                    "SELECT 1 FROM startup_legal_identity li JOIN startup s ON s.id=li.startup_id WHERE li.document_type=$1 AND li.document_value=$2 AND startup_identity_reserved(s)",
                    [identity.type, identity.document],
                  )
                ).rowCount,
                409,
                "DOCUMENT_ALREADY_REGISTERED",
                "Este documento já possui um cadastro ativo ou arquivado no prazo. Cópias na Lixeira ou no Baú não impedem novos cadastros.",
              );
              const id = randomUUID(),
                aid = randomUUID();
              const payload = {
                initials: name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase(),
                color: "blue",
                state: "EM_TRIAGEM",
                index: null,
                dimensions: [],
                flags: 0,
                date: new Date().toISOString().slice(0, 10),
              };
              await c.query(
                "INSERT INTO startup(id,name,sector,city,payload) VALUES($1,$2,$3,$4,$5)",
                [id, name, sector, city, payload],
              );
              await c.query(
                "INSERT INTO analysis(id,startup_id,assigned_to,criteria_version) VALUES($1,$2,$3,(SELECT version FROM criteria_catalog ORDER BY revision DESC LIMIT 1))",
                [aid, id, actor.id],
              );
              await c.query(
                "INSERT INTO startup_legal_identity(startup_id,document_type,document_value,profile) VALUES($1,$2,$3,$4)",
                [id, identity.type, identity.document, onboarding],
              );
              await event(c, actor, "STARTUP_CREATED", id, requestId, null, {
                name,
                sector,
                city,
                analysisId: aid,
                documentType: identity.type,
                formatValidated: true,
              });
              return { status: 201, data: { id, analysisId: aid } };
            }
            if (
              match &&
              req.method === "POST" &&
              ["transition", "scores", "flags", "comments"].includes(match[2])
            ) {
              const a = await getAnalysis(c, uuid(match[1]), true);
              insist(
                !a.archived_at,
                409,
                "STARTUP_ARCHIVED",
                "Esta startup foi arquivada. Restaure antes de editar a análise.",
              );
              const target = a.id;
              if (match[2] === "comments") {
                insist(
                  a.assigned_to === actor.id ||
                    a.state === "EM_REVISAO" ||
                    actor.role === "ADMIN",
                  403,
                  "NOT_ASSIGNED",
                  "Comentários são restritos à equipe da avaliação.",
                );
                shape(body, ["body"]);
                const message = text(body.body, "Comentário", 2000);
                insist(
                  a.state !== "SUBSTITUIDA",
                  409,
                  "FROZEN",
                  "Análise substituída.",
                );
                await c.query(
                  "INSERT INTO analysis_comment(id,analysis_id,actor_id,body) VALUES($1,$2,$3,$4)",
                  [randomUUID(), a.id, actor.id, message],
                );
                await event(
                  c,
                  actor,
                  "COMMENT_CREATED",
                  target,
                  requestId,
                  null,
                  { length: message.length },
                );
                return { status: 201, data: await getAnalysis(c, a.id) };
              }
              version(a, body.revision);
              if (match[2] === "scores") {
                editable(a, actor);
                insist(
                  a.state === "EM_AUDITORIA",
                  409,
                  "INVALID_STATE",
                  "Inicie a auditoria após a triagem.",
                );
                shape(body, ["revision", "scores", "justification"]);
                const justification = text(
                  body.justification,
                  "Justificativa",
                  2000,
                  10,
                );
                insist(
                  Array.isArray(body.scores),
                  422,
                  "INVALID_SCORES",
                  "Informe as notas.",
                );
                for (const s of body.scores) {
                  shape(s, ["criterion", "value", "evidence"]);
                  insist(
                    typeof s.evidence === "string" && s.evidence.length <= 2000,
                    422,
                    "INVALID_EVIDENCE",
                    "A referência de evidência deve ter até 2000 caracteres.",
                  );
                }
                const result = calculate(
                  body.scores,
                  a.flags,
                  a.catalog,
                  a.criteria_version,
                );
                for (const s of result.normalized)
                  await c.query(
                    "INSERT INTO score(analysis_id,criterion,value,evidence,origin) VALUES($1,$2,$3,$4,'HUMANO') ON CONFLICT(analysis_id,criterion) DO UPDATE SET value=EXCLUDED.value,evidence=EXCLUDED.evidence,origin='HUMANO'",
                    [a.id, s.criterion, s.value, s.evidence.trim()],
                  );
                await c.query(
                  "UPDATE analysis SET result=$2,revision=revision+1,updated_at=now() WHERE id=$1",
                  [a.id, result],
                );
                await event(
                  c,
                  actor,
                  "SCORES_SAVED",
                  target,
                  requestId,
                  { scores: a.scores },
                  {
                    scores: result.normalized,
                    justification,
                    result: { index: result.index, rules: result.rules },
                  },
                );
                return { status: 200, data: await getAnalysis(c, a.id) };
              }
              if (match[2] === "flags") {
                editable(a, actor);
                insist(
                  a.state === "EM_AUDITORIA",
                  409,
                  "INVALID_STATE",
                  "Alertas são editados durante a auditoria.",
                );
                shape(body, [
                  "revision",
                  "title",
                  "severity",
                  "id",
                  "resolution",
                ]);
                let action;
                if (body.id) {
                  const flag = a.flags.find((f) => f.id === body.id);
                  insist(
                    flag && !flag.resolved,
                    404,
                    "NOT_FOUND",
                    "Alerta aberto não encontrado.",
                  );
                  const resolution = text(
                    body.resolution,
                    "Justificativa de resolução",
                    2000,
                    10,
                  );
                  await c.query(
                    "UPDATE red_flag SET resolved=true,resolution=$2 WHERE id=$1",
                    [flag.id, resolution],
                  );
                  action = "FLAG_RESOLVED";
                } else {
                  insist(
                    ["CRITICO", "ALTO", "MEDIO"].includes(body.severity),
                    422,
                    "INVALID_SEVERITY",
                    "Severidade inválida.",
                  );
                  await c.query(
                    "INSERT INTO red_flag(id,analysis_id,title,severity) VALUES($1,$2,$3,$4)",
                    [
                      randomUUID(),
                      a.id,
                      text(body.title, "Título", 200),
                      body.severity,
                    ],
                  );
                  action = "FLAG_CREATED";
                }
                const flags = (
                  await c.query("SELECT * FROM red_flag WHERE analysis_id=$1", [
                    a.id,
                  ])
                ).rows;
                await c.query(
                  "UPDATE analysis SET revision=revision+1,updated_at=now(),result=$2 WHERE id=$1",
                  [
                    a.id,
                    a.result
                      ? calculate(
                          a.scores,
                          flags,
                          a.catalog,
                          a.criteria_version,
                        )
                      : null,
                  ],
                );
                await event(c, actor, action, target, requestId, null, {
                  severity: body.severity,
                  title: body.title,
                  resolution: body.resolution,
                });
                return { status: 200, data: await getAnalysis(c, a.id) };
              }
              if (match[2] === "transition") {
                shape(body, ["revision", "state", "justification", "triage"]);
                assertTransition(a.state, body.state);
                if (body.state === "PUBLICADA")
                  throw new DomainError(
                    409,
                    "RULES_PENDING",
                    "Publicação bloqueada: critérios, faixas e recomendação ainda não aprovados.",
                  );
                const reason = text(
                  body.justification,
                  "Justificativa",
                  2000,
                  10,
                );
                let triage = a.triage,
                  reviewedBy = a.reviewed_by;
                if (a.state === "EM_REVISAO") {
                  insist(
                    actor.id !== a.assigned_to,
                    403,
                    "INDEPENDENT_REVIEW_REQUIRED",
                    "O autor não pode revisar a própria análise.",
                  );
                  reviewedBy = actor.id;
                } else editable(a, actor);
                if (a.state === "EM_TRIAGEM") {
                  if (body.state === "EM_AUDITORIA")
                    insist(
                      a.legalIdentity.registered,
                      422,
                      "LEGAL_IDENTITY_REQUIRED",
                      "Cadastre CPF ou CNPJ válido antes de aprovar a triagem.",
                    );
                  shape(body.triage, ["companyStatus", "legalName", "cnae"]);
                  const companyStatus = text(
                      body.triage.companyStatus,
                      "Situação do CNPJ",
                      80,
                    ),
                    legalName = text(
                      body.triage.legalName,
                      "Razão social",
                      150,
                    ),
                    cnae = text(body.triage.cnae, "CNAE", 100);
                  if (body.state === "EM_AUDITORIA")
                    insist(
                      !["BAIXADA", "INAPTA", "SUSPENSA", "NULA"].includes(
                        a.onboarding.registry?.status,
                      ),
                      422,
                      "REGISTRY_IMPEDIMENT",
                      "A consulta indica impedimento cadastral. Atualize a fonte antes de aprovar.",
                    );
                  if (body.state === "EM_AUDITORIA")
                    insist(
                      companyStatus === "ATIVA",
                      422,
                      "TRIAGE_REJECTED",
                      "A situação cadastral deve estar ATIVA.",
                    );
                  triage = {
                    companyStatus,
                    legalName,
                    cnae,
                    approved: body.state === "EM_AUDITORIA",
                    justification: reason,
                    source: "VALIDACAO_MANUAL_DEMONSTRATIVA",
                  };
                }
                if (body.state === "EM_REVISAO")
                  insist(
                    a.result,
                    422,
                    "ASSESSMENT_REQUIRED",
                    "Salve todos os critérios desta versão antes de enviar à revisão.",
                  );
                await c.query(
                  "UPDATE analysis SET state=$2,triage=$3,reviewed_by=$4,review_note=$5,revision=revision+1,updated_at=now() WHERE id=$1",
                  [a.id, body.state, triage, reviewedBy, reason],
                );
                await event(
                  c,
                  actor,
                  "ANALYSIS_TRANSITIONED",
                  target,
                  requestId,
                  { state: a.state },
                  { state: body.state, justification: reason },
                );
                return { status: 200, data: await getAnalysis(c, a.id) };
              }
            }
            throw new DomainError(404, "NOT_FOUND", "Operação não encontrada.");
          },
        );
        return reply(
          res,
          response.status,
          response.data,
          response.replayed ? { "Idempotency-Replayed": "true" } : {},
        );
      }
      throw new DomainError(404, "NOT_FOUND", "Recurso não encontrado.");
    } catch (error) {
      const status =
        error instanceof DomainError
          ? error.status
          : error.code === "42501"
            ? 403
            : error.code === "23514"
              ? 409
              : error.code === "22P02"
                ? 422
                : 500;
      const code =
        error instanceof DomainError
          ? error.code
          : status === 500
            ? "INTERNAL_ERROR"
            : status === 403
              ? "FORBIDDEN"
              : "CONSTRAINT_REJECTED";
      if (actor && [403, 409, 422].includes(status)) {
        try {
          await transaction(actor, (c) =>
            audit(
              c,
              actor,
              "REQUEST_DENIED",
              req.url.split("?")[0],
              requestId,
              null,
              { code },
            ),
          );
        } catch {}
      }
      if (status === 500)
        console.error(
          JSON.stringify({
            level: "error",
            requestId,
            code: "INTERNAL_ERROR",
            databaseCode: error.code || null,
          }),
        );
      reply(res, status, {
        type: `urn:adtis:error:${code}`,
        status,
        code,
        detail:
          error instanceof DomainError
            ? error.message
            : status === 500
              ? "Não foi possível concluir. Tente novamente."
              : "Operação rejeitada pelos controles do banco.",
        requestId,
      });
    }
  });
}
