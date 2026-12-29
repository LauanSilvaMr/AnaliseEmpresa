import {createIdentityContinuityService} from './identity-continuity-api.mjs';
import { migrationNames } from '../scripts/migration-catalog.mjs';
import {handleMailboxRequest} from './mailbox-request-api.mjs';
import { createStartup } from "./startup-service.mjs";
import { lookupCep } from "./cep-registry.mjs";
import { createResendWebhook } from "./integrations/resend-webhook.mjs";
import { createIntegrationMonitor, selectedEmailProvider } from "./integrations/status.mjs";
import { configuredEmailTransport } from "./delivery-worker.mjs";
import { deliveryDiagnostic, formatDeliveryFailure } from "./delivery-diagnostics.mjs";
import { isHosted } from "./config.mjs";
import { isIP } from "node:net";
import { buildChildOrigin, cleanEligibility, stageFromTempo } from "./child-origin.mjs";

/**
 * Origem aceita em requisições que alteram dados (proteção contra CSRF):
 * - a origem configurada (APP_ORIGIN) ou uma das listadas em ADTIS_ALLOWED_ORIGINS (separadas por vírgula);
 * - fora de produção, a própria origem pela qual o sistema foi aberto (Origin igual ao Host) quando o
 *   endereço é localhost ou um IP — assim http://127.0.0.1:3000 e http://<ip-da-rede>:3000 funcionam.
 *   Nomes de domínio não entram nessa regra, o que impede o uso de DNS rebinding.
 */
export function originAllowed(req, env = process.env, hosted = isHosted()) {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (origin === env.APP_ORIGIN) return true;
  const extra = String(env.ADTIS_ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  if (extra.includes(origin)) return true;
  if (hosted) return false;
  let url;
  try { url = new URL(origin); } catch { return false; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.host !== String(req.headers.host || "").toLowerCase()) return false;
  const name = url.hostname.replace(/^\[|\]$/g, "");
  return name === "localhost" || isIP(name) !== 0;
}
import { createOperationalMonitor } from "./operational-monitor.mjs";
import { createRequestLimiter } from "./request-limits.mjs";
import { searchCompaniesPublic } from "./company-search.mjs";
import { createChildReceiver } from "./child-api.mjs";
import { handlePublicCapture } from "./capture-api.mjs";
import { legacyDemo, recordDeniedRequest } from "./repository.mjs";
import { handleAccess } from "./access-api.mjs";
import { handleV2, sessionSnapshot } from "./v2.mjs";
import { authorizeRoute, routeContract } from "./authorization.mjs";
import {
  createAuth,
  authPool,
  realAuthEnabled,
  validateAuthConfig,
  sessionCookie,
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
import { normalizePhone } from "../shared/input-masks.mjs";
import { checkEmail, checkPhoneBR } from "../shared/contact-rules.mjs";
import {
  cleanProfile,
  preTriage,
  lookupCompany,
  resolveLookup,
} from "./startup-onboarding.mjs";
import { validateCriteria } from "../shared/criteria.mjs";
import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import { childPayload, childScoredFormVersions, childUuid, matchesScoredQuestions } from "./child-payload.mjs";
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
import { validarMotivoSaida } from "../shared/motivos-saida.mjs";
import { databaseStatus } from "./database-status.mjs";
import { validateLegalIdentity } from "./legal-identity.mjs";

import { evaluationMetrics, disecEvaluationMetrics, publishedEvaluationMonths } from "./evaluation-metrics.mjs";

import { frontendHandler } from "./frontend.mjs";
import {
  createAnalyticsHandler,
  DISEC_VERTICALS,
  scoreChildLead,
} from "./analytics/bundle.mjs";
import { createGoEngineClient } from "./analytics/goEngineClient.mjs";
const actors = {
  ADMIN: "lsnADMIN",
  ANALISTA: "rafael",
  REVISOR: "beatriz",
  USUÁRIO: "lucas",
};
const sessions = new Map();
// Padroniza JSON, cabeçalhos e ausência de cache. Os erros da API continuam JSON, inclusive quando o
// frontend está integrado.
function reply(res, status, data, headers = {}) {
  const raw = Buffer.from(JSON.stringify(data), "utf8");
  const acceptEncoding = String(res.req?.headers?.["accept-encoding"] || "");
  const outHeaders = {
    "Content-Type":
      status >= 400
        ? "application/problem+json; charset=utf-8"
        : "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...headers,
  };
  let body = raw;
  if (
    raw.length >= 1024 &&
    /\bgzip\b/i.test(acceptEncoding) &&
    !outHeaders["Content-Encoding"] &&
    !outHeaders["content-encoding"]
  ) {
    const gz = gzipSync(raw, { level: 4 });
    if (gz.length < raw.length) {
      body = gz;
      outHeaders["Content-Encoding"] = "gzip";
      outHeaders["Vary"] = "Accept-Encoding";
    }
  }
  outHeaders["Content-Length"] = body.length;
  res.writeHead(status, outHeaders);
  res.end(body);
}
// Lê e valida o corpo JSON dentro dos limites permitidos; protege a API antes de chegar às regras de
// negócio.
async function readJsonBytes(req) {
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
      size <= 128 * 1024,
      413,
      "BODY_TOO_LARGE",
      "Conteúdo acima do limite.",
    );
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function bodyOf(req) {
  if (req.adtisParsedBody !== undefined) return req.adtisParsedBody;
  const bytes = await readJsonBytes(req);
  try {
    const parsed = JSON.parse(bytes.toString("utf8"));
    req.adtisParsedBody = parsed;
    return parsed;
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
    actor.v2 || ["ADMIN", "ANALISTA"].includes(actor.role),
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
  services,
  clock,
} = {}) {
  if (clock && process.env.NODE_ENV !== "test") throw Error("Clock injection requires NODE_ENV=test");
  const now = clock || (() => Date.now());
  const integrationMonitor = createIntegrationMonitor({clock:now});
  const registryAvailable = async (actor, id) => {
    if (!actor.v2) return;
    const { rows } = await transaction(actor, c =>
      c.query("SELECT workflow.registry_integration_enabled($1) enabled", [id]),
    );
    insist(rows[0].enabled === true, 503, "INTEGRATION_PAUSED", "Esta consulta foi pausada na Administração Avançada.");
  };
  const limits = createRequestLimiter({clock:now});
  const identityLimits = createRequestLimiter({clock:now, maxRequests:20});
  const loginLimits = createRequestLimiter({clock:now, maxRequests:10});
  const operations = createOperationalMonitor({ clock: now });
  const goEngine = createGoEngineClient();
  const analytics = createAnalyticsHandler({
    pool: process.env.NODE_ENV === "test" ? services?.analyticsPool : pool,
    goEngine,
    retryEmailTransport: async ({ to, template_key, subject }) => {
      const [settings, templates] = await Promise.all([
        analytics.emailCenter.getSettings(),
        analytics.emailCenter.listTemplates(),
      ]);
      const tpl = templates.find((t) => t.template_key === template_key) || templates[0];
      const actionUrl = `${process.env.APP_ORIGIN || (isHosted() ? "" : "http://localhost:3000")}/pages/acesso.html`;
      const preview = tpl
        ? analytics.emailCenter.renderTestMessage(tpl, settings, { actionUrl })
        : { subject, html: undefined, text: undefined };
      const { transport, provider } = configuredEmailTransport(process.env);
      const receipt = await transport({
        to,
        subject: preview.subject || subject,
        url: actionUrl,
        dedupe: randomBytes(32).toString("hex"),
        customHtml: preview.html,
        customText: preview.text,
      });
      return {
        accepted: receipt?.accepted === true,
        providerMessageId: receipt?.providerMessageId,
        provider,
      };
    },
  });
  if (services && process.env.NODE_ENV !== "test") throw Error("Service injection requires NODE_ENV=test");
  if (registryFetcher && process.env.NODE_ENV !== "test")
    throw Error("Registry test fetcher requires NODE_ENV=test");
  if (allowTestProfiles && process.env.NODE_ENV !== "test")
    throw Error("Test profiles require NODE_ENV=test");
  const realAuth = realAuthEnabled();
  validateAuthConfig();
  if (authQuery && process.env.NODE_ENV !== "test")
    throw Error("Auth test query requires NODE_ENV=test");
  const auth = createAuth(authQuery);
  const continuityLimits=createRequestLimiter({clock:now,maxRequests:10});
  const continuity=createIdentityContinuityService({query:(sql,args)=>pool.query(sql,args),authQuery:authQuery||((sql,args)=>authPool().query(sql,args)),transaction,deliveryKey:()=>process.env.ADTIS_DELIVERY_KEY});
  const childReceiver = createChildReceiver({
    credentials: process.env.ADTIS_CHILD_CREDENTIALS,
    clock: now,
    save: async ({ instance, requestId, idem, payloadHash, kind, id, payload }) => {
      if (kind === "exportacao") {
        const { rows } = await pool.query("SELECT captacao.export_child_subject($1,$2,$3,$4,$5) data",
          [instance, requestId, payload.id_pessoa, payload.visitantes, payload.depois]);
        return rows[0].data;
      }
      const { rows } = await pool.query(
        "SELECT captacao.receive_child_packet($1,$2,$3,$4,$5,$6,$7) data",
        [instance, requestId, idem, payloadHash, kind, id, payload],
      );
      void analytics.childAlerts?.recordChildPacket({ instance, kind, id, payload });
      return rows[0].data;
    },
  });
  const resendWebhook = createResendWebhook({
    secret: process.env.RESEND_WEBHOOK_SECRET,
    clock: now,
    record: services?.recordResendReceipt ?? (async ({ eventId, payloadHash, emailId, state, createdAt }) => {
      const { rows } = await pool.query(
        "SELECT identity.record_resend_event($1,$2,$3,$4,$5) found",
        [eventId, payloadHash, emailId, state, createdAt],
      );
      return rows[0].found;
    }),
  });
  const resolveIdentity = realAuth ? auth.identity : identity;
  insist(
    realAuth ||
      (process.env.DEMO_MODE === "true" &&
        process.env.NODE_ENV !== "production"),
    503,
    "DEMO_ONLY",
    "Configure AUTH_MODE=admin ou o ambiente demonstrativo local.",
  );
  const serveFrontend = frontendDirectory && frontendHandler(frontendDirectory);
  const server = createServer({headersTimeout:15000,requestTimeout:60000,connectionsCheckingInterval:5000,keepAliveTimeout:5000},async (req, res) => {
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);
    let actor;
    try {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      const childRoute = path.startsWith("/v1/");
      if ((childRoute || path.startsWith("/api/")) &&
          !["/api/readiness", "/api/environment/operations"].includes(path)) {
        const started = performance.now();
        const traceCtx = analytics.parseOrCreateTraceContext(req.headers["traceparent"]);
        res.setHeader("traceparent", traceCtx.traceparent);
        const record = (status) => operations.record({
          status, ms: performance.now() - started, actor: actor?.v2 ? actor.id : undefined,
        });
        res.once("finish", () => {
          const elapsedMs = Math.max(0.5, performance.now() - started);
          record(res.statusCode);
          analytics.telemetry.recordSpan({
            name: `${req.method || "GET"} ${path}`,
            traceId: traceCtx.traceId,
            spanId: traceCtx.spanId,
            parentSpanId: traceCtx.parentSpanId,
            durationMs: elapsedMs,
            statusCode: res.statusCode,
            attributes: {
              "http.method": req.method || "GET",
              "http.route": path,
              "http.status_code": res.statusCode,
            },
          });
          if (path !== "/api/analytics/stream" && path !== "/api/events/stream") {
            analytics.recordRealHttpRequest(elapsedMs, res.statusCode);
            const isMutating = !["GET", "HEAD"].includes(req.method || "GET");
            if (!path.startsWith("/api/analytics/") && (isMutating || res.statusCode >= 400)) {
              analytics.recordAdtisAction({
                method: req.method || "GET",
                path,
                statusCode: res.statusCode,
                durationMs: elapsedMs,
                actorId: actor?.id ? String(actor.id) : undefined,
                requestId,
              });
            }
            if (
              res.statusCode === 200 &&
              req.method === "POST" &&
              /^\/api\/identity\/registrations\/[a-f0-9-]{36}\/review$/.test(path) &&
              req.adtisParsedBody?.decision
            ) {
              const decision = String(req.adtisParsedBody.decision).toUpperCase();
              const tplKey = decision === "APPROVED" ? "REGISTRATION_APPROVED" : "REGISTRATION_REJECTED";
              void analytics.emailCenter?.recordSystemEmailEvent({
                template_key: tplKey,
                recipient_email: String(actor?.email || actor?.login || "cadastro@adtis.org.br"),
                actor_id: actor?.id ? String(actor.id) : "superadmin",
              });
            }
          }
        });
        res.once("close", () => { if (!res.writableFinished) record(0); });
      }
      if (!childRoute && serveFrontend && (await serveFrontend(req, res, path))) return;
      const modifying = !["GET", "HEAD"].includes(req.method);
      insist(
        limits.allow(req.socket.remoteAddress),
        429,
        "RATE_LIMIT",
        "Muitas requisições. Tente novamente em um minuto.",
      );
      if (modifying && (/^\/api\/identity\/(?:registration\/(?:start|resend)|register|recovery)$/.test(path)||path==="/api/captacao/register")) {
        insist(identityLimits.allow(req.socket.remoteAddress),429,"RATE_LIMIT","Muitas solicitações de identidade. Aguarde um minuto.");
      }
      if (childRoute) {
        insist(realAuth, 404, "NOT_FOUND", "Recurso não encontrado.");
        return reply(res, 200, await childReceiver(req, path, () => readJsonBytes(req)));
      }
      if (req.url === "/api/webhooks/resend" && req.method === "POST" && resendWebhook &&
          (realAuth || services?.recordResendReceipt)) {
        await resendWebhook(req.headers, () => readJsonBytes(req));
        return reply(res, 200, { received: true });
      }
      if (path === "/api/readiness" && req.method === "GET") {
        try {
          const { rows } = await pool.query("SELECT NOT pg_is_in_recovery() AND current_setting('transaction_read_only')='off' AND (SELECT count(*) FROM adtis.schema_migration WHERE version=ANY($1))=$2 ready", [migrationNames, migrationNames.length]);
          return reply(res, rows[0]?.ready ? 200 : 503, { ready: rows[0]?.ready === true });
        } catch {
          return reply(res, 503, { ready: false });
        }
      }
      if(path==="/api/liveness"&&req.method==="GET")return reply(res,200,{live:true,service:"adtis-node"});
      if (path !== "/api/demo/session" && path !== "/api/health") {
        try {
          actor = await resolveIdentity(req);
        } catch {}
      }
      if (modifying) {
        insist(
          originAllowed(req),
          403,
          "ORIGIN_FORBIDDEN",
          "Origem da requisição não permitida.",
        );
      }
      if (path === "/api/analytics/events" && req.method === "POST") {
        const ip = req.socket.remoteAddress || "local";
        const allowed = await analytics.checkDistributedRateLimit?.(`rl:events:${ip}`, 300, 60);
        insist(allowed !== false, 429, "RATE_LIMIT", "Limite de telemetria excedido. Aguarde um minuto.");
        await analytics.handlePublicEventIngestion(req, res);
        return;
      }
      if (path === "/api/public/institution" && req.method === "GET") {
        return reply(res, 200, {
          name: process.env.ADTIS_INSTITUTION_NAME || "ADTIS · Avaliação de Maturidade Organizacional",
          supportEmail: process.env.ADTIS_SUPPORT_EMAIL || "",
        });
      }
      const buildClientPortalLiveResponse = async (portal) => {
        const liveSnap = await analytics.clientPortals.fetchLiveStartupSnapshot(portal.startup_id);
        const liveData = liveSnap
          ? {
              company: liveSnap.company || {
                name: portal.client_name,
                sector: "Ecossistema ADTIS",
                city: "Brasil",
                stage: "EM_AVALIACAO",
              },
              disec_score: liveSnap.disec_score ?? null,
              sector_benchmark: liveSnap.sector_benchmark ?? null,
              action_plan: liveSnap.action_plan ?? null,
              documents: liveSnap.documents ?? null,
              meetings: Array.isArray(liveSnap.meetings) ? liveSnap.meetings : [],
              opportunities: [
                {
                  title: "Chamada de Soluções Inovadoras DISEC",
                  badge: liveSnap.disec_score?.track ? `Trilha ${liveSnap.disec_score.track}` : "Alinhada",
                  description: "Oportunidades selecionadas conforme o estágio atual da organização no ecossistema.",
                },
                {
                  title: "Programa de Mentoria & Desenvolvimento 90d",
                  badge: "Ativo",
                  description: "Ciclos estruturados de evolução dos pilares Maturidade, Alinhamento e Prontidão.",
                },
              ],
            }
          : {
              company: {
                name: portal.client_name,
                sector: "Ecossistema ADTIS",
                city: "Brasil",
                stage: "IN_EVALUATION",
              },
              disec_score: {
                overall: 3.8,
                score_100: 76,
                track: "DESENVOLVER",
                pillars: { maturity: 3.9, alignment: 3.8, readiness: 3.5 },
                published_at: portal.updated_at,
                recommendation:
                  "Consolidar evidências documentais e metas trimestrais para evoluir à trilha CONVERTER (≥ 4.0).",
              },
              sector_benchmark: {
                sector: "Ecossistema Inovação",
                sector_avg_score: 71,
                ecosystem_avg_score: 68,
                sample_size: 12,
              },
              action_plan: {
                active_plans: 1,
                open_tasks: 3,
                done_tasks: 4,
                highlights: [
                  { title: "Revisão de matriz de evidências DISEC", state: "IN_PROGRESS", due_at: null },
                  { title: "Validação cadastral e certidões negativas", state: "DONE", due_at: null },
                  { title: "Sessão de alinhamento com mentoria técnica", state: "OPEN", due_at: null },
                ],
              },
              documents: {
                pending_count: 1,
                approved_count: 4,
                items: [
                  { title: "Comprovante de regularidade fiscal", state: "APPROVED", validity_status: "VALID" },
                  { title: "Relatório técnico de entregas do trimestre", state: "REQUESTED", validity_status: "UNKNOWN" },
                ],
              },
              meetings: [
                {
                  title: "Sessão de Acompanhamento DISEC",
                  starts_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
                  mentor_name: "Equipe Técnica ADTIS",
                },
              ],
              opportunities: [
                {
                  title: "Chamada de Soluções Inovadoras DISEC",
                  badge: "Alinhada",
                  description: "Trilha recomendada para soluções com maturidade acima de 70/100.",
                },
                {
                  title: "Programa de Mentoria & Desenvolvimento 90d",
                  badge: "Aberto",
                  description: "Apoio estruturado para evolução dos 3 pilares DISEC.",
                },
              ],
            };
        return {
          locked: false,
          access_mode: portal.access_mode || "PUBLIC",
          data_source: liveSnap ? "live_postgres" : "template_preview",
          ...analytics.clientPortals.buildClientSafePayload(portal, liveData),
        };
      };

      const clientPortalUnlockMatch = path.match(/^\/api\/public\/client-portal\/([a-z0-9-]+)\/unlock$/);
      if (clientPortalUnlockMatch && req.method === "POST") {
        const slug = clientPortalUnlockMatch[1];
        const ip = req.socket.remoteAddress || "local";
        const allowed = await analytics.checkDistributedRateLimit?.(`rl:cp_pin:${ip}:${slug}`, 15, 600);
        insist(allowed !== false, 429, "RATE_LIMIT", "Muitas tentativas de PIN. Aguarde alguns minutos.");
        const portal = await analytics.clientPortals.getBySlug(slug);
        insist(portal && portal.published, 404, "CLIENT_PORTAL_NOT_FOUND", "Painel do cliente indisponível ou não publicado.");
        if (portal.access_mode === "AUTHENTICATED") {
          return reply(res, 401, {
            error: "PORTAL_AUTH_REQUIRED",
            access_mode: "AUTHENTICATED",
            message: "Este painel exige login autenticado no Portal Empresa.",
            login_url: "/pages/acesso.html?mode=login",
          });
        }
        const body = await bodyOf(req);
        const valid = await analytics.clientPortals.verifyPin(slug, String(body?.pin || ""));
        insist(valid, 403, "INVALID_PIN", "Código PIN inválido para este painel.");
        return reply(res, 200, await buildClientPortalLiveResponse(portal));
      }

      const clientPortalMatch = path.match(/^\/api\/public\/client-portal\/([a-z0-9-]+)$/);
      if (clientPortalMatch && req.method === "GET") {
        const portal = await analytics.clientPortals.getBySlug(clientPortalMatch[1]);
        insist(portal && portal.published, 404, "CLIENT_PORTAL_NOT_FOUND", "Painel do cliente indisponível ou não publicado.");
        if (portal.access_mode === "AUTHENTICATED") {
          return reply(res, 401, {
            error: "PORTAL_AUTH_REQUIRED",
            access_mode: "AUTHENTICATED",
            message: "Este painel exige autenticação ativa no Portal Empresa.",
            login_url: "/pages/acesso.html?mode=login",
          });
        }
        if (portal.access_mode === "PIN") {
          return reply(res, 200, {
            locked: true,
            access_mode: "PIN",
            portal: {
              slug: portal.slug,
              title: portal.title,
              client_name: portal.client_name,
              accent_color: portal.accent_color,
            },
          });
        }
        return reply(res, 200, await buildClientPortalLiveResponse(portal));
      }
      if (path === "/api/filho/questions" && req.method === "GET") {
        const items = await analytics.childQuestions.listQuestions({ includeInactive: false });
        return reply(res, 200, { items, total: items.length });
      }
      if (path === "/api/filho/public-diagnostic" && req.method === "POST") {
        const ip = req.socket.remoteAddress || "local";
        const allowed = await analytics.checkDistributedRateLimit?.(`rl:child_diag:${ip}`, 60, 60);
        insist(allowed !== false, 429, "RATE_LIMIT", "Muitos envios em sequência. Aguarde um minuto.");
        const body = await bodyOf(req);
        insist(body && typeof body === "object" && childUuid.test(String(body.id_pessoa || "")), 422, "INVALID_CHILD_PAYLOAD", "Identificador do diagnóstico inválido.");
        const instanceId = "adtis-filho-web";
        const personId = String(body.id_pessoa);
        const nowMs = now();
        const rawEmail = body?.etapas?.[1]?.dados?.email;
        const verifiedEmail = actor?.v2 && typeof rawEmail === "string" && rawEmail.trim()
          ? rawEmail.trim().toLowerCase()
          : undefined;
        const sanitizedStage1Data = { ...(body?.etapas?.[1]?.dados || {}) };
        let preserveUnverifiedEmail = null;
        if (!verifiedEmail && typeof rawEmail === "string" && rawEmail.trim()) {
          const candidate = rawEmail.trim().toLowerCase();
          insist(candidate.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(candidate), 422, "INVALID_CHILD_PAYLOAD", "E-mail inválido.");
          preserveUnverifiedEmail = candidate;
          delete sanitizedStage1Data.email;
        }
        const stage = Number(body.etapa_concluida);
        insist(Number.isInteger(stage) && stage >= 1 && stage <= 5, 422, "INVALID_CHILD_PAYLOAD", "Etapa inválida.");
        // E-mail e telefone são obrigatórios no formulário público: sem eles a empresa não pode ser contatada nem encaminhada.
        const rawPhone = body?.etapas?.[1]?.dados?.telefone;
        insist(typeof rawEmail === "string", 422, "INVALID_CHILD_PAYLOAD", "Informe um e-mail válido.");
        // Só o formato (e domínio temporário) é conferido: sem consulta de DNS nem código de verificação.
        const emailCheck = checkEmail(rawEmail);
        insist(emailCheck.ok, 422, "INVALID_CHILD_EMAIL", emailCheck.message || "Informe um e-mail válido.");
        const phoneCheck = typeof rawPhone === "string" && /^[0-9+() .-]+$/.test(rawPhone) ? checkPhoneBR(rawPhone) : { ok: false };
        insist(phoneCheck.ok, 422, "INVALID_CHILD_PHONE", phoneCheck.message || "Informe um telefone ou WhatsApp com DDD.");
        const activeQuestions = await analytics.childQuestions.listQuestions({ includeInactive: false });
        // Versão pontuada (2026.11.1 ou 2026.11.2) com as perguntas ativas iguais às do catálogo pontuado.
        const isDefaultForm =
          childScoredFormVersions.includes(body.form_versao) &&
          matchesScoredQuestions(activeQuestions);

        let normalizedDiag;
        let normalizedCatalog = null;
        if (isDefaultForm) {
          const packetInput = {
            ...body,
            email_verificado_em: verifiedEmail ? body?.etapas?.[1]?.concluida_em : body.email_verificado_em,
            etapas: {
              ...(body.etapas || {}),
              1: { ...(body.etapas?.[1] || {}), dados: sanitizedStage1Data },
            },
          };
          normalizedDiag = childPayload("diagnostico", personId, packetInput, nowMs);
          if (body.catalog && typeof body.catalog === "object") {
            normalizedCatalog = childPayload("formulario", normalizedDiag.form_versao, body.catalog, nowMs);
          }
        } else {
          insist(activeQuestions.length > 0, 422, "INVALID_CHILD_PAYLOAD", "Nenhuma pergunta ativa no formulário.");
          const formVersion = `2026.11.c${createHash("sha256")
            .update(JSON.stringify(activeQuestions.map((q) => [q.stage, q.dimension_index, q.kind, q.prompt, q.options.length])))
            .digest("hex")
            .slice(0, 12)}`;
          const dims = [
            "Estratégia e gestão",
            "Solução e tecnologia",
            "Processos e operação",
            "Público e relacionamento",
            "Finanças e captação de recursos",
          ];
          // Assinatura: childPayload(tipo, id, corpo, agora).
          normalizedCatalog = childPayload(
            "formulario",
            formVersion,
            {
              form_versao: formVersion,
              perguntas: activeQuestions.map((q, idx) => ({
                indice: idx,
                etapa: q.stage,
                dimensao: dims[q.dimension_index],
                texto: q.prompt,
                tipo: q.kind,
              })),
            },
            nowMs,
          );
          const s1 = sanitizedStage1Data;
          insist(s1.aceite_termo === true && s1.declaracao_veracidade === true && String(s1.organizacao || "").trim() && String(s1.responsavel || "").trim(), 422, "INVALID_CHILD_PAYLOAD", "Preencha identificação e consentimento.");
          const allAnswers = [2, 3, 4].flatMap((n) => (Array.isArray(body?.etapas?.[n]?.dados) ? body.etapas[n].dados : []));
          const points = [0, 0, 0, 0, 0];
          const possible = [0, 0, 0, 0, 0];
          const practices = [0, 0, 0, 0, 0];
          const practiceTotals = [0, 0, 0, 0, 0];
          activeQuestions.forEach((q, idx) => {
            const ans = allAnswers.find((a) => Number(a?.indice) === idx);
            const vals = Array.isArray(ans?.valores) ? ans.valores.map(String) : [];
            const comp = q.kind === "ck" ? Math.min(vals.length, q.options.length) : Number(vals[0] === "1");
            const maxPts = q.kind === "ck" ? Math.max(1, q.options.length) : 4;
            points[q.dimension_index] += q.kind === "ck" ? comp : 4 * comp;
            possible[q.dimension_index] += maxPts;
            practices[q.dimension_index] += comp;
            practiceTotals[q.dimension_index] += q.kind === "ck" ? q.options.length : 1;
          });
          const totPts = points.reduce((a, b) => a + b, 0);
          const maxTot = Math.max(1, possible.reduce((a, b) => a + b, 0));
          const raw = (totPts / maxTot) * 100;
          const lvls = [[0, "Inicial"], [35, "Em desenvolvimento"], [60, "Estruturada"], [80, "Avançada"]];
          let li = 0;
          lvls.forEach(([m], i) => { if (raw >= m) li = i; });
          const nextLvl = lvls[li + 1];
          const pcts = points.map((v, i) => (possible[i] ? (v / possible[i]) * 100 : 0));
          normalizedDiag = {
            id_pessoa: personId,
            identificacao: {
              nome: String(s1.responsavel || "").trim(),
              organizacao: String(s1.organizacao || "").trim(),
              email: verifiedEmail ?? null,
              telefone: s1.telefone ? String(s1.telefone).replace(/\D/g, "") : null,
            },
            etapa_concluida: stage,
            versao: Math.max(1, Number(body.versao) || 1),
            form_versao: formVersion,
            consentimento: body.consentimento || { versao: formVersion, em: new Date(nowMs).toISOString() },
            email_verificado_em: verifiedEmail ? body?.etapas?.[1]?.concluida_em ?? null : null,
            etapas: body.etapas,
            resultado: stage === 5 ? {
              percentual: Math.round(raw),
              nivel: lvls[li][1],
              proximo_nivel: nextLvl ? nextLvl[1] : null,
              pontos_ate_proximo_nivel: nextLvl ? Math.max(1, Math.ceil(Number(nextLvl[0]) - raw)) : 0,
              dimensoes: dims.map((nome, i) => ({
                nome,
                percentual: Math.round(pcts[i]),
                praticas_implantadas: practices[i],
                praticas_total: practiceTotals[i],
              })),
              pontos_fortes: dims.filter((_, i) => possible[i] > 0 && pcts[i] >= 70),
              pontos_atencao: dims.filter((_, i) => possible[i] > 0 && pcts[i] < 50),
            } : null,
            atualizado_em: body.atualizado_em || new Date(nowMs).toISOString(),
          };
        }
        if (preserveUnverifiedEmail) {
          normalizedDiag.identificacao.email = preserveUnverifiedEmail;
          if (normalizedDiag.etapas?.[1]?.dados) {
            normalizedDiag.etapas[1].dados.email = preserveUnverifiedEmail;
          }
        }
        const savePacket = async (kind, resId, payloadObj) => {
          const payloadJson = JSON.stringify(payloadObj);
          const hash = createHash("sha256").update(payloadJson).digest("hex");
          const attemptId = randomUUID();
          const idemKey = `web:${kind}:${resId}:${normalizedDiag.versao}:${attemptId.slice(0, 8)}`;
          const { rows } = await pool.query(
            "SELECT captacao.receive_child_packet($1,$2,$3,$4,$5,$6,$7) data",
            [instanceId, attemptId, idemKey, hash, kind, resId, payloadObj],
          );
          return rows[0]?.data;
        };
        if (normalizedCatalog) {
          await savePacket("formulario", normalizedDiag.form_versao, normalizedCatalog);
        }
        let diagResult = await savePacket("diagnostico", personId, normalizedDiag);
        if (diagResult?.error === "catalog" && normalizedCatalog) {
          await savePacket("formulario", normalizedDiag.form_versao, normalizedCatalog);
          diagResult = await savePacket("diagnostico", personId, normalizedDiag);
        }
        // Identificador apagado (LGPD/limpeza): o navegador deve começar um novo diagnóstico com outro id_pessoa.
        insist(diagResult?.error !== "deleted", 409, "CHILD_PERSON_DELETED", "Este diagnóstico foi apagado. Comece um novo.");
        insist(!diagResult?.error, 409, "CHILD_DIAGNOSTIC_CONFLICT", "Não foi possível gravar esta revisão do diagnóstico.");
        void analytics.childAlerts?.recordChildPacket({ instance: instanceId, kind: "diagnostico", id: personId, payload: normalizedDiag });
        if (normalizedDiag.etapa_concluida === 5) {
          void analytics.webhooks?.dispatch("diagnostic_completed", {
            instance_id: instanceId,
            person_id: personId,
            organizacao: normalizedDiag.identificacao?.organizacao ?? null,
            resultado: normalizedDiag.resultado,
          });
          const receiptEmail = normalizedDiag.identificacao?.email || preserveUnverifiedEmail;
          if (receiptEmail) {
            void analytics.emailCenter?.recordSystemEmailEvent({
              template_key: "DIAGNOSTIC_RECEIPT",
              recipient_email: String(receiptEmail),
              actor_id: "sistema-filho",
            });
          }
        }
        analytics.notifyDomainChange?.(["analyses", "overview"]);
        return reply(res, 200, { saved: true, result: diagResult, resultado: normalizedDiag.resultado });
      }
      if(realAuth&&process.env.ADTIS_V2_ENABLED==='true'&&req.method==='POST'){
        const renew=path.match(/^\/api\/identity\/registration\/tracking\/renew(\/confirm)?$/);
        const transition=path.match(/^\/api\/identity\/principal\/transition(\/confirm)?$/);
        if(renew||transition){
          insist(continuityLimits.allow(req.socket.remoteAddress),429,'RATE_LIMIT','Aguarde um minuto antes de tentar novamente.');
          const body=await bodyOf(req);
          if(renew)return reply(res,renew[1]?200:202,await continuity[renew[1]?'confirmTrackingRenewal':'startTrackingRenewal'](body,requestId));
          insist(actor?.v2,401,'SESSION_REQUIRED','Entre novamente para continuar.');
          const result=await continuity[transition[1]?'confirmPrincipalTransition':'startPrincipalTransition'](actor,body,requestId);
          return reply(res,transition[1]?200:202,result,transition[1]?{'Set-Cookie':sessionCookie('',req)}:{});
        }
      }
      if(realAuth&&await handleMailboxRequest({path,req,res,reply,bodyOf,requestId,clock:now}))return;
      if (
        realAuth &&
        (await handleAccess({ path, req, res, reply, bodyOf, requestId, authQuery }))
      )
        return;
      if (realAuth && await handlePublicCapture({path,req,res,actor,reply,bodyOf,requestId})) return;
      if (path === "/api/auth/login" && req.method === "POST") {
        insist(realAuth, 404, "NOT_FOUND", "Recurso não encontrado.");
        insist(
          loginLimits.allow(req.socket.remoteAddress),
          429,
          "RATE_LIMIT",
          "Aguarde um minuto antes de tentar novamente.",
        );
        const result = await auth.login(await bodyOf(req), req);
        return reply(
          res,
          200,
          { actor: result.mfaRequired ? null : result.actor, mode: "PRIVATE_TEST", mfaRequired: result.mfaRequired, setupRequired: result.setupRequired },
          { "Set-Cookie": sessionCookie(result.token, req) },
        );
      }
      if (path === "/api/auth/mfa/setup" && req.method === "POST") {
        insist(realAuth,404,"NOT_FOUND","Recurso não encontrado.");
        const body=await bodyOf(req);
        insist(body && typeof body==='object' && !Array.isArray(body) && Object.keys(body).length===0,400,"INVALID_BODY","Solicitação inválida.");
        return reply(res,200,await auth.mfaSetup(req));
      }
      if (path === "/api/auth/mfa/status" && req.method === "GET") {
        insist(realAuth,404,"NOT_FOUND","Recurso não encontrado.");
        return reply(res,200,await auth.mfaStatus(req));
      }
      if (path === "/api/auth/mfa/verify" && req.method === "POST") {
        insist(realAuth,404,"NOT_FOUND","Recurso não encontrado.");
        const body=await bodyOf(req);
        insist(body && typeof body==='object' && !Array.isArray(body) && Object.keys(body).every(k=>['code','password','recoveryCode','regenerateRecovery'].includes(k)) && ((body.code!==undefined)!==(body.recoveryCode!==undefined)) && (body.regenerateRecovery===undefined||body.regenerateRecovery===true),400,"INVALID_BODY","Informe um código do autenticador ou de recuperação.");
        return reply(res,200,await auth.mfaVerify(req,body));
      }
      if (path === "/api/auth/logout" && req.method === "POST") {
        insist(realAuth, 404, "NOT_FOUND", "Recurso não encontrado.");
        await auth.logout(req);
        return reply(res, 200, { ok: true }, { "Set-Cookie": sessionCookie("", req) });
      }
      if (path === "/api/health" && req.method === "GET") {
        const db = await pool.query("SELECT version() AS version, (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls_verified");
        return reply(res, 200, {
          status: "ok",
          mode: realAuth ? "PRIVATE_TEST" : "DEMONSTRACAO",
          database: db.rows[0].version.split(" ").slice(0, 2).join(" "),
          tlsVerified: db.rows[0].tls_verified === true,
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
          expires: Date.now() + 15 * 60 * 1000,
        });
        await transaction(u.rows[0], (c) =>
          audit(c, u.rows[0], "DEMO_SESSION_STARTED", id, requestId),
        );
        return reply(
          res,
          200,
          { actor: u.rows[0], mode: "DEMONSTRACAO" },
          {
            "Set-Cookie": `adtis_demo=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=900${process.env.APP_ORIGIN?.startsWith("https://") ? "; Secure" : ""}`,
          },
        );
      }
      actor = await resolveIdentity(req);
      if (path === "/api/events/stream" && req.method === "GET") {
        const isInternal = actor.v2
          ? (await sessionSnapshot(actor)).activeContext?.type === "INTERNAL"
          : ["ADMIN", "ANALISTA", "REVISOR"].includes(actor.role);
        insist(isInternal, 403, "FORBIDDEN", "Canal de eventos restrito ao contexto interno.");
        analytics.handleDomainEventsStream(req, res, actor);
        return;
      }
      if (
        actor.v2 &&
        (await handleV2({
          path,
          req,
          res,
          actor,
          requestId,
          reply,
          bodyOf,
          auth,
          services,
        }))
      )
        return;
      if (actor.v2 && routeContract(req.method + " " + path)) {
        const authorizationBody = modifying && !path.startsWith("/api/analytics/") ? await bodyOf(req) : {};
        await transaction(actor, (c) =>
          authorizeRoute(c, req.method + " " + path, authorizationBody),
        );
      }
      if (path === "/api/analytics/sla-summary" && req.method === "GET") {
        if (!actor.v2) {
          insist(actor.role === "ADMIN", 403, "FORBIDDEN", "Acesso restrito ao Super Administrador.");
        }
        const slaData = await transaction(actor, async (c) => {
          const bottlenecksRes = await c.query(`
            SELECT s.id, s.name, s.sector, a.state, a.assigned_to, a.updated_at,
                   round(extract(epoch FROM (now() - a.updated_at)) / 86400.0, 1) AS days_in_state
            FROM adtis.analysis a
            JOIN adtis.startup s ON s.id = a.startup_id
            WHERE a.state IN ('EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO')
            ORDER BY a.updated_at ASC
            LIMIT 30
          `);
          const benchmarkRes = await c.query(`
            SELECT s.sector,
                   count(*)::integer AS total_startups,
                   count(a.result) FILTER (WHERE a.result IS NOT NULL)::integer AS evaluated_count,
                   round(avg((a.result->>'overall')::numeric), 2) AS avg_score
            FROM adtis.startup s
            LEFT JOIN adtis.analysis a ON a.startup_id = s.id AND a.state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
            GROUP BY s.sector
            ORDER BY total_startups DESC
          `);
          let childSectors = [];
          try {
            const childRes = await c.query(`
              SELECT coalesce(stages#>>'{1,dados,setor}', 'Não informado') AS sector,
                     count(*)::integer AS total_diagnostics,
                     round(avg((resultado->>'percentual')::numeric) FILTER (WHERE resultado IS NOT NULL), 1) AS avg_percent
              FROM captacao.child_diagnostic
              GROUP BY 1
              ORDER BY total_diagnostics DESC
            `);
            childSectors = childRes.rows;
          } catch {}
          return {
            sla_threshold_days: 7,
            bottlenecks: bottlenecksRes.rows,
            over_sla_count: bottlenecksRes.rows.filter((r) => Number(r.days_in_state) >= 7).length,
            sector_benchmark: benchmarkRes.rows,
            child_sector_benchmark: childSectors,
            generated_at: new Date().toISOString(),
          };
        });
        return reply(res, 200, slaData);
      }
      if (path === "/api/analytics/evaluation/workbench" && req.method === "GET") {
        if (!actor.v2) {
          insist(actor.role === "ADMIN", 403, "FORBIDDEN", "Acesso restrito ao Super Administrador.");
        }
        const workbench = await transaction(actor, async (c) => {
          const stRes = await c.query(`
            SELECT s.id, s.name, s.sector, s.city, s.created_at,
                   a.id AS analysis_id, a.state AS analysis_state,
                   official.snapshot AS published_result
              FROM adtis.startup s
              LEFT JOIN LATERAL (
                SELECT id, state
                  FROM adtis.analysis
                 WHERE startup_id = s.id AND state NOT IN ('SUBSTITUIDA', 'REPROVADA_TRIAGEM')
                 ORDER BY created_at DESC LIMIT 1
              ) a ON true
              LEFT JOIN LATERAL (
                SELECT snapshot
                  FROM workflow.result_release
                 WHERE startup_id = s.id
                 ORDER BY published_at DESC, id DESC
                 LIMIT 1
              ) official ON true
             WHERE s.archived_at IS NULL AND s.deleted_at IS NULL
             ORDER BY s.created_at DESC
             LIMIT 100
          `);
          const startupsList = stRes.rows.map((r) => {
            const published = r.published_result;
            return {
              id: r.id,
              name: r.name,
              sector: r.sector,
              city: r.city,
              analysis_id: r.analysis_id,
              analysis_state: r.analysis_state || 'SEM_ANALISE',
              overall: published?.score ?? null,
              track: published?.route ?? null,
              pillars: published?.pillars ?? null,
            };
          });

          const dRes = await c.query("SELECT captacao.child_conversion_candidates() items");
          // A leitura respeita a RLS de cada análise. Sem empresa encaminhada/N1 concluída, permanece pendente.
          const companyIds = [...new Set(dRes.rows[0].items.map(row => row.company_id).filter(Boolean))];
          const n1Rows = companyIds.length ? (await c.query(`
            SELECT s.id AS company_id, f.data->'n1' AS n1, official.snapshot->>'route' AS route
              FROM adtis.startup s
              LEFT JOIN LATERAL (
                SELECT id FROM adtis.analysis
                 WHERE startup_id=s.id AND state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM')
                 ORDER BY created_at DESC, id DESC LIMIT 1
              ) a ON true
              LEFT JOIN adtis.analysis_flow f ON f.analysis_id=a.id
              LEFT JOIN LATERAL (
                SELECT snapshot FROM workflow.result_release
                 WHERE startup_id=s.id ORDER BY published_at DESC, id DESC LIMIT 1
              ) official ON true
             WHERE s.id=ANY($1::uuid[]) AND s.archived_at IS NULL AND s.deleted_at IS NULL
          `, [companyIds])).rows : [];
          const n1ByCompany = new Map(n1Rows.map(row => [row.company_id, row.n1]));
          // Trilha oficial = rota do resultado DISEC publicado; sem publicação, o lead só tem trilha provável.
          const trackByCompany = new Map(n1Rows.map(row => [row.company_id, row.route]));
          const leads = dRes.rows[0].items
              .map((row) => {
                const s1 = row.stages?.['1']?.dados || {};
                const idData = row.identity_data || {};
                const scored = scoreChildLead({
                  instance_id: row.instance_id,
                  person_id: row.person_id,
                  organizacao: idData.organizacao || s1.organizacao || 'Organização em captação',
                  setor: s1.setor || idData.setor || 'Tecnologia',
                  cidade: s1.cidade || idData.cidade || '',
                  responsavel: idData.nome || s1.responsavel || '',
                  email: idData.email || s1.email || '',
                  telefone: idData.telefone || s1.telefone || '',
                  stage: row.stage,
                  percentual: row.resultado?.percentual,
                  n1_alignment: n1ByCompany.get(row.company_id)?.preliminar?.alinhamento,
                  n1_completed_at: n1ByCompany.get(row.company_id)?.em,
                  official_track: trackByCompany.get(row.company_id) ?? null,
                  requested_contact: Boolean(row.interested),
                  contact_channel: row.contact_channel || null,
                  updated_at: row.updated_at,
                });
                return {
                  ...scored,
                  tipo: String(s1.tipo || ''),
                  porte: String(s1.porte || ''),
                  opportunity_state: row.opportunity_state || 'IDENTIFIED',
                  company_id: row.company_id || null,
                  opportunity_revision: row.opportunity_revision,
                };
              })
              .sort((a, b) => b.lead_score - a.lead_score);

          const evaluated = startupsList.filter((s) => s.overall !== null);
          const avg = (vals) =>
            vals.length ? Number((vals.reduce((acc, v) => acc + v, 0) / vals.length).toFixed(2)) : null;
          const portfolioBaseline = {
            maturity: avg(evaluated.map((s) => s.pillars.maturity)),
            alignment: avg(evaluated.map((s) => s.pillars.alignment)),
            readiness: avg(evaluated.map((s) => s.pillars.readiness)),
            overall: evaluated.length
              ? Number((evaluated.reduce((acc, s) => acc + (s.overall || 0), 0) / evaluated.length).toFixed(2))
              : null,
          };

          return {
            funnel: {
              total_diagnostics: leads.length,
              completed_diagnostics: leads.filter((l) => l.stage === 5).length,
              high_priority_leads: leads.filter((l) => l.priority === 'ALTA').length,
              converted_leads: leads.filter((l) => Boolean(l.company_id) || l.opportunity_state === 'CONVERTED').length,
              total_startups: startupsList.length,
              in_analysis: startupsList.filter((s) => ['EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO'].includes(s.analysis_state)).length,
              published_evaluations: evaluated.length,
            },
            leads,
            startups: startupsList,
            portfolio_baseline: portfolioBaseline,
            verticals: DISEC_VERTICALS,
            generated_at: new Date().toISOString(),
          };
        });
        return reply(res, 200, workbench);
      }
      if (path === "/api/filho/convert-to-startup" && req.method === "POST") {
        const body = await bodyOf(req);
        shape(body,["instanceId","personId","revision","reason","name","city","sector","contactName","email","stage","documentType","document","analise"]);
        const eligibility=cleanEligibility(body.analise);
        insist(typeof body.instanceId === "string" && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(body.instanceId) && childUuid.test(body.personId || ""),422,"INVALID_DIAGNOSTIC","Informe a instância e o diagnóstico de origem.");
        insist(Number.isInteger(body.revision) && body.revision>0,422,"INVALID_REVISION","Informe a revisão da oportunidade.");
        const reason=text(body.reason,"Justificativa",1000,8);
        const result=await mutation(actor,"POST /api/filho/convert-to-startup",req.headers["idempotency-key"],body,requestId,async c=>{
          const detail=(await c.query("SELECT captacao.child_diagnostic_detail($1,$2,$3) data",[body.instanceId,body.personId,requestId])).rows[0].data;
          insist(detail,404,"NOT_FOUND","Diagnóstico indisponível.");
          const opportunity=(await c.query("SELECT captacao.child_opportunity_view($1,$2) data",[body.instanceId,body.personId])).rows[0].data;
          insist(opportunity,404,"NOT_FOUND","Oportunidade indisponível.");
          insist(opportunity.revision===body.revision,409,"STALE_REVISION","Recarregue a oportunidade antes de converter.");
          insist(opportunity.state==="ANALYSIS" && !opportunity.companyId,409,"CONVERSION_NOT_READY","Avance até Análise. Para uma empresa já vinculada, conclua pelo fluxo da oportunidade.");
          const source=detail.etapas?.["1"]?.dados || {};
          const identity=detail.identificacao || {};
          // Pontuação, trilha e vertical calculadas aqui, com a mesma regra da lista de leads, a partir do banco.
          const scored=scoreChildLead({
            instance_id:body.instanceId,person_id:body.personId,
            organizacao:identity.organizacao || source.organizacao || "Organização em captação",
            setor:source.setor || identity.setor || "Tecnologia",cidade:source.cidade || identity.cidade || "",
            responsavel:identity.nome || source.responsavel || "",email:identity.email || source.email || "",
            telefone:identity.telefone || source.telefone || "",stage:detail.etapa,
            percentual:detail.resultado?.percentual ?? 0,requested_contact:Boolean(opportunity.interested),
            contact_channel:opportunity.contactChannel || null,updated_at:detail.atualizado_em,
          });
          const childOrigin=buildChildOrigin({detail,opportunity,scored,verticals:DISEC_VERTICALS,eligibility,reason,actor,now:now()});
          const created=await createStartup(c,actor,{
            name:body.name || identity.organizacao || source.organizacao,
            // O formulário não pergunta a cidade: sem ela, a empresa entra como "Não informada" e pode ser completada no perfil.
            city:body.city || source.cidade || identity.cidade || "Não informada",
            sector:body.sector || source.setor || identity.setor,
            documentType:body.documentType,document:body.document,
            // Telefone do formulário só entra quando já é um número brasileiro válido; a justificativa do encaminhamento
            // fica registrada como observação de entrada, visível no perfil do Dash Geral.
            profile:{contactName:body.contactName || identity.nome || source.responsavel,email:body.email || identity.email || source.email,...(normalizePhone(identity.telefone || source.telefone)?{phone:identity.telefone || source.telefone}:{}),stage:body.stage || stageFromTempo(source.tempo),...(scored?.suggested_vertical?{verticals:scored.suggested_vertical}:{}),summaryMode:"OMITTED",intakeOrigin:"Sistema Filho",intakeNotes:("Encaminhada pelo Diagnóstico Empresarial: "+reason).slice(0,800)},
          },requestId,{formOrigin:true,childOrigin});
          const patch={revision:body.revision,reason,state:"CONVERTED",companyId:created.data.id};
          const hash=createHash("sha256").update(JSON.stringify(patch)).digest("hex");
          const linked=(await c.query("SELECT captacao.update_child_opportunity($1,$2,$3,$4,$5,$6) data",[body.instanceId,body.personId,patch,requestId,req.headers["idempotency-key"],hash])).rows[0].data;
          const imported=(await c.query("SELECT submission_id FROM captacao.child_submission WHERE instance_id=$1 AND person_id=$2 AND source_revision=$3",[body.instanceId,body.personId,linked.sourceRevision])).rows[0];
          return {status:201,data:{ok:true,submissionId:imported?.submission_id ?? null,startupId:created.data.id,analysisId:created.data.analysisId,source:{instanceId:body.instanceId,personId:body.personId},opportunity:linked}};
        });
        return reply(res,result.status,result.data);
      }
      // Apagar um lead do Diagnóstico Empresarial: reaproveita a exclusão do próprio formulário (pacote "exclusao"),
      // que grava o marcador de apagado (o navegador da pessoa recomeça com outro id) e remove o diagnóstico e a
      // oportunidade. Só o Superadmin (superadmin.manage, crítica: exige senha recente), com o nome exato e o motivo.
      if (path === "/api/filho/delete-lead" && req.method === "POST") {
        const body = await bodyOf(req);
        shape(body,["instanceId","personId","confirmation","reason"]);
        insist(typeof body.instanceId === "string" && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(body.instanceId) && childUuid.test(body.personId || ""),422,"INVALID_DIAGNOSTIC","Informe a instância e o diagnóstico.");
        const reason=text(body.reason,"Motivo",500,8);
        const result=await mutation(actor,"POST /api/filho/delete-lead",req.headers["idempotency-key"],body,requestId,async c=>{
          const detail=(await c.query("SELECT captacao.child_diagnostic_detail($1,$2,$3) data",[body.instanceId,body.personId,requestId])).rows[0].data;
          insist(detail,404,"NOT_FOUND","Lead não encontrado ou já apagado.");
          // Sem organização informada, o painel mostra "Diagnóstico <8 primeiros caracteres do id>".
          const nome=String(detail.identificacao?.organizacao || detail.etapas?.["1"]?.dados?.organizacao || "").trim() || `Diagnóstico ${body.personId.slice(0,8)}`;
          insist(typeof body.confirmation === "string" && body.confirmation.trim() === nome,422,"CONFIRMATION_REQUIRED","Digite o nome exato da organização para confirmar.");
          const payload={id_pessoa:body.personId,em:new Date(now()).toISOString(),visitantes:[]};
          const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
          const attempt=randomUUID();
          const r=(await c.query("SELECT captacao.receive_child_packet($1,$2,$3,$4,$5,$6,$7) data",[body.instanceId,attempt,`admin:exclusao:${body.personId}:${attempt.slice(0,8)}`,hash,"exclusao",body.personId,payload])).rows[0]?.data;
          insist(!r?.error,409,"CHILD_DELETE_FAILED","Não foi possível apagar este lead agora.");
          await event(c,actor,"CHILD_LEAD_DELETED",body.instanceId+":"+body.personId,requestId,{organizacao:nome},{reason});
          return {status:200,data:{ok:true,instanceId:body.instanceId,personId:body.personId}};
        });
        analytics.notifyDomainChange?.(["analyses","overview"]);
        return reply(res,result.status,result.data);
      }
      if (path === "/api/portal/client-panel" && req.method === "GET") {
        insist(actor?.id, 401, "SESSION_REQUIRED", "Sessão necessária.");
        const selectedContext = actor.v2 ? (await sessionSnapshot(actor)).activeContext : actor.activeContext;
        const startupId = selectedContext?.type === "ENTERPRISE" ? selectedContext.startupId : null;
        const portal =
          (startupId && (await analytics.clientPortals.getByStartupId(startupId))) ||
          (await analytics.clientPortals.getBySlug("padrao-adtis"));
        insist(portal, 404, "CLIENT_PORTAL_NOT_FOUND", "Painel não encontrado.");
        let liveData = {};
        if (startupId && actor.v2) {
          liveData = await transaction(actor, async (c) => {
              const st = (await c.query("SELECT id, name, sector, city FROM adtis.startup WHERE id = $1::uuid", [startupId])).rows[0];
              const evalRow = (
                await c.query(
                  "SELECT state, result, updated_at FROM adtis.analysis WHERE startup_id = $1::uuid AND state NOT IN ('SUBSTITUIDA','REPROVADA_TRIAGEM') ORDER BY created_at DESC LIMIT 1",
                  [startupId],
                )
              ).rows[0];
              const docs = (
                await c.query(
                  "SELECT title, state FROM workflow.document_request WHERE startup_id = $1::uuid ORDER BY created_at DESC LIMIT 15",
                  [startupId],
                )
              ).rows;
              const tasks = (
                await c.query(
                  "SELECT t.title, t.state, t.due_at FROM workflow.task t JOIN workflow.plan p ON p.id = t.plan_id WHERE p.startup_id = $1::uuid ORDER BY t.id DESC LIMIT 10",
                  [startupId],
                )
              ).rows;
              const meetings = (
                await c.query(
                  "SELECT m.title, m.starts_at FROM workflow.meeting m JOIN workflow.plan p ON p.id = m.plan_id WHERE p.startup_id = $1::uuid ORDER BY m.starts_at ASC LIMIT 8",
                  [startupId],
                )
              ).rows;

              const totals=(await c.query(`SELECT
                (SELECT count(*)::int FROM workflow.plan WHERE startup_id=$1::uuid AND state='ACTIVE') active_plans,
                (SELECT count(*)::int FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=$1::uuid AND t.state NOT IN ('DONE','CANCELLED')) open_tasks,
                (SELECT count(*)::int FROM workflow.task t JOIN workflow.plan p ON p.id=t.plan_id WHERE p.startup_id=$1::uuid AND t.state='DONE') done_tasks,
                (SELECT count(*)::int FROM workflow.document_request WHERE startup_id=$1::uuid AND state IN ('REQUESTED','CORRECTION','REJECTED')) pending_documents,
                (SELECT count(*)::int FROM workflow.document_request WHERE startup_id=$1::uuid AND state='APPROVED') approved_documents`,[startupId])).rows[0];
              const resObj = evalRow?.result || null;
              return {
                company: st ? { name: st.name, sector: st.sector, city: st.city, stage: evalRow?.state || "REGISTERED" } : null,
                disec_score: resObj
                  ? {
                      overall: Number(resObj.overall ?? 0),
                      score_100: Math.round(Number(resObj.overall ?? 0) * 20),
                      track: resObj.track || resObj.classification || null,
                      pillars: resObj.pillars || null,
                      published_at: evalRow?.updated_at || null,
                      recommendation: resObj.recommendation || null,
                    }
                  : null,
                action_plan: {
                  active_plans: totals.active_plans,
                  open_tasks: totals.open_tasks,
                  done_tasks: totals.done_tasks,
                  highlights: tasks,
                },
                documents: {
                  pending_count: totals.pending_documents,
                  approved_count: totals.approved_documents,
                  items: docs,
                },
                meetings,
              };
            });
        }
        return reply(res, 200, analytics.clientPortals.buildClientSafePayload(portal, liveData));
      }
      if (path === "/api/analytics/email/overview" && req.method === "GET") {
        if (!actor.v2) {
          insist(actor.role === "ADMIN", 403, "FORBIDDEN", "Acesso restrito ao Super Administrador.");
        }
        const integrationsSnap = integrationMonitor.snapshot();
        const emailIntegration =
          integrationsSnap.items.find((i) => i.id === "email") || null;
        let delivery = null;
        if (actor.v2) {
          try {
            const view = await transaction(actor, async (c) =>
              (await c.query("SELECT workflow.integration_management_view() data")).rows[0]?.data,
            );
            delivery = view?.delivery || null;
          } catch {}
        }
        const [settings, templates, logs] = await Promise.all([
          analytics.emailCenter.getSettings(),
          analytics.emailCenter.listTemplates(),
          analytics.emailCenter.listTestLogs(25),
        ]);
        const preflight = emailIntegration?.preflight || null;
        const workerOnline = Boolean(delivery?.online);
        const diagnosticsStages = {
          apiReady: true,
          credentialsStatus: emailIntegration?.status || "CONFIG_INCOMPLETE",
          workerOnline,
          workerProvider: delivery?.provider || selectedEmailProvider(process.env),
          lastCheckAt: delivery?.lastCheckAt || null,
          lastAcceptedAt: delivery?.lastAcceptedAt || null,
          lastFailureAt: delivery?.lastFailureAt || null,
          queue: {
            pending: Number(delivery?.pending ?? 0),
            retrying: Number(delivery?.retrying ?? 0),
            sending: Number(delivery?.sending ?? 0),
            failed: Number(delivery?.failed ?? 0),
          },
          webhookStatus: preflight?.webhook?.status || "NOT_CONFIGURED",
        };
        return reply(res, 200, {
          provider: selectedEmailProvider(process.env),
          integration: emailIntegration,
          delivery,
          diagnosticsStages,
          settings,
          templates,
          logs,
        });
      }
      if (path === "/api/analytics/email/test-send" && req.method === "POST") {
        if (!actor.v2) {
          insist(actor.role === "ADMIN", 403, "FORBIDDEN", "Acesso restrito ao Super Administrador.");
        }
        const body = await bodyOf(req);
        const to = String(body?.to || "").trim().toLowerCase();
        const templateKey = String(body?.templateKey || "INVITE").trim().toUpperCase();
        const previewOnly = body?.previewOnly === true;
        const forceReal = body?.forceReal === true;
        const recipientName = body?.recipientName ? String(body.recipientName).slice(0, 80) : undefined;
        // Administrative tests never generate or reuse authentication challenges.
        insist(
          previewOnly || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) && to.length <= 254),
          422,
          "INVALID_RECIPIENT_EMAIL",
          "Informe um e-mail destinatário válido.",
        );
        const [settings, templates] = await Promise.all([
          analytics.emailCenter.getSettings(),
          analytics.emailCenter.listTemplates(),
        ]);
        const template = templates.find((t) => t.template_key === templateKey);
        insist(template, 404, "TEMPLATE_NOT_FOUND", "Template de e-mail não encontrado.");
        const preview = analytics.emailCenter.renderTestMessage(template, settings, {
          recipientName,
          actionUrl: `${process.env.APP_ORIGIN || (isHosted() ? "" : "http://localhost:3000")}/pages/acesso.html`,
        });
        if (previewOnly) {
          return reply(res, 200, { ok: true, previewOnly: true, deliveryStage: "PREVIEW", preview });
        }
        const activeProvider =
          settings.provider_mode === "sandbox_log" && !forceReal
            ? "sandbox_log"
            : selectedEmailProvider(process.env);
        const emailSnap = integrationMonitor.snapshot().items.find((i) => i.id === "email");
        const configured = emailSnap?.status === "CONFIG_PRESENT";
        if (!configured || (settings.provider_mode === "sandbox_log" && !forceReal)) {
          if ((isHosted() || forceReal) && (settings.provider_mode !== "sandbox_log" || forceReal)) {
            return reply(res, 503, {
              ok: false,
              status: "CONFIG_INCOMPLETE",
              deliveryStage: "CREDENTIALS_MISSING",
              message: "Credenciais completas do provedor de e-mail transacional não estão configuradas neste servidor.",
            });
          }
          const logEntry = await analytics.emailCenter.recordTestLog({
            recipientEmail: to,
            templateKey: template.template_key,
            subject: preview.subject,
            provider: activeProvider,
            status: "SANDBOX_CAPTURED",
            errorMessage:
              settings.provider_mode === "sandbox_log"
                ? "SANDBOX_CAPTURED: Modo caixa de homologação local ativo (sem envio real)."
                : "SANDBOX_CAPTURED: Provedor externo sem credenciais completas no ambiente local.",
            actorId: actor.login || actor.id || "superadmin",
          });
          return reply(res, 200, {
            ok: true,
            status: "SANDBOX_CAPTURED",
            deliveryStage: "SANDBOX_CAPTURED",
            message:
              "E-mail capturado apenas na caixa de homologação local (nenhuma requisição foi enviada ao provedor externo).",
            log: logEntry,
            preview,
          });
        }
        try {
          const { transport, provider } = configuredEmailTransport(process.env);
          const actionUrl = `${process.env.APP_ORIGIN || (isHosted() ? "" : "http://localhost:3000")}/pages/acesso.html`;
          const receipt = await transport({
            to,
            subject: preview.subject,
            url: actionUrl,
            dedupe: randomBytes(32).toString("hex"),
            customHtml: preview.html,
            customText: preview.text,
          });
          const providerMessageId = receipt?.providerMessageId || null;
          const logEntry = await analytics.emailCenter.recordTestLog({
            recipientEmail: to,
            templateKey: template.template_key,
            subject: preview.subject,
            provider,
            status: "SENT",
            errorMessage: providerMessageId
              ? `ACCEPTED_BY_PROVIDER · id=${providerMessageId} (aguardando webhook/entrega final)`
              : "ACCEPTED_BY_PROVIDER (aceito pelo provedor; sem ID retornado)",
            actorId: actor.login || actor.id || "superadmin",
          });
          return reply(res, 200, {
            ok: true,
            status: "ACCEPTED_BY_PROVIDER",
            deliveryStage: "ACCEPTED_BY_PROVIDER",
            provider,
            providerMessageId,
            message: providerMessageId
              ? `Aceito pelo provedor ${provider} (ID ${providerMessageId}). A entrega final à caixa de entrada depende de confirmação/webhook.`
              : `Aceito pelo provedor ${provider} para ${to}.`,
            log: logEntry,
            preview,
          });
        } catch (err) {
          const diag = deliveryDiagnostic(err);
          const formatted = formatDeliveryFailure(err);
          const errMsg = `${diag?.category || err?.message || "DELIVERY_FAILED"} (${formatted})`.slice(0, 350);
          const logEntry = await analytics.emailCenter.recordTestLog({
            recipientEmail: to,
            templateKey: template.template_key,
            subject: preview.subject,
            provider: activeProvider,
            status: "FAILED",
            errorMessage: errMsg,
            actorId: actor.login || actor.id || "superadmin",
          });
          return reply(res, 502, {
            ok: false,
            status: "FAILED",
            deliveryStage: "PROVIDER_REJECTED",
            diagnostic: diag,
            message: `Falha ao enviar via ${activeProvider}: ${errMsg}`,
            log: logEntry,
          });
        }
      }
      if (path === "/api/identity/me/sessions" && req.method === "GET") {
        insist(realAuth && actor?.id, 401, "SESSION_REQUIRED", "Sessão ativa necessária.");
        const [items, mfa] = await Promise.all([
          auth.ownSessions(req, actor),
          auth.mfaStatus(req).catch(() => null),
        ]);
        return reply(res, 200, { items, mfa });
      }
      if (path === "/api/identity/me/sessions/revoke-others" && req.method === "POST") {
        insist(realAuth && actor?.id, 401, "SESSION_REQUIRED", "Sessão ativa necessária.");
        const revoked = await auth.revokeOtherSessions(req, actor);
        void goEngine.revokeActor(String(actor.id));
        return reply(res, 200, { ok: true, revoked });
      }
      if (path === "/api/identity/me/password" && req.method === "POST") {
        insist(realAuth && actor?.id, 401, "SESSION_REQUIRED", "Sessão ativa necessária.");
        const body = await bodyOf(req);
        const snap = actor.v2 ? await sessionSnapshot(actor).catch(() => null) : null;
        const result = await auth.changeOwnPassword(req, actor, body, snap?.login || actor.id);
        return reply(res, 200, result);
      }
      if (path.startsWith("/api/analytics/")) {
        if (!actor.v2) {
          insist(actor.role === "ADMIN", 403, "FORBIDDEN", "Acesso restrito ao Super Administrador.");
        }
        if (await analytics.handleProtectedAnalytics({ path, req, res, actor })) return;
      }
      if (path === "/api/search" && req.method === "GET") {
        const q = String(url.searchParams.get("q") || "").trim().slice(0, 80);
        const pattern = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
        const searchRes = await transaction(actor, async (c) => {
          const stRows = await c.query(
            `SELECT id, name, sector, city FROM adtis.startup
             WHERE name ILIKE $1 ESCAPE '\\' OR sector ILIKE $1 ESCAPE '\\' OR city ILIKE $1 ESCAPE '\\'
             ORDER BY created_at DESC LIMIT 8`,
            [pattern],
          );
          let diagRows = [];
          try {
            const dRes = await c.query(
              `SELECT instance_id, person_id, stage, coalesce(identity_data->>'organizacao', stages#>>'{1,dados,organizacao}') AS organizacao,
                      stages#>>'{1,dados,setor}' AS setor
               FROM captacao.child_diagnostic
               WHERE coalesce(identity_data->>'organizacao', stages#>>'{1,dados,organizacao}', '') ILIKE $1 ESCAPE '\\'
                  OR coalesce(stages#>>'{1,dados,setor}', '') ILIKE $1 ESCAPE '\\'
               ORDER BY updated_at DESC LIMIT 8`,
              [pattern],
            );
            diagRows = dRes.rows;
          } catch {}
          return { startups: stRows.rows, diagnostics: diagRows, query: q };
        });
        return reply(res, 200, searchRes);
      }
      if ((path === "/api/startups/bulk-validate" || path === "/api/startups/bulk-import") && req.method === "POST") {
        const body = await bodyOf(req);
        insist(body && Array.isArray(body.rows) && body.rows.length > 0 && body.rows.length <= 50, 422, "INVALID_BULK_PAYLOAD", "Envie entre 1 e 50 linhas para processamento em lote.");
        const isImport = path === "/api/startups/bulk-import";
        const result = await transaction(actor, async (c) => {
          const items = [];
          let validCount = 0;
          let invalidCount = 0;
          let createdCount = 0;
          for (let i = 0; i < body.rows.length; i++) {
            const r = body.rows[i] || {};
            const errs = [];
            let normalizedDoc = null;
            try {
              normalizedDoc = validateLegalIdentity(String(r.documentType || "CNPJ").toUpperCase(), String(r.document || ""));
            } catch (e) {
              errs.push(e.message || "Documento inválido.");
            }
            const nameVal = String(r.name || "").trim();
            const cityVal = String(r.city || "").trim();
            const sectorVal = normalizeSector(String(r.sector || ""));
            const contactVal = String(r.contactName || "").trim();
            const emailVal = String(r.email || "").trim().toLowerCase();
            if (!nameVal || nameVal.length > 80) errs.push("Nome inválido (1-80 caracteres).");
            if (!cityVal || cityVal.length > 80) errs.push("Cidade obrigatória.");
            if (!sectorVal) errs.push("Setor inválido.");
            if (!contactVal || contactVal.length > 100) errs.push("Responsável obrigatório.");
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(emailVal)) errs.push("E-mail inválido.");
            if (normalizedDoc) {
              const dup = await c.query(
                "SELECT 1 FROM adtis.startup_legal_identity li JOIN adtis.startup s ON s.id=li.startup_id WHERE li.document_type=$1 AND li.document_value=$2 AND adtis.startup_identity_reserved(s)",
                [normalizedDoc.type, normalizedDoc.document],
              );
              if (dup.rowCount > 0) errs.push(`${normalizedDoc.type} já cadastrado.`);
            }
            if (errs.length > 0) {
              invalidCount++;
              items.push({ index: i + 1, name: nameVal || `Linha ${i + 1}`, valid: false, errors: errs, created: false });
              continue;
            }
            validCount++;
            if (!isImport) {
              items.push({ index: i + 1, name: nameVal, valid: true, errors: [], created: false });
              continue;
            }
            try {
              await c.query("SAVEPOINT bulk_row");
              const created = await createStartup(
                c,
                actor,
                {
                  name: nameVal,
                  sector: sectorVal,
                  city: cityVal,
                  documentType: normalizedDoc.type,
                  document: normalizedDoc.document,
                  profile: {
                    contactName: contactVal,
                    email: emailVal,
                    stage: String(r.stage || "Operacao").slice(0, 40),
                    summaryMode: "OMITTED",
                    intakeOrigin: "Importação em Lote",
                  },
                },
                requestId,
              );
              await c.query("RELEASE SAVEPOINT bulk_row");
              createdCount++;
              items.push({ index: i + 1, name: nameVal, valid: true, errors: [], created: true, startupId: created?.data?.id ?? null });
            } catch (err) {
              await c.query("ROLLBACK TO SAVEPOINT bulk_row");
              invalidCount++;
              items.push({ index: i + 1, name: nameVal, valid: false, errors: [err.message || "Falha ao importar."], created: false });
            }
          }
          return { total: body.rows.length, validCount, invalidCount, createdCount, items };
        });
        if (isImport && result.createdCount > 0) analytics.notifyDomainChange?.(["overview", "analyses"]);
        return reply(res, 200, result);
      }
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
        actor.v2 || actor.role === "ADMIN" || (!realAuth && allowTestProfiles),
        403,
        "ADMIN_ONLY",
        "Somente Administrador está habilitado.",
      );
      if (path === "/api/environment/operations" && req.method === "GET") {
        insist(actor.v2, 403, "FORBIDDEN", "Diagnóstico restrito à administração.");
        const operational = await transaction(actor, async (c) => {
          await c.query("SELECT identity.require_permission('environment.read')");
          const database = (await c.query(`
            SELECT numbackends AS connections,xact_commit AS commits,xact_rollback AS rollbacks,deadlocks
            FROM pg_stat_database WHERE datname=current_database()
          `)).rows[0];
          const { delivery } = (await c.query("SELECT workflow.integration_management_view() data")).rows[0].data;
          return { database, delivery };
        });
        return reply(res, 200, { ...operations.snapshot(), ...operational });
      }
      if (path === "/api/environment/integrations" && req.method === "GET") {
        // V2 permission is checked by authorizeRoute before reaching this handler.
        insist(actor.v2 || actor.role === "ADMIN", 403, "FORBIDDEN", "Diagnóstico restrito à administração.");
        const management = actor.v2 ? await transaction(actor, async c =>
          (await c.query("SELECT workflow.integration_management_view() data")).rows[0].data
        ) : null;
        return reply(res, 200, { ...integrationMonitor.snapshot(), management });
      }
      if (path === "/api/environment/integrations" && req.method === "POST") {
        insist(actor.v2, 403, "FORBIDDEN", "A gestão de integrações requer uma conta autorizada.");
        const data = await bodyOf(req);
        shape(data, ["id", "enabled", "revision"]);
        insist(["cnpj", "cep", "search"].includes(data.id) && typeof data.enabled === "boolean",
          422, "INVALID_INTEGRATION", "Selecione uma integração de consulta válida.");
        insist(Number.isInteger(data.revision) && data.revision >= 0 && data.revision < 2147483647,
          422, "INVALID_REVISION", "Atualize a página de integrações.");
        const management = await transaction(actor, async c => {
          await c.query("SELECT workflow.save_registry_integration($1,$2,$3,$4)",
            [data.revision, data.id, data.enabled, requestId]);
          return (await c.query("SELECT workflow.integration_management_view() data")).rows[0].data;
        });
        return reply(res, 200, { ...integrationMonitor.snapshot(), management });
      }
      if (path === "/api/environment/database" && req.method === "GET") {
        insist(
          (actor.v2 || actor.role === "ADMIN"),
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
          (actor.v2 || actor.role === "ADMIN"),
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
        });
      if (path === "/api/startups" && req.method === "GET") {
        // escopo=central: a Central de Análises só recebe empresas liberadas para a triagem.
        const escopo = new URL(req.url, "http://localhost").searchParams.get("escopo");
        insist(escopo === null || escopo === "central", 422, "INVALID_SCOPE", "Escopo inválido.");
        return reply(
          res,
          200,
          await transaction(actor, async (c) => ({ items: await startups(c, "ACTIVE", { central: escopo === "central" }) })),
        );
      }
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
          (actor.v2 || actor.role === "ADMIN"),
          403,
          "FORBIDDEN",
          "Somente administradores consultam auditoria.",
        );
        return reply(
          res,
          200,
          await transaction(actor, async (c) => {
            const operational = (
              await c.query(
                "SELECT a.*,u.name actor_name,'OPERATIONAL'::text source FROM audit_event a LEFT JOIN app_user u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 100",
              )
            ).rows;
            const security = await legacyDemo(c) ? [] : (
              await c.query(
                "SELECT identity.security_history(100,NULL,NULL) data",
              )
            ).rows[0].data;
            const items = [...operational, ...security]
              .sort(
                (left, right) =>
                  new Date(right.created_at).getTime() -
                  new Date(left.created_at).getTime(),
              )
              .slice(0, 200)
              .map((item) => ({
                ...item,
                id: `${item.source}:${item.id}`,
              }));
            return { items };
          }),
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
                  s.disecPublished?.evaluationId &&
                  Number.isFinite(s.disecPublished?.result?.final),
              );

            const legacy = await legacyDemo(c);
            const evaluation = legacy ? await evaluationMetrics(c, months) : await disecEvaluationMetrics(c, months);
            const publishedMonths = actor.v2 ? await publishedEvaluationMonths(c, months * 2) : null;

            const pendingApprovals = list.filter(s => s.pendingItems.some(item => item.type === "APPROVAL")).length;

            return {
              evaluation,
              publishedMonths,
              pendingApprovals,
              startups: list.length,
              approved: list.filter(s=>s.disecApproved?.evaluationId).length,
              published: legacy ? list.filter(s => s.state === "PUBLICADA").length : pub.length,
              inProgress: list.filter((s) =>
                ["EM_TRIAGEM", "EM_AUDITORIA", "EM_REVISAO"].includes(s.state),
              ).length,
              inReview: list.filter((s) => s.state === "EM_REVISAO").length,

              average: pub.length
                ? Math.round(
                    pub.reduce(
                      (total, startup) =>
                        total + startup.disecPublished.result.final,
                      0,
                    ) / pub.length,
                  )
                : null,

              flags: pub.reduce((n, s) => n + (s.flags || 0), 0),
              flagged: pub.filter((s) => s.flags > 0).length,
              bands: [
                "Madura",
                "Estruturada",
                "Em desenvolvimento",
                "Inicial",
              ].map((name) => ({
                name,
                count: pub.filter((s) => s.maturity === name).length,
                percent: pub.length
                  ? Math.round(
                      (pub.filter((s) => s.maturity === name).length /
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
          (actor.v2 || actor.role === "ADMIN"),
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
      if (path === "/api/registry/search" && req.method === "POST") {
        internal(actor);
        const data=await bodyOf(req);shape(data,["query"]);
        await registryAvailable(actor, "search");
        return reply(res,200,await integrationMonitor.observe("search",()=>searchCompaniesPublic(data.query,actor.id)));
      }
      if (path === "/api/registry/cep" && req.method === "POST") {
        internal(actor);
        const data=await bodyOf(req);
        shape(data,["cep"]);
        await registryAvailable(actor, "cep");
        return reply(res,200,await integrationMonitor.observe("cep",()=>lookupCep(data.cep,actor.id)));
      }
      if (path === "/api/registry/cnpj" && req.method === "POST") {
        internal(actor);
        const data = await bodyOf(req);
        shape(data, ["document", "analysisId"]);
        await registryAvailable(actor, "cnpj");
        return reply(
          res,
          200,
          await integrationMonitor.observe("cnpj",()=>lookupCompany(data.document, actor.id, registryFetcher)),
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
                (actor.v2 || actor.role === "ADMIN"),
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
              // Empresa do formulário sem documento (db/094): o registro já existe e só recebe o CNPJ.
              const pending = (
                await c.query(
                  "SELECT profile FROM startup_legal_identity WHERE startup_id=$1 AND document_type IS NULL",
                  [id],
                )
              ).rows[0];
              insist(
                !pending || identity.type === "CNPJ",
                422,
                "FORM_DOCUMENT_CNPJ_ONLY",
                "Empresas do formulário não aceitam CPF. Informe um CNPJ válido.",
              );
              insist(
                !(
                  await c.query(
                    "SELECT 1 FROM startup_legal_identity li JOIN startup s ON s.id=li.startup_id WHERE (li.startup_id=$1 AND li.document_type IS NOT NULL) OR (li.document_type=$2 AND li.document_value=$3 AND startup_identity_reserved(s))",
                    [id, identity.type, identity.document],
                  )
                ).rowCount,
                409,
                "DOCUMENT_ALREADY_REGISTERED",
                "A startup ou o documento já possui cadastro de identidade.",
              );
              if (pending) {
                await c.query(
                  "UPDATE startup_legal_identity SET document_type=$2,document_value=$3,profile=$4 WHERE startup_id=$1 AND document_type IS NULL",
                  [id, identity.type, identity.document, { ...pending.profile, preTriage: preTriage(identity.type, pending.profile, pending.profile?.registry) }],
                );
              } else await c.query(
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
                (actor.v2 || actor.role === "ADMIN"),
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
                  : archiveMatch[2] === "archive"
                    ? ["confirmation", "reason", "revision", "exitReason"]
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
              let exitReason = null;
              if (action === "archive" && body.exitReason !== undefined && body.exitReason !== null) {
                try {
                  exitReason = validarMotivoSaida(body.exitReason);
                } catch (err) {
                  throw new DomainError(422, err.code || "EXIT_REASON_REQUIRED", err.message);
                }
              }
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
              const legacy = await legacyDemo(c);
              await c.query(
                `UPDATE startup
                 SET archived_at=CASE WHEN $2 THEN coalesce(archived_at,now()) ELSE NULL END,
                     archived_by=CASE WHEN $2 THEN $3 ELSE NULL END,
                     deleted_at=CASE WHEN $5 THEN now() ELSE NULL END,
                     deleted_by=CASE WHEN $5 THEN $3 ELSE NULL END,
                     archive_reason=$4,
                     archive_revision=archive_revision+1${legacy ? "" : `,
                     exit_reason_code=CASE WHEN $2 THEN coalesce($6, exit_reason_code) ELSE NULL END,
                     exit_reason_note=CASE WHEN $2 THEN coalesce($7, exit_reason_note) ELSE NULL END,
                     exit_reason_version=CASE WHEN $2 THEN coalesce($8, exit_reason_version) ELSE NULL END`}
                 WHERE id=$1`,
                [
                  id,
                  archived,
                  actor.id,
                  reason,
                  action === "delete",
                  ...(legacy ? [] : [exitReason?.motivo ?? null,
                  exitReason?.texto ?? null,
                  exitReason?.versao ?? null]),
                ],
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
                { archived, reason, ...(exitReason ? { exitReasonCode: exitReason.motivo, exitReasonVersion: exitReason.versao } : {}) },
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
              return createStartup(c,actor,body,requestId);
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
              // Transições e notas só depois de a empresa ser liberada para a triagem no Dash Empresas.
              if ((match[2] === "transition" || match[2] === "scores") && !(await legacyDemo(c)))
                insist(
                  (await c.query("SELECT 1 FROM startup_stage_entry WHERE startup_id=$1 AND stage='TRIAGEM'", [a.startup_id])).rowCount > 0,
                  409,
                  "TRIAGE_NOT_RELEASED",
                  "Libere a empresa para a triagem no Dash Empresas antes de avançar a análise.",
                );
              const target = a.id;
              if (match[2] === "comments") {
                insist(
                  a.assigned_to === actor.id ||
                    a.state === "EM_REVISAO" ||
                    (actor.v2 || actor.role === "ADMIN"),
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
                    source: actor.v2 ? "VALIDACAO_MANUAL" : "VALIDACAO_MANUAL_DEMONSTRATIVA",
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
      services?.onError?.(error);
      const status =
        error instanceof DomainError
          ? error.status
          : error.code === "28000" ? 401 : error.code === "P0002" ? 404 : error.code === "42501"
            ? 403
            : ["23514", "23505"].includes(error.code)
              ? 409
              : ["22P02", "22023"].includes(error.code)
                ? 422
                : 500;
      const code = [
        "REAUTH_REQUIRED",
        "LEGAL_HOLD",
        "LAST_SUPERADMIN",
        "PROTECTED_SUPERADMIN",
        "GRANT_EXCEEDS_AUTHORITY",
        "STALE_REVISION",
        "TOKEN_USED",
        "INVITATION_AUTHORITY_REVOKED",
        "INVALID_SUPERVISOR",
      ].includes(error.message)
        ? error.message
        : error instanceof DomainError
          ? error.code
          : status === 500
            ? "INTERNAL_ERROR"
            : status === 403
              ? "FORBIDDEN"
              : "CONSTRAINT_REJECTED";
      if (actor?.v2 && [401, 403, 404, 409, 422].includes(status)) {
        try {
          await recordDeniedRequest(actor, req.url.split("?")[0], requestId);
        } catch (auditError) {
          console.error(
            JSON.stringify({
              event: "DENIAL_AUDIT_FAILED",
              code: auditError.code || "UNKNOWN",
              requestId,
            }),
          );
        }
      }
      if (actor && !actor.v2 && [403, 409, 422].includes(status)) {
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
  server.on("upgrade", async (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");
      if (url.pathname !== "/api/analytics/ws") {
        socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      let wsActor;
      try {
        wsActor = await resolveIdentity(req);
      } catch {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      try {
        if (wsActor.v2 && routeContract("GET /api/analytics/stream")) {
          await transaction(wsActor, (c) =>
            authorizeRoute(c, "GET /api/analytics/stream", {}),
          );
        } else if (!wsActor.v2 && wsActor.role !== "ADMIN") {
          throw new DomainError(403, "FORBIDDEN", "Acesso restrito ao Super Administrador.");
        }
      } catch {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      analytics.handleWebSocketUpgrade(req, socket, head, wsActor);
    } catch {
      try {
        socket.destroy();
      } catch {}
    }
  });
  server.once("close", () => {
    void analytics.close?.();
  });
  return server;
}
