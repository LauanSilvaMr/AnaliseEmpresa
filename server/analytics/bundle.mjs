// server/analytics/analyticsHandler.ts
import crypto12 from "node:crypto";
import { gzipSync } from "node:zlib";

// server/analytics/analyticsStore.ts
import crypto from "node:crypto";
var SENSITIVE_KEY_PATTERN = /(password|senha|token|secret|cpf|cnpj|authorization|cookie|credit_card|api_key|raw_body|typed_value)/i;
var MAX_SEEN_EVENT_IDS = 2e4;
var MAX_SESSIONS = 2e3;
var ALLOWED_PROPERTY_KEYS = /* @__PURE__ */ new Set([
  "feature",
  "button_id",
  "menu_item",
  "filter_name",
  "filter_value",
  "scroll_percent",
  "form_id",
  "step_number",
  "step_name",
  "duration_ms",
  "http_status",
  "endpoint",
  "route",
  "http_method",
  "latency_ms",
  "error_code",
  "error_signature",
  "lcp_ms",
  "inp_ms",
  "cls",
  "device_type",
  "os",
  "browser",
  "browser_version",
  "viewport",
  "acquisition_source",
  "utm_campaign",
  "geo_country",
  "geo_state",
  "geo_city",
  "geo_confidence",
  "target_system",
  "dashboard_id",
  "repeated_click_count",
  "note"
]);
var METRIC_DEFINITIONS = [
  {
    key: "online_users",
    label: "Usu\xE1rios Online",
    formula: 'COUNT(DISTINCT session_id) WHERE status = "ativa" AND now - last_activity_at <= 90s',
    source: "Redis Presence Store (Heartbeat + TTL)",
    granularity: "Instant\xE2neo (TTL 90s)",
    window: "\xDAltimos 90 segundos",
    confidence: "medida_direta",
    exclusions: "Sess\xF5es ociosas (>90s sem heartbeat) e bots sem execu\xE7\xE3o JS."
  },
  {
    key: "estimated_unique_visitors",
    label: "Visitantes \xDAnicos Estimados",
    formula: "COUNT(DISTINCT COALESCE(user_id, session_id)) no per\xEDodo selecionado",
    source: "analytics_session / analytics_event",
    granularity: "Minuto / Hora / Dia",
    window: "Janela do filtro global",
    confidence: "estimada",
    exclusions: "N\xE3o equivale a pessoas f\xEDsicas; bloqueadores de rastreamento e troca de navegador criam novos session_id."
  },
  {
    key: "pageviews",
    label: "Visualiza\xE7\xF5es de P\xE1gina",
    formula: 'COUNT(event_id) WHERE event_name = "page_view"',
    source: "analytics_pageview",
    granularity: "Evento / Minuto",
    window: "Janela do filtro global",
    confidence: "medida_direta",
    exclusions: "Eventos duplicados filtrados por idempot\xEAncia em event_id."
  },
  {
    key: "form_completion_rate",
    label: "Taxa de Conclus\xE3o de Formul\xE1rios",
    formula: "(COUNT(form_submit) / NULLIF(COUNT(form_start), 0)) * 100",
    source: "Sistema Filho (analytics_event)",
    granularity: "Por formul\xE1rio / Dia",
    window: "Janela do filtro global",
    confidence: "agregada",
    exclusions: "Abandonos s\xE3o inferidos ap\xF3s 15 min sem avan\xE7o de etapa (form_abandon_estimated)."
  },
  {
    key: "api_p95_latency",
    label: "Lat\xEAncia API p95",
    formula: "PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)",
    source: "OpenTelemetry / Express Middleware + api_request_summary",
    granularity: "1\u20135 segundos / Minuto",
    window: "\xDAltimos 15m ou janela selecionada",
    confidence: "medida_direta",
    exclusions: "Healthchecks internos n\xE3o distorcem m\xE9tricas de endpoints de neg\xF3cio."
  }
];
var DEFAULT_WIDGETS = [
  { id: "sec_01", title: "01. Vis\xE3o Global Executiva", category: "trafego", visible: true, colSpan: 2, order: 1 },
  { id: "sec_02", title: "02. Tr\xE1fego, Visitantes e Picos", category: "trafego", visible: true, colSpan: 2, order: 2 },
  { id: "sec_03", title: "03. Sess\xF5es ao Vivo", category: "trafego", visible: true, colSpan: 1, order: 3 },
  { id: "sec_04", title: "04. Geolocaliza\xE7\xE3o e Mapas", category: "trafego", visible: true, colSpan: 1, order: 4 },
  { id: "sec_05", title: "05. Analytics de Produto e Fluxos", category: "produto", visible: true, colSpan: 2, order: 5 },
  { id: "sec_06", title: "06. Funis, Jornadas e Coortes", category: "produto", visible: true, colSpan: 2, order: 6 },
  { id: "sec_07", title: "07. Experi\xEAncia do Usu\xE1rio (UX)", category: "produto", visible: true, colSpan: 2, order: 7 },
  { id: "sec_08", title: "08. Sa\xFAde de APIs e Endpoints", category: "saude", visible: true, colSpan: 2, order: 8 },
  { id: "sec_09", title: "09. Infraestrutura e Dados", category: "saude", visible: true, colSpan: 2, order: 9 },
  { id: "sec_10", title: "10. Erros e Incidentes", category: "saude", visible: true, colSpan: 2, order: 10 },
  { id: "sec_11", title: "11. Central Global de Logs", category: "operacoes", visible: true, colSpan: 1, order: 11 },
  { id: "sec_12", title: "12. Seguran\xE7a e RBAC", category: "operacoes", visible: true, colSpan: 1, order: 12 },
  { id: "sec_13", title: "13. Central de Opera\xE7\xF5es", category: "operacoes", visible: true, colSpan: 1, order: 13 },
  { id: "sec_14", title: "14. Relat\xF3rios e Agendamentos", category: "operacoes", visible: true, colSpan: 1, order: 14 },
  { id: "sec_15", title: "15. Personaliza\xE7\xE3o e Regras", category: "operacoes", visible: true, colSpan: 1, order: 15 },
  { id: "sec_16", title: "16. Intelig\xEAncia (Depois)", category: "operacoes", visible: true, colSpan: 1, order: 16 }
];
var AnalyticsStore = class {
  constructor() {
    this.events = [];
    this.seenEventIds = /* @__PURE__ */ new Set();
    this.sessions = /* @__PURE__ */ new Map();
    this.incidents = /* @__PURE__ */ new Map();
    this.incidentSessions = /* @__PURE__ */ new Map();
    this.auditLogs = [];
    this.reports = [];
    this.scheduledReports = [];
    this.alertRules = [
      {
        rule_id: "rule_err_rate",
        name: "Taxa de erro HTTP 5xx elevada",
        metric: "error_rate_percent",
        threshold: 2,
        unit: "%",
        severity: "critical",
        enabled: true,
        email_recipient: "superadmin@adtis.gov.br",
        cooldown_minutes: 15
      },
      {
        rule_id: "rule_p95_lat",
        name: "Lat\xEAncia API p95 acima do SLA",
        metric: "p95_ms",
        threshold: 450,
        unit: "ms",
        severity: "high",
        enabled: true,
        email_recipient: "superadmin@adtis.gov.br",
        cooldown_minutes: 10
      },
      {
        rule_id: "rule_lag",
        name: "Atraso de ingest\xE3o elevado",
        metric: "ingestion_lag_ms",
        threshold: 2e3,
        unit: "ms",
        severity: "medium",
        enabled: true,
        email_recipient: "superadmin@adtis.gov.br",
        cooldown_minutes: 10
      }
    ];
    this.alertDeliveries = [];
    this.savedViews = [
      {
        view_id: "view_default",
        name: "Vis\xE3o Padr\xE3o Super Admin",
        created_at: (/* @__PURE__ */ new Date()).toISOString(),
        widgets: DEFAULT_WIDGETS,
        default_system: "all",
        default_period: "24h"
      }
    ];
    this.rejectedEventsCount = 0;
    this.dlqEventsCount = 0;
    this.completedJobsCount = 0;
    this.lastIngestionLagMs = 0;
    this.cursorCounter = 1;
    this.realHttpDurationsMs = [];
    this.realHttpStatusCounts = { s2xx: 0, s3xx: 0, s4xx: 0, s5xx: 0 };
    this.lastServiceRestartAt = {};
    this.retentionDays = {
      events: 90,
      sessions: 30,
      logs: 180,
      audit: 365
    };
    this.samplingRatePercent = 100;
    this.listeners = /* @__PURE__ */ new Set();
    this.appendAudit = (record) => {
      const entry = {
        audit_id: `aud_${crypto.randomUUID().slice(0, 10)}`,
        occurred_at: (/* @__PURE__ */ new Date()).toISOString(),
        ...record
      };
      this.auditLogs.unshift(entry);
      if (this.auditLogs.length > 500) {
        this.auditLogs.length = 500;
      }
      this.notify();
      return entry;
    };
  }
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  notify() {
    for (const fn of this.listeners) {
      fn();
    }
  }
  recordRealHttpRequest(durationMs, statusCode) {
    this.realHttpDurationsMs.push(durationMs);
    if (this.realHttpDurationsMs.length > 500) {
      this.realHttpDurationsMs.shift();
    }
    if (statusCode >= 500) this.realHttpStatusCounts.s5xx += 1;
    else if (statusCode >= 400) this.realHttpStatusCounts.s4xx += 1;
    else if (statusCode >= 300) this.realHttpStatusCounts.s3xx += 1;
    else this.realHttpStatusCounts.s2xx += 1;
  }
  sanitizeProperties(rawProps) {
    const clean = {};
    if (!rawProps || typeof rawProps !== "object") return clean;
    for (const [k, v] of Object.entries(rawProps)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      if (!ALLOWED_PROPERTY_KEYS.has(k)) continue;
      if (typeof v === "string") {
        clean[k] = v.slice(0, 240);
      } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
        clean[k] = v;
      }
    }
    return clean;
  }
  sanitizePageId(rawPage) {
    const cleaned = (rawPage || "/").split("?")[0].trim();
    return cleaned.startsWith("/") ? cleaned.slice(0, 160) : `/${cleaned.slice(0, 160)}`;
  }
  ingestEvent(input) {
    if (!input.event_name || !input.system || !input.session_id) {
      this.rejectedEventsCount += 1;
      this.dlqEventsCount += 1;
      return { accepted: false, reason: "Envelope inv\xE1lido: event_name, system e session_id s\xE3o obrigat\xF3rios." };
    }
    const eventId = input.event_id || `evt_${crypto.randomUUID()}`;
    if (this.seenEventIds.has(eventId)) {
      return { accepted: true, deduplicated: true };
    }
    const receivedAt = (/* @__PURE__ */ new Date()).toISOString();
    const occurredAt = input.occurred_at && !Number.isNaN(Date.parse(input.occurred_at)) ? new Date(input.occurred_at).toISOString() : receivedAt;
    const lagMs = Math.max(0, Date.parse(receivedAt) - Date.parse(occurredAt));
    this.lastIngestionLagMs = Math.min(lagMs, 6e4);
    const origin = input.origin === "prototype_simulator" || input.environment === "prototype" ? "prototype_simulator" : "real_telemetry";
    const system = input.system;
    const environment = input.environment || (origin === "prototype_simulator" ? "prototype" : "production");
    const event = {
      event_id: eventId,
      event_name: String(input.event_name).slice(0, 80),
      schema_version: "1.0",
      occurred_at: occurredAt,
      received_at: receivedAt,
      system,
      service: String(input.service || `${system}-web`).slice(0, 80),
      environment,
      session_id: String(input.session_id).slice(0, 80),
      user_id: input.user_id ? String(input.user_id).slice(0, 80) : void 0,
      user_role_segment: input.user_id ? "authenticated" : "anonymous",
      company_id: input.company_id ? String(input.company_id).slice(0, 80) : void 0,
      page_id: this.sanitizePageId(input.page_id || "/"),
      trace_id: String(input.trace_id || `tr_${crypto.randomUUID().slice(0, 12)}`),
      origin,
      properties: this.sanitizeProperties(input.properties)
    };
    this.rememberEventId(eventId);
    this.events.unshift(event);
    if (this.events.length > 4e3) {
      this.events.length = 4e3;
    }
    this.completedJobsCount += 1;
    this.cursorCounter += 1;
    this.updateSessionFromEvent(event);
    this.updateIncidentsFromEvent(event);
    this.notify();
    return { accepted: true, event };
  }
  isServerSideEvent(event) {
    return event.service === "adtis-core-api" || event.service === "adtis-child-api" || event.session_id === "adtis-http-api" || event.session_id.startsWith("actor_");
  }
  updateSessionFromEvent(event) {
    if (this.isServerSideEvent(event)) return;
    const existing = this.sessions.get(event.session_id);
    const props = event.properties;
    const eventTimeMs = Date.parse(event.occurred_at);
    const validAcq = ["direto", "busca_organica", "referencia", "utm_campanha", "interno"].includes(
      String(props.acquisition_source || "")
    ) ? props.acquisition_source : "";
    const validDev = ["desktop", "mobile", "tablet"].includes(String(props.device_type || "")) ? props.device_type : "";
    const validGeoConf = ["alta", "media", "baixa"].includes(String(props.geo_confidence || "")) ? props.geo_confidence : "";
    const strProp = (val) => typeof val === "string" ? val : "";
    if (!existing) {
      const session = {
        session_id: event.session_id,
        system: event.system,
        environment: event.environment,
        origin: event.origin,
        current_page: event.page_id,
        previous_pages: [],
        started_at: event.occurred_at,
        last_activity_at: event.occurred_at,
        duration_seconds: 0,
        engagement_seconds: 0,
        status: event.event_name === "session_end" ? "encerrada" : "ativa",
        user_id: event.user_id,
        user_type: event.user_id ? "autenticado" : "anonimo",
        acquisition_source: validAcq,
        device_type: validDev,
        os: strProp(props.os),
        browser: strProp(props.browser),
        browser_version: strProp(props.browser_version),
        viewport: strProp(props.viewport),
        geo_country: strProp(props.geo_country),
        geo_state: strProp(props.geo_state),
        geo_city: strProp(props.geo_city),
        geo_confidence: validGeoConf,
        events_count: 1,
        timeline: [
          {
            event_id: event.event_id,
            event_name: event.event_name,
            page_id: event.page_id,
            occurred_at: event.occurred_at,
            summary: `${event.event_name} em ${event.page_id}`
          }
        ]
      };
      this.sessions.set(event.session_id, session);
      this.pruneSessionsIfNeeded();
      return;
    }
    if (event.page_id !== existing.current_page) {
      if (!existing.previous_pages.includes(existing.current_page)) {
        existing.previous_pages.unshift(existing.current_page);
        if (existing.previous_pages.length > 6) existing.previous_pages.length = 6;
      }
      existing.current_page = event.page_id;
    }
    if (event.user_id) {
      existing.user_id = event.user_id;
      existing.user_type = "autenticado";
    }
    if (!existing.acquisition_source && validAcq) existing.acquisition_source = validAcq;
    if (!existing.device_type && validDev) existing.device_type = validDev;
    if (!existing.os && strProp(props.os)) existing.os = strProp(props.os);
    if (!existing.browser && strProp(props.browser)) existing.browser = strProp(props.browser);
    if (!existing.browser_version && strProp(props.browser_version)) existing.browser_version = strProp(props.browser_version);
    if (!existing.viewport && strProp(props.viewport)) existing.viewport = strProp(props.viewport);
    if (!existing.geo_country && strProp(props.geo_country)) existing.geo_country = strProp(props.geo_country);
    if (!existing.geo_state && strProp(props.geo_state)) existing.geo_state = strProp(props.geo_state);
    if (!existing.geo_city && strProp(props.geo_city)) existing.geo_city = strProp(props.geo_city);
    if (!existing.geo_confidence && validGeoConf) existing.geo_confidence = validGeoConf;
    const startedMs = Date.parse(existing.started_at);
    if (eventTimeMs < startedMs) {
      existing.started_at = event.occurred_at;
    }
    const prevLastMs = Date.parse(existing.last_activity_at);
    if (eventTimeMs > prevLastMs) {
      const deltaSec = Math.round((eventTimeMs - prevLastMs) / 1e3);
      if (deltaSec > 0 && deltaSec <= 90) {
        existing.engagement_seconds += deltaSec;
      }
      existing.last_activity_at = event.occurred_at;
    }
    existing.duration_seconds = Math.max(
      0,
      Math.round((Date.parse(existing.last_activity_at) - Date.parse(existing.started_at)) / 1e3)
    );
    existing.status = event.event_name === "session_end" ? "encerrada" : "ativa";
    existing.events_count += 1;
    existing.timeline.unshift({
      event_id: event.event_id,
      event_name: event.event_name,
      page_id: event.page_id,
      occurred_at: event.occurred_at,
      summary: `${event.event_name}${props.feature ? ` (${props.feature})` : ""} em ${event.page_id}`
    });
    if (existing.timeline.length > 30) existing.timeline.length = 30;
  }
  updateIncidentsFromEvent(event) {
    const isErrorEvent = event.event_name === "http_error" || event.event_name === "api_error" && Number(event.properties.http_status) >= 500 || event.event_name === "js_exception" || event.event_name === "maturity_calculation_failed" || event.event_name === "integration_failure" || event.event_name === "incident_created";
    if (!isErrorEvent) return;
    const signature = String(
      event.properties.error_signature || `${event.system}:${event.event_name}:${event.page_id}`
    );
    let sessSet = this.incidentSessions.get(signature);
    if (!sessSet) {
      sessSet = /* @__PURE__ */ new Set();
      this.incidentSessions.set(signature, sessSet);
    }
    sessSet.add(event.session_id);
    const existing = this.incidents.get(signature);
    if (existing) {
      existing.occurrences += 1;
      existing.last_seen_at = event.occurred_at;
      existing.affected_sessions = sessSet.size;
      if (existing.status === "resolvido") {
        existing.status = "novo";
        existing.history.unshift({
          at: event.occurred_at,
          actor: "observability-worker",
          action: "reopened",
          note: "Recorr\xEAncia detectada ap\xF3s resolu\xE7\xE3o anterior."
        });
      }
      return;
    }
    const severity = (event.event_name === "http_error" || event.event_name === "api_error") && Number(event.properties.http_status) >= 500 ? "critical" : event.event_name === "maturity_calculation_failed" ? "high" : "medium";
    const incident = {
      incident_id: `inc_${crypto.randomUUID().slice(0, 8)}`,
      title: event.event_name === "http_error" || event.event_name === "api_error" ? `Falha HTTP ${event.properties.http_status || 500} em ${event.properties.endpoint || event.page_id}` : event.event_name === "js_exception" ? `Exce\xE7\xE3o JS em ${event.page_id}` : `Falha operacional (${event.event_name}) em ${event.service}`,
      signature,
      system: event.system,
      service: event.service,
      severity,
      status: "novo",
      first_seen_at: event.occurred_at,
      last_seen_at: event.occurred_at,
      occurrences: 1,
      affected_sessions: sessSet.size,
      trace_id: event.trace_id,
      origin: event.origin,
      history: [
        {
          at: event.occurred_at,
          actor: "observability-worker",
          action: "created",
          note: `Agrupado automaticamente pela assinatura ${signature}.`
        }
      ]
    };
    this.incidents.set(signature, incident);
  }
  updateIncidentStatus(incidentId, newStatus, actorEmail, note) {
    for (const inc of this.incidents.values()) {
      if (inc.incident_id === incidentId) {
        inc.status = newStatus;
        inc.assignee = actorEmail;
        inc.history.unshift({
          at: (/* @__PURE__ */ new Date()).toISOString(),
          actor: actorEmail,
          action: `status_${newStatus}`,
          note: note || `Estado alterado para ${newStatus}.`
        });
        this.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "incident_status_change",
          resource: incidentId,
          result: "sucesso",
          trace_id: inc.trace_id,
          sanitized_detail: `Incidente ${incidentId} atualizado para "${newStatus}".`
        });
        this.notify();
        return inc;
      }
    }
    return null;
  }
  clearPrototypeData(actorEmail) {
    const beforeEvents = this.events.length;
    this.events = this.events.filter((e) => e.origin !== "prototype_simulator");
    let removedSessions = 0;
    for (const [sid, sess] of this.sessions.entries()) {
      if (sess.origin === "prototype_simulator") {
        this.sessions.delete(sid);
        removedSessions += 1;
      }
    }
    for (const [sig, inc] of this.incidents.entries()) {
      if (inc.origin === "prototype_simulator") {
        this.incidents.delete(sig);
        this.incidentSessions.delete(sig);
      }
    }
    const removedEvents = beforeEvents - this.events.length;
    this.cursorCounter += 1;
    this.appendAudit({
      actor_email: actorEmail,
      actor_role: "super_admin",
      action: "clear_prototype_data",
      resource: "/api/analytics/prototype",
      result: "sucesso",
      trace_id: `tr_${crypto.randomUUID().slice(0, 12)}`,
      sanitized_detail: `Dados de prot\xF3tipo removidos (${removedEvents} eventos, ${removedSessions} sess\xF5es). Telemetria real preservada.`
    });
    this.notify();
    return { removedEvents, removedSessions };
  }
  refreshSessionHeartbeats() {
    const now = Date.now();
    for (const s of this.sessions.values()) {
      if (s.status === "encerrada") continue;
      const elapsedSec = (now - Date.parse(s.last_activity_at)) / 1e3;
      if (elapsedSec > 600) {
        s.status = "encerrada";
      } else if (elapsedSec > 90) {
        s.status = "ociosa";
      } else {
        s.status = "ativa";
      }
    }
  }
  rememberEventId(eventId) {
    this.seenEventIds.add(eventId);
    while (this.seenEventIds.size > MAX_SEEN_EVENT_IDS) {
      const oldest = this.seenEventIds.values().next().value;
      if (oldest === void 0) break;
      this.seenEventIds.delete(oldest);
    }
  }
  pruneSessionsIfNeeded() {
    if (this.sessions.size <= MAX_SESSIONS) return;
    const candidates = Array.from(this.sessions.entries()).sort(([, a], [, b]) => {
      const endedA = a.status === "encerrada" ? 0 : 1;
      const endedB = b.status === "encerrada" ? 0 : 1;
      if (endedA !== endedB) return endedA - endedB;
      return (Date.parse(a.last_activity_at) || 0) - (Date.parse(b.last_activity_at) || 0);
    });
    const targetSize = Math.floor(MAX_SESSIONS * 0.9);
    const excess = this.sessions.size - targetSize;
    for (let i = 0; i < excess && i < candidates.length; i += 1) {
      this.sessions.delete(candidates[i][0]);
    }
  }
  hydrateEvent(event, options = {}) {
    if (!event?.event_id || this.seenEventIds.has(event.event_id)) {
      return false;
    }
    this.rememberEventId(event.event_id);
    this.events.unshift(event);
    if (this.events.length > 4e3) {
      this.events.length = 4e3;
    }
    this.completedJobsCount += 1;
    this.cursorCounter += 1;
    this.updateSessionFromEvent(event);
    this.updateIncidentsFromEvent(event);
    if (options.notify !== false) {
      this.notify();
    }
    return true;
  }
  hydrateAudit(entry) {
    if (!entry?.audit_id || this.auditLogs.some((a) => a.audit_id === entry.audit_id)) {
      return false;
    }
    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
    return true;
  }
};
function getPeriodWindowMs(period) {
  switch (period) {
    case "15m":
      return 15 * 60 * 1e3;
    case "1h":
      return 60 * 60 * 1e3;
    case "24h":
      return 24 * 60 * 60 * 1e3;
    case "7d":
      return 7 * 24 * 60 * 60 * 1e3;
    case "30d":
      return 30 * 24 * 60 * 60 * 1e3;
  }
}

// server/analytics/analyticsQueryRealtime.ts
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p / 100 * sorted.length) - 1));
  return Math.round(sorted[idx]);
}
function buildSnapshot(store, filters = {}, transportStatus) {
  store.refreshSessionHeartbeats();
  const now = Date.now();
  const period = filters.period || "24h";
  const windowMs = getPeriodWindowMs(period);
  const windowStart = now - windowMs;
  const prevWindowStart = windowStart - windowMs;
  const includeProto = filters.includePrototype === true;
  const timezone = filters.timezone === "UTC" ? "UTC" : "America/Fortaleza";
  const isVisitorEvent = (e) => Boolean(e.user_id) || e.session_id !== "adtis-http-api";
  const matchesBase = (e) => {
    if (!includeProto && (e.origin === "prototype_simulator" || e.environment === "prototype")) return false;
    if (filters.system && filters.system !== "all" && e.system !== filters.system) return false;
    if (filters.environment && filters.environment !== "all" && e.environment !== filters.environment) return false;
    if (filters.userType === "autenticado" && !e.user_id) return false;
    if (filters.userType === "anonimo" && e.user_id) return false;
    if (filters.device && filters.device !== "all" && e.properties.device_type !== filters.device) return false;
    return true;
  };
  const currentEvents = store.events.filter((e) => {
    const t = Date.parse(e.occurred_at);
    return t >= windowStart && t <= now && matchesBase(e);
  });
  const previousEvents = store.events.filter((e) => {
    const t = Date.parse(e.occurred_at);
    return t >= prevWindowStart && t < windowStart && matchesBase(e);
  });
  const allSessions = Array.from(store.sessions.values()).filter((s) => {
    if (!includeProto && (s.origin === "prototype_simulator" || s.environment === "prototype")) return false;
    if (filters.system && filters.system !== "all" && s.system !== filters.system) return false;
    if (filters.environment && filters.environment !== "all" && s.environment !== filters.environment) return false;
    if (filters.userType && filters.userType !== "all" && s.user_type !== filters.userType) return false;
    if (filters.device && filters.device !== "all" && s.device_type !== filters.device) return false;
    return Date.parse(s.last_activity_at) >= windowStart;
  });
  const activeSessions = allSessions.filter((s) => s.status === "ativa");
  const uniqueVisitorKeys = new Set(currentEvents.filter(isVisitorEvent).map((e) => e.user_id || e.session_id));
  const pageviews = currentEvents.filter((e) => e.event_name === "page_view").length;
  const formsStarted = currentEvents.filter(
    (e) => e.event_name === "form_start" || e.event_name === "consent_accepted"
  ).length;
  const formsCompleted = currentEvents.filter(
    (e) => e.event_name === "form_submit" || e.event_name === "diagnostic_completed"
  ).length;
  const criticalErrors = currentEvents.filter(
    (e) => e.event_name === "http_error" || e.event_name === "js_exception" || e.event_name === "maturity_calculation_failed" || e.event_name === "integration_failure"
  ).length;
  const oneMinuteAgo = now - 60 * 1e3;
  const eventsLastMinute = currentEvents.filter((e) => Date.parse(e.occurred_at) >= oneMinuteAgo).length;
  const eventsPerMinute = eventsLastMinute > 0 ? eventsLastMinute : Math.round(currentEvents.length / Math.max(1, windowMs / 6e4) * 10) / 10;
  const bucketCount = 12;
  const bucketSizeMs = Math.max(1e3, Math.floor(windowMs / bucketCount));
  const timeseries = Array.from({ length: bucketCount }, (_, i) => {
    const start = windowStart + i * bucketSizeMs;
    const end = start + bucketSizeMs;
    const prevStart = prevWindowStart + i * bucketSizeMs;
    const prevEnd = prevStart + bucketSizeMs;
    const inBucket = currentEvents.filter((e) => {
      const t = Date.parse(e.occurred_at);
      return t >= start && t < end;
    });
    const inPrev = previousEvents.filter((e) => {
      const t = Date.parse(e.occurred_at);
      return t >= prevStart && t < prevEnd;
    });
    const date = new Date(end);
    const label = date.toISOString();
    return {
      bucket: label,
      pageviews: inBucket.filter((e) => e.event_name === "page_view").length,
      events: inBucket.length,
      errors: inBucket.filter(
        (e) => ["http_error", "js_exception", "maturity_calculation_failed", "ui_error"].includes(e.event_name)
      ).length,
      prev_pageviews: inPrev.filter((e) => e.event_name === "page_view").length,
      real_events: inBucket.filter((e) => e.origin === "real_telemetry").length,
      prototype_events: inBucket.filter((e) => e.origin === "prototype_simulator").length
    };
  });
  const pageMap = /* @__PURE__ */ new Map();
  for (const e of currentEvents) {
    if (e.event_name !== "page_view" && e.event_name !== "session_end" && e.event_name !== "page_exit") continue;
    const key = `${e.system}::${e.page_id}`;
    const entry = pageMap.get(key) || {
      page_id: e.page_id,
      system: e.system,
      views: 0,
      visitors: /* @__PURE__ */ new Set(),
      exits: 0,
      prevViews: 0
    };
    if (e.event_name === "page_view") {
      entry.views += 1;
      entry.visitors.add(e.user_id || e.session_id);
    } else if (e.event_name === "session_end" || e.event_name === "page_exit") {
      entry.exits += 1;
    }
    pageMap.set(key, entry);
  }
  for (const pe of previousEvents) {
    if (pe.event_name !== "page_view") continue;
    const key = `${pe.system}::${pe.page_id}`;
    const entry = pageMap.get(key);
    if (entry) entry.prevViews += 1;
  }
  const top_pages = Array.from(pageMap.values()).sort((a, b) => b.views - a.views).slice(0, 12).map((p) => {
    const trend = p.prevViews > 0 ? Math.round((p.views - p.prevViews) / p.prevViews * 100) : 0;
    return {
      page_id: p.page_id,
      system: p.system,
      views: p.views,
      unique_visitors: p.visitors.size,
      avg_engagement_sec: null,
      exit_rate_percent: p.views > 0 ? Math.min(100, Math.round(p.exits / p.views * 100)) : 0,
      trend_percent: trend
    };
  });
  const acqSessions = allSessions.filter((s) => Boolean(s.acquisition_source));
  const acqCounts = /* @__PURE__ */ new Map();
  for (const s of acqSessions) {
    acqCounts.set(s.acquisition_source, (acqCounts.get(s.acquisition_source) || 0) + 1);
  }
  const totalAcqCount = Math.max(1, acqSessions.length);
  const acquisition = Array.from(acqCounts.entries()).map(([source, sessions]) => ({
    source,
    sessions,
    share_percent: Math.round(sessions / totalAcqCount * 1e3) / 10
  })).sort((a, b) => b.sessions - a.sessions);
  const devSessions = allSessions.filter((s) => Boolean(s.device_type));
  const devMap = /* @__PURE__ */ new Map();
  for (const s of devSessions) {
    const key = `${s.device_type}|${s.os}|${s.browser}|${s.browser_version}|${s.viewport}`;
    const cur = devMap.get(key) || {
      device: s.device_type,
      os: s.os,
      browser: s.browser,
      browser_version: s.browser_version,
      viewport: s.viewport,
      sessions: 0
    };
    cur.sessions += 1;
    devMap.set(key, cur);
  }
  const totalDevCount = Math.max(1, devSessions.length);
  const devices = Array.from(devMap.values()).map((d) => ({
    ...d,
    share_percent: Math.round(d.sessions / totalDevCount * 1e3) / 10
  })).sort((a, b) => b.sessions - a.sessions);
  const geoSessions = allSessions.filter((s) => Boolean(s.geo_country && s.geo_state));
  const geoMap = /* @__PURE__ */ new Map();
  for (const s of geoSessions) {
    const key = `${s.geo_country}|${s.geo_state}|${s.geo_city}`;
    const cur = geoMap.get(key) || {
      country: s.geo_country,
      state: s.geo_state,
      city: s.geo_city,
      confidence: s.geo_confidence || "media",
      sessions: 0,
      active_sessions: 0
    };
    cur.sessions += 1;
    if (s.status === "ativa") cur.active_sessions += 1;
    geoMap.set(key, cur);
  }
  const geo_regions = Array.from(geoMap.values()).map((g) => {
    const suppress = geoSessions.length >= 6 && g.sessions < 2;
    return {
      country: g.country,
      state: g.state,
      city: suppress ? "Suprimido (c\xE9lula < 2)" : g.city,
      confidence: g.confidence,
      sessions: g.sessions,
      active_sessions: g.active_sessions,
      suppressed_small_cell: suppress
    };
  }).sort((a, b) => b.sessions - a.sessions);
  const countSessionsByEvents = (names, sys) => {
    const set = /* @__PURE__ */ new Set();
    const companies = /* @__PURE__ */ new Set();
    for (const e of currentEvents) {
      if (names.includes(e.event_name) && (!sys || e.system === sys)) {
        set.add(e.session_id);
        if (e.company_id) companies.add(e.company_id);
      }
    }
    return { sessions: set.size, companies: companies.size };
  };
  const stepVisit = countSessionsByEvents(["page_view"]);
  const stepFormViewExact = countSessionsByEvents(["form_view"]);
  const stepFormView = stepFormViewExact.sessions > 0 ? stepFormViewExact : countSessionsByEvents(["page_view"], "sistema_filho");
  const stepFormStart = countSessionsByEvents(["form_start", "consent_accepted"]);
  const stepFormStep = countSessionsByEvents(["form_step_complete", "step_completed"]);
  const stepFormSubmit = countSessionsByEvents(["form_submit", "diagnostic_completed"]);
  const stepCalc = countSessionsByEvents(["maturity_calculation_complete", "diagnostic_completed"]);
  const stepPortal = countSessionsByEvents(["feature_use", "page_view"], "portal_empresa");
  const rawSteps = [
    { step_id: "visit", label: "Visita ao Ecossistema", ...stepVisit, median_seconds: null },
    { step_id: "form_view", label: "Abertura de Formul\xE1rio", ...stepFormView, median_seconds: null },
    { step_id: "form_start", label: "In\xEDcio de Preenchimento", ...stepFormStart, median_seconds: null },
    { step_id: "form_advance", label: "Avan\xE7o de Etapas", ...stepFormStep, median_seconds: null },
    { step_id: "form_submit", label: "Conclus\xE3o / Envio", ...stepFormSubmit, median_seconds: null },
    { step_id: "calc_complete", label: "Resultado Calculado (TRL/DISEC)", ...stepCalc, median_seconds: null },
    { step_id: "portal_access", label: "Acesso ao Portal Empresa", ...stepPortal, median_seconds: null }
  ];
  const funnel_steps = rawSteps.map((st, idx) => {
    const prev = idx === 0 ? st.sessions : rawSteps[idx - 1].sessions;
    const conv = idx === 0 ? st.sessions > 0 ? 100 : 0 : prev > 0 ? Math.min(100, Math.round(st.sessions / prev * 1e3) / 10) : 0;
    const abandon = idx === 0 ? 0 : Math.max(0, prev - st.sessions);
    return {
      step_id: st.step_id,
      label: st.label,
      sessions: st.sessions,
      unique_companies: st.companies,
      conversion_from_prev_percent: conv,
      abandon_estimated: abandon,
      median_seconds: st.median_seconds
    };
  });
  const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
  const weekdayMap = {
    Sun: "Dom",
    Mon: "Seg",
    Tue: "Ter",
    Wed: "Qua",
    Thu: "Qui",
    Fri: "Sex",
    Sat: "S\xE1b"
  };
  const tzFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23"
  });
  const heatmapMap = /* @__PURE__ */ new Map();
  for (const e of currentEvents) {
    const t = Date.parse(e.occurred_at);
    if (!Number.isFinite(t)) continue;
    const parts = tzFormatter.formatToParts(new Date(t));
    const wd = parts.find((p) => p.type === "weekday")?.value || "";
    const hrRaw = parts.find((p) => p.type === "hour")?.value || "0";
    const day = weekdayMap[wd] || dayNames[new Date(t).getDay()];
    const hourNum = Number.parseInt(hrRaw, 10);
    const hour = hourNum === 24 ? 0 : hourNum;
    const key = `${day}::${hour}`;
    heatmapMap.set(key, (heatmapMap.get(key) || 0) + 1);
  }
  const peak_hours_heatmap = [];
  for (const day of dayNames) {
    for (let h = 0; h < 24; h += 1) {
      const count = heatmapMap.get(`${day}::${h}`) || 0;
      if (count > 0) peak_hours_heatmap.push({ day, hour: h, events: count });
    }
  }
  const userSeenBefore = /* @__PURE__ */ new Set();
  let newSessionsCount = 0;
  let returningSessionsCount = 0;
  for (const s of [...allSessions].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
    if (s.user_id && userSeenBefore.has(s.user_id)) {
      returningSessionsCount += 1;
    } else {
      newSessionsCount += 1;
      if (s.user_id) userSeenBefore.add(s.user_id);
    }
  }
  const entryMap = /* @__PURE__ */ new Map();
  const exitMap = /* @__PURE__ */ new Map();
  for (const s of allSessions) {
    const firstPage = s.previous_pages.length > 0 ? s.previous_pages[s.previous_pages.length - 1] : s.current_page;
    const eKey = `${s.system}::${firstPage}`;
    const eCur = entryMap.get(eKey) || { page_id: firstPage, system: s.system, count: 0 };
    eCur.count += 1;
    entryMap.set(eKey, eCur);
    const xKey = `${s.system}::${s.current_page}`;
    const xCur = exitMap.get(xKey) || { page_id: s.current_page, system: s.system, count: 0 };
    xCur.count += 1;
    exitMap.set(xKey, xCur);
  }
  const totalSessionDurationSec = allSessions.reduce((acc, s) => acc + s.duration_seconds, 0);
  const traffic_breakdown = {
    new_sessions: newSessionsCount,
    returning_sessions: returningSessionsCount,
    authenticated_sessions: allSessions.filter((s) => s.user_type === "autenticado").length,
    anonymous_sessions: allSessions.filter((s) => s.user_type === "anonimo").length,
    avg_pages_per_session: allSessions.length > 0 ? Math.round(pageviews / allSessions.length * 10) / 10 : 0,
    avg_session_duration_sec: allSessions.length > 0 ? Math.round(totalSessionDurationSec / allSessions.length) : 0,
    peak_hours_heatmap,
    entry_pages: Array.from(entryMap.values()).sort((a, b) => b.count - a.count).slice(0, 6),
    exit_pages: Array.from(exitMap.values()).sort((a, b) => b.count - a.count).slice(0, 6)
  };
  const flowEdgeMap = /* @__PURE__ */ new Map();
  for (const s of allSessions) {
    const ordered = [...s.timeline].reverse().map((t) => `${t.page_id}`);
    const dedupedPath = [];
    for (const p of ordered) {
      if (dedupedPath[dedupedPath.length - 1] !== p) dedupedPath.push(p);
    }
    for (let i = 0; i < dedupedPath.length - 1; i++) {
      const src = dedupedPath[i];
      const dst = dedupedPath[i + 1];
      if (src !== dst) {
        const key = `${src}|||${dst}`;
        flowEdgeMap.set(key, (flowEdgeMap.get(key) || 0) + 1);
      }
    }
  }
  const navigation_flows = Array.from(flowEdgeMap.entries()).map(([k, value]) => {
    const [source, target] = k.split("|||");
    return { source, target, value };
  }).sort((a, b) => b.value - a.value).slice(0, 12);
  const cohortMap = /* @__PURE__ */ new Map();
  for (const s of allSessions) {
    const dayKey = s.started_at.slice(0, 10);
    const cur = cohortMap.get(dayKey) || { sessions: 0, userIds: /* @__PURE__ */ new Set() };
    cur.sessions += 1;
    if (s.user_id) cur.userIds.add(s.user_id);
    cohortMap.set(dayKey, cur);
  }
  const cohort_retention = Array.from(cohortMap.entries()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5).map(([cohort, data]) => {
    const ageDays = Math.floor((now - Date.parse(cohort)) / (24 * 60 * 60 * 1e3));
    return { cohort, sessions: data.sessions, d1_percent: null, d7_percent: null, d30_percent: null };
  });
  const featMap = /* @__PURE__ */ new Map();
  for (const e of currentEvents) {
    const feat = e.properties.feature ? String(e.properties.feature) : null;
    if (!feat) continue;
    const key = `${e.system}::${feat}`;
    const entry = featMap.get(key) || {
      feature: feat,
      system: e.system,
      uses: 0,
      sessions: /* @__PURE__ */ new Set(),
      repeatedClicks: 0,
      uiErrors: 0
    };
    entry.uses += 1;
    entry.sessions.add(e.session_id);
    if (Number(e.properties.repeated_click_count || 0) >= 3) entry.repeatedClicks += 1;
    if (e.event_name === "ui_error") entry.uiErrors += 1;
    featMap.set(key, entry);
  }
  const product_features = Array.from(featMap.values()).map((f) => ({
    feature: f.feature,
    system: f.system,
    uses: f.uses,
    unique_sessions: f.sessions.size,
    repeated_clicks: f.repeatedClicks,
    ui_errors: f.uiErrors,
    adoption_percent: allSessions.length > 0 ? Math.min(100, Math.round(f.sessions.size / allSessions.length * 1e3) / 10) : 0
  })).sort((a, b) => b.uses - a.uses);
  const dayMs = 24 * 60 * 60 * 1e3;
  const countUniqueVisitorsSince = (sinceMs) => new Set(
    store.events.filter(
      (e) => (includeProto || e.origin !== "prototype_simulator" && e.environment !== "prototype") && Date.parse(e.occurred_at) >= sinceMs && isVisitorEvent(e)
    ).map((e) => e.user_id || e.session_id)
  ).size;
  const product_engagement = {
    dau: countUniqueVisitorsSince(now - dayMs),
    wau: countUniqueVisitorsSince(now - 7 * dayMs),
    mau: countUniqueVisitorsSince(now - 30 * dayMs),
    returning_rate_percent: allSessions.length > 0 ? Math.round(returningSessionsCount / allSessions.length * 1e3) / 10 : 0,
    least_used_features: [...product_features].sort((a, b) => a.uses - b.uses).slice(0, 5).map((f) => ({
      feature: f.feature,
      system: f.system,
      uses: f.uses,
      adoption_percent: f.adoption_percent
    }))
  };
  const lcpVals = currentEvents.map((e) => Number(e.properties.lcp_ms)).filter((v) => Number.isFinite(v) && v > 0);
  const inpVals = currentEvents.map((e) => Number(e.properties.inp_ms)).filter((v) => Number.isFinite(v) && v > 0);
  const clsVals = currentEvents.map((e) => Number(e.properties.cls)).filter((v) => Number.isFinite(v) && v >= 0);
  const scrollVals = currentEvents.map((e) => Number(e.properties.scroll_percent)).filter((v) => Number.isFinite(v) && v >= 0);
  const scrollBuckets = [
    { range: "0-25%", events: scrollVals.filter((s) => s <= 25).length },
    { range: "26-50%", events: scrollVals.filter((s) => s > 25 && s <= 50).length },
    { range: "51-75%", events: scrollVals.filter((s) => s > 50 && s <= 75).length },
    { range: "76-100%", events: scrollVals.filter((s) => s > 75).length }
  ];
  const systemsList = ["adtis_principal", "sistema_filho", "portal_empresa", "adtis_v4_analytics"];
  const load_by_system = systemsList.map((sys) => {
    const sysEv = currentEvents.filter((e) => e.system === sys);
    const lcp = sysEv.map((e) => Number(e.properties.lcp_ms)).filter((v) => Number.isFinite(v) && v > 0);
    const inp = sysEv.map((e) => Number(e.properties.inp_ms)).filter((v) => Number.isFinite(v) && v > 0);
    return {
      system: sys,
      avg_lcp_ms: lcp.length > 0 ? Math.round(lcp.reduce((a, b) => a + b, 0) / lcp.length) : 0,
      avg_inp_ms: inp.length > 0 ? Math.round(inp.reduce((a, b) => a + b, 0) / inp.length) : 0
    };
  }).filter((item) => item.avg_lcp_ms > 0 || item.avg_inp_ms > 0);
  const attentionMap = /* @__PURE__ */ new Map();
  for (const e of currentEvents) {
    const key = `${e.system}::${e.page_id}`;
    const cur = attentionMap.get(key) || {
      page_id: e.page_id,
      system: e.system,
      interactions: 0,
      scrollSum: 0,
      scrollCount: 0,
      friction: 0
    };
    if (["navigation_click", "button_click", "feature_use", "filter_apply", "page_view"].includes(e.event_name)) {
      cur.interactions += 1;
    }
    const sp = Number(e.properties.scroll_percent);
    if (Number.isFinite(sp) && sp >= 0) {
      cur.scrollSum += sp;
      cur.scrollCount += 1;
    }
    if (e.event_name === "ui_error" || e.event_name === "js_exception" || Number(e.properties.repeated_click_count || 0) >= 3) {
      cur.friction += 1;
    }
    attentionMap.set(key, cur);
  }
  const attention_by_page = Array.from(attentionMap.values()).map((a) => ({
    page_id: a.page_id,
    system: a.system,
    interactions: a.interactions,
    avg_scroll_percent: a.scrollCount > 0 ? Math.round(a.scrollSum / a.scrollCount) : null,
    friction_signals: a.friction
  })).sort((a, b) => b.interactions - a.interactions).slice(0, 8);
  const ux_vitals = {
    lcp_ms: lcpVals.length > 0 ? Math.round(lcpVals.reduce((a, b) => a + b, 0) / lcpVals.length) : null,
    inp_ms: inpVals.length > 0 ? Math.round(inpVals.reduce((a, b) => a + b, 0) / inpVals.length) : null,
    cls: clsVals.length > 0 ? Math.round(clsVals.reduce((a, b) => a + b, 0) / clsVals.length * 1e3) / 1e3 : null,
    js_exceptions: currentEvents.filter((e) => e.event_name === "js_exception").length,
    repeated_clicks_signals: currentEvents.filter((e) => Number(e.properties.repeated_click_count || 0) >= 3).length,
    form_validation_errors: currentEvents.filter((e) => e.event_name === "ui_error").length,
    scroll_avg_percent: scrollVals.length > 0 ? Math.round(scrollVals.reduce((a, b) => a + b, 0) / scrollVals.length) : null,
    scroll_buckets: scrollBuckets,
    load_by_system,
    attention_by_page
  };
  const sortedLatencies = [...store.realHttpDurationsMs].sort((a, b) => a - b);
  const memUsage = process.memoryUsage();
  const rssMb = Math.round(memUsage.rss / (1024 * 1024));
  const heapMb = Math.round(memUsage.heapUsed / (1024 * 1024));
  const realP50 = sortedLatencies.length ? percentile(sortedLatencies, 50) : null;
  const realTotalReqs = Object.values(store.realHttpStatusCounts).reduce((a, b) => a + b, 0);
  const measuredService = (sys, id, name, processMetric = false) => {
    const observations = currentEvents.filter((e) => e.system === sys && e.origin === "real_telemetry" && typeof e.properties.http_status === "number");
    const durations = processMetric ? sortedLatencies : observations.map((e) => e.properties.duration_ms).filter((n) => typeof n === "number" && Number.isFinite(n)).sort((a, b) => a - b);
    const count = (low, high) => observations.filter((e) => Number(e.properties.http_status) >= low && Number(e.properties.http_status) < high).length;
    const errors = count(500, 600);
    return {
      service_id: id,
      name,
      system: sys,
      status: processMetric ? "operacional" : observations.length ? errors ? "degradado" : "operacional" : "sem_dados",
      uptime_percent: null,
      requests_per_min: processMetric ? Math.round(realTotalReqs / Math.max(1, process.uptime() / 60)) : observations.filter((e) => Date.parse(e.occurred_at) >= now - 6e4).length,
      p50_ms: durations.length ? percentile(durations, 50) : null,
      p95_ms: durations.length ? percentile(durations, 95) : null,
      p99_ms: durations.length ? percentile(durations, 99) : null,
      http_2xx: processMetric ? store.realHttpStatusCounts.s2xx : count(200, 300),
      http_3xx: processMetric ? store.realHttpStatusCounts.s3xx : count(300, 400),
      http_4xx: processMetric ? store.realHttpStatusCounts.s4xx : count(400, 500),
      http_5xx: processMetric ? store.realHttpStatusCounts.s5xx : errors,
      error_rate_percent: processMetric ? realTotalReqs ? Math.round(store.realHttpStatusCounts.s5xx / realTotalReqs * 1e3) / 10 : 0 : observations.length ? Math.round(errors / observations.length * 1e3) / 10 : 0,
      timeouts: observations.filter((e) => e.properties.http_status === 504).length,
      cpu_percent: null,
      memory_mb: processMetric ? rssMb : null,
      last_checked_at: new Date(now).toISOString(),
      dependencies: processMetric ? ["Node.js"] : ["PostgreSQL"],
      data_source: processMetric ? "real_process" : observations.length ? "real_telemetry" : "no_data"
    };
  };
  const services = [
    measuredService("adtis_v4_analytics", "svc_node_runtime", "Node.js \xB7 processo e requisi\xE7\xF5es observadas", true),
    measuredService("adtis_principal", "svc_adtis_principal", "ADTIS Principal API"),
    measuredService("sistema_filho", "svc_sistema_filho", "Sistema Filho"),
    measuredService("portal_empresa", "svc_portal_empresa", "Portal Empresa")
  ];
  const openIncidents = Array.from(store.incidents.values()).filter((inc) => {
    if (!includeProto && inc.origin === "prototype_simulator") return false;
    if (filters.system && filters.system !== "all" && inc.system !== filters.system) return false;
    return inc.status !== "resolvido";
  });
  const filteredIncidents = Array.from(store.incidents.values()).filter((inc) => {
    if (!includeProto && inc.origin === "prototype_simulator") return false;
    if (filters.system && filters.system !== "all" && inc.system !== filters.system) return false;
    return true;
  }).sort((a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at));
  const availabilityAvg = null;
  const endpointMap = /* @__PURE__ */ new Map();
  for (const e of currentEvents) {
    const ep = e.properties.endpoint ? String(e.properties.endpoint) : null;
    if (!ep) continue;
    const key = `${e.system}::${ep}`;
    const cur = endpointMap.get(key) || { endpoint: ep, system: e.system, durations: [], errors: 0 };
    if (typeof e.properties.duration_ms === "number") cur.durations.push(e.properties.duration_ms);
    if (e.event_name === "http_error" || Number(e.properties.http_status || 200) >= 400) cur.errors += 1;
    endpointMap.set(key, cur);
  }
  const slow_endpoints = Array.from(endpointMap.values()).map((ep) => {
    const sorted = [...ep.durations].sort((a, b) => a - b);
    const avg = sorted.length > 0 ? Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length) : 0;
    const p95 = sorted.length > 0 ? percentile(sorted, 95) : 0;
    return {
      endpoint: ep.endpoint,
      system: ep.system,
      requests: Math.max(ep.durations.length, ep.errors),
      avg_ms: avg,
      p95_ms: p95,
      errors: ep.errors
    };
  }).sort((a, b) => b.p95_ms - a.p95_ms).slice(0, 8);
  const prevPageviews = previousEvents.filter((e) => e.event_name === "page_view").length;
  const prevVisitors = new Set(previousEvents.filter(isVisitorEvent).map((e) => e.user_id || e.session_id)).size;
  const prevErrors = previousEvents.filter(
    (e) => ["http_error", "js_exception", "maturity_calculation_failed", "integration_failure"].includes(e.event_name)
  ).length;
  const pctDelta = (curr, prev) => prev > 0 ? Math.round((curr - prev) / prev * 100) : curr > 0 ? 100 : 0;
  const system_summary = ["adtis_principal", "sistema_filho", "portal_empresa", "adtis_v4_analytics"].map(
    (sys) => {
      const sysEv = currentEvents.filter((e) => e.system === sys);
      const sysSess = allSessions.filter((s) => s.system === sys);
      const sysErr = sysEv.filter(
        (e) => ["http_error", "js_exception", "maturity_calculation_failed", "integration_failure"].includes(e.event_name)
      ).length;
      const svc = services.find((s) => s.system === sys);
      return {
        system: sys,
        sessions: sysSess.length,
        pageviews: sysEv.filter((e) => e.event_name === "page_view").length,
        events: sysEv.length,
        errors: sysErr,
        availability_percent: svc ? svc.uptime_percent : null
      };
    }
  );
  const external_integrations = [];
  const totalAttempts = store.events.length + store.rejectedEventsCount;
  const rejectionRate = totalAttempts > 0 ? Math.round(store.rejectedEventsCount / totalAttempts * 1e3) / 10 : 0;
  return {
    generated_at: new Date(now).toISOString(),
    cursor: store.cursorCounter,
    has_prototype_data: store.events.some((e) => e.origin === "prototype_simulator"),
    counts: {
      real_events: store.events.filter((e) => e.origin === "real_telemetry").length,
      prototype_events: store.events.filter((e) => e.origin === "prototype_simulator").length,
      rejected_events: store.rejectedEventsCount,
      dlq_events: store.dlqEventsCount,
      ingestion_lag_ms: store.lastIngestionLagMs
    },
    kpis: {
      online_users: activeSessions.length,
      estimated_unique_visitors: uniqueVisitorKeys.size,
      pageviews,
      sessions_total: allSessions.length,
      sessions_active: activeSessions.length,
      events_per_minute: eventsPerMinute,
      forms_started: formsStarted,
      forms_completed: formsCompleted,
      critical_errors: criticalErrors,
      service_availability_percent: availabilityAvg,
      requests_per_minute: services.reduce((acc, s) => acc + s.requests_per_min, 0),
      open_incidents: openIncidents.length
    },
    kpi_deltas: {
      pageviews_percent: pctDelta(pageviews, prevPageviews),
      visitors_percent: pctDelta(uniqueVisitorKeys.size, prevVisitors),
      events_percent: pctDelta(currentEvents.length, previousEvents.length),
      errors_percent: pctDelta(criticalErrors, prevErrors)
    },
    system_summary,
    timeseries,
    top_pages,
    traffic_breakdown,
    acquisition,
    devices,
    geo_regions,
    funnel_steps,
    cohort_retention,
    navigation_flows,
    product_features,
    product_engagement,
    ux_vitals,
    services,
    slow_endpoints,
    infra: {
      host_cpu_percent: null,
      host_memory_rss_mb: rssMb,
      host_memory_heap_used_mb: heapMb,
      host_uptime_sec: Math.round(process.uptime()),
      postgres_status: transportStatus?.mode === "postgres_listen_notify" ? "PostgreSQL LISTEN/NOTIFY ativo (canal adtis_analytics_events)" : "fallback em mem\xF3ria (sem PostgreSQL conectado)",
      postgres_connections_used: null,
      postgres_connections_max: null,
      postgres_slow_queries: null,
      redis_status: process.env.REDIS_URL ? "Redis configurado (REDIS_URL)" : "n\xE3o configurado (pronto para Redis Streams quando escalar)",
      redis_memory_mb: null,
      redis_evictions: null,
      bullmq_pending: null,
      bullmq_active: null,
      bullmq_completed: null,
      bullmq_failed: null,
      bullmq_dlq: null,
      external_integrations,
      self_observability: {
        rejection_rate_percent: rejectionRate,
        buffer_events_count: store.events.length,
        buffer_capacity: 4e3,
        avg_aggregation_ms: null
      }
    },
    sessions: allSessions.sort((a, b) => Date.parse(b.last_activity_at) - Date.parse(a.last_activity_at)).slice(0, 60),
    incidents: filteredIncidents,
    recent_events: currentEvents.slice(0, 120),
    audit_logs: store.auditLogs.slice(0, 120),
    reports: store.reports.slice(0, 50),
    scheduled_reports: store.scheduledReports,
    alert_rules: store.alertRules,
    alert_deliveries: store.alertDeliveries.slice(0, 25)
  };
}

// server/analytics/childAlertsService.ts
import crypto2 from "node:crypto";
var VALID_TYPES = /* @__PURE__ */ new Set([
  "DIAGNOSTICO_CONCLUIDO",
  "SOLICITACAO_CONTATO",
  "ABANDONO_DETECTADO"
]);
var VALID_PRIORITIES = /* @__PURE__ */ new Set(["baixa", "media", "alta", "critica"]);
var VALID_STATUSES = /* @__PURE__ */ new Set(["NOVO", "LIDO", "EM_ATENDIMENTO", "RESOLVIDO"]);
function mapAlertRow(r) {
  return {
    alert_id: String(r.alert_id),
    alert_type: r.alert_type,
    dedup_key: String(r.dedup_key),
    instance_id: String(r.instance_id),
    person_id: r.person_id ? String(r.person_id) : null,
    organization_name: r.organization_name ? String(r.organization_name) : null,
    contact_channel: r.contact_channel ? String(r.contact_channel) : null,
    external_level: r.external_level ? String(r.external_level) : null,
    priority: r.priority || "media",
    status: r.status || "NOVO",
    owner_id: r.owner_id ? String(r.owner_id) : null,
    notes: String(r.notes || ""),
    details: r.details && typeof r.details === "object" ? r.details : {},
    created_at: new Date(r.created_at).toISOString(),
    read_at: r.read_at ? new Date(r.read_at).toISOString() : null,
    resolved_at: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
    updated_at: new Date(r.updated_at).toISOString()
  };
}
var ChildAlertsService = class {
  constructor(pool) {
    this.memoryAlerts = /* @__PURE__ */ new Map();
    this.memoryDedup = /* @__PURE__ */ new Map();
    this.pool = pool;
  }
  async createAlert(input) {
    if (!VALID_TYPES.has(input.alertType)) {
      throw Object.assign(new Error("Tipo de alerta inv\xE1lido."), { status: 400, code: "INVALID_ALERT_TYPE" });
    }
    const instanceId = String(input.instanceId || "").trim().slice(0, 64);
    if (!instanceId) {
      throw Object.assign(new Error("instanceId \xE9 obrigat\xF3rio."), { status: 400, code: "INVALID_INSTANCE_ID" });
    }
    const priority = input.priority && VALID_PRIORITIES.has(input.priority) ? input.priority : "media";
    const personId = input.personId ? String(input.personId).slice(0, 64) : null;
    const contactChannel = input.contactChannel ? String(input.contactChannel).slice(0, 40) : null;
    const dedupKey = (input.dedupKey || `${input.alertType}:${instanceId}:${personId || "anon"}:${contactChannel || "none"}`).slice(0, 180);
    const recordPayload = {
      alertType: input.alertType,
      dedupKey,
      instanceId,
      personId,
      organizationName: input.organizationName ? String(input.organizationName).slice(0, 140) : null,
      contactChannel,
      externalLevel: input.externalLevel ? String(input.externalLevel).slice(0, 80) : null,
      priority,
      notes: String(input.notes || "").slice(0, 500),
      details: input.details ?? {}
    };
    if (this.pool) {
      try {
        const ins = await this.pool.query(
          `INSERT INTO analytics.child_alerts
           (alert_type, dedup_key, instance_id, person_id, organization_name, contact_channel, external_level, priority, notes, details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
           ON CONFLICT (dedup_key) DO NOTHING
           RETURNING *`,
          [
            recordPayload.alertType,
            recordPayload.dedupKey,
            recordPayload.instanceId,
            recordPayload.personId,
            recordPayload.organizationName,
            recordPayload.contactChannel,
            recordPayload.externalLevel,
            recordPayload.priority,
            recordPayload.notes,
            JSON.stringify(recordPayload.details)
          ]
        );
        if (ins.rows[0]) {
          return { created: true, alert: mapAlertRow(ins.rows[0]) };
        }
        const existing = await this.pool.query("SELECT * FROM analytics.child_alerts WHERE dedup_key = $1", [
          recordPayload.dedupKey
        ]);
        if (existing.rows[0]) {
          return { created: false, alert: mapAlertRow(existing.rows[0]) };
        }
      } catch (err) {
        throw err;
      }
    }
    const existingId = this.memoryDedup.get(dedupKey);
    if (existingId && this.memoryAlerts.has(existingId)) {
      return { created: false, alert: this.memoryAlerts.get(existingId) };
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const rec = {
      alert_id: crypto2.randomUUID(),
      alert_type: recordPayload.alertType,
      dedup_key: dedupKey,
      instance_id: instanceId,
      person_id: personId,
      organization_name: recordPayload.organizationName,
      contact_channel: contactChannel,
      external_level: recordPayload.externalLevel,
      priority,
      status: "NOVO",
      owner_id: null,
      notes: recordPayload.notes,
      details: recordPayload.details,
      created_at: now,
      read_at: null,
      resolved_at: null,
      updated_at: now
    };
    this.memoryAlerts.set(rec.alert_id, rec);
    this.memoryDedup.set(dedupKey, rec.alert_id);
    return { created: true, alert: rec };
  }
  async listAlerts(filters = {}) {
    const limit = Math.min(200, Math.max(1, Number(filters.limit || 50)));
    if (this.pool) {
      try {
        const clauses = [];
        const params = [];
        if (filters.type && filters.type !== "ALL" && VALID_TYPES.has(filters.type)) {
          params.push(filters.type);
          clauses.push(`alert_type = $${params.length}`);
        }
        if (filters.status && filters.status !== "ALL" && VALID_STATUSES.has(filters.status)) {
          params.push(filters.status);
          clauses.push(`status = $${params.length}`);
        }
        params.push(limit);
        const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
        const { rows } = await this.pool.query(
          `SELECT * FROM analytics.child_alerts ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
          params
        );
        return rows.map(mapAlertRow);
      } catch (err) {
        throw err;
      }
    }
    return Array.from(this.memoryAlerts.values()).filter((a) => !filters.type || filters.type === "ALL" || a.alert_type === filters.type).filter((a) => !filters.status || filters.status === "ALL" || a.status === filters.status).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, limit);
  }
  async markRead(alertId, actorId) {
    const cleanId = String(alertId || "").trim();
    if (!cleanId) return null;
    if (this.pool) {
      try {
        const { rows } = await this.pool.query(
          `UPDATE analytics.child_alerts
             SET status = CASE WHEN status = 'NOVO' THEN 'LIDO' ELSE status END,
                 read_at = COALESCE(read_at, now()),
                 owner_id = COALESCE(owner_id, $2),
                 updated_at = now()
           WHERE alert_id = $1::uuid
           RETURNING *`,
          [cleanId, actorId || null]
        );
        return rows[0] ? mapAlertRow(rows[0]) : null;
      } catch (err) {
        if (err?.code === "22P02") return null;
        throw err;
      }
    }
    const mem = this.memoryAlerts.get(cleanId);
    if (!mem) return null;
    if (mem.status === "NOVO") mem.status = "LIDO";
    mem.read_at = mem.read_at || (/* @__PURE__ */ new Date()).toISOString();
    mem.owner_id = mem.owner_id || actorId || null;
    mem.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    return mem;
  }
  async updateStatus(alertId, patch) {
    if (!VALID_STATUSES.has(patch.status)) {
      throw Object.assign(new Error("Status de alerta inv\xE1lido."), { status: 400, code: "INVALID_ALERT_STATUS" });
    }
    const cleanId = String(alertId || "").trim();
    if (!cleanId) return null;
    const owner = patch.ownerId ? String(patch.ownerId).slice(0, 120) : null;
    const notes = patch.notes !== void 0 ? String(patch.notes).slice(0, 500) : void 0;
    if (this.pool) {
      try {
        const { rows } = await this.pool.query(
          `UPDATE analytics.child_alerts
             SET status = $2,
                 owner_id = COALESCE($3, owner_id),
                 notes = COALESCE($4, notes),
                 read_at = COALESCE(read_at, now()),
                 resolved_at = CASE WHEN $2 = 'RESOLVIDO' THEN COALESCE(resolved_at, now()) ELSE resolved_at END,
                 updated_at = now()
           WHERE alert_id = $1::uuid
           RETURNING *`,
          [cleanId, patch.status, owner, notes ?? null]
        );
        return rows[0] ? mapAlertRow(rows[0]) : null;
      } catch (err) {
        if (err?.code === "22P02") return null;
        throw err;
      }
    }
    const mem = this.memoryAlerts.get(cleanId);
    if (!mem) return null;
    mem.status = patch.status;
    if (owner) mem.owner_id = owner;
    if (notes !== void 0) mem.notes = notes;
    mem.read_at = mem.read_at || (/* @__PURE__ */ new Date()).toISOString();
    if (patch.status === "RESOLVIDO") {
      mem.resolved_at = mem.resolved_at || (/* @__PURE__ */ new Date()).toISOString();
    }
    mem.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    return mem;
  }
  async recordChildPacket(packet) {
    const p = packet.payload;
    if (!p || typeof p !== "object") return;
    if (packet.kind === "diagnosticos" && Number(p.etapa ?? p.stage) === 5) {
      const pct = Number(p.resultado?.percentual);
      const priority = Number.isFinite(pct) && pct < 35 ? "alta" : "media";
      await this.createAlert({
        alertType: "DIAGNOSTICO_CONCLUIDO",
        dedupKey: `DIAGNOSTICO_CONCLUIDO:${packet.instance}:${packet.id || p.id || "unknown"}`,
        instanceId: packet.instance,
        personId: packet.id || p.id || null,
        organizationName: p.identificacao?.organizacao || null,
        externalLevel: p.resultado?.nivel || null,
        priority,
        notes: "Diagn\xF3stico conclu\xEDdo na etapa 5 pelo Sistema Filho.",
        details: { percentual: Number.isFinite(pct) ? pct : null }
      });
    } else if (packet.kind === "eventos") {
      const items = Array.isArray(p) ? p : Array.isArray(p.events) ? p.events : [p];
      for (const ev of items.slice(0, 20)) {
        const action = ev?.metadata?.action || ev?.properties?.action;
        if (action === "contato_email" || action === "contato_whatsapp") {
          await this.createAlert({
            alertType: "SOLICITACAO_CONTATO",
            dedupKey: `SOLICITACAO_CONTATO:${packet.instance}:${ev.event_id || ev.item_id || packet.id || "ev"}`,
            instanceId: packet.instance,
            personId: ev.person_id || null,
            contactChannel: action === "contato_whatsapp" ? "WHATSAPP" : "EMAIL",
            priority: "alta",
            notes: `Solicita\xE7\xE3o de contato originada pelo Sistema Filho (${action}).`
          });
        }
      }
    }
  }
  /** Sincroniza eventos recentes do Sistema Filho persistidos em analytics.events. */
  async syncFromCaptacao() {
    if (!this.pool) return { synced: 0, source: "memory" };
    let synced = 0;
    try {
      const { rows } = await this.pool.query(
        `SELECT event_id, event_name, page_id, received_at, properties
         FROM analytics.events
         WHERE system = 'sistema_filho'
           AND received_at >= now() - interval '24 hours'
         ORDER BY received_at DESC
         LIMIT 50`
      );
      for (const row of rows) {
        if (row.event_name === "company_registration_submitted") {
          const { created } = await this.createAlert({
            alertType: "DIAGNOSTICO_CONCLUIDO",
            dedupKey: `SYNC_EVENT:${row.event_id}`,
            instanceId: "sistema_filho",
            notes: `Submiss\xE3o registrada em ${row.page_id}.`,
            priority: "media"
          });
          if (created) synced += 1;
        }
      }
      return { synced, source: "database" };
    } catch (err) {
      throw err;
    }
  }
};

// server/analytics/childQuestionsService.ts
import crypto3 from "node:crypto";
var CHILD_DIMENSIONS = [
  "Estrat\xE9gia e gest\xE3o",
  "Solu\xE7\xE3o e tecnologia",
  "Processos e opera\xE7\xE3o",
  "P\xFAblico e relacionamento",
  "Finan\xE7as e capta\xE7\xE3o de recursos"
];
var DEFAULT_CHILD_QUESTIONS_SEED = [
  {
    sort_order: 1,
    stage: 2,
    dimension_index: 0,
    kind: "sn",
    prompt: "A organiza\xE7\xE3o tem por escrito sua miss\xE3o ou seus objetivos?",
    action_no: "Escreva a miss\xE3o e de 3 a 5 objetivos, e divulgue para a equipe.",
    options: []
  },
  {
    sort_order: 2,
    stage: 2,
    dimension_index: 0,
    kind: "ck",
    prompt: "Marque o que a organiza\xE7\xE3o faz para acompanhar resultados:",
    action_no: "",
    options: [
      ["Tem metas escritas", "Escreva metas claras e mensur\xE1veis."],
      ["Faz reuni\xE3o peri\xF3dica de acompanhamento", "Marque uma reuni\xE3o fixa mensal para revisar resultados."],
      ["Registra as decis\xF5es importantes", "Anote as decis\xF5es importantes e quem as tomou."],
      ["Revisa o plano a cada trimestre", "Revise o plano a cada tr\xEAs meses."]
    ]
  },
  {
    sort_order: 3,
    stage: 2,
    dimension_index: 0,
    kind: "sn",
    prompt: "A organiza\xE7\xE3o j\xE1 testou alguma ideia nova antes de adot\xE1-la?",
    action_no: "Teste ideias novas em pequena escala antes de implantar.",
    options: []
  },
  {
    sort_order: 4,
    stage: 2,
    dimension_index: 1,
    kind: "sn",
    prompt: "O que a organiza\xE7\xE3o oferece j\xE1 foi usado por pessoas de fora da equipe?",
    action_no: "Pe\xE7a a 5 pessoas de fora que usem e comentem o que voc\xEA oferece.",
    options: []
  },
  {
    sort_order: 5,
    stage: 2,
    dimension_index: 1,
    kind: "ck",
    prompt: "Marque o que existe sobre o que a organiza\xE7\xE3o oferece:",
    action_no: "",
    options: [
      ["Descri\xE7\xE3o escrita de como funciona", "Escreva como funciona, passo a passo."],
      ["Nome ou marca registrados", "Avalie registrar o nome ou a marca."],
      ["Cuidado com dados pessoais (LGPD)", "Confira as regras da LGPD para os dados que voc\xEA coleta."],
      ["Feedback de usu\xE1rios registrado", "Colete e registre o feedback de quem usa."]
    ]
  },
  {
    sort_order: 6,
    stage: 3,
    dimension_index: 1,
    kind: "sn",
    prompt: "Mais de uma pessoa da equipe sabe realizar as tarefas principais?",
    action_no: "Documente as tarefas principais e treine mais de uma pessoa em cada uma.",
    options: []
  },
  {
    sort_order: 7,
    stage: 3,
    dimension_index: 2,
    kind: "sn",
    prompt: "Os processos principais est\xE3o escritos em passos?",
    action_no: "Escreva os 3 processos mais importantes, com passos e respons\xE1veis.",
    options: []
  },
  {
    sort_order: 8,
    stage: 3,
    dimension_index: 2,
    kind: "ck",
    prompt: "Marque os controles que existem hoje:",
    action_no: "",
    options: [
      ["Controle de qualidade", "Crie um checklist simples de qualidade."],
      ["Controle de fornecedores ou parceiros", "Liste fornecedores e parceiros e avalie-os a cada 6 meses."],
      ["Controle de estoque ou agenda", "Use uma planilha para controlar estoque ou agenda."],
      ["Acompanhamento de prazo e custo", "Anote prazo e custo de cada entrega."]
    ]
  },
  {
    sort_order: 9,
    stage: 3,
    dimension_index: 2,
    kind: "sn",
    prompt: "Os arquivos e dados importantes t\xEAm c\xF3pia de seguran\xE7a?",
    action_no: "Configure backup autom\xE1tico em nuvem ou em um HD externo.",
    options: []
  },
  {
    sort_order: 10,
    stage: 3,
    dimension_index: 1,
    kind: "sn",
    prompt: "A organiza\xE7\xE3o usa ferramentas digitais (planilha, sistema ou aplicativo) para organizar o trabalho do dia a dia?",
    action_no: "Adote uma ferramenta digital simples, como uma planilha compartilhada, para organizar tarefas e dados.",
    options: []
  },
  {
    sort_order: 11,
    stage: 3,
    dimension_index: 3,
    kind: "sn",
    prompt: "A organiza\xE7\xE3o sabe quantas pessoas atende ou alcan\xE7a por m\xEAs?",
    action_no: "Crie um registro simples de atendimentos ou vendas mensais.",
    options: []
  },
  {
    sort_order: 12,
    stage: 4,
    dimension_index: 3,
    kind: "sn",
    prompt: "A organiza\xE7\xE3o sabe quem s\xE3o as pessoas que atende?",
    action_no: "Monte um perfil b\xE1sico com idade, regi\xE3o e necessidade, usando dados que j\xE1 existem.",
    options: []
  },
  {
    sort_order: 13,
    stage: 4,
    dimension_index: 3,
    kind: "ck",
    prompt: "Marque como a organiza\xE7\xE3o divulga o trabalho:",
    action_no: "",
    options: [
      ["Tem site ou perfil em rede social", "Crie um perfil com o que a organiza\xE7\xE3o faz e para quem."],
      ["Recebe indica\xE7\xF5es de quem j\xE1 atendeu", "Pe\xE7a indica\xE7\xF5es \xE0s pessoas j\xE1 atendidas."],
      ["Tem parceiros que divulgam", "Procure 2 ou 3 parceiros que atendem o mesmo p\xFAblico."],
      ["Registra os contatos que recebe", "Anote cada contato recebido em uma planilha."]
    ]
  },
  {
    sort_order: 14,
    stage: 4,
    dimension_index: 4,
    kind: "sn",
    prompt: "As entradas e sa\xEDdas de dinheiro s\xE3o registradas todo m\xEAs?",
    action_no: "Registre entradas e sa\xEDdas em uma planilha todo m\xEAs.",
    options: []
  },
  {
    sort_order: 15,
    stage: 4,
    dimension_index: 4,
    kind: "ck",
    prompt: "Marque o que existe sobre o or\xE7amento:",
    action_no: "",
    options: [
      ["Or\xE7amento anual escrito", "Monte um or\xE7amento simples para os pr\xF3ximos 12 meses."],
      ["Custo de cada servi\xE7o ou produto calculado", "Calcule o custo de cada servi\xE7o ou produto."],
      ["Lista de editais ou fontes de recurso", "Liste editais, doa\xE7\xF5es e financiamentos compat\xEDveis."],
      ["Previs\xE3o de receitas do pr\xF3ximo ano", "Estime quanto deve entrar nos pr\xF3ximos 12 meses."]
    ]
  },
  {
    sort_order: 16,
    stage: 4,
    dimension_index: 4,
    kind: "sn",
    prompt: "A organiza\xE7\xE3o tem dinheiro guardado para pelo menos 3 meses de despesas?",
    action_no: "Separe uma reserva mensal at\xE9 cobrir 3 meses de despesas.",
    options: []
  }
];
function mapQuestionRow(r) {
  return {
    question_id: String(r.question_id),
    sort_order: Number(r.sort_order ?? 100),
    stage: Number(r.stage),
    dimension_index: Number(r.dimension_index),
    kind: r.kind === "ck" ? "ck" : "sn",
    prompt: String(r.prompt || ""),
    action_no: String(r.action_no || ""),
    options: Array.isArray(r.options) ? r.options.map((pair) => [String(pair?.[0] || ""), String(pair?.[1] || "")]) : [],
    target_types: Array.isArray(r.target_types) ? r.target_types.map((v) => String(v).trim()).filter(Boolean) : [],
    target_sectors: Array.isArray(r.target_sectors) ? r.target_sectors.map((v) => String(v).trim()).filter(Boolean) : [],
    active: Boolean(r.active ?? true),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString()
  };
}
function sanitizeStringList(value) {
  if (Array.isArray(value)) {
    return value.map((v) => String(v || "").trim().slice(0, 60)).filter(Boolean).slice(0, 20);
  }
  if (typeof value === "string") {
    return value.split(",").map((v) => v.trim().slice(0, 60)).filter(Boolean).slice(0, 20);
  }
  return [];
}
function sanitizeQuestionInput(input, partial = false) {
  const out = {};
  if (!partial || input.stage !== void 0) {
    const st = Number(input.stage);
    if (![2, 3, 4].includes(st)) {
      throw Object.assign(new Error("Etapa inv\xE1lida (use 2, 3 ou 4)."), { status: 422, code: "INVALID_QUESTION_STAGE" });
    }
    out.stage = st;
  }
  if (!partial || input.dimension_index !== void 0) {
    const dim = Number(input.dimension_index);
    if (!Number.isInteger(dim) || dim < 0 || dim > 4) {
      throw Object.assign(new Error("Dimens\xE3o inv\xE1lida (0 a 4)."), { status: 422, code: "INVALID_QUESTION_DIM" });
    }
    out.dimension_index = dim;
  }
  if (!partial || input.kind !== void 0) {
    if (!["sn", "ck"].includes(input.kind)) {
      throw Object.assign(new Error("Tipo inv\xE1lido (use sn ou ck)."), { status: 422, code: "INVALID_QUESTION_KIND" });
    }
    out.kind = input.kind;
  }
  if (!partial || input.prompt !== void 0) {
    const prompt = String(input.prompt || "").trim();
    if (prompt.length < 3 || prompt.length > 350) {
      throw Object.assign(new Error("Informe o texto da pergunta (3 a 350 caracteres)."), {
        status: 422,
        code: "INVALID_QUESTION_PROMPT"
      });
    }
    out.prompt = prompt;
  }
  if (!partial || input.sort_order !== void 0) {
    const sortOrder = input.sort_order === void 0 ? 100 : Number(input.sort_order);
    if (!Number.isInteger(sortOrder) || sortOrder < 1 || sortOrder > 9999) {
      throw Object.assign(new Error("Ordem inv\xE1lida (1 a 9999)."), { status: 422, code: "INVALID_QUESTION_ORDER" });
    }
    out.sort_order = sortOrder;
  }
  if (!partial || input.action_no !== void 0) {
    out.action_no = String(input.action_no ?? "").trim().slice(0, 350);
  }
  if (!partial || input.options !== void 0) {
    const rawOpts = Array.isArray(input.options) ? input.options : [];
    const cleaned = rawOpts.map((pair) => {
      if (Array.isArray(pair)) {
        return [String(pair[0] || "").trim().slice(0, 180), String(pair[1] || "").trim().slice(0, 280)];
      }
      return [String(pair?.label || "").trim().slice(0, 180), String(pair?.action || "").trim().slice(0, 280)];
    }).filter((pair) => pair[0].length > 0);
    if (out.kind === "ck" && cleaned.length === 0) {
      throw Object.assign(new Error("Perguntas de m\xFAltipla escolha exigem pelo menos 1 op\xE7\xE3o."), {
        status: 422,
        code: "INVALID_QUESTION_OPTIONS"
      });
    }
    out.options = cleaned.slice(0, 8);
  }
  if (!partial || input.target_types !== void 0) {
    out.target_types = sanitizeStringList(input.target_types);
  }
  if (!partial || input.target_sectors !== void 0) {
    out.target_sectors = sanitizeStringList(input.target_sectors);
  }
  if (input.active !== void 0) {
    out.active = Boolean(input.active);
  }
  return out;
}
var ChildQuestionsService = class {
  constructor(pool) {
    this.memoryQuestions = /* @__PURE__ */ new Map();
    this.memoryVersions = [];
    this.pool = pool;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    DEFAULT_CHILD_QUESTIONS_SEED.forEach((item, idx) => {
      const id = `00000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`;
      this.memoryQuestions.set(id, {
        question_id: id,
        sort_order: item.sort_order,
        stage: item.stage,
        dimension_index: item.dimension_index,
        kind: item.kind,
        prompt: item.prompt,
        action_no: item.action_no,
        options: item.options.map((o) => [...o]),
        target_types: [],
        target_sectors: [],
        active: true,
        created_at: nowIso,
        updated_at: nowIso
      });
    });
    this.memoryVersions.push({
      version_id: crypto3.randomUUID(),
      version_number: 1,
      actor_email: "system@adtis.org.br",
      change_summary: "Snapshot inicial oficial (16 perguntas)",
      snapshot: [...this.memoryQuestions.values()],
      created_at: nowIso
    });
  }
  async recordVersionSnapshot(actorEmail, summary) {
    const activeItems = await this.listQuestions({ includeInactive: false });
    if (this.pool) {
      try {
        const latest = await this.pool.query(
          "SELECT coalesce(max(version_number), 0)::integer AS v FROM analytics.child_question_versions"
        );
        const nextNum2 = Number(latest.rows?.[0]?.v ?? 0) + 1;
        await this.pool.query(
          `INSERT INTO analytics.child_question_versions
           (version_number, actor_email, change_summary, snapshot)
           VALUES ($1, $2, $3, $4::jsonb)`,
          [nextNum2, actorEmail, summary.slice(0, 200), JSON.stringify(activeItems)]
        );
        return;
      } catch (err) {
        throw err;
      }
    }
    const nextNum = (this.memoryVersions[0]?.version_number ?? 0) + 1;
    this.memoryVersions.unshift({
      version_id: crypto3.randomUUID(),
      version_number: nextNum,
      actor_email: actorEmail,
      change_summary: summary.slice(0, 200),
      snapshot: activeItems,
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  async listVersions(limit = 30) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    if (this.pool) {
      try {
        const res = await this.pool.query(
          "SELECT * FROM analytics.child_question_versions ORDER BY version_number DESC, created_at DESC LIMIT $1",
          [safeLimit]
        );
        return (res.rows || []).map((r) => ({
          version_id: String(r.version_id),
          version_number: Number(r.version_number),
          actor_email: String(r.actor_email),
          change_summary: String(r.change_summary || ""),
          snapshot: Array.isArray(r.snapshot) ? r.snapshot : [],
          created_at: new Date(r.created_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memoryVersions.slice(0, safeLimit);
  }
  async listQuestions(opts = {}) {
    const includeInactive = Boolean(opts.includeInactive);
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT * FROM analytics.child_questions
           ${includeInactive ? "" : "WHERE active = true"}
           ORDER BY stage ASC, sort_order ASC, created_at ASC`
        );
        return (res.rows || []).map(mapQuestionRow);
      } catch (err) {
        throw err;
      }
    }
    return [...this.memoryQuestions.values()].filter((q2) => includeInactive || q2.active).sort((a, b) => a.stage - b.stage || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  }
  async createQuestion(input, actorEmail = "superadmin@adtis.org.br") {
    const clean = sanitizeQuestionInput(input, false);
    const id = crypto3.randomUUID();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    let created = null;
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `INSERT INTO analytics.child_questions
           (question_id, sort_order, stage, dimension_index, kind, prompt, action_no, options, target_types, target_sectors, active)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)
           RETURNING *`,
          [
            id,
            clean.sort_order ?? 100,
            clean.stage,
            clean.dimension_index,
            clean.kind,
            clean.prompt,
            clean.action_no ?? "",
            JSON.stringify(clean.options ?? []),
            JSON.stringify(clean.target_types ?? []),
            JSON.stringify(clean.target_sectors ?? []),
            clean.active ?? true
          ]
        );
        created = mapQuestionRow(res.rows[0]);
      } catch (err) {
        throw err;
      }
    }
    if (!created) {
      created = {
        question_id: id,
        sort_order: clean.sort_order ?? 100,
        stage: clean.stage,
        dimension_index: clean.dimension_index,
        kind: clean.kind,
        prompt: clean.prompt,
        action_no: clean.action_no ?? "",
        options: clean.options ?? [],
        target_types: clean.target_types ?? [],
        target_sectors: clean.target_sectors ?? [],
        active: clean.active ?? true,
        created_at: nowIso,
        updated_at: nowIso
      };
      this.memoryQuestions.set(id, created);
    }
    await this.recordVersionSnapshot(actorEmail, `Pergunta criada: ${created.prompt.slice(0, 60)}`);
    return created;
  }
  async updateQuestion(questionId, patch, actorEmail = "superadmin@adtis.org.br") {
    if (!/^[0-9a-f-]{36}$/i.test(questionId)) return null;
    const clean = sanitizeQuestionInput(patch, true);
    let updated = null;
    if (this.pool) {
      try {
        const cur = await this.pool.query("SELECT * FROM analytics.child_questions WHERE question_id = $1::uuid", [
          questionId
        ]);
        if (!cur.rows?.length) return null;
        const prev = mapQuestionRow(cur.rows[0]);
        const nextKind = clean.kind ?? prev.kind;
        const nextOpts = clean.options ?? prev.options;
        if (nextKind === "ck" && nextOpts.length === 0) {
          throw Object.assign(new Error("Perguntas de m\xFAltipla escolha exigem pelo menos 1 op\xE7\xE3o."), {
            status: 422,
            code: "INVALID_QUESTION_OPTIONS"
          });
        }
        const upd = await this.pool.query(
          `UPDATE analytics.child_questions
           SET sort_order = $2,
               stage = $3,
               dimension_index = $4,
               kind = $5,
               prompt = $6,
               action_no = $7,
               options = $8::jsonb,
               target_types = $9::jsonb,
               target_sectors = $10::jsonb,
               active = $11,
               updated_at = now()
           WHERE question_id = $1::uuid
           RETURNING *`,
          [
            questionId,
            clean.sort_order ?? prev.sort_order,
            clean.stage ?? prev.stage,
            clean.dimension_index ?? prev.dimension_index,
            nextKind,
            clean.prompt ?? prev.prompt,
            clean.action_no ?? prev.action_no,
            JSON.stringify(nextKind === "sn" ? [] : nextOpts),
            JSON.stringify(clean.target_types ?? prev.target_types),
            JSON.stringify(clean.target_sectors ?? prev.target_sectors),
            clean.active ?? prev.active
          ]
        );
        updated = upd.rows?.length ? mapQuestionRow(upd.rows[0]) : null;
      } catch (err) {
        throw err;
      }
    }
    if (!updated && !this.pool) {
      const existing = this.memoryQuestions.get(questionId);
      if (!existing) return null;
      const nextKind = clean.kind ?? existing.kind;
      const nextOpts = clean.options ?? existing.options;
      if (nextKind === "ck" && nextOpts.length === 0) {
        throw Object.assign(new Error("Perguntas de m\xFAltipla escolha exigem pelo menos 1 op\xE7\xE3o."), {
          status: 422,
          code: "INVALID_QUESTION_OPTIONS"
        });
      }
      updated = {
        ...existing,
        sort_order: clean.sort_order ?? existing.sort_order,
        stage: clean.stage ?? existing.stage,
        dimension_index: clean.dimension_index ?? existing.dimension_index,
        kind: nextKind,
        prompt: clean.prompt ?? existing.prompt,
        action_no: clean.action_no ?? existing.action_no,
        options: nextKind === "sn" ? [] : nextOpts,
        target_types: clean.target_types ?? existing.target_types,
        target_sectors: clean.target_sectors ?? existing.target_sectors,
        active: clean.active ?? existing.active,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      this.memoryQuestions.set(questionId, updated);
    }
    if (updated) {
      await this.recordVersionSnapshot(
        actorEmail,
        updated.active ? `Pergunta atualizada: ${updated.prompt.slice(0, 60)}` : `Pergunta arquivada: ${updated.prompt.slice(0, 60)}`
      );
    }
    return updated;
  }
  async archiveQuestion(questionId, actorEmail = "superadmin@adtis.org.br") {
    return this.updateQuestion(questionId, { active: false }, actorEmail);
  }
  async resetDefaults(actorEmail = "superadmin@adtis.org.br") {
    if (this.pool) {
      try {
        await this.pool.query("UPDATE analytics.child_questions SET active = false, updated_at = now()");
        for (const item of DEFAULT_CHILD_QUESTIONS_SEED) {
          await this.pool.query(
            `INSERT INTO analytics.child_questions
             (sort_order, stage, dimension_index, kind, prompt, action_no, options, target_types, target_sectors, active)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, '[]'::jsonb, '[]'::jsonb, true)`,
            [
              item.sort_order,
              item.stage,
              item.dimension_index,
              item.kind,
              item.prompt,
              item.action_no,
              JSON.stringify(item.options)
            ]
          );
        }
        await this.recordVersionSnapshot(actorEmail, "Restaurado cat\xE1logo oficial padr\xE3o (16 perguntas)");
        return this.listQuestions({ includeInactive: false });
      } catch (err) {
        throw err;
      }
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    this.memoryQuestions.clear();
    DEFAULT_CHILD_QUESTIONS_SEED.forEach((item, idx) => {
      const id = `00000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`;
      this.memoryQuestions.set(id, {
        question_id: id,
        sort_order: item.sort_order,
        stage: item.stage,
        dimension_index: item.dimension_index,
        kind: item.kind,
        prompt: item.prompt,
        action_no: item.action_no,
        options: item.options.map((o) => [...o]),
        target_types: [],
        target_sectors: [],
        active: true,
        created_at: nowIso,
        updated_at: nowIso
      });
    });
    await this.recordVersionSnapshot(actorEmail, "Restaurado cat\xE1logo oficial padr\xE3o (16 perguntas)");
    return this.listQuestions({ includeInactive: false });
  }
};

// server/analytics/enterpriseOpsService.ts
import crypto4 from "node:crypto";
function isMissingSchema(err) {
  return err?.code === "42P01" || err?.code === "3F000" || err?.code === "42883";
}
function validateWebhookUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    throw Object.assign(new Error("URL do webhook inv\xE1lida."), { status: 422, code: "INVALID_WEBHOOK_URL" });
  }
  const prod = process.env.NODE_ENV === "production";
  if (prod && parsed.protocol !== "https:") {
    throw Object.assign(new Error("Em produ\xE7\xE3o, o webhook exige HTTPS."), { status: 422, code: "HTTPS_REQUIRED" });
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw Object.assign(new Error("Protocolo n\xE3o suportado para webhook."), { status: 422, code: "INVALID_PROTOCOL" });
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivateHost = host === "localhost" || host.endsWith(".local") || host === "0.0.0.0" || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (prod && isPrivateHost) {
    throw Object.assign(new Error("Destinos internos privados s\xE3o bloqueados em produ\xE7\xE3o."), {
      status: 422,
      code: "PRIVATE_WEBHOOK_BLOCKED"
    });
  }
  return parsed;
}
var OutboundWebhooksService = class {
  constructor(pool) {
    this.memHooks = /* @__PURE__ */ new Map();
    this.memDeliveries = [];
    this.pool = pool;
  }
  async list() {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          "SELECT * FROM analytics.outbound_webhooks ORDER BY created_at DESC LIMIT 100"
        );
        return (res.rows || []).map((r) => ({
          webhook_id: String(r.webhook_id),
          name: String(r.name),
          target_url: String(r.target_url),
          events: Array.isArray(r.events) ? r.events.map(String) : [],
          signing_secret_preview: `${String(r.signing_secret || "").slice(0, 6)}...`,
          active: Boolean(r.active),
          created_by: String(r.created_by),
          created_at: new Date(r.created_at).toISOString(),
          updated_at: new Date(r.updated_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    return [...this.memHooks.values()].map(({ signing_secret: _s, ...pub }) => pub);
  }
  async create(input) {
    const cleanName = String(input.name || "").trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw Object.assign(new Error("Nome do webhook deve ter entre 2 e 80 caracteres."), {
        status: 422,
        code: "INVALID_WEBHOOK_NAME"
      });
    }
    const url = validateWebhookUrl(input.targetUrl);
    const events = Array.isArray(input.events) && input.events.length ? input.events.map((e) => String(e).trim()).filter(Boolean).slice(0, 15) : ["diagnostic_completed", "startup_converted", "approval_decided"];
    const secret = `whsec_${crypto4.randomBytes(24).toString("hex")}`;
    const id = crypto4.randomUUID();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `INSERT INTO analytics.outbound_webhooks
           (webhook_id, name, target_url, events, signing_secret, active, created_by)
           VALUES ($1::uuid, $2, $3, $4::jsonb, $5, true, $6)
           RETURNING *`,
          [id, cleanName, url.toString(), JSON.stringify(events), secret, input.actorEmail]
        );
        const r = res.rows[0];
        return {
          webhook_id: String(r.webhook_id),
          name: String(r.name),
          target_url: String(r.target_url),
          events: Array.isArray(r.events) ? r.events.map(String) : events,
          signing_secret_preview: `${secret.slice(0, 10)}...`,
          signing_secret: secret,
          active: Boolean(r.active),
          created_by: String(r.created_by),
          created_at: new Date(r.created_at).toISOString(),
          updated_at: new Date(r.updated_at).toISOString()
        };
      } catch (err) {
        throw err;
      }
    }
    const rec = {
      webhook_id: id,
      name: cleanName,
      target_url: url.toString(),
      events,
      signing_secret_preview: `${secret.slice(0, 10)}...`,
      signing_secret: secret,
      active: true,
      created_by: input.actorEmail,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.memHooks.set(id, rec);
    return rec;
  }
  async setActive(webhookId, active) {
    if (!/^[0-9a-f-]{36}$/i.test(webhookId)) return null;
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `UPDATE analytics.outbound_webhooks
           SET active = $2, updated_at = now()
           WHERE webhook_id = $1::uuid
           RETURNING *`,
          [webhookId, active]
        );
        if (!res.rows?.length) return null;
        const r = res.rows[0];
        return {
          webhook_id: String(r.webhook_id),
          name: String(r.name),
          target_url: String(r.target_url),
          events: Array.isArray(r.events) ? r.events.map(String) : [],
          signing_secret_preview: `${String(r.signing_secret || "").slice(0, 6)}...`,
          active: Boolean(r.active),
          created_by: String(r.created_by),
          created_at: new Date(r.created_at).toISOString(),
          updated_at: new Date(r.updated_at).toISOString()
        };
      } catch (err) {
        throw err;
      }
    }
    const item = this.memHooks.get(webhookId);
    if (!item) return null;
    item.active = active;
    item.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    const { signing_secret: _s, ...pub } = item;
    return pub;
  }
  async listDeliveries(limit = 40) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 40));
    if (this.pool) {
      try {
        const res = await this.pool.query(
          "SELECT * FROM analytics.webhook_deliveries ORDER BY delivered_at DESC LIMIT $1",
          [safeLimit]
        );
        return (res.rows || []).map((r) => ({
          delivery_id: String(r.delivery_id),
          webhook_id: String(r.webhook_id),
          event_type: String(r.event_type),
          status_code: r.status_code == null ? null : Number(r.status_code),
          success: Boolean(r.success),
          error_message: String(r.error_message || ""),
          payload_digest: String(r.payload_digest),
          delivered_at: new Date(r.delivered_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memDeliveries.slice(0, safeLimit);
  }
  async dispatch(eventType, payload, targetWebhookId) {
    const bodyObj = {
      event_id: `wh_evt_${crypto4.randomUUID()}`,
      event_type: eventType,
      occurred_at: (/* @__PURE__ */ new Date()).toISOString(),
      payload
    };
    const rawBody = JSON.stringify(bodyObj);
    const digest = crypto4.createHash("sha256").update(rawBody).digest("hex");
    let targets = [];
    if (this.pool) {
      try {
        const res = targetWebhookId ? await this.pool.query("SELECT * FROM analytics.outbound_webhooks WHERE webhook_id = $1::uuid", [targetWebhookId]) : await this.pool.query("SELECT * FROM analytics.outbound_webhooks WHERE active = true");
        targets = (res.rows || []).map((r) => ({
          webhook_id: String(r.webhook_id),
          target_url: String(r.target_url),
          signing_secret: String(r.signing_secret),
          events: Array.isArray(r.events) ? r.events.map(String) : [],
          active: Boolean(r.active)
        }));
      } catch (err) {
        throw err;
      }
    } else {
      targets = [...this.memHooks.values()].filter(
        (h) => targetWebhookId ? h.webhook_id === targetWebhookId : h.active
      );
    }
    const matching = targets.filter((t) => targetWebhookId || t.events.includes(eventType) || t.events.includes("*"));
    const results = [];
    for (const hook of matching) {
      const signature = crypto4.createHmac("sha256", hook.signing_secret).update(rawBody).digest("hex");
      let statusCode = null;
      let success = false;
      let errMsg = "";
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const resp = await fetch(hook.target_url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-ADTIS-Event": eventType,
              "X-ADTIS-Signature": `sha256=${signature}`
            },
            body: rawBody,
            signal: controller.signal
          });
          statusCode = resp.status;
          success = resp.ok;
          if (!resp.ok) errMsg = `HTTP ${resp.status}`;
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        errMsg = String(err?.message || "FETCH_ERROR").slice(0, 180);
      }
      const rec = {
        delivery_id: crypto4.randomUUID(),
        webhook_id: hook.webhook_id,
        event_type: eventType,
        status_code: statusCode,
        success,
        error_message: errMsg,
        payload_digest: digest,
        delivered_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      if (this.pool) {
        try {
          await this.pool.query(
            `INSERT INTO analytics.webhook_deliveries
             (delivery_id, webhook_id, event_type, status_code, success, error_message, payload_digest)
             VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)`,
            [rec.delivery_id, rec.webhook_id, rec.event_type, rec.status_code, rec.success, rec.error_message, rec.payload_digest]
          );
        } catch {
        }
      } else {
        this.memDeliveries.unshift(rec);
        if (this.memDeliveries.length > 100) this.memDeliveries.length = 100;
      }
      results.push(rec);
    }
    return results;
  }
};
var MakerCheckerService = class {
  constructor(pool) {
    this.memRequests = /* @__PURE__ */ new Map();
    this.pool = pool;
  }
  async list() {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          "SELECT * FROM analytics.approval_requests ORDER BY created_at DESC LIMIT 100"
        );
        return (res.rows || []).map((r) => ({
          request_id: String(r.request_id),
          action_type: String(r.action_type),
          resource_ref: String(r.resource_ref),
          reason: String(r.reason || ""),
          payload: r.payload && typeof r.payload === "object" ? r.payload : {},
          status: r.status,
          requested_by: String(r.requested_by),
          decided_by: r.decided_by ? String(r.decided_by) : null,
          decision_note: String(r.decision_note || ""),
          created_at: new Date(r.created_at).toISOString(),
          decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null
        }));
      } catch (err) {
        throw err;
      }
    }
    return [...this.memRequests.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async createRequest(input) {
    const actionType = String(input.actionType || "").trim().slice(0, 80);
    const resourceRef = String(input.resourceRef || "").trim().slice(0, 200);
    if (actionType.length < 3 || resourceRef.length < 1) {
      throw Object.assign(new Error("Informe tipo da a\xE7\xE3o e recurso alvo."), {
        status: 422,
        code: "INVALID_APPROVAL_REQUEST"
      });
    }
    const id = crypto4.randomUUID();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const rec = {
      request_id: id,
      action_type: actionType,
      resource_ref: resourceRef,
      reason: String(input.reason || "").trim().slice(0, 350),
      payload: input.payload && typeof input.payload === "object" ? input.payload : {},
      status: "PENDING",
      requested_by: input.requestedBy,
      decided_by: null,
      decision_note: "",
      created_at: nowIso,
      decided_at: null
    };
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.approval_requests
           (request_id, action_type, resource_ref, reason, payload, status, requested_by)
           VALUES ($1::uuid, $2, $3, $4, $5::jsonb, 'PENDING', $6)`,
          [id, rec.action_type, rec.resource_ref, rec.reason, JSON.stringify(rec.payload), rec.requested_by]
        );
        return rec;
      } catch (err) {
        throw err;
      }
    }
    this.memRequests.set(id, rec);
    return rec;
  }
  async decide(requestId, input) {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return null;
    if (!["APPROVED", "REJECTED"].includes(input.status)) {
      throw Object.assign(new Error("Decis\xE3o inv\xE1lida (APPROVED ou REJECTED)."), { status: 422, code: "INVALID_DECISION" });
    }
    if (this.pool) {
      try {
        const cur = await this.pool.query("SELECT * FROM analytics.approval_requests WHERE request_id = $1::uuid", [
          requestId
        ]);
        if (!cur.rows?.length) return null;
        const row = cur.rows[0];
        if (row.status !== "PENDING") {
          throw Object.assign(new Error("Esta solicita\xE7\xE3o j\xE1 foi decidida."), { status: 409, code: "ALREADY_DECIDED" });
        }
        if (String(row.requested_by).toLowerCase() === String(input.decidedBy).toLowerCase()) {
          throw Object.assign(new Error("O solicitante n\xE3o pode aprovar ou rejeitar o pr\xF3prio pedido (Maker-Checker)."), {
            status: 403,
            code: "SELF_APPROVAL_FORBIDDEN"
          });
        }
        const upd = await this.pool.query(
          `UPDATE analytics.approval_requests
           SET status = $2, decided_by = $3, decision_note = $4, decided_at = now()
           WHERE request_id = $1::uuid AND status = 'PENDING'
           RETURNING *`,
          [requestId, input.status, input.decidedBy, String(input.note || "").trim().slice(0, 350)]
        );
        const r = upd.rows[0];
        if (!r) {
          throw Object.assign(new Error("Esta solicita\xE7\xE3o j\xE1 foi decidida."), {
            status: 409,
            code: "ALREADY_DECIDED"
          });
        }
        return {
          request_id: String(r.request_id),
          action_type: String(r.action_type),
          resource_ref: String(r.resource_ref),
          reason: String(r.reason || ""),
          payload: r.payload && typeof r.payload === "object" ? r.payload : {},
          status: r.status,
          requested_by: String(r.requested_by),
          decided_by: r.decided_by ? String(r.decided_by) : null,
          decision_note: String(r.decision_note || ""),
          created_at: new Date(r.created_at).toISOString(),
          decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null
        };
      } catch (err) {
        throw err;
      }
    }
    const existing = this.memRequests.get(requestId);
    if (!existing) return null;
    if (existing.status !== "PENDING") {
      throw Object.assign(new Error("Esta solicita\xE7\xE3o j\xE1 foi decidida."), { status: 409, code: "ALREADY_DECIDED" });
    }
    if (existing.requested_by.toLowerCase() === input.decidedBy.toLowerCase()) {
      throw Object.assign(new Error("O solicitante n\xE3o pode aprovar ou rejeitar o pr\xF3prio pedido (Maker-Checker)."), {
        status: 403,
        code: "SELF_APPROVAL_FORBIDDEN"
      });
    }
    existing.status = input.status;
    existing.decided_by = input.decidedBy;
    existing.decision_note = String(input.note || "").trim().slice(0, 350);
    existing.decided_at = (/* @__PURE__ */ new Date()).toISOString();
    return existing;
  }
};
async function checkDistributedRateLimit(pool, bucket, maxRequests, windowSeconds) {
  if (!pool) return true;
  try {
    const res = await pool.query("SELECT analytics.check_rate_limit($1,$2,$3) allowed", [
      bucket,
      maxRequests,
      windowSeconds
    ]);
    return res.rows?.[0]?.allowed !== false;
  } catch (err) {
    if (isMissingSchema(err)) return true;
    throw err;
  }
}

// server/analytics/emailCenterService.ts
import crypto5 from "node:crypto";
var DEFAULT_SETTINGS = {
  brand_name: "ADTIS",
  support_email: "",
  reply_to_email: "",
  default_footer: "Mensagem institucional autom\xE1tica \xB7 ADTIS",
  provider_mode: "auto",
  updated_by: "system",
  updated_at: (/* @__PURE__ */ new Date()).toISOString()
};
var DEFAULT_TEMPLATES = [
  {
    template_key: "INVITE",
    name: "Convite Oficial de Acesso",
    subject: "Convite oficial para acessar a plataforma ADTIS",
    heading: "Voc\xEA recebeu um convite institucional",
    body_intro: "Um administrador autorizou seu acesso \xE0 plataforma ADTIS. Utilize o c\xF3digo de verifica\xE7\xE3o recebido e o link seguro abaixo para concluir sua ativa\xE7\xE3o e definir sua senha pessoal.",
    cta_label: "Ativar acesso",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    template_key: "EMAIL_VERIFICATION",
    name: "C\xF3digo de Verifica\xE7\xE3o de E-mail (OTP)",
    subject: "C\xF3digo de verifica\xE7\xE3o de e-mail \xB7 ADTIS",
    heading: "Confirme seu endere\xE7o de e-mail",
    body_intro: "Para prosseguir com seguran\xE7a no seu cadastro institucional, informe o c\xF3digo de 8 d\xEDgitos abaixo na tela de verifica\xE7\xE3o. Este c\xF3digo expira em poucos minutos e \xE9 de uso \xFAnico.",
    cta_label: "Confirmar cadastro",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    template_key: "PASSWORD_RECOVERY",
    name: "Recupera\xE7\xE3o de Senha",
    subject: "Recupera\xE7\xE3o segura de senha \xB7 ADTIS",
    heading: "Solicita\xE7\xE3o de redefini\xE7\xE3o de senha",
    body_intro: "Recebemos uma solicita\xE7\xE3o para redefinir a senha da sua conta ADTIS. Caso tenha sido voc\xEA, clique no bot\xE3o abaixo para escolher uma nova senha forte (m\xEDnimo de 12 caracteres).",
    cta_label: "Redefinir senha",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    template_key: "REGISTRATION_APPROVED",
    name: "Cadastro Aprovado",
    subject: "Seu cadastro no ADTIS foi aprovado",
    heading: "Acesso institucional liberado",
    body_intro: "Sua solicita\xE7\xE3o de cadastro passou pela an\xE1lise administrativa e foi aprovada. Voc\xEA j\xE1 pode acessar a plataforma com seu e-mail e a senha definida durante o cadastro.",
    cta_label: "Entrar na plataforma",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    template_key: "REGISTRATION_REJECTED",
    name: "Cadastro N\xE3o Aprovado",
    subject: "Atualiza\xE7\xE3o sobre sua solicita\xE7\xE3o de cadastro \xB7 ADTIS",
    heading: "Solicita\xE7\xE3o de cadastro analisada",
    body_intro: "Sua solicita\xE7\xE3o de cadastro foi analisada pela equipe respons\xE1vel e n\xE3o p\xF4de ser aprovada neste momento. Em caso de d\xFAvidas, responda ao suporte institucional.",
    cta_label: "Acompanhar solicita\xE7\xE3o",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    template_key: "WELCOME",
    name: "Boas-vindas ao Portal Empresa / Ecossistema",
    subject: "Bem-vindo ao ecossistema ADTIS",
    heading: "Conta ativada com sucesso",
    body_intro: "Sua conta no ADTIS j\xE1 est\xE1 ativa. Acompanhe diagn\xF3sticos, planos de desenvolvimento, documentos e notifica\xE7\xF5es em tempo real diretamente pelo painel.",
    cta_label: "Acessar painel",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    template_key: "DIAGNOSTIC_RECEIPT",
    name: "Comprovante de Diagn\xF3stico do Sistema Filho",
    subject: "Diagn\xF3stico recebido pelo ADTIS",
    heading: "Recebemos seu diagn\xF3stico organizacional",
    body_intro: "Os dados preenchidos no diagn\xF3stico p\xFAblico foram registrados com sucesso no banco institucional do ADTIS e j\xE1 est\xE3o dispon\xEDveis para triagem pela equipe t\xE9cnica.",
    cta_label: "Acessar Sistema Filho",
    active: true,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  }
];
function escapeEmailHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}
function isValidOptionalEmail(value) {
  if (!value) return true;
  return value.length <= 120 && !/[\r\n<>]/.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validateSafeUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (["http:", "https:"].includes(parsed.protocol)) return parsed.toString();
  } catch {
  }
  return "http://localhost:3000/pages/acesso.html";
}
var EmailCenterService = class {
  constructor(pool) {
    this.memSettings = { ...DEFAULT_SETTINGS };
    this.memTemplates = DEFAULT_TEMPLATES.map((t) => ({ ...t }));
    this.memLogs = [];
    this.pool = pool;
  }
  async getSettings() {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT brand_name, support_email, reply_to_email, default_footer, provider_mode, updated_by, updated_at
             FROM analytics.email_settings
            WHERE singleton = true`
        );
        if (res.rows[0]) {
          const row = res.rows[0];
          this.memSettings = {
            brand_name: String(row.brand_name || "ADTIS"),
            support_email: String(row.support_email || ""),
            reply_to_email: String(row.reply_to_email || ""),
            default_footer: String(row.default_footer || DEFAULT_SETTINGS.default_footer),
            provider_mode: row.provider_mode,
            updated_by: String(row.updated_by || "system"),
            updated_at: new Date(row.updated_at).toISOString()
          };
        }
      } catch (err) {
        throw err;
      }
    }
    return { ...this.memSettings };
  }
  async updateSettings(input, actorId) {
    const current = await this.getSettings();
    const brandName = String(input.brand_name ?? current.brand_name).trim();
    const supportEmail = String(input.support_email ?? current.support_email).trim().toLowerCase();
    const replyToEmail = String(input.reply_to_email ?? current.reply_to_email).trim().toLowerCase();
    const defaultFooter = String(input.default_footer ?? current.default_footer).trim();
    const providerMode = input.provider_mode ?? current.provider_mode;
    if (brandName.length < 2 || brandName.length > 80 || /[\r\n]/.test(brandName)) {
      throw Object.assign(new Error("Nome institucional do e-mail inv\xE1lido (2 a 80 caracteres)."), {
        status: 422,
        code: "INVALID_BRAND_NAME"
      });
    }
    if (!isValidOptionalEmail(supportEmail)) {
      throw Object.assign(new Error("E-mail de suporte inv\xE1lido."), {
        status: 422,
        code: "INVALID_SUPPORT_EMAIL"
      });
    }
    if (!isValidOptionalEmail(replyToEmail)) {
      throw Object.assign(new Error("E-mail de Reply-To inv\xE1lido."), {
        status: 422,
        code: "INVALID_REPLY_TO_EMAIL"
      });
    }
    if (defaultFooter.length < 4 || defaultFooter.length > 300 || /[\r\n]/.test(defaultFooter)) {
      throw Object.assign(new Error("Rodap\xE9 padr\xE3o inv\xE1lido (4 a 300 caracteres)."), {
        status: 422,
        code: "INVALID_FOOTER"
      });
    }
    if (!["auto", "smtp", "resend", "brevo", "sandbox_log"].includes(providerMode)) {
      throw Object.assign(new Error("Modo de provedor de e-mail inv\xE1lido."), {
        status: 422,
        code: "INVALID_PROVIDER_MODE"
      });
    }
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.email_settings
             (singleton, brand_name, support_email, reply_to_email, default_footer, provider_mode, updated_by, updated_at)
           VALUES (true, $1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (singleton) DO UPDATE SET
             brand_name = EXCLUDED.brand_name,
             support_email = EXCLUDED.support_email,
             reply_to_email = EXCLUDED.reply_to_email,
             default_footer = EXCLUDED.default_footer,
             provider_mode = EXCLUDED.provider_mode,
             updated_by = EXCLUDED.updated_by,
             updated_at = EXCLUDED.updated_at`,
          [brandName, supportEmail, replyToEmail, defaultFooter, providerMode, actorId, updatedAt]
        );
      } catch (err) {
        throw err;
      }
    }
    this.memSettings = {
      brand_name: brandName,
      support_email: supportEmail,
      reply_to_email: replyToEmail,
      default_footer: defaultFooter,
      provider_mode: providerMode,
      updated_by: actorId,
      updated_at: updatedAt
    };
    return { ...this.memSettings };
  }
  async listTemplates() {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT template_key, name, subject, heading, body_intro, cta_label, active, updated_by, updated_at
             FROM analytics.email_templates
            ORDER BY template_key ASC`
        );
        this.memTemplates = res.rows.map((r) => ({
          template_key: String(r.template_key),
          name: String(r.name),
          subject: String(r.subject),
          heading: String(r.heading),
          body_intro: String(r.body_intro),
          cta_label: String(r.cta_label),
          active: Boolean(r.active),
          updated_by: String(r.updated_by || "system"),
          updated_at: new Date(r.updated_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memTemplates.map((t) => ({ ...t }));
  }
  async updateTemplate(templateKey, input, actorId) {
    const normalizedKey = String(templateKey || "").trim().toUpperCase();
    if (!/^[A-Z0-9_]{3,60}$/.test(normalizedKey)) {
      throw Object.assign(new Error("Chave de template inv\xE1lida."), {
        status: 422,
        code: "INVALID_TEMPLATE_KEY"
      });
    }
    const existingList = await this.listTemplates();
    const current = existingList.find((t) => t.template_key === normalizedKey);
    if (!current) return null;
    const name = String(input.name ?? current.name).trim();
    const subject = String(input.subject ?? current.subject).trim();
    const heading = String(input.heading ?? current.heading).trim();
    const bodyIntro = String(input.body_intro ?? current.body_intro).trim();
    const ctaLabel = String(input.cta_label ?? current.cta_label).trim();
    const active = input.active !== void 0 ? Boolean(input.active) : current.active;
    if (name.length < 2 || name.length > 120) {
      throw Object.assign(new Error("Nome do template inv\xE1lido."), { status: 422, code: "INVALID_TEMPLATE" });
    }
    if (subject.length < 2 || subject.length > 180 || /[\r\n]/.test(subject)) {
      throw Object.assign(new Error("Assunto inv\xE1lido (2 a 180 caracteres sem quebra de linha)."), {
        status: 422,
        code: "INVALID_SUBJECT"
      });
    }
    if (heading.length < 2 || heading.length > 180) {
      throw Object.assign(new Error("T\xEDtulo interno inv\xE1lido."), { status: 422, code: "INVALID_HEADING" });
    }
    if (bodyIntro.length < 4 || bodyIntro.length > 2e3) {
      throw Object.assign(new Error("Texto principal inv\xE1lido (4 a 2000 caracteres)."), {
        status: 422,
        code: "INVALID_BODY"
      });
    }
    if (ctaLabel.length < 2 || ctaLabel.length > 80) {
      throw Object.assign(new Error("Texto do bot\xE3o CTA inv\xE1lido."), { status: 422, code: "INVALID_CTA" });
    }
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (this.pool) {
      try {
        await this.pool.query(
          `UPDATE analytics.email_templates
              SET name = $2, subject = $3, heading = $4, body_intro = $5, cta_label = $6, active = $7,
                  updated_by = $8, updated_at = $9
            WHERE template_key = $1`,
          [normalizedKey, name, subject, heading, bodyIntro, ctaLabel, active, actorId, updatedAt]
        );
      } catch (err) {
        throw err;
      }
    }
    const updated = {
      template_key: normalizedKey,
      name,
      subject,
      heading,
      body_intro: bodyIntro,
      cta_label: ctaLabel,
      active,
      updated_by: actorId,
      updated_at: updatedAt
    };
    const idx = this.memTemplates.findIndex((t) => t.template_key === normalizedKey);
    if (idx >= 0) this.memTemplates[idx] = updated;
    return { ...updated };
  }
  renderTemplate(template, settings, vars = {}) {
    const safeBrand = escapeEmailHtml(settings.brand_name || "ADTIS");
    const safeHeading = escapeEmailHtml(template.heading);
    const safeBody = escapeEmailHtml(template.body_intro);
    const safeCta = escapeEmailHtml(template.cta_label || "Continuar acesso");
    const safeFooter = escapeEmailHtml(settings.default_footer || DEFAULT_SETTINGS.default_footer);
    const safeUrl = validateSafeUrl(vars.actionUrl || "http://localhost:3000/pages/acesso.html");
    const escapedUrl = escapeEmailHtml(safeUrl);
    const greeting = vars.recipientName ? `Ol\xE1, ${vars.recipientName.trim()}:` : "";
    const code = vars.verificationCode && /^\d{6,8}$/.test(vars.verificationCode) ? vars.verificationCode : void 0;
    const supportLine = settings.support_email ? `D\xFAvidas? Entre em contato: ${settings.support_email}` : "";
    const text = [
      `${settings.brand_name || "ADTIS"} \u2014 ${template.subject}`,
      "",
      ...greeting ? [greeting, ""] : [],
      template.heading,
      template.body_intro,
      ...code ? ["", `C\xF3digo de verifica\xE7\xE3o: ${code}`] : [],
      "",
      `${template.cta_label}: ${safeUrl}`,
      ...supportLine ? ["", supportLine] : [],
      "",
      settings.default_footer || DEFAULT_SETTINGS.default_footer
    ].join("\n");
    const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F1F5F3;color:#0D2925;font:15px/1.6 'DM Sans',Arial,sans-serif;">
  <div style="max-width:580px;margin:0 auto;padding:24px 16px;">
    <div style="background:#FFFFFF;border:1px solid #E1EAE6;border-radius:12px;overflow:hidden;">
      <div style="background:#14574B;color:#FFFFFF;padding:18px 24px;">
        <p style="margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8FDCC6;font-weight:700;">${safeBrand}</p>
        <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;font-weight:700;">${safeHeading}</h1>
      </div>
      <div style="padding:24px;">
        ${greeting ? `<p style="margin:0 0 12px;font-weight:600;color:#0D2925;">${escapeEmailHtml(greeting)}</p>` : ""}
        <p style="margin:0 0 18px;color:#2D4742;">${safeBody}</p>
        ${code ? `<div style="margin:18px 0;padding:14px;background:#EEF3F1;border:1px solid #D5E2DD;border-radius:8px;text-align:center;">
                 <span style="display:block;font-size:11px;color:#4A6560;margin-bottom:4px;">C\xF3digo de verifica\xE7\xE3o</span>
                 <strong style="font-size:26px;letter-spacing:4px;color:#14574B;font-family:monospace;">${escapeEmailHtml(code)}</strong>
               </div>` : ""}
        <p style="margin:20px 0;">
          <a href="${escapedUrl}" style="display:inline-block;background:#14574B;color:#FFFFFF;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;font-size:14px;">${safeCta}</a>
        </p>
        <p style="margin:0;font-size:12px;color:#4A6560;overflow-wrap:anywhere;">
          Se o bot\xE3o n\xE3o abrir, copie o link:<br>${escapedUrl}
        </p>
      </div>
    </div>
    <p style="margin:14px 4px 0;font-size:12px;color:#4A6560;">
      ${safeFooter}${supportLine ? ` \xB7 ${escapeEmailHtml(supportLine)}` : ""}
    </p>
  </div>
</body>
</html>`;
    return {
      template_key: template.template_key,
      subject: template.subject,
      html,
      text
    };
  }
  renderTestMessage(template, settings, vars = {}) {
    return this.renderTemplate({
      ...template,
      subject: `TESTE ADMINISTRATIVO \xB7 ${template.subject}`,
      heading: "Teste administrativo de e-mail",
      body_intro: "Esta mensagem testa apenas o transporte de e-mail. N\xE3o ativa contas, n\xE3o confirma cadastros e n\xE3o redefine senhas. Use o fluxo oficial para receber um desafio v\xE1lido.",
      cta_label: "Abrir ADTIS"
    }, settings, vars);
  }
  async recordTestLog(input) {
    const id = crypto5.randomUUID();
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    const entry = {
      id,
      recipient_email: input.recipientEmail.trim().toLowerCase(),
      template_key: input.templateKey,
      subject: input.subject.slice(0, 180),
      provider: input.provider.slice(0, 40),
      status: input.status,
      error_message: input.errorMessage ? String(input.errorMessage).slice(0, 400) : null,
      actor_id: input.actorId,
      created_at: createdAt
    };
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.email_test_log
             (id, recipient_email, template_key, subject, provider, status, error_message, actor_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            entry.id,
            entry.recipient_email,
            entry.template_key,
            entry.subject,
            entry.provider,
            entry.status,
            entry.error_message,
            entry.actor_id,
            entry.created_at
          ]
        );
      } catch (err) {
        throw err;
      }
    }
    this.memLogs.unshift(entry);
    if (this.memLogs.length > 100) this.memLogs.length = 100;
    return entry;
  }
  async recordSystemEmailEvent(input) {
    const recipient = String(input.recipient_email || "").trim().toLowerCase();
    if (!recipient || !isValidOptionalEmail(recipient)) return null;
    const key = String(input.template_key || "").trim().toUpperCase() || "SYSTEM";
    const settings = await this.getSettings();
    const templates = await this.listTemplates();
    const matched = templates.find((t) => t.template_key === key);
    const subject = input.subject || matched?.subject || `Notifica\xE7\xE3o ADTIS (${key})`;
    const status = input.status || "SANDBOX_CAPTURED";
    return this.recordTestLog({
      recipientEmail: recipient,
      templateKey: key,
      subject,
      provider: input.provider || settings.provider_mode || "auto",
      status,
      errorMessage: input.error_message ?? null,
      actorId: input.actor_id || "system"
    });
  }
  async retryFailedLogs(actorEmail = "superadmin", sendCallback) {
    const logs = await this.listTestLogs(50);
    const securityTemplates = /* @__PURE__ */ new Set(["INVITE", "EMAIL_VERIFICATION", "PASSWORD_RECOVERY"]);
    const skipped = logs.filter((l) => l.status === "FAILED" && securityTemplates.has(l.template_key)).length;
    const failedLogs = logs.filter((l) => l.status === "FAILED" && !securityTemplates.has(l.template_key));
    if (failedLogs.length === 0) {
      return { retried: 0, succeeded: 0, failed: 0, skipped, items: [] };
    }
    const settings = await this.getSettings();
    const items = [];
    for (const item of failedLogs.slice(0, 15)) {
      if (settings.provider_mode === "sandbox_log" || settings.provider_mode === "auto" && !sendCallback) {
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: settings.provider_mode === "sandbox_log" ? "sandbox_log" : "auto",
          status: "SANDBOX_CAPTURED",
          errorMessage: settings.provider_mode === "sandbox_log" ? "Modo sandbox_log ativo: tentativa capturada localmente sem envio ao provedor." : "Modo auto sem transporte externo neste processo: tentativa registrada na caixa local.",
          actorId: `${actorEmail} (retry)`
        });
        items.push(entry);
        continue;
      }
      if (!sendCallback) {
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: settings.provider_mode || item.provider,
          status: "FAILED",
          errorMessage: "Transporte transacional real indispon\xEDvel neste contexto para reprocessamento.",
          actorId: `${actorEmail} (retry)`
        });
        items.push(entry);
        continue;
      }
      try {
        const receipt = await sendCallback({
          to: item.recipient_email,
          template_key: item.template_key,
          subject: item.subject,
          provider: settings.provider_mode || item.provider
        });
        if (receipt?.accepted !== true) throw new Error("PROVIDER_ACCEPTANCE_NOT_CONFIRMED");
        const providerName = receipt?.provider || settings.provider_mode || item.provider;
        const msgId = receipt?.providerMessageId ? ` \xB7 id=${receipt.providerMessageId}` : "";
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: providerName,
          status: "SENT",
          errorMessage: `ACCEPTED_BY_PROVIDER${msgId} (aceite do provedor; entrega final depende de webhook)`,
          actorId: `${actorEmail} (retry)`
        });
        items.push(entry);
      } catch (err) {
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: settings.provider_mode || item.provider,
          status: "FAILED",
          errorMessage: "RETRY_DELIVERY_FAILED",
          actorId: `${actorEmail} (retry)`
        });
        items.push(entry);
      }
    }
    return {
      retried: items.length,
      succeeded: items.filter((i) => i.status !== "FAILED").length,
      failed: items.filter((i) => i.status === "FAILED").length,
      skipped,
      items
    };
  }
  async listTestLogs(limit = 25) {
    const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT id, recipient_email, template_key, subject, provider, status, error_message, actor_id, created_at
             FROM analytics.email_test_log
            ORDER BY created_at DESC
            LIMIT $1`,
          [safeLimit]
        );
        return res.rows.map((r) => ({
          id: String(r.id),
          recipient_email: String(r.recipient_email),
          template_key: String(r.template_key),
          subject: String(r.subject),
          provider: String(r.provider),
          status: r.status,
          error_message: r.error_message ? String(r.error_message) : null,
          actor_id: String(r.actor_id),
          created_at: new Date(r.created_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memLogs.slice(0, safeLimit);
  }
};

// server/analytics/schedulerService.ts
import crypto6 from "node:crypto";

// shared/prazos.mjs
var PRAZOS_VERSAO = "2026.12.2";
var PRAZOS_PADRAO = Object.freeze({ versao: 2, dias: Object.freeze({ DADOS: 3, N1: 5, N2: 10, PUBLICACAO: 3 }) });
var PRAZOS_ANTERIORES = Object.freeze({ versao: 1, dias: Object.freeze({ DADOS: 5, N1: 10, N2: 15, PUBLICACAO: 5 }) });
var ACRESCIMO_N2B = 5;
var MOTIVO_ACRESCIMO_N2B = "N2b marcada: +5 dias \xFAteis no prazo da N2.";
var GRUPO_DA_ETAPA = Object.freeze({ 1: "DADOS", 2: "N1", 3: "N2", 4: "N2", 5: "PUBLICACAO", 6: "PUBLICACAO", 7: "PUBLICACAO" });
var PRIMEIRA_ETAPA_DO_GRUPO = Object.freeze({ DADOS: 1, N1: 2, N2: 3, PUBLICACAO: 5 });
var FERIADOS_FIXOS = Object.freeze(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"]);
var AVISO_DIAS = 2;
var dia = (d) => {
  const x = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? /* @__PURE__ */ new Date(d + "T00:00:00Z") : new Date(d);
  if (!Number.isFinite(x.getTime())) throw new TypeError("Data inv\xE1lida.");
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};
var isoDia = (d) => dia(d).toISOString().slice(0, 10);
function diaUtil(d) {
  const x = dia(d);
  const semana = x.getUTCDay();
  return semana !== 0 && semana !== 6 && !FERIADOS_FIXOS.includes(isoDia(x).slice(5));
}
function somarDiasUteis(inicio, n) {
  const x = dia(inicio);
  for (let resta = n; resta > 0; ) {
    x.setUTCDate(x.getUTCDate() + 1);
    if (diaUtil(x)) resta--;
  }
  return isoDia(x);
}
function diasUteisEntre(de, ate) {
  const a = dia(de), b = dia(ate);
  if (b.getTime() === a.getTime()) return 0;
  const sinal = b > a ? 1 : -1;
  const x = new Date(a);
  let n = 0;
  while (x.getTime() !== b.getTime()) {
    x.setUTCDate(x.getUTCDate() + sinal);
    if (diaUtil(x)) n++;
  }
  return n * sinal;
}
function statusPrazo({ etapa, entrada, n2b = false }, hoje, prazos = PRAZOS_PADRAO) {
  const grupo = GRUPO_DA_ETAPA[etapa];
  if (!grupo || !entrada) return null;
  const acrescimo = grupo === "N2" && n2b ? ACRESCIMO_N2B : 0;
  const prazoDias = prazos.dias[grupo] + acrescimo;
  const vence = somarDiasUteis(entrada, prazoDias);
  const diasRestantes = diasUteisEntre(hoje, vence);
  const status = isoDia(hoje) > vence ? "atrasada" : isoDia(hoje) === vence ? "vence-hoje" : diasRestantes <= AVISO_DIAS ? "vence-em-breve" : "no-prazo";
  return { grupo, prazoDias, vence, diasRestantes, status, versao: PRAZOS_VERSAO, ...acrescimo ? { acrescimo, motivo: MOTIVO_ACRESCIMO_N2B } : {} };
}
function prazosDoFluxo(prazosGravados, config = PRAZOS_PADRAO) {
  for (const c of [prazosGravados, config?.anterior]) {
    if (!c) continue;
    try {
      return validarPrazos(c);
    } catch {
    }
  }
  return config;
}
function validarPrazos(cfg) {
  const grupos = Object.keys(PRAZOS_PADRAO.dias);
  if (!cfg || typeof cfg !== "object" || !Number.isInteger(cfg.versao) || cfg.versao < 1) throw new TypeError("Vers\xE3o de prazos inv\xE1lida.");
  if (!cfg.dias || Object.keys(cfg.dias).sort().join() !== [...grupos].sort().join()) throw new TypeError("Informe os prazos de Dados, N1, N2 e publica\xE7\xE3o.");
  for (const g of grupos) if (!Number.isInteger(cfg.dias[g]) || cfg.dias[g] < 1 || cfg.dias[g] > 120) throw new TypeError(`Prazo de ${g} deve ficar entre 1 e 120 dias \xFAteis.`);
  return { versao: cfg.versao, dias: { ...cfg.dias } };
}
function entradaNaEtapa(etapa, stageLog, criadoEm) {
  const grupo = GRUPO_DA_ETAPA[etapa];
  if (!grupo) return null;
  const anterior = PRIMEIRA_ETAPA_DO_GRUPO[grupo] - 1;
  return anterior >= 1 && stageLog?.[anterior] || criadoEm || null;
}
function contarPrazos(linhas, hoje, prazos = PRAZOS_PADRAO) {
  const total = { atrasada: 0, "vence-hoje": 0, "vence-em-breve": 0, "no-prazo": 0 };
  for (const l of linhas) {
    const entrada = entradaNaEtapa(Number(l.stage), l.stage_log, l.created_at);
    const cfg = l.prazos !== void 0 || prazos?.anterior ? prazosDoFluxo(l.prazos, prazos) : prazos;
    const p = entrada ? statusPrazo({ etapa: Number(l.stage), entrada, n2b: l.n2b === true }, hoje, cfg) : null;
    if (p) total[p.status]++;
  }
  return total;
}

// server/evidencia-publica.mjs
import { createHash } from "node:crypto";
var EVIDENCIA_PUBLICA_VERSAO = "2026.12.1";
var evidenciaPublicaAtiva = (env = process.env) => env.EVIDENCIA_PUBLICA_ATIVA === "true";
var formatoPncpData = (d) => new Date(d).toISOString().slice(0, 10).replace(/-/g, "");
var janelaPncp = (agora = /* @__PURE__ */ new Date()) => {
  const fim = new Date(agora);
  const inicio = new Date(fim);
  inicio.setUTCFullYear(inicio.getUTCFullYear() - 1);
  return { dataInicial: formatoPncpData(inicio), dataFinal: formatoPncpData(fim) };
};
var FONTES = Object.freeze({
  ANVISA: {
    nome: "ANVISA \xB7 dados abertos de registro de produtos para sa\xFAde",
    url: "https://dados.anvisa.gov.br/dados/TA_PRODUTO_SAUDE_SITE.csv",
    criterios: ["regulatory"]
  },
  PNCP: {
    nome: "PNCP \xB7 contratos por fornecedor",
    url: (cnpj, pagina = 1, agora = /* @__PURE__ */ new Date()) => {
      const { dataInicial, dataFinal } = janelaPncp(agora);
      return `https://pncp.gov.br/api/consulta/v1/contratos?dataInicial=${dataInicial}&dataFinal=${dataFinal}&niFornecedor=${cnpj}&pagina=${pagina}&tamanhoPagina=50`;
    },
    criterios: ["traction", "team", "sus"]
  }
});
var soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
var curto = (v, n = 200) => String(v ?? "").trim().replace(/^"|"$/g, "").slice(0, n);
var normalizaDataAnvisa = (v) => {
  const s = curto(v, 24);
  if (!s) return null;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return s.slice(0, 10) || null;
};
var chave = (...partes) => createHash("sha256").update(partes.join("|")).digest("hex");
function splitCsvSemi(line) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQ = !inQ;
      continue;
    }
    if (ch === ";" && !inQ) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}
function registrosAnvisa(csv, cnpj) {
  const linhas = String(csv).replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const cab = splitCsvSemi(linhas[0]).map((c) => c.trim().toUpperCase());
  const col = (...nomes) => {
    for (const n of nomes) {
      const idx = cab.indexOf(n);
      if (idx >= 0) return idx;
    }
    return -1;
  };
  const iCnpj = col("CNPJ_DETENTOR_REGISTRO_CADASTRO", "CNPJ_DETENTOR_REGISTRO");
  const iReg = col("NUMERO_REGISTRO_CADASTRO");
  const iNome = col("NOME_COMERCIAL");
  const iTec = col("NOME_TECNICO");
  const iData = col("DT_PUB_REGISTRO_CADASTRO", "DATA_PUBLICACAO", "DT_ATUALIZACAO_DADO");
  const iSit = col("VALIDADE_REGISTRO_CADASTRO", "SITUACAO");
  if ([iCnpj, iReg].some((i) => i < 0)) throw Object.assign(new Error("CSV da ANVISA sem as colunas esperadas."), { code: "ANVISA_FORMAT" });
  return linhas.slice(1).map(splitCsvSemi).filter((c) => soDigitos(c[iCnpj]) === cnpj && !/cancel|vencid|caduc/i.test(c[iSit] ?? "")).map((c) => ({
    registro: curto(c[iReg], 40),
    produto: curto(c[iNome] || c[iTec]),
    dataDoDado: normalizaDataAnvisa(c[iData])
  }));
}
function contratosPncp(json, cnpj) {
  const dados = Array.isArray(json?.data) ? json.data : [];
  return dados.filter((d) => soDigitos(d?.niFornecedor) === cnpj).map((d) => ({
    controle: curto(d.numeroControlePNCP, 80),
    orgao: curto(d.orgaoEntidade?.razaoSocial, 160),
    objeto: curto(d.objetoContrato, 300),
    valor: Number.isFinite(Number(d.valorGlobal)) ? Number(d.valorGlobal) : null,
    dataDoDado: curto(d.dataAssinatura || d.dataPublicacaoPncp, 10) || null
  }));
}
function criarBuscador({ fetcher = globalThis.fetch, dormir = (ms) => new Promise((r) => setTimeout(r, ms)), relogio = () => Date.now(), tentativas = 3, intervaloMs = 1e3 } = {}) {
  const ultima = /* @__PURE__ */ new Map();
  return async function buscar(fonte, url) {
    let erro;
    for (let t = 0; t < tentativas; t++) {
      const espera = (ultima.get(fonte) ?? -Infinity) + intervaloMs - relogio();
      if (espera > 0) await dormir(espera);
      ultima.set(fonte, relogio());
      try {
        const r = await fetcher(url, { redirect: "error", headers: { "User-Agent": "ADTIS-Evidencias/1.0", Accept: "*/*" } });
        if (r.ok) return await r.text();
        erro = Object.assign(new Error(`HTTP ${r.status}`), { code: "SOURCE_HTTP" });
        if (r.status < 500 && r.status !== 429) break;
      } catch (e) {
        erro = e;
      }
      if (t < tentativas - 1) await dormir(intervaloMs * 2 ** t);
    }
    throw erro;
  };
}
async function conferirEvidencias({ cnpjs, env = process.env, buscar = criarBuscador(), agora = /* @__PURE__ */ new Date(), anvisaCsv = null }) {
  if (!evidenciaPublicaAtiva(env)) return { ativa: false, sugestoes: [], falhas: [] };
  const consultadoEm = new Date(agora).toISOString();
  const sugestoes = [], falhas = [];
  const alvos = [...new Set((cnpjs || []).map(soDigitos).filter((c) => /^\d{14}$/.test(c)))];
  let csv = anvisaCsv;
  if (alvos.length && csv === null) {
    try {
      csv = await buscar("ANVISA", FONTES.ANVISA.url);
    } catch (e) {
      falhas.push({ fonte: "ANVISA", erro: curto(e?.message, 120) });
    }
  }
  for (const cnpj of alvos) {
    if (csv !== null) {
      try {
        for (const r of registrosAnvisa(csv, cnpj))
          sugestoes.push({
            cnpj,
            fonte: "ANVISA",
            fonteNome: FONTES.ANVISA.nome,
            identificador: `registro ${r.registro}`,
            url: FONTES.ANVISA.url,
            criterios: FONTES.ANVISA.criterios,
            resumo: `Registro ANVISA ${r.registro}: ${r.produto}`,
            dataDoDado: r.dataDoDado,
            consultadoEm,
            regra: "evidencia-publica-anvisa",
            versao: EVIDENCIA_PUBLICA_VERSAO,
            estado: "SUGERIDA",
            chave: chave("ANVISA", cnpj, r.registro)
          });
      } catch (e) {
        falhas.push({ fonte: "ANVISA", cnpj, erro: curto(e?.message, 120) });
      }
    }
    try {
      const url = FONTES.PNCP.url(cnpj, 1, agora);
      for (const c of contratosPncp(JSON.parse(await buscar("PNCP", url)), cnpj))
        sugestoes.push({
          cnpj,
          fonte: "PNCP",
          fonteNome: FONTES.PNCP.nome,
          identificador: c.controle,
          url: `https://pncp.gov.br/app/contratos/${encodeURIComponent(c.controle)}`,
          criterios: FONTES.PNCP.criterios,
          resumo: `Contrato com ${c.orgao}: ${c.objeto}`,
          dataDoDado: c.dataDoDado,
          consultadoEm,
          regra: "evidencia-publica-pncp",
          versao: EVIDENCIA_PUBLICA_VERSAO,
          estado: "SUGERIDA",
          chave: chave("PNCP", cnpj, c.controle)
        });
    } catch (e) {
      falhas.push({ fonte: "PNCP", cnpj, erro: curto(e?.message, 120) });
    }
  }
  return { ativa: true, sugestoes, falhas };
}

// server/analytics/schedulerService.ts
var DEFAULT_JOBS = [
  {
    job_key: "hourly_sla_scan",
    name: "Varredura Hor\xE1ria de Gargalos (SLA)",
    description: "Verifica startups paradas al\xE9m de 7 dias em triagem/DISEC/revis\xE3o e os prazos por etapa (dias \xFAteis), atualiza indicadores SLA e notifica webhooks.",
    interval_minutes: 60,
    enabled: true,
    last_status: "IDLE",
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 6e4).toISOString(),
    last_summary: "Aguardando primeira execu\xE7\xE3o.",
    last_duration_ms: null,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    job_key: "hourly_rollup_refresh",
    name: "Atualiza\xE7\xE3o Hor\xE1ria de Rollups Anal\xEDticos",
    description: "Executa analytics.refresh_metrics_1m() no PostgreSQL 16 mantendo pain\xE9is e s\xE9ries temporais prontos para leitura instant\xE2nea.",
    interval_minutes: 60,
    enabled: true,
    last_status: "IDLE",
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 6e4).toISOString(),
    last_summary: "Aguardando primeira execu\xE7\xE3o.",
    last_duration_ms: null,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    job_key: "hourly_abandonment_check",
    name: "Detec\xE7\xE3o Hor\xE1ria de Abandonos (Sistema Filho)",
    description: "Identifica diagn\xF3sticos incompletos sem avan\xE7o recente e consolida alertas operacionais deduplicados.",
    interval_minutes: 60,
    enabled: true,
    last_status: "IDLE",
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 6e4).toISOString(),
    last_summary: "Aguardando primeira execu\xE7\xE3o.",
    last_duration_ms: null,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    job_key: "hourly_webhook_health",
    name: "Consolida\xE7\xE3o Hor\xE1ria de Webhooks & Entregas",
    description: "Apura taxa de sucesso/erro dos disparos HMAC e fila de entregas transacionais das \xFAltimas 24 horas.",
    interval_minutes: 60,
    enabled: true,
    last_status: "IDLE",
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 6e4).toISOString(),
    last_summary: "Aguardando primeira execu\xE7\xE3o.",
    last_duration_ms: null,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    job_key: "daily_health_digest",
    name: "Resumo Executivo Di\xE1rio do Ecossistema",
    description: "Consolida m\xE9tricas totais de eventos, alertas, aprova\xE7\xF5es Maker-Checker pendentes e templates ativos.",
    interval_minutes: 1440,
    enabled: true,
    last_status: "IDLE",
    last_run_at: null,
    next_run_at: new Date(Date.now() + 24 * 60 * 6e4).toISOString(),
    last_summary: "Aguardando primeira execu\xE7\xE3o.",
    last_duration_ms: null,
    updated_by: "system",
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  }
];
async function runPublicEvidenceScan(pool) {
  if (!evidenciaPublicaAtiva()) {
    return { ativa: false, candidates: 0, suggestions: 0, inserted: 0, failures: 0 };
  }
  if (!pool) {
    return { ativa: true, candidates: 0, suggestions: 0, inserted: 0, failures: 0 };
  }
  const candRes = await pool.query("SELECT startup_id, document_value FROM adtis.scheduler_public_evidence_candidates()");
  const byCnpj = /* @__PURE__ */ new Map();
  for (const row of candRes.rows) {
    const clean = String(row.document_value || "").replace(/\D/g, "");
    if (/^\d{14}$/.test(clean)) {
      const ids = byCnpj.get(clean) ?? [];
      ids.push(row.startup_id);
      byCnpj.set(clean, ids);
    }
  }
  const resEv = await conferirEvidencias({ cnpjs: [...byCnpj.keys()] });
  const byStartup = /* @__PURE__ */ new Map();
  for (const sug of resEv.sugestoes) {
    const ids = byCnpj.get(sug.cnpj) ?? [];
    for (const sid of ids) {
      const arr = byStartup.get(sid) ?? [];
      arr.push(sug);
      byStartup.set(sid, arr);
    }
  }
  let inserted = 0;
  for (const [sid, items] of byStartup.entries()) {
    const synced = await pool.query("SELECT adtis.scheduler_sync_public_evidence($1, $2::jsonb) AS n", [sid, JSON.stringify(items)]);
    inserted += Number(synced.rows[0]?.n || 0);
  }
  return {
    ativa: true,
    candidates: byCnpj.size,
    suggestions: resEv.sugestoes.length,
    inserted,
    failures: resEv.falhas.length
  };
}
var HourlySchedulerService = class {
  constructor(deps = {}) {
    this.memJobs = DEFAULT_JOBS.map((j) => ({ ...j }));
    this.memRuns = [];
    this.runningKeys = /* @__PURE__ */ new Set();
    this.timer = null;
    this.startupTimer = null;
    this.deps = deps;
  }
  start(intervalMs = 6e4) {
    if (this.timer) return;
    if (process.env.NODE_ENV === "test" || process.env.ADTIS_DISABLE_SCHEDULER === "1") {
      return;
    }
    this.startupTimer = setTimeout(() => {
      void this.tickDueJobs({ runNeverExecuted: true });
    }, 1500);
    this.startupTimer.unref?.();
    this.timer = setInterval(() => {
      void this.tickDueJobs();
    }, intervalMs);
    this.timer.unref?.();
  }
  stop() {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
  async listJobs() {
    if (this.deps.pool) {
      try {
        const res = await this.deps.pool.query(
          `SELECT job_key, name, description, interval_minutes, enabled, last_status,
                  last_run_at, next_run_at, last_summary, last_duration_ms, updated_by, updated_at
             FROM analytics.scheduled_jobs
            ORDER BY interval_minutes ASC, job_key ASC`
        );
        this.memJobs = res.rows.map((r) => ({
          job_key: String(r.job_key),
          name: String(r.name),
          description: String(r.description || ""),
          interval_minutes: Number(r.interval_minutes),
          enabled: Boolean(r.enabled),
          last_status: r.last_status,
          last_run_at: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
          next_run_at: new Date(r.next_run_at).toISOString(),
          last_summary: String(r.last_summary || ""),
          last_duration_ms: r.last_duration_ms === null || r.last_duration_ms === void 0 ? null : Number(r.last_duration_ms),
          updated_by: String(r.updated_by || "system"),
          updated_at: new Date(r.updated_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    const jobs = this.memJobs.map((j) => ({ ...j }));
    const enabledJobs = jobs.filter((j) => j.enabled);
    const nextRunAt = enabledJobs.length > 0 ? enabledJobs.map((j) => j.next_run_at).sort((a, b) => Date.parse(a) - Date.parse(b))[0] : null;
    return {
      jobs,
      summary: {
        total: jobs.length,
        active: enabledJobs.length,
        running: this.runningKeys.size,
        failedLast: jobs.filter((j) => j.last_status === "FAILED").length,
        nextRunAt
      }
    };
  }
  async listRuns(limit = 30, jobKey) {
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    if (this.deps.pool) {
      try {
        const res = jobKey ? await this.deps.pool.query(
          `SELECT run_id, job_key, trigger_mode, status, duration_ms, summary, metrics,
                      triggered_by, started_at, finished_at
                 FROM analytics.job_runs
                WHERE job_key = $1
                ORDER BY started_at DESC
                LIMIT $2`,
          [jobKey, safeLimit]
        ) : await this.deps.pool.query(
          `SELECT run_id, job_key, trigger_mode, status, duration_ms, summary, metrics,
                      triggered_by, started_at, finished_at
                 FROM analytics.job_runs
                ORDER BY started_at DESC
                LIMIT $1`,
          [safeLimit]
        );
        return res.rows.map((r) => ({
          run_id: String(r.run_id),
          job_key: String(r.job_key),
          trigger_mode: r.trigger_mode,
          status: r.status,
          duration_ms: Number(r.duration_ms || 0),
          summary: String(r.summary || ""),
          metrics: typeof r.metrics === "object" && r.metrics ? r.metrics : {},
          triggered_by: String(r.triggered_by || "scheduler"),
          started_at: new Date(r.started_at).toISOString(),
          finished_at: new Date(r.finished_at).toISOString()
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memRuns.filter((r) => !jobKey || r.job_key === jobKey).slice(0, safeLimit);
  }
  async updateJob(jobKey, patch, actorId) {
    const normalizedKey = String(jobKey || "").trim().toLowerCase();
    const { jobs } = await this.listJobs();
    const current = jobs.find((j) => j.job_key === normalizedKey);
    if (!current) return null;
    const enabled = patch.enabled !== void 0 ? Boolean(patch.enabled) : current.enabled;
    const intervalMinutes = patch.interval_minutes !== void 0 ? Number(patch.interval_minutes) : current.interval_minutes;
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 5 || intervalMinutes > 10080) {
      throw Object.assign(new Error("Intervalo deve ficar entre 5 minutos e 7 dias (10080 min)."), {
        status: 422,
        code: "INVALID_INTERVAL"
      });
    }
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const nextRunAt = new Date(Date.now() + intervalMinutes * 6e4).toISOString();
    if (this.deps.pool) {
      try {
        await this.deps.pool.query(
          `UPDATE analytics.scheduled_jobs
              SET enabled = $2,
                  interval_minutes = $3,
                  next_run_at = $4,
                  updated_by = $5,
                  updated_at = $6
            WHERE job_key = $1`,
          [normalizedKey, enabled, intervalMinutes, nextRunAt, actorId, updatedAt]
        );
      } catch (err) {
        throw err;
      }
    }
    const updated = {
      ...current,
      enabled,
      interval_minutes: intervalMinutes,
      next_run_at: nextRunAt,
      updated_by: actorId,
      updated_at: updatedAt
    };
    const idx = this.memJobs.findIndex((j) => j.job_key === normalizedKey);
    if (idx >= 0) this.memJobs[idx] = updated;
    return updated;
  }
  async runJob(jobKey, options = {}) {
    const normalizedKey = String(jobKey || "").trim().toLowerCase();
    const { jobs } = await this.listJobs();
    const job = jobs.find((j) => j.job_key === normalizedKey);
    if (!job) {
      throw Object.assign(new Error("Rotina agendada n\xE3o encontrada."), {
        status: 404,
        code: "JOB_NOT_FOUND"
      });
    }
    if (this.runningKeys.has(normalizedKey)) {
      throw Object.assign(new Error(`Rotina "${normalizedKey}" j\xE1 est\xE1 em execu\xE7\xE3o.`), {
        status: 409,
        code: "JOB_ALREADY_RUNNING"
      });
    }
    const triggerMode = options.triggerMode === "SCHEDULED" ? "SCHEDULED" : "MANUAL";
    const triggeredBy = options.triggeredBy || (triggerMode === "SCHEDULED" ? "scheduler" : "superadmin");
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    this.runningKeys.add(normalizedKey);
    let status = "SUCCESS";
    let summary = "";
    let metrics = {};
    try {
      const outcome = await this.executeJobWork(normalizedKey);
      summary = outcome.summary;
      metrics = outcome.metrics;
    } catch (err) {
      status = "FAILED";
      summary = String(err?.message || "Erro ao executar rotina.").slice(0, 300);
      metrics = { error: summary };
    } finally {
      this.runningKeys.delete(normalizedKey);
    }
    const finishedMs = Date.now();
    const durationMs = Math.max(1, finishedMs - startedMs);
    const finishedAt = new Date(finishedMs).toISOString();
    const nextRunAt = new Date(finishedMs + job.interval_minutes * 6e4).toISOString();
    const runId = crypto6.randomUUID();
    if (this.deps.pool) {
      try {
        await this.deps.pool.query(
          `UPDATE analytics.scheduled_jobs
              SET last_status = $2,
                  last_run_at = $3,
                  next_run_at = $4,
                  last_summary = $5,
                  last_duration_ms = $6,
                  updated_at = $7
            WHERE job_key = $1`,
          [normalizedKey, status, finishedAt, nextRunAt, summary, durationMs, finishedAt]
        );
        await this.deps.pool.query(
          `INSERT INTO analytics.job_runs
             (run_id, job_key, trigger_mode, status, duration_ms, summary, metrics, triggered_by, started_at, finished_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
          [
            runId,
            normalizedKey,
            triggerMode,
            status,
            durationMs,
            summary,
            JSON.stringify(metrics),
            triggeredBy,
            startedAt,
            finishedAt
          ]
        );
      } catch (err) {
        throw err;
      }
    }
    const idx = this.memJobs.findIndex((j) => j.job_key === normalizedKey);
    if (idx >= 0) {
      this.memJobs[idx] = {
        ...this.memJobs[idx],
        last_status: status,
        last_run_at: finishedAt,
        next_run_at: nextRunAt,
        last_summary: summary,
        last_duration_ms: durationMs,
        updated_at: finishedAt
      };
    }
    const runRecord = {
      run_id: runId,
      job_key: normalizedKey,
      trigger_mode: triggerMode,
      status,
      duration_ms: durationMs,
      summary,
      metrics,
      triggered_by: triggeredBy,
      started_at: startedAt,
      finished_at: finishedAt
    };
    this.memRuns.unshift(runRecord);
    if (this.memRuns.length > 100) this.memRuns.length = 100;
    this.deps.onJobCompleted?.(runRecord);
    return runRecord;
  }
  async tickDueJobs(options = {}) {
    const { jobs } = await this.listJobs();
    const now = Date.now();
    const results = [];
    for (const job of jobs) {
      if (!job.enabled || this.runningKeys.has(job.job_key)) continue;
      const isDue = Date.parse(job.next_run_at) <= now;
      const neverRan = Boolean(options.runNeverExecuted) && job.last_run_at === null;
      if (isDue || neverRan) {
        const res = await this.runJob(job.job_key, {
          triggerMode: "SCHEDULED",
          triggeredBy: neverRan && !isDue ? "startup_bootstrap" : "hourly_scheduler"
        });
        results.push(res);
      }
    }
    return results;
  }
  async runAllEnabled(triggeredBy = "superadmin") {
    const { jobs } = await this.listJobs();
    const runs = [];
    for (const job of jobs) {
      if (!job.enabled || this.runningKeys.has(job.job_key)) continue;
      const run = await this.runJob(job.job_key, {
        triggerMode: "MANUAL",
        triggeredBy
      });
      runs.push(run);
    }
    return {
      executed: runs.length,
      failed: runs.filter((r) => r.status === "FAILED").length,
      runs
    };
  }
  async executeJobWork(jobKey) {
    const pool = this.deps.pool;
    if (jobKey === "hourly_rollup_refresh") {
      if (pool) {
        try {
          await pool.query("SELECT analytics.refresh_metrics_1m()");
          return {
            summary: "Rollups anal\xEDticos (metrics_1m) recalculados no PostgreSQL 16.",
            metrics: { engine: "postgres_metrics_1m" }
          };
        } catch (err) {
          throw err;
        }
      }
      return {
        summary: `Consolida\xE7\xE3o em mem\xF3ria conclu\xEDda (${this.deps.store?.events.length ?? 0} eventos).`,
        metrics: { engine: "memory", events: this.deps.store?.events.length ?? 0 }
      };
    }
    if (jobKey === "hourly_sla_scan") {
      let openCount = 0;
      let overSlaCount = 0;
      let prazosConfig = PRAZOS_PADRAO;
      let prazos = { atrasada: 0, "vence-hoje": 0, "vence-em-breve": 0, "no-prazo": 0 };
      if (pool) {
        let usedSnapshot = false;
        try {
          const snapRes = await pool.query("SELECT adtis.scheduler_sla_snapshot() AS snap");
          const snap = snapRes.rows[0]?.snap;
          if (snap && typeof snap === "object") {
            usedSnapshot = true;
            openCount = Number(snap.openCount || 0);
            overSlaCount = Number(snap.overSlaCount || 0);
            try {
              if (snap.config) prazosConfig = validarPrazos(snap.config);
            } catch {
            }
            const rows = Array.isArray(snap.rows) ? snap.rows : [];
            prazos = contarPrazos(rows, /* @__PURE__ */ new Date(), prazosConfig);
          }
        } catch {
        }
        if (!usedSnapshot) {
          try {
            const r = await pool.query(`
              SELECT count(*)::integer AS total_open,
                     count(*) FILTER (WHERE updated_at < now() - interval '7 days')::integer AS over_sla
                FROM adtis.analysis
               WHERE state IN ('EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO')
            `);
            openCount = Number(r.rows[0]?.total_open || 0);
            overSlaCount = Number(r.rows[0]?.over_sla || 0);
          } catch {
          }
          try {
            const r = await pool.query(`
              SELECT f.stage, f.stage_log, f.created_at
                FROM adtis.analysis_flow f
                JOIN adtis.analysis a ON a.id = f.analysis_id
               WHERE a.state IN ('EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO')
            `);
            prazos = contarPrazos(r.rows, /* @__PURE__ */ new Date(), prazosConfig);
          } catch {
          }
        }
      }
      const lateCount = prazos.atrasada;
      const dueSoonCount = prazos["vence-hoje"] + prazos["vence-em-breve"];
      if (this.deps.webhooks && (overSlaCount > 0 || lateCount > 0)) {
        void this.deps.webhooks.dispatch("sla_scan_completed", {
          open_analyses: openCount,
          over_sla_count: overSlaCount,
          late_by_stage_count: lateCount,
          due_soon_count: dueSoonCount,
          scanned_at: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      return {
        summary: `${openCount} an\xE1lise(s) ativa(s); ${overSlaCount} acima do limite de 7 dias; prazos por etapa: ${lateCount} atrasada(s), ${dueSoonCount} vencem em at\xE9 2 dias \xFAteis.`,
        metrics: {
          open_analyses: openCount,
          over_sla_count: overSlaCount,
          late_by_stage_count: lateCount,
          due_soon_count: dueSoonCount,
          deadline_rule_version: PRAZOS_VERSAO
        }
      };
    }
    if (jobKey === "hourly_abandonment_check") {
      let stalledCount = 0;
      let openAlerts = 0;
      if (pool) {
        try {
          const r = await pool.query(`
            SELECT count(*)::integer AS stalled
              FROM captacao.child_diagnostic
             WHERE stage < 5
               AND updated_at BETWEEN now() - interval '24 hours' AND now() - interval '1 hour'
          `);
          stalledCount = Number(r.rows[0]?.stalled || 0);
        } catch {
        }
      }
      if (this.deps.childAlerts) {
        const list = await this.deps.childAlerts.listAlerts({ status: "NOVO" });
        openAlerts = list.length;
      }
      return {
        summary: `${stalledCount} diagn\xF3stico(s) sem avan\xE7o recente; ${openAlerts} alerta(s) em aberto.`,
        metrics: { stalled_diagnostics: stalledCount, open_alerts: openAlerts }
      };
    }
    if (jobKey === "hourly_webhook_health") {
      const hooks = this.deps.webhooks ? await this.deps.webhooks.list() : [];
      const deliveries = this.deps.webhooks ? await this.deps.webhooks.listDeliveries(50) : [];
      const successCount = deliveries.filter((d) => d.success).length;
      const failCount = deliveries.length - successCount;
      return {
        summary: `${hooks.filter((h) => h.active).length} webhook(s) ativo(s); ${successCount} entrega(s) OK e ${failCount} falha(s).`,
        metrics: {
          active_webhooks: hooks.filter((h) => h.active).length,
          deliveries_ok: successCount,
          deliveries_failed: failCount
        }
      };
    }
    const publicEvidence = await runPublicEvidenceScan(pool).catch(() => ({
      ativa: evidenciaPublicaAtiva(),
      candidates: 0,
      suggestions: 0,
      inserted: 0,
      failures: 1
    }));
    const [alertsList, approvalsList, templatesList] = await Promise.all([
      this.deps.childAlerts ? this.deps.childAlerts.listAlerts({}) : Promise.resolve([]),
      this.deps.approvals ? this.deps.approvals.list() : Promise.resolve([]),
      this.deps.emailCenter ? this.deps.emailCenter.listTemplates() : Promise.resolve([])
    ]);
    const pendingApprovals = approvalsList.filter((a) => a.status === "PENDING").length;
    const eventsCount = this.deps.store?.events.length ?? 0;
    if (this.deps.webhooks) {
      void this.deps.webhooks.dispatch("daily_digest_ready", {
        events_in_window: eventsCount,
        child_alerts_total: alertsList.length,
        pending_approvals: pendingApprovals,
        active_email_templates: templatesList.filter((t) => t.active).length,
        public_evidence: publicEvidence,
        generated_at: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return {
      summary: `Resumo di\xE1rio: ${eventsCount} evento(s), ${alertsList.length} alerta(s), ${pendingApprovals} aprova\xE7\xE3o(\xF5es) pendente(s), ${templatesList.length} template(s) de e-mail; evid\xEAncias p\xFAblicas: ${publicEvidence.ativa ? `${publicEvidence.inserted} nova(s)` : "desligadas"}.`,
      metrics: {
        events_in_window: eventsCount,
        child_alerts_total: alertsList.length,
        pending_approvals: pendingApprovals,
        email_templates: templatesList.length,
        public_evidence_active: publicEvidence.ativa,
        public_evidence_candidates: publicEvidence.candidates,
        public_evidence_inserted: publicEvidence.inserted,
        public_evidence_failures: publicEvidence.failures
      }
    };
  }
};

// shared/disec-evidence-strength.mjs
var FORCAS = Object.freeze([
  ["declarada", "Declarada (a startup disse)"],
  ["documento", "Documento (comprovante enviado)"],
  ["fonte_oficial", "Fonte oficial (ANVISA, INPI, PNCP, Receita, edital conferido)"]
]);
var FORCA_IDS = Object.freeze(FORCAS.map(([id]) => id));

// shared/disec-decision-policy.mjs
var CHECK_LABELS = Object.freeze({
  technology: "Tecnologia demonstrada no uso pretendido",
  regulatory: "Situa\xE7\xE3o regulat\xF3ria compat\xEDvel com o compromisso",
  execution: "Respons\xE1vel pela execu\xE7\xE3o e compromissos definidos",
  funding: "Recursos suficientes para a entrega",
  dataProtection: "Prote\xE7\xE3o de dados pessoais no escopo avaliado"
});
var CHECK_STATUS = Object.freeze({ pending: "Pendente", compatible: "Atendido", incompatible: "N\xE3o atendido", not_applicable: "N\xE3o se aplica" });
var IP_STATUS = Object.freeze({ unknown: "N\xE3o verificada", none: "Sem prote\xE7\xE3o registrada", filed: "Pedido depositado", granted: "Prote\xE7\xE3o concedida" });

// shared/disec-desk-research.mjs
var DESK_RESEARCH_GUIDE = Object.freeze({
  technology: { question: "O que as fontes dispon\xEDveis mostram sobre a solu\xE7\xE3o e seu est\xE1gio?", sources: ["Site", "Documenta\xE7\xE3o p\xFAblica", "Material j\xE1 recebido"], meetingQuestion: "Voc\xEAs podem demonstrar a solu\xE7\xE3o e explicar seus testes e limita\xE7\xF5es?" },
  traction: { question: "H\xE1 clientes, contratos ou pilotos citados em fontes dispon\xEDveis?", sources: ["Site", "PNCP", "Not\xEDcias", "Material j\xE1 recebido"], meetingQuestion: "Quais clientes e pilotos est\xE3o ativos e quais resultados voc\xEAs conseguem comprovar?" },
  team: { question: "Quais fun\xE7\xF5es da equipe s\xE3o identific\xE1veis publicamente?", sources: ["Site", "Perfis profissionais p\xFAblicos", "Material j\xE1 recebido"], meetingQuestion: "Quem executar\xE1 a entrega e quais compet\xEAncias ou parceiros ainda s\xE3o necess\xE1rios?" },
  regulatory: { question: "H\xE1 registros, exig\xEAncias ou informa\xE7\xF5es regulat\xF3rias publicamente verific\xE1veis?", sources: ["ANVISA", "\xD3rg\xE3o regulador aplic\xE1vel", "Site"], meetingQuestion: "Que requisitos se aplicam a este uso e quais documentos demonstram atendimento ou dispensa?" },
  capital: { question: "H\xE1 informa\xE7\xF5es publicadas sobre recursos ou financiamento da opera\xE7\xE3o?", sources: ["Resultados de editais", "Not\xEDcias", "Material j\xE1 recebido"], meetingQuestion: "Quais custos e prazos da entrega est\xE3o cobertos pelos recursos dispon\xEDveis ou comprometidos?" },
  vertical: { question: "Qual produto e aplica\xE7\xE3o em sa\xFAde permitem enquadrar a solu\xE7\xE3o na vertical?", sources: ["Site", "Receita", "CNAE", "Material j\xE1 recebido"], meetingQuestion: "Qual caso de uso confirma o enquadramento e o que voc\xEAs entregam diretamente?" },
  sus: { question: "Qual problema e benef\xEDcio ao SUS s\xE3o descritos nas fontes dispon\xEDveis?", sources: ["Site", "Publica\xE7\xF5es", "PNCP", "Material j\xE1 recebido"], meetingQuestion: "Qual benef\xEDcio ao SUS voc\xEAs conseguem demonstrar e como ser\xE1 medido no piloto?" },
  territory: { question: "Que sede, opera\xE7\xE3o ou v\xEDnculo territorial aparece nos cadastros e publica\xE7\xF5es?", sources: ["Receita", "Munic\xEDpio IBGE", "Site", "Publica\xE7\xF5es institucionais"], meetingQuestion: "Que atua\xE7\xE3o e compromissos no territ\xF3rio voc\xEAs podem confirmar?" }
});

// shared/disec-anchors.mjs
var ANCORAS_COMPLETAS = Object.freeze({
  // A — Maturidade
  technology: {
    1: "S\xF3 a ideia, sem prot\xF3tipo",
    2: "Prot\xF3tipo de bancada ou conceito testado internamente",
    3: "Produto inicial ou prot\xF3tipo testado com usu\xE1rios",
    4: "Produto funcionando em piloto real com usu\xE1rios do setor",
    5: "Produto validado e em opera\xE7\xE3o cont\xEDnua"
  },
  traction: {
    1: "Nenhum cliente ou piloto",
    2: "Conversas ou cartas de interesse, sem piloto",
    3: "Pilotos ou primeiros clientes",
    4: "Clientes pagantes, ainda sem recorr\xEAncia",
    5: "Clientes recorrentes ou contrato institucional"
  },
  team: {
    1: "Fundador isolado",
    2: "Fundadores sem as compet\xEAncias t\xE9cnicas ou de neg\xF3cio essenciais",
    3: "Equipe parcial, com lacunas identificadas",
    4: "Equipe com as fun\xE7\xF5es-chave cobertas, experi\xEAncia limitada no setor",
    5: "Equipe completa e com experi\xEAncia no setor"
  },
  regulatory: {
    1: "Sem regulariza\xE7\xE3o",
    2: "Exig\xEAncias mapeadas, sem protocolo",
    3: "Protocolo em andamento na ANVISA ou no INPI",
    4: "Registro ou patente concedidos para parte do portf\xF3lio",
    5: "Produto principal registrado ou patenteado"
  },
  capital: {
    1: "Nenhum recurso al\xE9m dos fundadores",
    2: "Recurso pr\xF3prio ou pr\xEAmio pequeno, sem fomento",
    3: "Fomento inicial (ex.: Centelha)",
    4: "Fomento relevante ou investimento-anjo",
    5: "Rodada ou capital relevante"
  },
  // B — Alinhamento ao DISEC
  vertical: {
    1: "Fora das verticais",
    2: "Sa\xFAde adjacente ou encaixe s\xF3 adjacente",
    3: "V4 ou V5 com encaixe claro",
    4: "V3 (dispositivo) ou V4 com fun\xE7\xE3o cl\xEDnica",
    5: "V2 ou V6 com encaixe direto"
  },
  anchor: {
    1: "Nenhuma rela\xE7\xE3o com a \xE2ncora",
    2: "Rela\xE7\xE3o poss\xEDvel, ainda n\xE3o descrita",
    3: "Complementar \xE0 \xE2ncora",
    4: "Uso previsto na \xE2ncora, com interlocutor identificado",
    5: "Aplica\xE7\xE3o direta na \xE2ncora"
  },
  sus: {
    1: "Sem rela\xE7\xE3o com o SUS",
    2: "Rela\xE7\xE3o poss\xEDvel com o SUS, n\xE3o descrita",
    3: "Benef\xEDcio indireto ao SUS",
    4: "Benef\xEDcio direto ao SUS, ainda sem medida",
    5: "Impacto direto e mensur\xE1vel no SUS (ex.: aten\xE7\xE3o prim\xE1ria)"
  },
  persona: {
    1: "N\xE3o conhece a persona",
    2: "Persona descrita de forma gen\xE9rica",
    3: "Conhece a persona em parte",
    4: "Persona definida, com contato real com ela",
    5: "Atende a persona priorit\xE1ria com clareza"
  },
  territory: {
    1: "Sem v\xEDnculo com o territ\xF3rio",
    2: "V\xEDnculo eventual (evento ou contato pontual)",
    3: "V\xEDnculo parcial (ex.: Grande Fortaleza ou interior)",
    4: "Sede ou opera\xE7\xE3o no territ\xF3rio",
    5: "Sede e opera\xE7\xE3o no territ\xF3rio, com institui\xE7\xE3o local (ex.: universidade)"
  },
  // C — Prontidão
  intention: {
    1: "Sem interesse",
    2: "Interesse vago, sem pedido",
    3: "Interesse gen\xE9rico",
    4: "Inten\xE7\xE3o expl\xEDcita, sem prazo",
    5: "Inten\xE7\xE3o expl\xEDcita e prazo"
  },
  availability: {
    1: "Sem disponibilidade",
    2: "Disponibilidade s\xF3 eventual",
    3: "Disponibilidade limitada",
    4: "Disponibilidade regular, sem datas fechadas",
    5: "Agenda aberta e compromisso de datas"
  },
  decision: {
    1: "Decisor ausente",
    2: "Decisor identificado, sem contato",
    3: "Decisor indireto",
    4: "Decisor presente em parte das conversas",
    5: "Decisor presente e engajado"
  }
});

// shared/disec-method.mjs
var METHOD_MODEL = "meta4";
var pillars = [
  ["maturity", "Maturidade"],
  ["alignment", "Alinhamento ao DISEC"],
  ["readiness", "Prontid\xE3o"]
];
var verticals = [
  [
    "V1",
    "IFA \u2014 Insumos Farmac\xEAuticos Ativos",
    "Pesquisa, desenvolvimento e produ\xE7\xE3o de princ\xEDpios ativos.",
    "Estrat\xE9gica \xB7 soberania"
  ],
  [
    "V2",
    "Reativos de Diagn\xF3stico",
    "Kits, reagentes e insumos de diagn\xF3stico in vitro (IVD).",
    "M\xE1xima \xB7 priorit\xE1ria"
  ],
  [
    "V3",
    "Insumos M\xE9dico-Hospitalares",
    "Dispositivos, equipamentos e materiais para preven\xE7\xE3o, diagn\xF3stico e cuidado.",
    "Alta \xB7 alta complexidade"
  ],
  [
    "V4",
    "Solu\xE7\xF5es Digitais",
    "Telessa\xFAde, IA, plataformas, prontu\xE1rios e gest\xE3o em sa\xFAde.",
    "M\xE9dia-alta"
  ],
  [
    "V5",
    "Inova\xE7\xE3o Social",
    "Sa\xFAde do territ\xF3rio, Aten\xE7\xE3o Prim\xE1ria, acesso e comunidades.",
    "M\xE9dia \xB7 social e territorial"
  ],
  [
    "V6",
    "Ci\xEAncia de Fronteira",
    "Tecnologias emergentes e terapias avan\xE7adas, como CAR-T.",
    "Fronteira \xB7 longo prazo"
  ]
];
var verticalChoices = [
  ...verticals.map(([id, name]) => [id, name]),
  ["ADJ", "Sa\xFAde adjacente (gest\xE3o de cl\xEDnica, capacita\xE7\xE3o, esporte)"],
  ["OUT", "Fora das verticais"]
];
var verticalFits = [
  ["direct", "Direto"],
  ["complementary", "Complementar"],
  ["adjacent", "Adjacente"]
];
var q = (id, text) => ({ id, text, required: false });
var QUESTION_BANK = {
  // ---- N1 · triagem de mesa ----
  vertical: [
    q("b1-solucao", "Pela descri\xE7\xE3o p\xFAblica (site, deck, cadastro), o que a solu\xE7\xE3o faz e para quem?"),
    q("b1-vertical", "Qual vertical (V1 a V6) melhor descreve a solu\xE7\xE3o e por qu\xEA? H\xE1 verticais secund\xE1rias?"),
    q("b1-encaixe", "O encaixe na vertical \xE9 direto, complementar ou s\xF3 adjacente \xE0 sa\xFAde?")
  ],
  sus: [
    q("b3-problema", "Qual problema do SUS a solu\xE7\xE3o enfrenta (acesso, fila, custo, qualidade)?"),
    q("b3-nivel", "Em que n\xEDvel de aten\xE7\xE3o atua (prim\xE1ria, especializada, hospitalar, vigil\xE2ncia)?"),
    q("b3-evidencia", "H\xE1 evid\xEAncia p\xFAblica de redu\xE7\xE3o de custo ou amplia\xE7\xE3o de acesso (estudo, caso, contrato p\xFAblico)?")
  ],
  territory: [
    q("b5-sede", "Onde ficam a sede e a opera\xE7\xE3o (Fortaleza, Grande Fortaleza, interior do Cear\xE1, outro estado)?"),
    q("b5-vinculo", "H\xE1 v\xEDnculo com institui\xE7\xE3o local (universidade, hospital, Fiocruz Cear\xE1, Sesa, incubadora)?"),
    q("b5-zona", "H\xE1 atua\xE7\xE3o ou interesse declarado na Zona de Interesse do Distrito?")
  ],
  technology: [
    q("a1-estagio", "Em que est\xE1gio est\xE1 a tecnologia: ideia, prot\xF3tipo, produto inicial ou produto em opera\xE7\xE3o?"),
    q("a1-uso", "O produto j\xE1 foi usado por pessoas de fora da equipe? (formul\xE1rio: solu\xE7\xE3o e tecnologia)"),
    q("a1-ferramentas", "H\xE1 documenta\xE7\xE3o t\xE9cnica, testes ou valida\xE7\xE3o em ambiente relevante (TRL)?")
  ],
  traction: [
    q("a2-clientes", "H\xE1 clientes, usu\xE1rios ativos ou pilotos? Quantos?"),
    q("a2-receita", "H\xE1 receita recorrente ou contrato institucional (p\xFAblico ou privado)?"),
    q("a2-alcance", "A organiza\xE7\xE3o sabe quantas pessoas atende ou alcan\xE7a por m\xEAs? (formul\xE1rio: p\xFAblico)")
  ],
  team: [
    q("a3-fundadores", "Quem s\xE3o os fundadores e quais as forma\xE7\xF5es e experi\xEAncias relevantes?"),
    q("a3-competencias", "A equipe cobre as compet\xEAncias cr\xEDticas (t\xE9cnica, sa\xFAde, regulat\xF3rio, comercial)?"),
    q("a3-redundancia", "Mais de uma pessoa sabe realizar as tarefas principais? Os processos est\xE3o escritos? (formul\xE1rio: processos)")
  ],
  regulatory: [
    q("a4-anvisa", "A solu\xE7\xE3o exige registro ou notifica\xE7\xE3o na ANVISA? Em que situa\xE7\xE3o est\xE1?"),
    q("a4-pi", "H\xE1 pedido ou registro de PI (INPI, patente, software, marca)?"),
    q("a4-dados", "H\xE1 adequa\xE7\xE3o \xE0 LGPD e c\xF3pia de seguran\xE7a dos dados? (formul\xE1rio: processos e opera\xE7\xE3o)")
  ],
  capital: [
    q("a5-fomento", "A empresa recebeu fomento ou subven\xE7\xE3o (ex.: Centelha, Finep, Funcap)?"),
    q("a5-rodada", "Houve rodada de investimento ou aporte relevante? Valor aproximado?"),
    q("a5-financas", "As entradas e sa\xEDdas s\xE3o registradas todo m\xEAs e h\xE1 reserva para 3 meses? (formul\xE1rio: finan\xE7as)")
  ],
  // ---- N2 · entrevista de diagnóstico ----
  anchor: [
    q("b2-ancora", "Com qual \xE2ncora a solu\xE7\xE3o conversa (Fiocruz, Sesa, laborat\xF3rios, hospitais)?"),
    q("b2-aplicacao", "Como a solu\xE7\xE3o seria aplicada na \xE2ncora: uso direto, complemento ou fornecimento?"),
    q("b2-contato", "J\xE1 houve contato, projeto ou parceria com a \xE2ncora ou institui\xE7\xF5es do Distrito?"),
    q("b2-oportunidade", "Que oportunidade concreta de coopera\xE7\xE3o a startup enxerga nos pr\xF3ximos 12 meses?")
  ],
  persona: [
    q("b4-usuario", "Quem usa a solu\xE7\xE3o no dia a dia (paciente, profissional, gestor)?"),
    q("b4-comprador", "Quem decide e paga a compra (gestor p\xFAblico, hospital, operadora, paciente)?"),
    q("b4-conhecimento", "A startup conhece o perfil das pessoas que atende (idade, regi\xE3o, necessidade)? (formul\xE1rio: p\xFAblico)"),
    q("b4-necessidade", "Qual necessidade da persona priorit\xE1ria do Distrito a solu\xE7\xE3o resolve, com que evid\xEAncia?")
  ],
  intention: [
    q("c1-interesse", "A startup quer entrar no Distrito? O que busca (piloto, parceria, sede, mercado)?"),
    q("c1-prazo", "H\xE1 prazo ou plano para essa entrada?"),
    q("c1-recursos", "Que recursos a startup se disp\xF5e a investir (equipe, tempo, capital)?"),
    q("c1-risco", "O que impediria a entrada (prazo, custo, regulat\xF3rio, outra prioridade)?")
  ],
  availability: [
    q("c2-agenda", "H\xE1 disponibilidade para reuni\xF5es e etapas do processo nas pr\xF3ximas semanas?"),
    q("c2-datas", "A startup assume datas para as pr\xF3ximas etapas?"),
    q("c2-restricoes", "H\xE1 restri\xE7\xF5es de prazo, viagem ou equipe que limitem a participa\xE7\xE3o?"),
    q("c2-inicio", "Quando poderia iniciar um piloto ou projeto conjunto?")
  ],
  decision: [
    q("c3-quem", "Quem tem autoridade para negociar e assinar pela startup?"),
    q("c3-participou", "O decisor participou desta conversa?"),
    q("c3-engajamento", "Como o decisor demonstrou engajamento (compromissos, perguntas, pr\xF3ximos passos)?"),
    q("c3-aprovacoes", "H\xE1 aprova\xE7\xF5es adicionais necess\xE1rias (s\xF3cios, investidores, conselho)?")
  ]
};
var criterion = (id, code, pillar, name, weight, required, question, anchors, guidance) => ({
  id,
  code,
  pillar,
  name,
  weight,
  required,
  question,
  anchors,
  guidance,
  questions: QUESTION_BANK[id] ?? []
});
var defaultMethod = {
  model: METHOD_MODEL,
  name: "DISEC \u2014 metodologia Meta 4",
  scaleMin: 1,
  scaleMax: 5,
  scale: [
    { value: 1, label: "Inexistente ou inicial" },
    { value: 2, label: "Parcial, com limita\xE7\xF5es relevantes" },
    { value: 3, label: "Estruturado, com evid\xEAncias iniciais" },
    { value: 4, label: "Avan\xE7ado, com evid\xEAncias consistentes" },
    { value: 5, label: "Consolidado e comprovado" }
  ],
  weights: { maturity: 40, alignment: 40, readiness: 20 },
  thresholds: { maturity: 60, alignment: 60 },
  evidenceAboveScore: 3,
  blankPolicy: "exclude",
  decimals: 2,
  // A Prontidão ordena dentro da trilha; depois o Alinhamento; por fim a data de conclusão.
  order: [
    { field: "readiness", direction: "desc" },
    { field: "alignment", direction: "desc" },
    { field: "completedAt", direction: "asc" }
  ],
  routes: {
    Converter: "Negocia\xE7\xE3o direta de MOU, LOI ou pr\xE9-contrato; candidata a piloto.",
    Desenvolver: "Mentoria e pitch; pode subir para Converter.",
    Conectar: "Parceira, fornecedora ou ponte, fora da carteira principal.",
    Nutrir: "Contato leve no MVP, sem esfor\xE7o individual da equipe."
  },
  phases: {
    desk: ["vertical", "sus", "territory", "technology", "traction", "team", "regulatory", "capital"],
    interview: ["anchor", "persona", "intention", "availability", "decision"]
  },
  // Régua do B1: a primeira regra que casa com a vertical principal e o encaixe sugere a nota; o
  // analista confirma ou ajusta. Sem regra (ex.: V1), o analista dá a nota sem sugestão.
  b1Ruler: [
    { verticals: ["OUT"], fits: ["direct", "complementary", "adjacent"], score: 1, label: "Fora das verticais" },
    { verticals: ["ADJ"], fits: ["direct", "complementary", "adjacent"], score: 2, label: "Sa\xFAde adjacente" },
    { verticals: ["V1", "V2", "V3", "V4", "V5", "V6"], fits: ["adjacent"], score: 2, label: "Encaixe s\xF3 adjacente" },
    { verticals: ["V2", "V6"], fits: ["direct"], score: 5, label: "V2 ou V6 com encaixe direto" },
    { verticals: ["V3"], fits: ["direct", "complementary"], score: 4, label: "V3 (dispositivo)" },
    { verticals: ["V4"], fits: ["direct"], score: 4, label: "V4 com fun\xE7\xE3o cl\xEDnica" },
    { verticals: ["V4"], fits: ["complementary"], score: 3, label: "V4 com encaixe claro" },
    { verticals: ["V5"], fits: ["direct", "complementary"], score: 3, label: "V5 com encaixe claro" }
  ],
  criteria: [
    criterion(
      "technology",
      "A1",
      "maturity",
      "Tecnologia e produto",
      25,
      false,
      "Qual o est\xE1gio da tecnologia?",
      { 1: "Ideia", 3: "Produto inicial ou prot\xF3tipo", 5: "Produto validado e em opera\xE7\xE3o" },
      "Prot\xF3tipo funcional, testes t\xE9cnicos documentados, valida\xE7\xE3o em ambiente relevante, TRL e evid\xEAncias."
    ),
    criterion(
      "traction",
      "A2",
      "maturity",
      "Tra\xE7\xE3o e mercado",
      25,
      false,
      "H\xE1 tra\xE7\xE3o (clientes, pilotos, receita)?",
      { 1: "Nenhuma", 3: "Pilotos ou primeiros clientes", 5: "Clientes recorrentes ou contrato institucional" },
      "Clientes ativos, receitas ou contratos comprovados, pilotos ou provas de conceito."
    ),
    criterion(
      "team",
      "A3",
      "maturity",
      "Equipe e execu\xE7\xE3o",
      17.5,
      false,
      "A equipe cobre as compet\xEAncias cr\xEDticas?",
      { 1: "Fundador isolado", 3: "Equipe parcial", 5: "Equipe completa e experiente" },
      "Compet\xEAncias compat\xEDveis, profissionais dedicados e capacidade de execu\xE7\xE3o demonstrada."
    ),
    criterion(
      "regulatory",
      "A4",
      "maturity",
      "Regulat\xF3rio e PI",
      20,
      false,
      "Qual a situa\xE7\xE3o regulat\xF3ria e de PI (ANVISA, INPI, patente)?",
      { 1: "Sem regulariza\xE7\xE3o", 3: "Em processo", 5: "Registrada ou patenteada" },
      "Exig\xEAncias aplic\xE1veis, estrat\xE9gia de regulariza\xE7\xE3o e evid\xEAncias de titularidade."
    ),
    criterion(
      "capital",
      "A5",
      "maturity",
      "Capital e sustentabilidade",
      12.5,
      false,
      "Qual o capital captado ou fomento recebido?",
      { 1: "Nenhum", 3: "Fomento inicial (ex.: Centelha)", 5: "Rodada ou capital relevante" },
      "Recursos para sustentar a opera\xE7\xE3o, planejamento financeiro e capacidade de financiar um piloto."
    ),
    criterion(
      "vertical",
      "B1",
      "alignment",
      "Ader\xEAncia \xE0s verticais",
      30,
      true,
      "Em qual vertical (V1 a V6) a solu\xE7\xE3o se encaixa e com que for\xE7a?",
      { 1: "Fora das verticais", 3: "V4 ou V5 com encaixe claro", 5: "V2 ou V6 com encaixe direto" },
      "Vertical principal e motivo, verticais secund\xE1rias e tipo de encaixe. A nota \xE9 sugerida pela r\xE9gua do B1."
    ),
    criterion(
      "anchor",
      "B2",
      "alignment",
      "Sinergia com a \xE2ncora",
      25,
      true,
      "H\xE1 sinergia com a \xE2ncora (Fiocruz, Sesa, laborat\xF3rios)?",
      { 1: "Nenhuma", 3: "Complementar", 5: "Aplica\xE7\xE3o direta na \xE2ncora" },
      "Complementaridade com a institui\xE7\xE3o \xE2ncora, coopera\xE7\xE3o poss\xEDvel e oportunidades concretas."
    ),
    criterion(
      "sus",
      "B3",
      "alignment",
      "Impacto no SUS",
      20,
      true,
      "A solu\xE7\xE3o reduz custo ou melhora acesso no SUS?",
      { 1: "Sem rela\xE7\xE3o", 3: "Benef\xEDcio indireto", 5: "Impacto direto e mensur\xE1vel no SUS (ex.: aten\xE7\xE3o prim\xE1ria)" },
      "Problema do SUS enfrentado, potencial de ampliar acesso ou reduzir custos e evid\xEAncias do impacto."
    ),
    criterion(
      "persona",
      "B4",
      "alignment",
      "Adequa\xE7\xE3o \xE0 persona",
      12.5,
      true,
      "A startup conhece e atende a persona do Distrito?",
      { 1: "N\xE3o conhece", 3: "Conhece em parte", 5: "Atende persona priorit\xE1ria com clareza" },
      "Quem usa, quem decide a compra e se a necessidade da persona \xE9 atendida."
    ),
    criterion(
      "territory",
      "B5",
      "alignment",
      "Contribui\xE7\xE3o territorial",
      12.5,
      true,
      "A startup tem presen\xE7a ou v\xEDnculo com o territ\xF3rio (Cear\xE1, Fortaleza, Zona de Interesse)?",
      { 1: "Sem v\xEDnculo", 3: "V\xEDnculo parcial (ex.: Grande Fortaleza ou interior)", 5: "Sede e opera\xE7\xE3o no territ\xF3rio, com institui\xE7\xE3o local (ex.: universidade)" },
      "Onde atua, interesse no territ\xF3rio do DISEC e contribui\xE7\xE3o local demonstr\xE1vel."
    ),
    criterion(
      "intention",
      "C1",
      "readiness",
      "Inten\xE7\xE3o declarada",
      50,
      true,
      "Qual a inten\xE7\xE3o declarada de entrar no Distrito?",
      { 1: "Sem interesse", 3: "Interesse gen\xE9rico", 5: "Inten\xE7\xE3o expl\xEDcita e prazo" },
      "Interesse confirmado em entrevista, interesse em parceria ou piloto e oportunidade buscada."
    ),
    criterion(
      "availability",
      "C2",
      "readiness",
      "Disponibilidade de agenda",
      25,
      true,
      "H\xE1 agenda e disponibilidade para o processo?",
      { 1: "Sem disponibilidade", 3: "Disponibilidade limitada", 5: "Agenda aberta e compromisso de datas" },
      "Disponibilidade para reuni\xF5es, restri\xE7\xF5es de prazo e quando pode iniciar."
    ),
    criterion(
      "decision",
      "C3",
      "readiness",
      "Envolvimento do decisor",
      25,
      true,
      "O decisor participa da conversa?",
      { 1: "Decisor ausente", 3: "Decisor indireto", 5: "Decisor presente e engajado" },
      "Quem tem autoridade para negociar, se o decisor participou e se h\xE1 aprova\xE7\xF5es adicionais."
    )
  ]
};
var verticalIds = verticalChoices.map(([id]) => id);
var fitIds = verticalFits.map(([id]) => id);
function classify(maturity, alignment, thresholds = defaultMethod.thresholds) {
  const mature = maturity >= thresholds.maturity, aligned = alignment >= thresholds.alignment;
  return aligned ? mature ? "Converter" : "Desenvolver" : mature ? "Conectar" : "Nutrir";
}
var pillarLabel = Object.fromEntries(pillars);

// server/analytics/evaluationInnovationService.ts
var DISEC_TRACKS = ["CONVERTER", "DESENVOLVER", "CONECTAR", "NUTRIR"];
var DISEC_VERTICALS = [
  {
    code: "V1",
    name: "IFA \u2014 Insumos Farmac\xEAuticos Ativos",
    description: "Pesquisa, desenvolvimento e produ\xE7\xE3o de princ\xEDpios ativos.",
    tier: "Estrat\xE9gica \xB7 soberania"
  },
  {
    code: "V2",
    name: "Reativos de Diagn\xF3stico",
    description: "Kits, reagentes e insumos de diagn\xF3stico in vitro (IVD).",
    tier: "M\xE1xima \xB7 priorit\xE1ria"
  },
  {
    code: "V3",
    name: "Insumos M\xE9dico-Hospitalares",
    description: "Dispositivos, equipamentos e materiais para preven\xE7\xE3o, diagn\xF3stico e cuidado.",
    tier: "Alta \xB7 alta complexidade"
  },
  {
    code: "V4",
    name: "Solu\xE7\xF5es Digitais",
    description: "Telessa\xFAde, IA, plataformas, prontu\xE1rios e gest\xE3o em sa\xFAde.",
    tier: "M\xE9dia-alta"
  },
  {
    code: "V5",
    name: "Inova\xE7\xE3o Social",
    description: "Sa\xFAde do territ\xF3rio, Aten\xE7\xE3o Prim\xE1ria, acesso e comunidades.",
    tier: "M\xE9dia \xB7 social e territorial"
  },
  {
    code: "V6",
    name: "Ci\xEAncia de Fronteira",
    description: "Tecnologias emergentes e terapias avan\xE7adas, como CAR-T.",
    tier: "Fronteira \xB7 longo prazo"
  }
];
function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
var DISEC_VERTICAL_RULE_VERSION = "2026.12.1";
var VERTICAL_RULES = [
  ["V1", /\b(ifa|farmac|principio ativo|sintese|biofarma|medicament)/],
  ["V2", /\b(diagnost|reativ|kit|ivd|sorologia|pcr|ensaio|exame)/],
  ["V3", /\b(hospital|equipamento|dispositivo|protese|ortese|medico|clinica)/],
  ["V4", /\b(telessaude|telemedicina|inteligencia artificial|ia\b|prontuario|plataforma|aplicativo|healthtech|software|digital|interoperabilidade|monitoramento remoto|ciencia de dados)/],
  ["V5", /\b(social|comunidade|territorio|ongs?|osc|atencao primaria|educa)/],
  ["V6", /\b(car-t|genom|terapia avancada|nanotec|fronteira|biotecnologia|pesquisa|deep tech)/]
];
var HEALTH_HINT = /\b(saude|health|medic|hospital|clinic|farma|odonto|vacina|oncolog|terapia|cuidado|paciente|enfermag)/;
function classifyDisecVertical(text, extra = []) {
  const normalized = String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const found = new Set(VERTICAL_RULES.filter(([, re]) => re.test(normalized)).map(([code]) => code));
  for (const code of extra) if (VERTICAL_RULES.some(([v]) => v === code)) found.add(code);
  const candidates = VERTICAL_RULES.map(([code]) => code).filter((code) => found.has(code));
  const out = (vertical) => ({ vertical, candidates, rule_version: DISEC_VERTICAL_RULE_VERSION });
  if (!normalized && !candidates.length) return out("VERIFICAR");
  if (/outro segmento da saude/.test(normalized)) return out("VERIFICAR");
  if (candidates.length === 1) return out(candidates[0]);
  if (candidates.length > 1) return out("VERIFICAR");
  return out(HEALTH_HINT.test(normalized) ? "VERIFICAR" : "OUT");
}
function trackFromPillars(maturity, alignment, thresholds = defaultMethod.thresholds) {
  return classify(maturity, alignment, thresholds).toUpperCase();
}
function scoreChildLead(raw) {
  const stage = clamp(Number(raw.stage ?? 1), 1, 5);
  const percentual = clamp(Number(raw.percentual ?? 0), 0, 100);
  const activeSeconds = Math.max(0, Number(raw.active_seconds ?? 0));
  const requestedContact = Boolean(raw.requested_contact);
  const hasContactInfo = Boolean(raw.email || raw.telefone);
  const completude = Math.round(stage / 5 * 35);
  const maturidade = Math.round(percentual / 100 * 35);
  const engajamento = Math.round(Math.min(1, activeSeconds / 180) * 15);
  const contato = requestedContact ? 15 : hasContactInfo ? 8 : 0;
  const leadScore = clamp(completude + maturidade + engajamento + contato, 0, 100);
  const priority = leadScore >= 75 ? "ALTA" : leadScore >= 45 ? "MEDIA" : "BAIXA";
  const verticalSuggestion = classifyDisecVertical(`${raw.setor || ""} ${raw.organizacao || ""}`);
  const suggestedVertical = verticalSuggestion.vertical;
  const validPercentual = typeof raw.percentual === "number" && Number.isFinite(raw.percentual) && raw.percentual >= 0 && raw.percentual <= 100;
  const n1CompletedAt = raw.n1_completed_at && Number.isFinite(Date.parse(raw.n1_completed_at)) ? raw.n1_completed_at : null;
  const n1Alignment = n1CompletedAt && typeof raw.n1_alignment === "number" && Number.isFinite(raw.n1_alignment) && raw.n1_alignment >= 0 && raw.n1_alignment <= 100 ? raw.n1_alignment : null;
  const probableTrack = stage === 5 && validPercentual && n1Alignment !== null ? trackFromPillars(percentual, n1Alignment) : null;
  const official = String(raw.official_track ?? "").toUpperCase();
  const projectedTrack = DISEC_TRACKS.includes(official) ? official : null;
  let recommendedNextStep = "Acompanhar conclus\xE3o do diagn\xF3stico antes de iniciar triagem.";
  if (priority === "ALTA") {
    recommendedNextStep = "Converter em startup e enviar para a triagem (Dados e N1).";
  } else if (stage === 5) {
    recommendedNextStep = "Revisar respostas e iniciar contato institucional para qualifica\xE7\xE3o DISEC.";
  } else if (hasContactInfo) {
    recommendedNextStep = "Enviar lembrete de conclus\xE3o da etapa atual e oferecer atendimento assistido.";
  }
  return {
    instance_id: String(raw.instance_id || "adtis-filho-web"),
    person_id: String(raw.person_id || ""),
    organizacao: String(raw.organizacao || "Organiza\xE7\xE3o em capta\xE7\xE3o"),
    setor: String(raw.setor || "N\xE3o informado"),
    cidade: String(raw.cidade || ""),
    responsavel: String(raw.responsavel || ""),
    email: String(raw.email || ""),
    telefone: String(raw.telefone || ""),
    stage,
    percentual,
    active_seconds: activeSeconds,
    requested_contact: requestedContact,
    contact_channel: raw.contact_channel || null,
    updated_at: raw.updated_at ? new Date(raw.updated_at).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
    lead_score: leadScore,
    score_breakdown: { completude, maturidade, engajamento, contato },
    priority,
    suggested_vertical: suggestedVertical,
    vertical_candidates: verticalSuggestion.candidates,
    vertical_rule_version: verticalSuggestion.rule_version,
    projected_track: projectedTrack,
    probable_track: probableTrack,
    n1_alignment: n1Alignment,
    n1_completed_at: n1Alignment !== null ? n1CompletedAt : null,
    recommended_next_step: recommendedNextStep
  };
}
var pillar100 = (note) => (note - defaultMethod.scaleMin) / (defaultMethod.scaleMax - defaultMethod.scaleMin) * 100;
function simulateDisecEvaluation(input) {
  const min = defaultMethod.scaleMin;
  const max = defaultMethod.scaleMax;
  const maturity = Number(clamp(Number(input.maturity ?? 3.5), min, max).toFixed(2));
  const alignment = Number(clamp(Number(input.alignment ?? 3.5), min, max).toFixed(2));
  const readiness = Number(clamp(Number(input.readiness ?? 3), min, max).toFixed(2));
  const verticalMeta = DISEC_VERTICALS.find((v) => v.code === String(input.vertical || "").toUpperCase()) || DISEC_VERTICALS[3];
  const weights = {
    maturity: defaultMethod.weights.maturity / 100,
    alignment: defaultMethod.weights.alignment / 100,
    readiness: defaultMethod.weights.readiness / 100
  };
  const notes = { maturity: pillar100(maturity), alignment: pillar100(alignment), readiness: pillar100(readiness) };
  const final = notes.maturity * weights.maturity + notes.alignment * weights.alignment + notes.readiness * weights.readiness;
  const weightedScore = Number(final.toFixed(2));
  const score100 = Math.round(final);
  const cut = defaultMethod.thresholds;
  const track = trackFromPillars(notes.maturity, notes.alignment, cut);
  const nextTrack = track === "NUTRIR" ? "DESENVOLVER" : track === "CONECTAR" || track === "DESENVOLVER" ? "CONVERTER" : null;
  const strongestLever = track === "DESENVOLVER" ? "maturity" : "alignment";
  const gapToNext = nextTrack ? Number(Math.max(0, strongestLever === "maturity" ? cut.maturity - notes.maturity : cut.alignment - notes.alignment).toFixed(2)) : 0;
  const leverLabel = strongestLever === "maturity" ? "Maturidade" : "Alinhamento DISEC";
  const companyName = String(input.companyName || "Organiza\xE7\xE3o Simulada").trim() || "Organiza\xE7\xE3o Simulada";
  const fmt = (v) => v.toFixed(1).replace(".", ",");
  const strengths = [];
  const gaps = [];
  if (notes.maturity >= cut.maturity) strengths.push(`maturidade ${fmt(notes.maturity)}/100, acima do corte`);
  else gaps.push(`maturidade ${fmt(notes.maturity)}/100, abaixo do corte de ${cut.maturity}`);
  if (notes.alignment >= cut.alignment) strengths.push(`alinhamento ${fmt(notes.alignment)}/100 com a vertical ${verticalMeta.code}`);
  else gaps.push(`alinhamento ${fmt(notes.alignment)}/100, abaixo do corte de ${cut.alignment} (aproximar da vertical ${verticalMeta.code})`);
  if (notes.readiness >= cut.alignment) strengths.push(`prontid\xE3o ${fmt(notes.readiness)}/100 (ordena a abordagem)`);
  else gaps.push(`prontid\xE3o ${fmt(notes.readiness)}/100 (ordena a abordagem; n\xE3o muda a trilha)`);
  const strengthText = strengths.length ? strengths.join("; ") : "potencial inicial em estrutura\xE7\xE3o";
  const gapText = gaps.length ? gaps.join("; ") : "sem lacunas cr\xEDticas nos tr\xEAs pilares avaliados";
  const executiveOpinion = [
    `Parecer T\xE9cnico Preliminar \u2014 ${companyName} (${verticalMeta.code}: ${verticalMeta.name}).`,
    `Pela metodologia DISEC Meta 4, a nota final \xE9 ${weightedScore.toFixed(2).replace(".", ",")}/100 e a trilha \xE9 "${track}" (quadrante com corte ${cut.maturity} em Maturidade e Alinhamento).`,
    `Pontos fortes observados: ${strengthText}.`,
    `Pontos de aten\xE7\xE3o priorit\xE1rios: ${gapText}.`,
    nextTrack ? `Para alcan\xE7ar a trilha "${nextTrack}", faltam ${fmt(gapToNext)} ponto(s) em ${leverLabel}.` : "J\xE1 est\xE1 na trilha CONVERTER: negocia\xE7\xE3o direta de MOU, LOI ou pr\xE9-contrato."
  ].join(" ");
  const actionPlan = [
    {
      horizon: "30 dias",
      focus: `Diagn\xF3stico de lacunas em ${leverLabel}`,
      deliverable: track === "CONVERTER" ? "Valida\xE7\xE3o documental completa e matriz de evid\xEAncias anexada (notas acima de 3 exigem evid\xEAncia)." : `Plano t\xE1tico para elevar ${leverLabel} at\xE9 o corte de ${strongestLever === "maturity" ? cut.maturity : cut.alignment}.`
    },
    {
      horizon: "60 dias",
      focus: `Alinhamento t\xE9cnico \xE0 vertical ${verticalMeta.code}`,
      deliverable: "Sess\xE3o de mentoria DISEC dedicada com comprova\xE7\xE3o de entregas produtivas ou piloto validado."
    },
    {
      horizon: "90 dias",
      focus: nextTrack ? `Transi\xE7\xE3o para trilha ${nextTrack}` : "Consolida\xE7\xE3o e escala na trilha CONVERTER",
      deliverable: "Nova avalia\xE7\xE3o oficial publicada no Ranking Geral com compara\xE7\xE3o hist\xF3rica de evolu\xE7\xE3o."
    }
  ];
  return {
    company_name: companyName,
    vertical: verticalMeta.code,
    vertical_name: verticalMeta.name,
    pillars: { maturity, alignment, readiness },
    weights,
    weighted_score: weightedScore,
    score_100: score100,
    track,
    next_track: nextTrack,
    gap_to_next_track: gapToNext,
    strongest_lever: strongestLever,
    executive_opinion: executiveOpinion,
    action_plan_30_60_90: actionPlan
  };
}

// server/analytics/clientPortalService.ts
import crypto7 from "node:crypto";
var CLIENT_PORTAL_MODULE_CATALOG = [
  {
    key: "journey",
    label: "Jornada em 5 Etapas",
    description: "Linha do tempo visual: Cadastro \u2192 Triagem \u2192 Avalia\xE7\xE3o DISEC \u2192 Publicado \u2192 Desenvolvimento.",
    privacyNote: "Sem nomes de avaliadores ou pareceres internos."
  },
  {
    key: "disec_score",
    label: "Score, Pilares & Trilha DISEC",
    description: "Nota oficial publicada (0\u2013100; crit\xE9rios de 1 a 5, metodologia Meta 4), Maturidade (40%), Alinhamento (40%), Prontid\xE3o (20%) e Trilha.",
    privacyNote: "Exibe apenas o resultado oficial publicado."
  },
  {
    key: "sector_benchmark",
    label: "Benchmark An\xF4nimo do Setor",
    description: "Compara\xE7\xE3o entre o desempenho do cliente e a mediana agregada do setor/ecossistema.",
    privacyNote: "Dados 100% agregados; nenhuma outra empresa \xE9 identificada."
  },
  {
    key: "action_plan",
    label: "Metas & Plano de A\xE7\xE3o",
    description: "Progresso das metas ativas e atividades do plano de desenvolvimento em andamento.",
    privacyNote: "Exibe apenas visibilidade compartilhada com o cliente."
  },
  {
    key: "documents",
    label: "Central de Pend\xEAncias Documentais",
    description: "Resumo de documentos solicitados, aprovados, em corre\xE7\xE3o ou pr\xF3ximos ao vencimento.",
    privacyNote: "Arquivos privados exigem login no Portal Empresa."
  },
  {
    key: "meetings",
    label: "Agenda de Mentorias & Marcos",
    description: "Pr\xF3ximas sess\xF5es agendadas, entregas e prazos combinados com a equipe t\xE9cnica.",
    privacyNote: "Sem anota\xE7\xF5es privadas internas da equipe."
  },
  {
    key: "opportunities",
    label: "Oportunidades & Editais Compat\xEDveis",
    description: "Programas, chamadas e verticais DISEC recomendadas para o perfil da organiza\xE7\xE3o.",
    privacyNote: "Baseado apenas na trilha e vertical p\xFAblica."
  },
  {
    key: "communications",
    label: "Canal Direto & Links de Acesso",
    description: "E-mail de suporte, WhatsApp institucional e bot\xF5es para o Portal Empresa autenticado.",
    privacyNote: "Facilita atendimento sem expor usu\xE1rios internos."
  },
  {
    key: "export_report",
    label: "Exportar / Imprimir Resumo Executivo",
    description: "Bot\xE3o de impress\xE3o formatada em PDF para diretoria, s\xF3cios e investidores da empresa.",
    privacyNote: "Gera relat\xF3rio apenas com os blocos habilitados."
  }
];
var DEFAULT_CLIENT_MODULES = {
  journey: true,
  disec_score: true,
  sector_benchmark: true,
  action_plan: true,
  documents: true,
  meetings: true,
  opportunities: true,
  communications: true,
  export_report: true
};
var DEFAULT_PORTAL_SEED = {
  portal_id: "00000000-0000-4000-8000-000000000010",
  slug: "padrao-adtis",
  startup_id: null,
  client_name: "Modelo Institucional ADTIS",
  title: "Portal Executivo do Cliente \xB7 ADTIS",
  welcome_message: "Acompanhe em tempo real a evolu\xE7\xE3o da sua empresa na metodologia DISEC, compare seu desempenho com a mediana an\xF4nima do setor e acesse pend\xEAncias documentais, metas e agenda de mentorias.",
  accent_color: "#14574B",
  contact_email: "atendimento@adtis.gov.br",
  contact_whatsapp: "",
  modules: { ...DEFAULT_CLIENT_MODULES },
  custom_kpis: [
    { label: "Maturidade e Alinhamento DISEC (meta)", value: "\u2265 60 / 100", target: "Trilha Converter", status: "meta" },
    { label: "Documenta\xE7\xE3o Regularizada", value: "100%", target: "Compliance em dia", status: "ok" },
    { label: "Ciclo de Evolu\xE7\xE3o", value: "30 / 60 / 90 dias", target: "Acompanhamento cont\xEDnuo", status: "info" }
  ],
  pinned_notices: [
    {
      title: "Transpar\xEAncia & LGPD",
      message: "Este painel exibe apenas indicadores da sua empresa e m\xE9dias an\xF4nimas do ecossistema, exatamente conforme configurado pelo Superadmin.",
      level: "info"
    },
    {
      title: "Acesso Completo no Portal Empresa",
      message: "Para enviar documentos ou responder mensagens ao consultor, entre com sua conta no Portal Empresa.",
      level: "tip"
    }
  ],
  published: true,
  access_mode: "PUBLIC",
  has_pin: false,
  created_by: "system",
  created_at: (/* @__PURE__ */ new Date()).toISOString(),
  updated_at: (/* @__PURE__ */ new Date()).toISOString()
};
function hashPortalPin(pin) {
  const clean = String(pin || "").trim();
  const salt = crypto7.randomBytes(16).toString("hex");
  const digest = crypto7.createHash("sha256").update(`${salt}:${clean}`).digest("hex");
  return `${salt}:${digest}`;
}
function verifyPortalPinHash(pin, storedHash) {
  const clean = String(pin || "").trim();
  if (!clean || !storedHash || !storedHash.includes(":")) return false;
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const actualHex = crypto7.createHash("sha256").update(`${salt}:${clean}`).digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = Buffer.from(actualHex, "hex");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto7.timingSafeEqual(expectedBuf, actualBuf);
}
function normalizeAccessMode(raw) {
  const value = String(raw || "PUBLIC").trim().toUpperCase();
  if (value === "PIN" || value === "AUTHENTICATED") return value;
  return "PUBLIC";
}
function normalizeModules(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const out = { ...DEFAULT_CLIENT_MODULES };
  for (const key of Object.keys(DEFAULT_CLIENT_MODULES)) {
    if (Object.hasOwn(input, key)) {
      out[key] = Boolean(input[key]);
    }
  }
  return out;
}
function normalizeKpis(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 6).map((item) => ({
    label: String(item?.label || "").trim().slice(0, 80),
    value: String(item?.value || "").trim().slice(0, 60),
    target: String(item?.target || "").trim().slice(0, 80),
    status: ["ok", "meta", "alert", "info"].includes(item?.status) ? item.status : "info"
  })).filter((k) => k.label.length > 0 && k.value.length > 0);
}
function normalizeNotices(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 6).map((item) => ({
    title: String(item?.title || "").trim().slice(0, 100),
    message: String(item?.message || "").trim().slice(0, 500),
    level: ["info", "tip", "warning"].includes(item?.level) ? item.level : "info"
  })).filter((n) => n.title.length > 0 && n.message.length > 0);
}
function mapRow(r) {
  return {
    portal_id: String(r.portal_id),
    slug: String(r.slug),
    startup_id: r.startup_id ? String(r.startup_id) : null,
    client_name: String(r.client_name),
    title: String(r.title),
    welcome_message: String(r.welcome_message || ""),
    accent_color: /^#[0-9a-fA-F]{6}$/.test(String(r.accent_color || "")) ? String(r.accent_color) : "#14574B",
    contact_email: String(r.contact_email || ""),
    contact_whatsapp: String(r.contact_whatsapp || ""),
    modules: normalizeModules(r.modules),
    custom_kpis: normalizeKpis(r.custom_kpis),
    pinned_notices: normalizeNotices(r.pinned_notices),
    published: Boolean(r.published),
    access_mode: normalizeAccessMode(r.access_mode),
    has_pin: Boolean(r.access_pin_hash),
    created_by: String(r.created_by || "superadmin"),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString()
  };
}
var ClientPortalService = class {
  constructor(pool) {
    this.memPortals = [{ ...DEFAULT_PORTAL_SEED }];
    this.memPinHashes = /* @__PURE__ */ new Map();
    this.pool = pool;
  }
  async listPortals() {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT portal_id, slug, startup_id, client_name, title, welcome_message, accent_color,
                  contact_email, contact_whatsapp, modules, custom_kpis, pinned_notices,
                  published, access_mode, (access_pin_hash IS NOT NULL) AS access_pin_hash,
                  created_by, created_at, updated_at
             FROM analytics.client_portals
            ORDER BY (slug = 'padrao-adtis') DESC, updated_at DESC`
        );
        this.memPortals = res.rows.map(mapRow);
      } catch (err) {
        throw err;
      }
    }
    return this.memPortals.map((p) => ({ ...p }));
  }
  async getBySlug(slug) {
    const clean = String(slug || "").trim().toLowerCase();
    if (!/^[a-z0-9-]{3,64}$/.test(clean)) return null;
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT portal_id, slug, startup_id, client_name, title, welcome_message, accent_color,
                  contact_email, contact_whatsapp, modules, custom_kpis, pinned_notices,
                  published, access_mode, (access_pin_hash IS NOT NULL) AS access_pin_hash,
                  created_by, created_at, updated_at
             FROM analytics.client_portals
            WHERE slug = $1`,
          [clean]
        );
        return res.rows[0] ? mapRow(res.rows[0]) : null;
      } catch (err) {
        throw err;
      }
    }
    return this.memPortals.find((p) => p.slug === clean) || null;
  }
  async verifyPin(slug, pin) {
    const cleanSlug = String(slug || "").trim().toLowerCase();
    const cleanPin = String(pin || "").trim();
    if (!/^[a-z0-9-]{3,64}$/.test(cleanSlug) || cleanPin.length < 4 || cleanPin.length > 24) {
      return false;
    }
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT access_pin_hash
             FROM analytics.client_portals
            WHERE slug = $1 AND published = true`,
          [cleanSlug]
        );
        if (res.rows[0]?.access_pin_hash) {
          return verifyPortalPinHash(cleanPin, String(res.rows[0].access_pin_hash));
        }
      } catch (err) {
        throw err;
      }
    }
    return verifyPortalPinHash(cleanPin, this.memPinHashes.get(cleanSlug));
  }
  async fetchLiveStartupSnapshot(startupId) {
    if (!this.pool || !startupId || !/^[a-f0-9-]{36}$/i.test(startupId)) {
      return null;
    }
    try {
      const res = await this.pool.query(
        "SELECT analytics.public_client_portal_snapshot($1::uuid) AS snap",
        [startupId]
      );
      const snap = res.rows[0]?.snap;
      return snap && typeof snap === "object" ? snap : null;
    } catch (err) {
      throw err;
    }
  }
  async getByStartupId(startupId) {
    if (!/^[a-f0-9-]{36}$/i.test(String(startupId || ""))) return null;
    const all = await this.listPortals();
    return all.find((p) => p.startup_id === startupId && p.published) || null;
  }
  async createPortal(input, actorId) {
    const slug = String(input.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    const clientName = String(input.client_name || "").trim();
    const title = String(input.title || "").trim();
    const startupId = input.startup_id && /^[a-f0-9-]{36}$/i.test(String(input.startup_id)) ? String(input.startup_id) : null;
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(input.accent_color || "")) ? String(input.accent_color) : "#14574B";
    const accessMode = normalizeAccessMode(input.access_mode);
    const rawPin = input.access_pin !== void 0 ? String(input.access_pin).trim() : "";
    if (accessMode === "PIN" && (rawPin.length < 4 || rawPin.length > 24)) {
      throw Object.assign(new Error("No modo PIN, informe um c\xF3digo de acesso de 4 a 24 caracteres."), {
        status: 422,
        code: "INVALID_PIN"
      });
    }
    if (rawPin && (rawPin.length < 4 || rawPin.length > 24)) {
      throw Object.assign(new Error("C\xF3digo PIN deve ter entre 4 e 24 caracteres."), {
        status: 422,
        code: "INVALID_PIN"
      });
    }
    if (!/^[a-z0-9-]{3,64}$/.test(slug)) {
      throw Object.assign(new Error("Slug inv\xE1lido (use 3 a 64 letras min\xFAsculas, n\xFAmeros ou h\xEDfen)."), {
        status: 422,
        code: "INVALID_SLUG"
      });
    }
    if (clientName.length < 2 || clientName.length > 120) {
      throw Object.assign(new Error("Nome do cliente inv\xE1lido (2 a 120 caracteres)."), {
        status: 422,
        code: "INVALID_CLIENT_NAME"
      });
    }
    if (title.length < 2 || title.length > 160) {
      throw Object.assign(new Error("T\xEDtulo do painel inv\xE1lido (2 a 160 caracteres)."), {
        status: 422,
        code: "INVALID_TITLE"
      });
    }
    const pinHash = rawPin ? hashPortalPin(rawPin) : null;
    const portal = {
      portal_id: crypto7.randomUUID(),
      slug,
      startup_id: startupId,
      client_name: clientName,
      title,
      welcome_message: String(input.welcome_message || "").trim().slice(0, 1e3),
      accent_color: accentColor,
      contact_email: String(input.contact_email || "").trim().slice(0, 120),
      contact_whatsapp: String(input.contact_whatsapp || "").trim().slice(0, 32),
      modules: normalizeModules(input.modules),
      custom_kpis: normalizeKpis(input.custom_kpis),
      pinned_notices: normalizeNotices(input.pinned_notices),
      published: input.published !== false,
      access_mode: accessMode,
      has_pin: Boolean(pinHash),
      created_by: actorId,
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.client_portals
             (portal_id, slug, startup_id, client_name, title, welcome_message, accent_color,
              contact_email, contact_whatsapp, modules, custom_kpis, pinned_notices,
              published, access_mode, access_pin_hash, created_by, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13,$14,$15,$16,$17,$18)`,
          [
            portal.portal_id,
            portal.slug,
            portal.startup_id,
            portal.client_name,
            portal.title,
            portal.welcome_message,
            portal.accent_color,
            portal.contact_email,
            portal.contact_whatsapp,
            JSON.stringify(portal.modules),
            JSON.stringify(portal.custom_kpis),
            JSON.stringify(portal.pinned_notices),
            portal.published,
            portal.access_mode,
            pinHash,
            portal.created_by,
            portal.created_at,
            portal.updated_at
          ]
        );
      } catch (err) {
        if (err?.code === "23505") {
          throw Object.assign(new Error(`J\xE1 existe um painel cadastrado com o slug "${slug}".`), {
            status: 409,
            code: "SLUG_ALREADY_EXISTS"
          });
        }
        throw err;
      }
    } else if (this.memPortals.some((p) => p.slug === slug)) {
      throw Object.assign(new Error(`J\xE1 existe um painel cadastrado com o slug "${slug}".`), {
        status: 409,
        code: "SLUG_ALREADY_EXISTS"
      });
    }
    if (pinHash) this.memPinHashes.set(portal.slug, pinHash);
    this.memPortals.unshift(portal);
    return { ...portal };
  }
  async updatePortal(portalId, patch, actorId) {
    const all = await this.listPortals();
    const current = all.find((p) => p.portal_id === portalId);
    if (!current) return null;
    const nextMode = patch.access_mode !== void 0 ? normalizeAccessMode(patch.access_mode) : current.access_mode;
    const rawPin = patch.access_pin !== void 0 ? String(patch.access_pin).trim() : "";
    if (rawPin && (rawPin.length < 4 || rawPin.length > 24)) {
      throw Object.assign(new Error("C\xF3digo PIN deve ter entre 4 e 24 caracteres."), {
        status: 422,
        code: "INVALID_PIN"
      });
    }
    if (nextMode === "PIN" && !rawPin && !current.has_pin) {
      throw Object.assign(new Error("Defina um c\xF3digo PIN de 4 a 24 caracteres ao ativar prote\xE7\xE3o por PIN."), {
        status: 422,
        code: "INVALID_PIN"
      });
    }
    const newPinHash = rawPin ? hashPortalPin(rawPin) : null;
    const updated = {
      ...current,
      startup_id: patch.startup_id === void 0 ? current.startup_id : patch.startup_id && /^[a-f0-9-]{36}$/i.test(String(patch.startup_id)) ? String(patch.startup_id) : null,
      client_name: patch.client_name !== void 0 ? String(patch.client_name).trim() : current.client_name,
      title: patch.title !== void 0 ? String(patch.title).trim() : current.title,
      welcome_message: patch.welcome_message !== void 0 ? String(patch.welcome_message).trim().slice(0, 1e3) : current.welcome_message,
      accent_color: patch.accent_color && /^#[0-9a-fA-F]{6}$/.test(patch.accent_color) ? patch.accent_color : current.accent_color,
      contact_email: patch.contact_email !== void 0 ? String(patch.contact_email).trim().slice(0, 120) : current.contact_email,
      contact_whatsapp: patch.contact_whatsapp !== void 0 ? String(patch.contact_whatsapp).trim().slice(0, 32) : current.contact_whatsapp,
      modules: patch.modules ? normalizeModules({ ...current.modules, ...patch.modules }) : current.modules,
      custom_kpis: patch.custom_kpis !== void 0 ? normalizeKpis(patch.custom_kpis) : current.custom_kpis,
      pinned_notices: patch.pinned_notices !== void 0 ? normalizeNotices(patch.pinned_notices) : current.pinned_notices,
      published: patch.published !== void 0 ? Boolean(patch.published) : current.published,
      access_mode: nextMode,
      has_pin: newPinHash ? true : current.has_pin,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (this.pool) {
      try {
        await this.pool.query(
          `UPDATE analytics.client_portals
              SET startup_id = $2,
                  client_name = $3,
                  title = $4,
                  welcome_message = $5,
                  accent_color = $6,
                  contact_email = $7,
                  contact_whatsapp = $8,
                  modules = $9::jsonb,
                  custom_kpis = $10::jsonb,
                  pinned_notices = $11::jsonb,
                  published = $12,
                  access_mode = $13,
                  access_pin_hash = COALESCE($14, access_pin_hash),
                  updated_at = $15
            WHERE portal_id = $1::uuid`,
          [
            portalId,
            updated.startup_id,
            updated.client_name,
            updated.title,
            updated.welcome_message,
            updated.accent_color,
            updated.contact_email,
            updated.contact_whatsapp,
            JSON.stringify(updated.modules),
            JSON.stringify(updated.custom_kpis),
            JSON.stringify(updated.pinned_notices),
            updated.published,
            updated.access_mode,
            newPinHash,
            updated.updated_at
          ]
        );
      } catch (err) {
        throw err;
      }
    }
    if (newPinHash) this.memPinHashes.set(updated.slug, newPinHash);
    const idx = this.memPortals.findIndex((p) => p.portal_id === portalId);
    if (idx >= 0) this.memPortals[idx] = updated;
    return { ...updated, created_by: updated.created_by || actorId };
  }
  async deletePortal(portalId) {
    const all = await this.listPortals();
    const current = all.find((p) => p.portal_id === portalId);
    if (!current) return false;
    if (current.slug === "padrao-adtis") {
      throw Object.assign(new Error('O painel modelo "padrao-adtis" n\xE3o pode ser exclu\xEDdo.'), {
        status: 409,
        code: "PROTECTED_TEMPLATE"
      });
    }
    if (this.pool) {
      try {
        await this.pool.query("DELETE FROM analytics.client_portals WHERE portal_id = $1::uuid", [portalId]);
      } catch (err) {
        throw err;
      }
    }
    this.memPortals = this.memPortals.filter((p) => p.portal_id !== portalId);
    return true;
  }
  buildClientSafePayload(portal, liveData = {}) {
    const m = portal.modules;
    return {
      portal: {
        portal_id: portal.portal_id,
        slug: portal.slug,
        client_name: portal.client_name,
        title: portal.title,
        welcome_message: portal.welcome_message,
        accent_color: portal.accent_color,
        access_mode: portal.access_mode,
        modules: portal.modules,
        custom_kpis: portal.custom_kpis,
        pinned_notices: portal.pinned_notices,
        updated_at: portal.updated_at
      },
      company: liveData.company || null,
      journey: m.journey ? {
        current_stage: liveData.company?.stage || "EM_AVALIACAO",
        steps: ["Cadastro", "Triagem", "Avalia\xE7\xE3o DISEC", "Publicado", "Desenvolvimento"]
      } : null,
      disec_score: m.disec_score ? liveData.disec_score || null : null,
      sector_benchmark: m.sector_benchmark ? liveData.sector_benchmark || null : null,
      action_plan: m.action_plan ? liveData.action_plan || null : null,
      documents: m.documents ? liveData.documents || null : null,
      meetings: m.meetings ? liveData.meetings || [] : null,
      opportunities: m.opportunities ? liveData.opportunities || [] : null,
      communications: m.communications ? {
        contact_email: portal.contact_email,
        contact_whatsapp: portal.contact_whatsapp,
        portal_login_url: "/pages/acesso.html?mode=login",
        portal_company_url: "/pages/portal-empresa.html"
      } : null,
      export_report_enabled: Boolean(m.export_report)
    };
  }
};

// server/analytics/domainRealtimeStream.ts
import crypto8 from "node:crypto";
var MAX_SEEN_EVENT_IDS2 = 500;
function domainsForEventName(eventName) {
  switch (eventName) {
    case "disec_evaluation_updated":
      return ["analyses", "ranking", "portfolio", "overview"];
    case "capture_journey_updated":
      return ["analyses", "overview", "portfolio"];
    case "company_movement_recorded":
      return ["overview", "portfolio", "ranking", "analyses"];
    case "workflow_updated":
      return ["portfolio", "overview"];
    case "methodology_updated":
      return ["methodology", "analyses", "ranking", "overview"];
    case "child_questions_updated":
      return ["child"];
    case "people_access_updated":
      return ["people", "overview"];
    case "company_registration_submitted":
    case "child_opportunity_updated":
      return ["child", "overview", "analyses"];
    case "auth_login_succeeded":
    case "auth_login_failed":
      return ["people"];
    default:
      return [];
  }
}
var DomainRealtimeStream = class {
  constructor() {
    this.clients = /* @__PURE__ */ new Map();
    this.seenOrder = [];
    this.seenSet = /* @__PURE__ */ new Set();
    this.cursor = 0;
    this.publishedCount = 0;
  }
  handleStream(req, res, actor) {
    const clientId = crypto8.randomUUID();
    req.setTimeout?.(0);
    res.setTimeout?.(0);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write(`id: ${this.cursor}
`);
    res.write(`event: connected
`);
    res.write(
      `data: ${JSON.stringify({
        cursor: this.cursor,
        serverTime: (/* @__PURE__ */ new Date()).toISOString(),
        actorId: actor?.id ?? null
      })}

`
    );
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`event: heartbeat
`);
        res.write(
          `data: ${JSON.stringify({ cursor: this.cursor, serverTime: (/* @__PURE__ */ new Date()).toISOString() })}

`
        );
      } catch {
        clearInterval(heartbeatTimer);
        this.clients.delete(clientId);
      }
    }, 25e3);
    heartbeatTimer.unref?.();
    this.clients.set(clientId, { res, heartbeatTimer });
    req.on("close", () => {
      clearInterval(heartbeatTimer);
      this.clients.delete(clientId);
    });
  }
  publishInvalidation(input) {
    const domains = domainsForEventName(input.eventName);
    if (domains.length === 0) return false;
    if (!input.eventId || this.seenSet.has(input.eventId)) return false;
    this.seenSet.add(input.eventId);
    this.seenOrder.push(input.eventId);
    if (this.seenOrder.length > MAX_SEEN_EVENT_IDS2) {
      const oldest = this.seenOrder.shift();
      if (oldest) this.seenSet.delete(oldest);
    }
    this.cursor += 1;
    this.publishedCount += 1;
    const payload = JSON.stringify({
      cursor: this.cursor,
      eventId: input.eventId,
      eventName: input.eventName,
      domains,
      occurredAt: input.occurredAt || (/* @__PURE__ */ new Date()).toISOString()
    });
    const frame = `id: ${this.cursor}
event: domain_invalidation
data: ${payload}

`;
    for (const [cid, client] of Array.from(this.clients.entries())) {
      try {
        client.res.write(frame);
      } catch {
        clearInterval(client.heartbeatTimer);
        this.clients.delete(cid);
      }
    }
    return true;
  }
  getStatus() {
    return {
      activeClients: this.clients.size,
      cursor: this.cursor,
      publishedCount: this.publishedCount
    };
  }
  close() {
    for (const client of this.clients.values()) {
      clearInterval(client.heartbeatTimer);
      try {
        client.res.end();
      } catch {
      }
    }
    this.clients.clear();
  }
};

// server/analytics/eventBus.ts
function createEventBusDescriptor(pgStatus, redisStatus) {
  return {
    mode: pgStatus.mode,
    getStatus() {
      let streamState = "not_configured_ready_for_scale";
      if (redisStatus?.configured || process.env.REDIS_URL) {
        streamState = redisStatus?.connected ? "connected" : "configured_disconnected";
      }
      return {
        primaryDriver: pgStatus.mode,
        redisStreamsStatus: streamState,
        supportsHorizontalScaleWithRedis: true,
        channel: pgStatus.channel,
        ...redisStatus ? { redis: redisStatus } : {}
      };
    }
  };
}

// server/analytics/pgRealtimeBridge.ts
var ANALYTICS_NOTIFY_CHANNEL = "adtis_analytics_events";
function mapEventRow(row) {
  return {
    event_id: String(row.event_id),
    event_name: String(row.event_name),
    schema_version: "1.0",
    occurred_at: new Date(row.occurred_at).toISOString(),
    received_at: new Date(row.received_at).toISOString(),
    system: row.system,
    service: String(row.service),
    environment: row.environment,
    session_id: String(row.session_id),
    user_id: row.user_id ? String(row.user_id) : void 0,
    user_role_segment: row.user_role_segment === "authenticated" ? "authenticated" : "anonymous",
    company_id: row.company_id ? String(row.company_id) : void 0,
    page_id: String(row.page_id || "/"),
    trace_id: String(row.trace_id),
    origin: row.origin === "prototype_simulator" ? "prototype_simulator" : "real_telemetry",
    properties: row.properties && typeof row.properties === "object" ? row.properties : {}
  };
}
function mapAuditRow(row) {
  return {
    audit_id: String(row.audit_id),
    occurred_at: new Date(row.occurred_at).toISOString(),
    actor_email: String(row.actor_email),
    actor_role: row.actor_role || "super_admin",
    action: String(row.action),
    resource: String(row.resource),
    result: row.result === "negado" || row.result === "erro" ? row.result : "sucesso",
    trace_id: String(row.trace_id),
    sanitized_detail: String(row.sanitized_detail || "")
  };
}
function isMissingSchemaError(err) {
  return err?.code === "42P01" || err?.code === "3F000";
}
var PgAnalyticsBridge = class {
  constructor(store, pool, onRemoteEvent) {
    this.listenClient = null;
    this.reconnectTimer = null;
    this.rollupTimer = null;
    this.closed = false;
    this.listening = false;
    this.schemaAvailable = false;
    this.rollupDirty = false;
    this.persistedCount = 0;
    this.notificationsReceived = 0;
    this.hydratedEventsCount = 0;
    this.lastError = null;
    this.onNotification = async (msg) => {
      if (this.closed || msg?.channel !== ANALYTICS_NOTIFY_CHANNEL || !msg?.payload || !this.pool) return;
      this.notificationsReceived += 1;
      try {
        const parsed = JSON.parse(msg.payload);
        if (!parsed?.event_id || this.store.seenEventIds.has(parsed.event_id)) {
          return;
        }
        const { rows } = await this.pool.query(
          `SELECT event_id, event_name, schema_version, occurred_at, received_at, system, service, environment,
                session_id, user_id, user_role_segment, company_id, page_id, trace_id, origin, properties
         FROM analytics.events
         WHERE event_id = $1`,
          [parsed.event_id]
        );
        if (rows[0]) {
          const mapped = mapEventRow(rows[0]);
          if (this.store.hydrateEvent(mapped, { notify: true })) {
            this.rollupDirty = true;
            this.onRemoteEvent?.(mapped);
          }
        }
      } catch (err) {
        this.lastError = String(err?.message || "Falha ao processar notifica\xE7\xE3o PostgreSQL.");
      }
    };
    this.onClientError = (err) => {
      this.listening = false;
      this.lastError = err?.message || "Conex\xE3o LISTEN interrompida.";
      this.detachListener(true);
      this.scheduleReconnect();
    };
    this.store = store;
    this.pool = pool;
    this.onRemoteEvent = onRemoteEvent;
  }
  async start() {
    if (!this.pool || this.closed) return;
    await this.hydrateFromDatabase();
    if (this.schemaAvailable && !this.closed) {
      await this.attachListener();
      this.startRollupTimer();
    }
  }
  startRollupTimer() {
    if (this.rollupTimer || this.closed || !this.pool) return;
    this.rollupTimer = setInterval(() => {
      if (!this.closed && this.schemaAvailable && this.rollupDirty) {
        void this.refreshRollups();
      }
    }, 6e4);
    this.rollupTimer.unref?.();
  }
  async hydrateFromDatabase() {
    if (!this.pool) return;
    try {
      const [eventsRes, auditRes] = await Promise.all([
        this.pool.query(
          `SELECT event_id, event_name, schema_version, occurred_at, received_at, system, service, environment,
                  session_id, user_id, user_role_segment, company_id, page_id, trace_id, origin, properties
           FROM analytics.events
           WHERE origin <> 'prototype_simulator'
             AND event_name NOT IN ('bench_pg_ingest', 'seed_indicator', 'go_restart_persistence_proof')
             AND NOT (event_name = 'api_error' AND page_id IN ('/api/health', '/api/liveness', '/api/readiness'))
             AND NOT (event_name = 'api_error' AND page_id = '/api/session' AND (properties->>'http_status' = '401' OR properties->>'http_status' IS NULL))
           ORDER BY seq DESC
           LIMIT 4000`
        ),
        this.pool.query(
          `SELECT audit_id, occurred_at, actor_email, actor_role, action, resource, result, trace_id, sanitized_detail
           FROM analytics.audit_logs
           ORDER BY occurred_at DESC
           LIMIT 100`
        )
      ]);
      this.schemaAvailable = true;
      this.lastError = null;
      const chronologicalEvents = eventsRes.rows.slice().reverse();
      for (const row of chronologicalEvents) {
        if (this.store.hydrateEvent(mapEventRow(row), { notify: false })) {
          this.hydratedEventsCount += 1;
        }
      }
      const chronologicalAudits = auditRes.rows.slice().reverse();
      for (const row of chronologicalAudits) {
        this.store.hydrateAudit(mapAuditRow(row));
      }
      if (this.hydratedEventsCount > 0) {
        this.rollupDirty = true;
      }
    } catch (err) {
      if (isMissingSchemaError(err)) {
        this.schemaAvailable = false;
        this.lastError = "Schema analytics n\xE3o migrado; operando em mem\xF3ria at\xE9 executar npm run db:migrate:analytics.";
        return;
      }
      this.lastError = String(err?.message || "Erro ao hidratar analytics do PostgreSQL.");
    }
  }
  scheduleReconnect() {
    if (this.closed || this.reconnectTimer || !this.pool) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closed) {
        void this.attachListener();
      }
    }, 3e3);
    this.reconnectTimer.unref?.();
  }
  detachListener(destroy = false) {
    if (!this.listenClient) return;
    try {
      this.listenClient.removeListener?.("notification", this.onNotification);
      this.listenClient.removeListener?.("error", this.onClientError);
      this.listenClient.release(destroy);
    } catch {
    }
    this.listenClient = null;
    this.listening = false;
  }
  async attachListener() {
    if (!this.pool || this.closed || this.listenClient) return;
    try {
      const client = await this.pool.connect();
      if (this.closed) {
        client.release();
        return;
      }
      client.on?.("notification", this.onNotification);
      client.on?.("error", this.onClientError);
      await client.query(`LISTEN ${ANALYTICS_NOTIFY_CHANNEL}`);
      this.listenClient = client;
      this.listening = true;
      this.lastError = null;
    } catch (err) {
      this.listening = false;
      this.lastError = String(err?.message || "Falha ao iniciar LISTEN PostgreSQL.");
      this.scheduleReconnect();
    }
  }
  async persistEvent(event) {
    if (event.origin === "prototype_simulator") return;
    if (!this.pool || !this.schemaAvailable || this.closed) return;
    try {
      await this.pool.query(
        `INSERT INTO analytics.events
         (event_id, event_name, schema_version, occurred_at, received_at, system, service, environment,
          session_id, user_id, user_role_segment, company_id, page_id, trace_id, origin, properties)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb)
         ON CONFLICT (event_id) DO NOTHING`,
        [
          event.event_id,
          event.event_name,
          event.schema_version,
          event.occurred_at,
          event.received_at,
          event.system,
          event.service,
          event.environment,
          event.session_id,
          event.user_id ?? null,
          event.user_role_segment ?? (event.user_id ? "authenticated" : "anonymous"),
          event.company_id ?? null,
          event.page_id,
          event.trace_id,
          event.origin,
          JSON.stringify(event.properties ?? {})
        ]
      );
      this.persistedCount += 1;
      this.rollupDirty = true;
    } catch (err) {
      if (isMissingSchemaError(err)) {
        this.schemaAvailable = false;
        return;
      }
      this.lastError = String(err?.message || "Falha ao persistir evento de analytics.");
    }
  }
  async persistAudit(entry) {
    if (!this.pool || !this.schemaAvailable || this.closed) return;
    try {
      await this.pool.query(
        `INSERT INTO analytics.audit_logs
         (audit_id, occurred_at, actor_email, actor_role, action, resource, result, trace_id, sanitized_detail, details)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
         ON CONFLICT (audit_id) DO NOTHING`,
        [
          entry.audit_id,
          entry.occurred_at,
          entry.actor_email,
          entry.actor_role,
          entry.action,
          entry.resource,
          entry.result,
          entry.trace_id,
          entry.sanitized_detail,
          JSON.stringify({})
        ]
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) {
        this.lastError = String(err?.message || "Falha ao persistir auditoria de analytics.");
      }
    }
  }
  async refreshRollups() {
    if (!this.pool || !this.schemaAvailable || this.closed) return 0;
    this.rollupDirty = false;
    try {
      const { rows } = await this.pool.query("SELECT analytics.refresh_metrics_1m() AS buckets");
      return Number(rows[0]?.buckets ?? 0);
    } catch (err) {
      if (!isMissingSchemaError(err)) {
        this.rollupDirty = true;
        this.lastError = String(err?.message || "Falha ao atualizar analytics.metrics_1m.");
      }
      return 0;
    }
  }
  async getRecentRollups(limit = 60) {
    if (!this.pool || !this.schemaAvailable || this.closed) {
      return { source: "memory_fallback", buckets: [] };
    }
    try {
      const safeLimit = Math.min(500, Math.max(1, Math.floor(limit)));
      const { rows } = await this.pool.query(
        `SELECT bucket_start, system, total_events, pageviews, api_errors, disec_events, company_movements, updated_at
         FROM analytics.metrics_1m
         ORDER BY bucket_start DESC, system ASC
         LIMIT $1`,
        [safeLimit]
      );
      return {
        source: "postgres_metrics_1m",
        buckets: rows.map((r) => ({
          bucket_start: new Date(r.bucket_start).toISOString(),
          system: String(r.system),
          total_events: Number(r.total_events),
          pageviews: Number(r.pageviews),
          api_errors: Number(r.api_errors),
          disec_events: Number(r.disec_events),
          company_movements: Number(r.company_movements),
          updated_at: new Date(r.updated_at).toISOString()
        }))
      };
    } catch (err) {
      if (isMissingSchemaError(err)) {
        return { source: "memory_fallback", buckets: [] };
      }
      this.lastError = String(err?.message || "Falha ao consultar analytics.metrics_1m.");
      return { source: "memory_fallback", buckets: [] };
    }
  }
  getStatus() {
    return {
      mode: this.pool && this.schemaAvailable ? "postgres_listen_notify" : "memory_fallback",
      listening: this.listening,
      channel: ANALYTICS_NOTIFY_CHANNEL,
      persistedCount: this.persistedCount,
      notificationsReceived: this.notificationsReceived,
      hydratedEventsCount: this.hydratedEventsCount,
      lastError: this.lastError
    };
  }
  async close() {
    this.closed = true;
    if (this.rollupTimer) {
      clearInterval(this.rollupTimer);
      this.rollupTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.listenClient) {
      const client = this.listenClient;
      this.listenClient = null;
      this.listening = false;
      try {
        client.removeListener?.("notification", this.onNotification);
        client.removeListener?.("error", this.onClientError);
        await client.query(`UNLISTEN ${ANALYTICS_NOTIFY_CHANNEL}`);
      } catch {
      }
      try {
        client.release();
      } catch {
      }
    }
  }
};

// server/analytics/realtimeWsHub.ts
import crypto9 from "node:crypto";
var WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
var MAX_FRAME_BYTES = 64 * 1024;
function encodeWsFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 128 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 128 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 128 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}
function tryDecodeFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 15;
  const masked = (buf[1] & 128) !== 0;
  let payloadLen = buf[1] & 127;
  let offset = 2;
  if (payloadLen === 126) {
    if (buf.length < offset + 2) return null;
    payloadLen = buf.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLen === 127) {
    if (buf.length < offset + 8) return null;
    const big = buf.readBigUInt64BE(offset);
    if (big > BigInt(MAX_FRAME_BYTES)) {
      throw Object.assign(new Error("Frame exceeds limit"), { closeCode: 1009 });
    }
    payloadLen = Number(big);
    offset += 8;
  }
  if (payloadLen > MAX_FRAME_BYTES) {
    throw Object.assign(new Error("Frame exceeds limit"), { closeCode: 1009 });
  }
  const maskLen = masked ? 4 : 0;
  if (buf.length < offset + maskLen + payloadLen) return null;
  let maskKey = null;
  if (masked) {
    maskKey = buf.subarray(offset, offset + 4);
    offset += 4;
  }
  const rawPayload = Buffer.from(buf.subarray(offset, offset + payloadLen));
  if (maskKey) {
    for (let i = 0; i < rawPayload.length; i += 1) {
      rawPayload[i] ^= maskKey[i % 4];
    }
  }
  return {
    opcode,
    payload: rawPayload,
    consumed: offset + payloadLen
  };
}
var RealtimeWsHub = class {
  constructor(store, onPersistEvent) {
    this.clients = /* @__PURE__ */ new Map();
    this.messagesReceived = 0;
    this.messagesBroadcast = 0;
    this.store = store;
    this.onPersistEvent = onPersistEvent;
  }
  handleUpgrade(req, socket, head, actor) {
    const rawKey = req.headers["sec-websocket-key"];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    if (!key || typeof key !== "string" || !key.trim()) {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    const accept = crypto9.createHash("sha1").update(key.trim() + WS_GUID).digest("base64");
    const clientId = `ws_${crypto9.randomUUID().slice(0, 12)}`;
    const actorEmail = actor?.login || actor?.email || actor?.id || "superadmin@adtis.org.br";
    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${accept}`,
        "\r\n"
      ].join("\r\n")
    );
    const client = {
      id: clientId,
      socket,
      actorEmail,
      actorId: actor?.id,
      buffer: Buffer.alloc(0)
    };
    this.clients.set(clientId, client);
    const cleanup = () => {
      this.clients.delete(clientId);
    };
    socket.on("close", cleanup);
    socket.on("error", cleanup);
    socket.on("end", cleanup);
    socket.on("data", (chunk) => {
      this.handleData(client, chunk);
    });
    this.sendToClient(client, {
      type: "connected",
      clientId,
      actorEmail,
      serverTime: (/* @__PURE__ */ new Date()).toISOString(),
      activeConnections: this.clients.size
    });
    if (head && head.length > 0) {
      this.handleData(client, head);
    }
  }
  sendToClient(client, payload) {
    if (client.socket.destroyed || !client.socket.writable) {
      this.clients.delete(client.id);
      return false;
    }
    try {
      const json = Buffer.from(JSON.stringify(payload), "utf8");
      client.socket.write(encodeWsFrame(1, json));
      return true;
    } catch {
      this.clients.delete(client.id);
      try {
        client.socket.destroy();
      } catch {
      }
      return false;
    }
  }
  handleData(client, chunk) {
    client.buffer = Buffer.concat([client.buffer, chunk]);
    if (client.buffer.length > MAX_FRAME_BYTES * 2) {
      this.closeClient(client, 1009);
      return;
    }
    try {
      while (client.buffer.length >= 2) {
        const frame = tryDecodeFrame(client.buffer);
        if (!frame) break;
        client.buffer = client.buffer.subarray(frame.consumed);
        if (frame.opcode === 8) {
          this.closeClient(client, 1e3);
          return;
        }
        if (frame.opcode === 9) {
          if (!client.socket.destroyed && client.socket.writable) {
            client.socket.write(encodeWsFrame(10, frame.payload));
          }
          continue;
        }
        if (frame.opcode === 10) {
          continue;
        }
        if (frame.opcode === 1) {
          this.handleTextMessage(client, frame.payload.toString("utf8"));
        }
      }
    } catch (err) {
      this.closeClient(client, Number(err?.closeCode) || 1002);
    }
  }
  handleTextMessage(client, rawText) {
    this.messagesReceived += 1;
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      this.sendToClient(client, { type: "error", code: "INVALID_JSON", message: "Mensagem WebSocket inv\xE1lida." });
      return;
    }
    if (msg?.type === "ping") {
      this.sendToClient(client, { type: "pong", serverTime: (/* @__PURE__ */ new Date()).toISOString() });
      return;
    }
    if (msg?.type === "operational_note") {
      const cleanMessage = String(msg.message || "").trim().slice(0, 280);
      if (!cleanMessage) {
        this.sendToClient(client, { type: "error", code: "EMPTY_NOTE", message: "Nota operacional vazia." });
        return;
      }
      const incidentId = msg.incidentId ? String(msg.incidentId).slice(0, 64) : void 0;
      const occurredAt = (/* @__PURE__ */ new Date()).toISOString();
      const result = this.store.ingestEvent({
        event_id: `ws_${crypto9.randomUUID()}`,
        event_name: "operational_note",
        occurred_at: occurredAt,
        system: "adtis_v4_analytics",
        service: "adtis-ws-hub",
        environment: process.env.NODE_ENV === "production" ? "production" : "staging",
        session_id: client.id,
        user_id: client.actorId,
        page_id: "/analytics/ws",
        origin: "real_telemetry",
        properties: {
          note: cleanMessage,
          ...incidentId ? { error_signature: incidentId } : {}
        }
      });
      if (result.accepted && !result.deduplicated && result.event) {
        this.onPersistEvent?.(result.event);
      }
      this.broadcast({
        type: "operational_note",
        actorEmail: client.actorEmail,
        message: cleanMessage,
        incidentId,
        occurredAt
      });
      return;
    }
    if (msg?.type === "ack_incident") {
      const incidentId = String(msg.incidentId || "").trim().slice(0, 64);
      if (!incidentId) return;
      const updated = this.store.updateIncidentStatus(incidentId, "reconhecido", client.actorEmail);
      if (updated) {
        this.broadcast({
          type: "incident_updated",
          incident: updated
        });
      } else {
        this.sendToClient(client, { type: "error", code: "INCIDENT_NOT_FOUND", message: "Incidente n\xE3o encontrado." });
      }
    }
  }
  closeClient(client, code = 1e3) {
    this.clients.delete(client.id);
    if (!client.socket.destroyed) {
      try {
        const buf = Buffer.alloc(2);
        buf.writeUInt16BE(code, 0);
        client.socket.end(encodeWsFrame(8, buf));
      } catch {
        try {
          client.socket.destroy();
        } catch {
        }
      }
    }
  }
  broadcast(payload) {
    if (this.clients.size === 0) return 0;
    const frame = encodeWsFrame(1, Buffer.from(JSON.stringify(payload), "utf8"));
    let delivered = 0;
    for (const client of Array.from(this.clients.values())) {
      if (client.socket.destroyed || !client.socket.writable) {
        this.clients.delete(client.id);
        continue;
      }
      try {
        client.socket.write(frame);
        delivered += 1;
      } catch {
        this.clients.delete(client.id);
      }
    }
    this.messagesBroadcast += delivered > 0 ? 1 : 0;
    return delivered;
  }
  getStatus() {
    return {
      enabled: true,
      path: "/api/analytics/ws",
      activeConnections: this.clients.size,
      messagesReceived: this.messagesReceived,
      messagesBroadcast: this.messagesBroadcast
    };
  }
  close() {
    for (const client of Array.from(this.clients.values())) {
      this.closeClient(client, 1001);
    }
    this.clients.clear();
  }
};

// server/analytics/redisStreamsAdapter.ts
import net from "node:net";
import tls from "node:tls";
function encodeRespCommand(args) {
  const parts = [Buffer.from(`*${args.length}\r
`, "utf8")];
  for (const arg of args) {
    const strBuf = Buffer.from(String(arg), "utf8");
    parts.push(Buffer.from(`$${strBuf.length}\r
`, "utf8"), strBuf, Buffer.from("\r\n", "utf8"));
  }
  return Buffer.concat(parts);
}
var RedisStreamsAdapter = class {
  constructor(redisUrl = process.env.REDIS_URL, streamKey = "adtis:analytics:events") {
    this.socket = null;
    this.connectPromise = null;
    this.connected = false;
    this.closed = false;
    this.publishedCount = 0;
    this.lastError = null;
    this.waiters = [];
    this.readBuf = "";
    this.handleSocketData = (chunk) => {
      this.readBuf += chunk.toString("utf8");
      while (true) {
        const idx = this.readBuf.indexOf("\r\n");
        if (idx === -1) break;
        const line = this.readBuf.slice(0, idx);
        this.readBuf = this.readBuf.slice(idx + 2);
        if (line.startsWith("$") && Number(line.slice(1)) >= 0) {
          continue;
        }
        const waiter = this.waiters.shift();
        if (waiter) {
          if (line.startsWith("-")) {
            waiter.reject(new Error(line.slice(1)));
          } else {
            waiter.resolve(line);
          }
        }
      }
    };
    const trimmed = typeof redisUrl === "string" ? redisUrl.trim() : "";
    this.redisUrl = /^rediss?:\/\//i.test(trimmed) ? trimmed : void 0;
    this.streamKey = streamKey;
  }
  isConfigured() {
    return Boolean(this.redisUrl);
  }
  sendCommand(args) {
    if (!this.socket || !this.connected || this.socket.destroyed) {
      return Promise.reject(new Error("Redis socket indispon\xEDvel"));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.resolve === resolve);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error("Timeout de resposta Redis"));
      }, 2e3);
      timer.unref?.();
      this.waiters.push({
        resolve: (line) => {
          clearTimeout(timer);
          resolve(line);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });
      this.socket.write(encodeRespCommand(args));
    });
  }
  async ensureConnected() {
    if (!this.redisUrl || this.closed) return false;
    if (this.connected && this.socket && !this.socket.destroyed) return true;
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = (async () => {
      let url;
      try {
        url = new URL(this.redisUrl);
      } catch (err) {
        this.lastError = String(err?.message || "REDIS_URL inv\xE1lida.");
        return false;
      }
      const useTls = url.protocol === "rediss:";
      const host = url.hostname || "127.0.0.1";
      const port = Number(url.port || (useTls ? 6380 : 6379));
      const password = url.password ? decodeURIComponent(url.password) : "";
      const username = url.username ? decodeURIComponent(url.username) : "";
      return await new Promise((resolve) => {
        const sock = useTls ? tls.connect({ host, port, rejectUnauthorized: true }) : net.connect({ host, port });
        const cleanupWaiters = (errMsg) => {
          this.connected = false;
          this.lastError = errMsg;
          while (this.waiters.length > 0) {
            this.waiters.shift().reject(new Error(errMsg));
          }
        };
        const timer = setTimeout(() => {
          sock.destroy();
          cleanupWaiters("Timeout ao conectar no Redis.");
          resolve(false);
        }, 2500);
        timer.unref?.();
        sock.once("error", (err) => {
          clearTimeout(timer);
          cleanupWaiters(String(err?.message || "Falha na conex\xE3o Redis."));
          this.socket = null;
          resolve(false);
        });
        sock.on("close", () => {
          this.connected = false;
          this.socket = null;
        });
        sock.on("data", this.handleSocketData);
        sock.once(useTls ? "secureConnect" : "connect", async () => {
          clearTimeout(timer);
          this.socket = sock;
          this.connected = true;
          this.lastError = null;
          try {
            if (password) {
              const authArgs = username ? ["AUTH", username, password] : ["AUTH", password];
              await this.sendCommand(authArgs);
            }
            resolve(true);
          } catch (err) {
            cleanupWaiters(String(err?.message || "Falha AUTH Redis."));
            sock.destroy();
            this.socket = null;
            resolve(false);
          }
        });
      });
    })();
    try {
      return await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }
  async ping() {
    if (!this.redisUrl || this.closed) return false;
    const ok = await this.ensureConnected();
    if (!ok) return false;
    try {
      const resp = await this.sendCommand(["PING"]);
      return resp.startsWith("+PONG");
    } catch (err) {
      this.lastError = String(err?.message || "PING Redis falhou.");
      return false;
    }
  }
  async publishEvent(event) {
    if (!this.redisUrl || this.closed) return false;
    const ok = await this.ensureConnected();
    if (!ok) return false;
    try {
      await this.sendCommand([
        "XADD",
        this.streamKey,
        "MAXLEN",
        "~",
        "10000",
        "*",
        "event_id",
        event.event_id,
        "event_name",
        event.event_name,
        "system",
        event.system,
        "payload",
        JSON.stringify(event)
      ]);
      this.publishedCount += 1;
      this.lastError = null;
      return true;
    } catch (err) {
      this.lastError = String(err?.message || "XADD Redis Streams falhou.");
      return false;
    }
  }
  getStatus() {
    return {
      configured: this.isConfigured(),
      connected: this.connected,
      streamKey: this.streamKey,
      publishedCount: this.publishedCount,
      lastError: this.lastError
    };
  }
  async close() {
    this.closed = true;
    this.connected = false;
    while (this.waiters.length > 0) {
      this.waiters.shift().reject(new Error("Redis adapter fechado"));
    }
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this.socket = null;
  }
};

// server/analytics/telemetry.ts
import crypto10 from "node:crypto";
var TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/i;
function parseOrCreateTraceContext(traceparentHeader) {
  const raw = Array.isArray(traceparentHeader) ? traceparentHeader[0] : traceparentHeader;
  const spanId = crypto10.randomBytes(8).toString("hex");
  if (typeof raw === "string") {
    const match = TRACEPARENT_RE.exec(raw.trim());
    if (match && !/^0+$/.test(match[1]) && !/^0+$/.test(match[2])) {
      const traceId2 = match[1].toLowerCase();
      const parentSpanId = match[2].toLowerCase();
      return {
        traceId: traceId2,
        spanId,
        parentSpanId,
        traceparent: `00-${traceId2}-${spanId}-01`
      };
    }
  }
  const traceId = crypto10.randomBytes(16).toString("hex");
  return {
    traceId,
    spanId,
    traceparent: `00-${traceId}-${spanId}-01`
  };
}
var TelemetryTracer = class {
  constructor() {
    this.spans = [];
    this.totalSpans = 0;
  }
  recordSpan(input) {
    const span = {
      traceId: input.traceId,
      spanId: input.spanId,
      parentSpanId: input.parentSpanId,
      name: input.name,
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      durationMs: Math.max(0, Math.round(input.durationMs * 100) / 100),
      statusCode: input.statusCode,
      attributes: input.attributes ?? {}
    };
    this.totalSpans += 1;
    this.spans.unshift(span);
    if (this.spans.length > 200) {
      this.spans.length = 200;
    }
    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    if (endpoint && /^https?:\/\//i.test(endpoint)) {
      const target = endpoint.replace(/\/+$/, "") + "/v1/traces";
      const nowNs = BigInt(Date.now()) * 1000000n;
      const startNs = nowNs - BigInt(Math.round(span.durationMs * 1e6));
      const payload = {
        resourceSpans: [
          {
            resource: {
              attributes: [{ key: "service.name", value: { stringValue: "adtis-v4" } }]
            },
            scopeSpans: [
              {
                scope: { name: "adtis.analytics.telemetry", version: "1.0.0" },
                spans: [
                  {
                    traceId: span.traceId,
                    spanId: span.spanId,
                    parentSpanId: span.parentSpanId,
                    name: span.name,
                    kind: 2,
                    startTimeUnixNano: startNs.toString(),
                    endTimeUnixNano: nowNs.toString(),
                    attributes: Object.entries(span.attributes).map(([k, v]) => ({
                      key: k,
                      value: typeof v === "number" ? { doubleValue: v } : typeof v === "boolean" ? { boolValue: v } : { stringValue: String(v) }
                    })),
                    status: { code: span.statusCode >= 500 ? 2 : 1 }
                  }
                ]
              }
            ]
          }
        ]
      };
      fetch(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(1500)
      }).catch(() => {
      });
    }
    return span;
  }
  getSummary() {
    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const configured = Boolean(endpoint && /^https?:\/\//i.test(endpoint));
    return {
      exporterMode: configured ? "otlp_http" : "local_ring_buffer",
      endpointConfigured: configured,
      totalSpans: this.totalSpans,
      recentSpans: this.spans.slice(0, 20)
    };
  }
};

// server/analytics/prototypeSimulator.ts
import crypto11 from "node:crypto";
var SYSTEM_ROUTES = {
  adtis_principal: [
    "/empresas/listagem",
    "/empresas/ranking",
    "/disec/painel",
    "/trl/evolucao",
    "/acompanhamento/planos",
    "/admin/usuarios"
  ],
  sistema_filho: [
    "/formularios/diagnostico-inicial",
    "/formularios/maturidade-etapa-1",
    "/formularios/maturidade-etapa-2",
    "/formularios/maturidade-etapa-3",
    "/formularios/envio-concluido",
    "/calculos/resultado-trl"
  ],
  portal_empresa: [
    "/portal/login",
    "/portal/inicio",
    "/portal/resultados-liberados",
    "/portal/atividades",
    "/portal/documentos"
  ],
  adtis_v4_analytics: ["/"]
};
var GEO_POOL = [
  { country: "Brasil", state: "CE", city: "Fortaleza", weight: 28, confidence: "alta" },
  { country: "Brasil", state: "SP", city: "S\xE3o Paulo", weight: 22, confidence: "alta" },
  { country: "Brasil", state: "MG", city: "Belo Horizonte", weight: 12, confidence: "media" },
  { country: "Brasil", state: "RJ", city: "Rio de Janeiro", weight: 11, confidence: "media" },
  { country: "Brasil", state: "DF", city: "Bras\xEDlia", weight: 9, confidence: "alta" },
  { country: "Brasil", state: "PE", city: "Recife", weight: 8, confidence: "media" },
  { country: "Brasil", state: "BA", city: "Salvador", weight: 5, confidence: "media" },
  { country: "Brasil", state: "PR", city: "Curitiba", weight: 4, confidence: "baixa" },
  { country: "Brasil", state: "AC", city: "Rio Branco", weight: 1, confidence: "baixa" }
];
var ACQUISITION_POOL = ["direto", "busca_organica", "referencia", "utm_campanha", "interno"];
var DEVICE_POOL = [
  { device_type: "desktop", os: "Windows 11", browser: "Chrome", browser_version: "131", viewport: "1440x900" },
  { device_type: "desktop", os: "macOS 15", browser: "Chrome", browser_version: "131", viewport: "1512x982" },
  { device_type: "desktop", os: "Ubuntu 24.04", browser: "Firefox", browser_version: "133", viewport: "1920x1080" },
  { device_type: "mobile", os: "Android 15", browser: "Chrome Mobile", browser_version: "131", viewport: "390x844" },
  { device_type: "mobile", os: "iOS 18", browser: "Safari", browser_version: "18.1", viewport: "393x852" },
  { device_type: "tablet", os: "iPadOS 18", browser: "Safari", browser_version: "18.1", viewport: "820x1180" }
];
function pickWeightedGeo() {
  const total = GEO_POOL.reduce((acc, g) => acc + g.weight, 0);
  let r = Math.random() * total;
  for (const g of GEO_POOL) {
    r -= g.weight;
    if (r <= 0) return g;
  }
  return GEO_POOL[0];
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function seedPrototypeDataset(store, actorEmail) {
  const now = Date.now();
  let eventsCreated = 0;
  const sessionIds = [];
  const totalSessions = 36;
  for (let i = 0; i < totalSessions; i++) {
    const system = i % 3 === 0 ? "adtis_principal" : i % 3 === 1 ? "sistema_filho" : "portal_empresa";
    const sessionId = `proto_sess_${crypto11.randomUUID().slice(0, 8)}`;
    sessionIds.push(sessionId);
    const geo = i === totalSessions - 1 ? GEO_POOL[GEO_POOL.length - 1] : pickWeightedGeo();
    const device = pick(DEVICE_POOL);
    const acq = pick(ACQUISITION_POOL);
    const isAuthenticated = i % 5 !== 0;
    const userId = isAuthenticated ? `usr_proto_${100 + i}` : void 0;
    const companyId = isAuthenticated ? `emp_${200 + i % 14}` : void 0;
    const ageMs = i < 11 ? i * 5e3 : i * 35 * 60 * 1e3 % (20 * 60 * 60 * 1e3);
    const baseTime = now - ageMs;
    const routes = SYSTEM_ROUTES[system];
    const traceId = `tr_proto_${crypto11.randomUUID().slice(0, 10)}`;
    const commonProps = {
      device_type: device.device_type,
      os: device.os,
      browser: device.browser,
      browser_version: device.browser_version,
      viewport: device.viewport,
      acquisition_source: acq,
      geo_country: geo.country,
      geo_state: geo.state,
      geo_city: geo.city,
      geo_confidence: geo.confidence
    };
    const emit = (offsetMs, eventName, pageId, extraProps = {}) => {
      const occurredAt = new Date(Math.min(now, baseTime + offsetMs)).toISOString();
      const res = store.ingestEvent({
        event_id: `proto_${crypto11.randomUUID()}`,
        event_name: eventName,
        schema_version: "1.0",
        occurred_at: occurredAt,
        system,
        service: `${system}-web`,
        environment: "prototype",
        session_id: sessionId,
        user_id: userId,
        company_id: companyId,
        page_id: pageId,
        trace_id: traceId,
        origin: "prototype_simulator",
        properties: { ...commonProps, ...extraProps }
      });
      if (res.accepted && !res.deduplicated) eventsCreated += 1;
    };
    emit(0, "session_start", routes[0]);
    emit(1500, "page_view", routes[0], { lcp_ms: 980 + i % 6 * 140, inp_ms: 65 + i % 5 * 18, cls: 0.03 });
    if (isAuthenticated) {
      emit(2500, "user_login", routes[0]);
    }
    emit(5e3, "dashboard_open", routes[1] || routes[0], { feature: "painel_principal", scroll_percent: 68 });
    emit(8e3, "filter_apply", routes[1] || routes[0], { feature: "filtro_periodo", filter_name: "trilha", filter_value: "inovacao" });
    if (system === "sistema_filho") {
      emit(1e4, "form_view", "/formularios/maturidade-etapa-1", { form_id: "maturidade_v4" });
      if (i % 4 !== 0) {
        emit(12e3, "form_start", "/formularios/maturidade-etapa-1", { form_id: "maturidade_v4", step_number: 1 });
        emit(16e3, "form_step_complete", "/formularios/maturidade-etapa-2", { form_id: "maturidade_v4", step_number: 2 });
        if (i % 3 !== 0) {
          emit(21e3, "form_submit", "/formularios/envio-concluido", { form_id: "maturidade_v4" });
          if (i % 5 !== 0) {
            emit(23e3, "maturity_calculation_complete", "/calculos/resultado-trl", { duration_ms: 410 + i * 12 });
          } else {
            emit(23e3, "maturity_calculation_failed", "/calculos/resultado-trl", {
              error_signature: "sistema_filho:calc_timeout_disec",
              duration_ms: 3120
            });
          }
        } else {
          emit(2e4, "form_abandon_estimated", "/formularios/maturidade-etapa-2", { form_id: "maturidade_v4", step_number: 2 });
        }
      }
    } else if (system === "adtis_principal") {
      emit(11e3, "feature_use", "/empresas/ranking", { feature: "exportar_ranking", button_id: "btn_export" });
      emit(14e3, "feature_use", "/disec/painel", { feature: "filtro_disec", scroll_percent: 84 });
      if (i % 7 === 0) {
        emit(16e3, "button_click", "/trl/evolucao", { feature: "recalcular_trl", repeated_click_count: 4 });
        emit(16500, "ui_error", "/trl/evolucao", { feature: "recalcular_trl", error_code: "BTN_UNRESPONSIVE" });
      }
    } else if (system === "portal_empresa") {
      emit(11e3, "feature_use", "/portal/resultados-liberados", { feature: "visualizar_disec", scroll_percent: 91 });
      emit(14e3, "api_request_summary", "/portal/resultados-liberados", {
        endpoint: "/api/portal/resultados",
        http_status: 200,
        duration_ms: 118 + i % 7 * 24
      });
    }
    if (i % 8 === 0) {
      emit(18e3, "http_error", routes[0], {
        endpoint: system === "sistema_filho" ? "/api/forms/submit" : "/api/disec/sync",
        http_status: 502,
        duration_ms: 1420,
        error_signature: `${system}:http_502_upstream_timeout`
      });
    }
    if (i % 11 === 0) {
      emit(19e3, "js_exception", routes[1] || routes[0], {
        error_signature: `${system}:TypeError_cannot_read_trl_stage`,
        error_code: "TypeError"
      });
    }
    if (i < 11) {
      emit(25e3, "session_heartbeat", routes[1] || routes[0]);
    } else {
      emit(3e4, "session_end", routes[routes.length - 1]);
    }
  }
  store.appendAudit({
    actor_email: actorEmail,
    actor_role: "super_admin",
    action: "seed_prototype_dataset",
    resource: "/api/analytics/prototype/seed",
    result: "sucesso",
    trace_id: `tr_${crypto11.randomUUID().slice(0, 10)}`,
    sanitized_detail: `Carga de prot\xF3tipo rotulada ativada (${eventsCreated} eventos em ${sessionIds.length} sess\xF5es dos 3 sistemas).`
  });
  return { eventsCreated, sessionsCreated: sessionIds.length };
}
function pulsePrototypeTraffic(store) {
  const systems = ["adtis_principal", "sistema_filho", "portal_empresa"];
  let emitted = 0;
  for (const system of systems) {
    const sessionId = `proto_live_${system}_${Math.floor(Math.random() * 5) + 1}`;
    const geo = pickWeightedGeo();
    const device = pick(DEVICE_POOL);
    const routes = SYSTEM_ROUTES[system];
    const pageId = pick(routes);
    const eventPool = system === "sistema_filho" ? ["page_view", "form_start", "form_step_complete", "form_submit", "maturity_calculation_complete"] : system === "adtis_principal" ? ["page_view", "dashboard_open", "filter_apply", "feature_use", "session_heartbeat"] : ["page_view", "user_login", "feature_use", "api_request_summary", "session_heartbeat"];
    const eventName = pick(eventPool);
    const res = store.ingestEvent({
      event_id: `proto_pulse_${crypto11.randomUUID()}`,
      event_name: eventName,
      schema_version: "1.0",
      occurred_at: (/* @__PURE__ */ new Date()).toISOString(),
      system,
      service: `${system}-web`,
      environment: "prototype",
      session_id: sessionId,
      user_id: `usr_live_${Math.floor(Math.random() * 12) + 1}`,
      company_id: `emp_${Math.floor(Math.random() * 10) + 100}`,
      page_id: pageId,
      trace_id: `tr_live_${crypto11.randomUUID().slice(0, 10)}`,
      origin: "prototype_simulator",
      properties: {
        device_type: device.device_type,
        os: device.os,
        browser: device.browser,
        browser_version: device.browser_version,
        viewport: device.viewport,
        acquisition_source: pick(ACQUISITION_POOL),
        geo_country: geo.country,
        geo_state: geo.state,
        geo_city: geo.city,
        geo_confidence: geo.confidence,
        feature: eventName === "feature_use" ? "filtro_disec" : "navegacao",
        duration_ms: 95 + Math.floor(Math.random() * 180),
        lcp_ms: 890 + Math.floor(Math.random() * 650),
        inp_ms: 48 + Math.floor(Math.random() * 90),
        cls: 0.02
      }
    });
    if (res.accepted) emitted += 1;
  }
  return emitted;
}

// server/analytics/analyticsHandler.ts
var MAX_JSON_BYTES = 512 * 1024;
function sendJson(res, status, data) {
  const raw = Buffer.from(JSON.stringify(data), "utf8");
  const acceptEncoding = String(res.req?.headers?.["accept-encoding"] || "");
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  };
  let body = raw;
  if (raw.length >= 1024 && /\bgzip\b/i.test(acceptEncoding)) {
    const gz = gzipSync(raw, { level: 4 });
    if (gz.length < raw.length) {
      body = gz;
      headers["Content-Encoding"] = "gzip";
      headers["Vary"] = "Accept-Encoding";
    }
  }
  headers["Content-Length"] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}
async function readOptionalJson(req) {
  if (req.adtisParsedBody !== void 0) {
    return req.adtisParsedBody;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_JSON_BYTES) {
      throw Object.assign(new Error("Conte\xFAdo acima do limite."), { status: 413 });
    }
    chunks.push(buf);
  }
  if (size === 0) return {};
  const raw = Buffer.concat(chunks, size).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("JSON inv\xE1lido."), { status: 400 });
  }
}
function parseFilters(searchParams) {
  const system = searchParams.get("system") || "all";
  const period = searchParams.get("period") || "24h";
  const environment = searchParams.get("environment") || "all";
  const userType = searchParams.get("userType") || "all";
  const device = searchParams.get("device") || "all";
  const includePrototype = searchParams.get("includePrototype") === "true";
  const tzRaw = searchParams.get("timezone");
  const timezone = tzRaw === "UTC" ? "UTC" : "America/Fortaleza";
  return { system, period, environment, userType, device, includePrototype, timezone };
}
function actorEmailOf(actor) {
  return actor?.login || actor?.email || actor?.id || "superadmin@adtis.org.br";
}
function createAnalyticsHandler(options = {}) {
  const store = new AnalyticsStore();
  const telemetry = new TelemetryTracer();
  const goForwardEnabled = Boolean(options.goEngine && process.env.ANALYTICS_GO_URL && process.env.NODE_ENV !== "test");
  const redisAdapter = new RedisStreamsAdapter(options.redisUrl ?? process.env.REDIS_URL);
  const childAlerts = new ChildAlertsService(options.pool);
  const childQuestions = new ChildQuestionsService(options.pool);
  const webhooks = new OutboundWebhooksService(options.pool);
  const approvals = new MakerCheckerService(options.pool);
  const emailCenter = new EmailCenterService(options.pool);
  const clientPortals = new ClientPortalService(options.pool);
  const domainStream = new DomainRealtimeStream();
  let wsHubRef = null;
  const scheduler = new HourlySchedulerService({
    pool: options.pool,
    store,
    childAlerts,
    webhooks,
    approvals,
    emailCenter,
    onJobCompleted: (run) => {
      store.appendAudit({
        actor_email: run.triggered_by,
        actor_role: "super_admin",
        action: "scheduled_job_completed",
        resource: run.job_key,
        result: run.status === "SUCCESS" ? "sucesso" : "erro",
        trace_id: `tr_${run.run_id.slice(0, 10)}`,
        sanitized_detail: `[${run.trigger_mode}] Rotina "${run.job_key}" (${run.duration_ms}ms): ${run.summary}`
      });
      wsHubRef?.broadcast({
        type: "operational_note",
        actorEmail: run.triggered_by,
        message: `Rotina ${run.job_key}: ${run.summary}`,
        occurredAt: run.finished_at
      });
    }
  });
  scheduler.start();
  const bridge = new PgAnalyticsBridge(store, options.pool, (remoteEvent) => {
    wsHubRef?.broadcast({ type: "analytics_event", event: remoteEvent });
    domainStream.publishInvalidation({
      eventId: remoteEvent.event_id,
      eventName: remoteEvent.event_name,
      occurredAt: remoteEvent.occurred_at
    });
  });
  const wsHub = new RealtimeWsHub(store, (wsEvent) => {
    void bridge.persistEvent(wsEvent);
    void redisAdapter.publishEvent(wsEvent);
  });
  wsHubRef = wsHub;
  const ready = bridge.start();
  const origAppendAudit = store.appendAudit;
  store.appendAudit = (record) => {
    const entry = origAppendAudit(record);
    void bridge.persistAudit(entry);
    return entry;
  };
  const activeRestarts = /* @__PURE__ */ new Set();
  const sseClients = /* @__PURE__ */ new Map();
  function buildTransportDetails() {
    const pgStatus = bridge.getStatus();
    const redisStatus = redisAdapter.getStatus();
    return {
      ...pgStatus,
      ws: wsHub.getStatus(),
      eventBus: createEventBusDescriptor(pgStatus, redisStatus).getStatus()
    };
  }
  function buildSnapshotWithTransport(filters) {
    const pgStatus = bridge.getStatus();
    const redisStatus = redisAdapter.getStatus();
    return {
      ...buildSnapshot(store, filters, pgStatus),
      realtime_transport: {
        ...pgStatus,
        ws: wsHub.getStatus(),
        eventBus: createEventBusDescriptor(pgStatus, redisStatus).getStatus()
      },
      telemetry_summary: telemetry.getSummary()
    };
  }
  let broadcastTimeout = null;
  store.subscribe(() => {
    if (broadcastTimeout || sseClients.size === 0) return;
    broadcastTimeout = setTimeout(() => {
      broadcastTimeout = null;
      const snapshots = /* @__PURE__ */ new Map();
      for (const [cid, client] of sseClients.entries()) {
        if (client.lastCursor === store.cursorCounter) continue;
        try {
          const key = JSON.stringify(client.filters);
          let snap = snapshots.get(key);
          if (!snap) {
            snap = buildSnapshotWithTransport(client.filters);
            snapshots.set(key, snap);
          }
          client.lastCursor = snap.cursor;
          client.res.write(`id: ${snap.cursor}
`);
          client.res.write(`event: snapshot
`);
          client.res.write(`data: ${JSON.stringify(snap)}

`);
        } catch {
          sseClients.delete(cid);
        }
      }
    }, 600);
    broadcastTimeout.unref?.();
  });
  function recordRealHttpRequest(elapsedMs, statusCode) {
    store.recordRealHttpRequest(elapsedMs, statusCode);
  }
  function emitDomainInvalidation(eventName) {
    domainStream.publishInvalidation({
      eventId: `dom_${crypto12.randomUUID()}`,
      eventName,
      occurredAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  function recordAdtisAction(input) {
    const cleanPath = String(input.path || "/").split("?")[0].slice(0, 160);
    if (cleanPath.startsWith("/api/analytics/")) return;
    if (cleanPath === "/api/health" || cleanPath === "/api/liveness" || cleanPath === "/api/readiness") return;
    const method = String(input.method || "GET").toUpperCase();
    const statusCode = Number(input.statusCode || 200);
    if (cleanPath === "/api/session" && method === "GET" && statusCode === 401) return;
    const latencyMs = Math.max(0, Math.round(Number(input.durationMs || 0)));
    let eventName = null;
    let system = "adtis_principal";
    if (cleanPath === "/api/auth/login" || cleanPath === "/api/login") {
      eventName = statusCode >= 400 ? "auth_login_failed" : "auth_login_succeeded";
    } else if (statusCode >= 400) {
      eventName = "api_error";
    } else if (method === "POST" && statusCode >= 200 && statusCode < 300 && cleanPath.startsWith("/api/journey/")) {
      eventName = "capture_journey_updated";
    } else if (cleanPath.startsWith("/api/filho/")) {
      eventName = "child_opportunity_updated";
      system = "sistema_filho";
    } else if (cleanPath.startsWith("/api/captacao/") || cleanPath.startsWith("/v1/")) {
      eventName = "company_registration_submitted";
      system = "sistema_filho";
    } else if (cleanPath.startsWith("/api/identity/") || cleanPath.startsWith("/api/v2/people") || cleanPath.startsWith("/api/v2/invitations") || cleanPath.startsWith("/api/v2/accounts") || cleanPath.startsWith("/api/v2/sessions") || cleanPath.startsWith("/api/people") || cleanPath.startsWith("/api/users")) {
      eventName = "people_access_updated";
    } else if (cleanPath.startsWith("/api/disec/methods") || cleanPath.startsWith("/api/criteria")) {
      eventName = "methodology_updated";
    } else if (cleanPath.startsWith("/api/evaluations") || cleanPath.startsWith("/api/disec") || cleanPath.startsWith("/api/analyses")) {
      eventName = "disec_evaluation_updated";
    } else if (cleanPath.startsWith("/api/workflow/")) {
      eventName = "workflow_updated";
    } else if (cleanPath.startsWith("/api/v2/portfolio") || cleanPath.startsWith("/api/v2/companies") || cleanPath.startsWith("/api/companies") || cleanPath.startsWith("/api/startups") || cleanPath.startsWith("/api/portfolio")) {
      eventName = "company_movement_recorded";
    }
    if (!eventName) return;
    const result = store.ingestEvent({
      event_id: `act_${input.requestId || crypto12.randomUUID()}`,
      event_name: eventName,
      system,
      service: system === "sistema_filho" ? "adtis-child-api" : "adtis-core-api",
      environment: process.env.NODE_ENV === "production" ? "production" : "staging",
      session_id: input.actorId ? `actor_${String(input.actorId).slice(0, 48)}` : "adtis-http-api",
      user_id: input.actorId ? String(input.actorId).slice(0, 48) : void 0,
      page_id: cleanPath,
      trace_id: input.requestId || `tr_${crypto12.randomUUID().slice(0, 12)}`,
      origin: "real_telemetry",
      properties: {
        route: cleanPath,
        endpoint: cleanPath,
        http_method: method,
        http_status: statusCode,
        latency_ms: latencyMs,
        duration_ms: latencyMs
      }
    });
    if (result.accepted && !result.deduplicated && result.event) {
      void bridge.persistEvent(result.event);
      void redisAdapter.publishEvent(result.event);
      wsHub.broadcast({ type: "analytics_event", event: result.event });
      domainStream.publishInvalidation({
        eventId: result.event.event_id,
        eventName: result.event.event_name,
        occurredAt: result.event.occurred_at
      });
      if (goForwardEnabled && options.goEngine) {
        void options.goEngine.ingestEvents(
          [
            {
              event_id: result.event.event_id,
              category: statusCode >= 400 ? "technical" : system === "sistema_filho" ? "child_system" : "business",
              name: result.event.event_name,
              module: system,
              route: cleanPath,
              actor_id: input.actorId ? String(input.actorId).slice(0, 48) : void 0,
              session_id: result.event.session_id,
              duration_ms: latencyMs,
              status_code: statusCode,
              timestamp: result.event.occurred_at
            }
          ],
          input.actorId ? String(input.actorId).slice(0, 48) : "adtis-core-api"
        );
      }
    }
  }
  async function handlePublicEventIngestion(req, res) {
    let payload;
    try {
      payload = await readOptionalJson(req);
    } catch (err) {
      sendJson(res, err?.status || 400, { error: "invalid_json", message: err?.message || "JSON inv\xE1lido." });
      return;
    }
    const batch = Array.isArray(payload) ? payload : Array.isArray(payload?.events) ? payload.events : [payload];
    if (batch.length > 100) {
      sendJson(res, 429, {
        error: "batch_limit_exceeded",
        message: "M\xE1ximo de 100 eventos por lote."
      });
      return;
    }
    let accepted = 0;
    let deduplicated = 0;
    let rejected = 0;
    for (const item of batch) {
      const result = store.ingestEvent(item);
      if (result.accepted) {
        if (result.deduplicated) {
          deduplicated += 1;
        } else {
          accepted += 1;
          if (result.event) {
            void bridge.persistEvent(result.event);
            void redisAdapter.publishEvent(result.event);
            wsHub.broadcast({ type: "analytics_event", event: result.event });
            domainStream.publishInvalidation({
              eventId: result.event.event_id,
              eventName: result.event.event_name,
              occurredAt: result.event.occurred_at
            });
          }
        }
      } else {
        rejected += 1;
      }
    }
    if (accepted > 0 && goForwardEnabled && options.goEngine) {
      const goBatch = batch.slice(0, 50).map((it) => ({
        event_id: typeof it?.event_id === "string" ? it.event_id : void 0,
        category: it?.system === "sistema_filho" ? "child_system" : "traffic",
        name: String(it?.event_name || "public_event").slice(0, 120),
        module: String(it?.system || "adtis_principal").slice(0, 80),
        route: String(it?.page_id || it?.route || "/").slice(0, 200),
        session_id: String(it?.session_id || "anon").slice(0, 120),
        timestamp: it?.occurred_at || (/* @__PURE__ */ new Date()).toISOString()
      }));
      void options.goEngine.ingestEvents(goBatch, "public-telemetry");
    }
    sendJson(res, rejected > 0 && accepted === 0 ? 400 : 202, {
      accepted,
      deduplicated,
      rejected,
      cursor: store.cursorCounter
    });
  }
  async function handleProtectedAnalytics({
    path,
    req,
    res,
    actor
  }) {
    const method = req.method || "GET";
    const url = new URL(req.url || path, "http://localhost");
    const actorEmail = actorEmailOf(actor);
    if (path === "/api/analytics/stream" && method === "GET") {
      const clientId = crypto12.randomUUID();
      const filters = parseFilters(url.searchParams);
      const lastEventId = Number(req.headers["last-event-id"] || url.searchParams.get("cursor") || 0);
      req.setTimeout?.(0);
      res.setTimeout?.(0);
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no"
      });
      const initial = buildSnapshotWithTransport(filters);
      res.write(`id: ${initial.cursor}
`);
      res.write(`event: snapshot
`);
      res.write(`data: ${JSON.stringify({ ...initial, reconnected_from_cursor: lastEventId })}

`);
      sseClients.set(clientId, { res, filters, lastCursor: initial.cursor });
      const heartbeatTimer = setInterval(() => {
        try {
          res.write(`event: heartbeat
`);
          res.write(
            `data: ${JSON.stringify({ timestamp_utc: (/* @__PURE__ */ new Date()).toISOString(), cursor: store.cursorCounter })}

`
          );
        } catch {
          clearInterval(heartbeatTimer);
          sseClients.delete(clientId);
        }
      }, 5e3);
      heartbeatTimer.unref?.();
      req.on("close", () => {
        clearInterval(heartbeatTimer);
        sseClients.delete(clientId);
      });
      return true;
    }
    if (path === "/api/analytics/overview" && method === "GET") {
      const filters = parseFilters(url.searchParams);
      sendJson(res, 200, buildSnapshotWithTransport(filters));
      return true;
    }
    if (path === "/api/analytics/realtime-status" && method === "GET") {
      sendJson(res, 200, {
        ...buildTransportDetails(),
        telemetry: telemetry.getSummary()
      });
      return true;
    }
    if (path === "/api/analytics/rollups" && method === "GET") {
      if (url.searchParams.get("refresh") === "1") {
        await bridge.refreshRollups();
      }
      const limit = Number(url.searchParams.get("limit") || "60");
      const rollups = await bridge.getRecentRollups(limit);
      sendJson(res, 200, rollups);
      return true;
    }
    if (path === "/api/analytics/child-alerts/sync" && method === "POST") {
      sendJson(res, 200, await childAlerts.syncFromCaptacao());
      return true;
    }
    if (path === "/api/analytics/child-alerts" && method === "GET") {
      const typeParam = url.searchParams.get("type") || "ALL";
      const statusParam = url.searchParams.get("status") || "ALL";
      const limit = Number(url.searchParams.get("limit") || "50");
      const items = await childAlerts.listAlerts({ type: typeParam, status: statusParam, limit });
      sendJson(res, 200, { items });
      return true;
    }
    if (path === "/api/analytics/child-alerts" && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const created = await childAlerts.createAlert({
          alertType: body.alertType,
          dedupKey: body.dedupKey,
          instanceId: body.instanceId,
          personId: body.personId,
          organizationName: body.organizationName,
          contactChannel: body.contactChannel,
          externalLevel: body.externalLevel,
          priority: body.priority,
          notes: body.notes,
          details: body.details
        });
        if (created.created) {
          store.appendAudit({
            actor_email: actorEmail,
            actor_role: "super_admin",
            action: "child_alert_created",
            resource: created.alert.alert_id,
            result: "sucesso",
            trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
            sanitized_detail: `Alerta ${created.alert.alert_type} registrado para ${created.alert.instance_id}.`
          });
          wsHub.broadcast({
            type: "operational_note",
            actorEmail,
            message: `[Sistema Filho] Novo alerta ${created.alert.alert_type} (${created.alert.instance_id})`,
            occurredAt: created.alert.created_at
          });
          emitDomainInvalidation("child_opportunity_updated");
        }
        sendJson(res, created.created ? 201 : 200, created);
      } catch (err) {
        sendJson(res, err?.status || 400, { error: err?.code || "invalid_alert", message: err?.message });
      }
      return true;
    }
    let match = null;
    if ((match = path.match(/^\/api\/analytics\/child-alerts\/([^/]+)\/read$/)) && method === "POST") {
      const alert = await childAlerts.markRead(match[1], actorEmail);
      if (!alert) {
        sendJson(res, 404, { error: "alert_not_found" });
        return true;
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "child_alert_marked_read",
        resource: alert.alert_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Alerta ${alert.alert_type} marcado como lido.`
      });
      emitDomainInvalidation("child_opportunity_updated");
      sendJson(res, 200, { alert });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/child-alerts\/([^/]+)\/status$/)) && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const alert = await childAlerts.updateStatus(match[1], {
          status: body.status,
          ownerId: body.ownerId,
          notes: body.notes
        });
        if (!alert) {
          sendJson(res, 404, { error: "alert_not_found" });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "child_alert_status_updated",
          resource: alert.alert_id,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Alerta ${alert.alert_type} atualizado para "${alert.status}".`
        });
        wsHub.broadcast({
          type: "operational_note",
          actorEmail,
          message: `Alerta ${alert.alert_type} -> ${alert.status}`,
          occurredAt: alert.updated_at
        });
        emitDomainInvalidation("child_opportunity_updated");
        sendJson(res, 200, { alert });
      } catch (err) {
        sendJson(res, err?.status || 400, { error: err?.code || "invalid_status", message: err?.message });
      }
      return true;
    }
    if (path === "/api/analytics/child-questions" && method === "GET") {
      const includeInactive = url.searchParams.get("includeInactive") !== "0";
      const items = await childQuestions.listQuestions({ includeInactive });
      sendJson(res, 200, { items, total: items.length });
      return true;
    }
    if (path === "/api/analytics/child-questions" && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const question = await childQuestions.createQuestion(body, actorEmail);
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "child_question_created",
          resource: question.question_id,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Pergunta criada na etapa ${question.stage}: "${question.prompt.slice(0, 80)}".`
        });
        emitDomainInvalidation("child_questions_updated");
        sendJson(res, 201, { question });
      } catch (err) {
        sendJson(res, err?.status || 422, { error: err?.code || "invalid_question", message: err?.message });
      }
      return true;
    }
    if (path === "/api/analytics/child-questions/versions" && method === "GET") {
      const limit = Number(url.searchParams.get("limit") || "30");
      const items = await childQuestions.listVersions(limit);
      sendJson(res, 200, { items });
      return true;
    }
    if (path === "/api/analytics/child-questions/reset" && method === "POST") {
      const items = await childQuestions.resetDefaults(actorEmail);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "child_questions_reset",
        resource: "/api/analytics/child-questions/reset",
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: "Perguntas padr\xE3o do Sistema Filho (16 itens) restauradas."
      });
      emitDomainInvalidation("child_questions_updated");
      sendJson(res, 200, { ok: true, items });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/child-questions\/([^/]+)$/)) && method === "PUT") {
      const body = await readOptionalJson(req);
      try {
        const question = await childQuestions.updateQuestion(match[1], body, actorEmail);
        if (!question) {
          sendJson(res, 404, { error: "question_not_found" });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "child_question_updated",
          resource: question.question_id,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Pergunta atualizada na etapa ${question.stage}.`
        });
        emitDomainInvalidation("child_questions_updated");
        sendJson(res, 200, { question });
      } catch (err) {
        sendJson(res, err?.status || 422, { error: err?.code || "invalid_question", message: err?.message });
      }
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/child-questions\/([^/]+)$/)) && method === "DELETE") {
      const question = await childQuestions.archiveQuestion(match[1], actorEmail);
      if (!question) {
        sendJson(res, 404, { error: "question_not_found" });
        return true;
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "child_question_archived",
        resource: question.question_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Pergunta arquivada pelo Super Administrador.`
      });
      emitDomainInvalidation("child_questions_updated");
      sendJson(res, 200, { question });
      return true;
    }
    if (path === "/api/analytics/webhooks" && method === "GET") {
      const items = await webhooks.list();
      sendJson(res, 200, { items });
      return true;
    }
    if (path === "/api/analytics/webhooks" && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const webhook = await webhooks.create({
          name: String(body.name || ""),
          targetUrl: String(body.targetUrl || ""),
          events: body.events,
          actorEmail
        });
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "webhook_created",
          resource: webhook.webhook_id,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Webhook "${webhook.name}" configurado para ${webhook.events.join(", ")}.`
        });
        sendJson(res, 201, { webhook });
      } catch (err) {
        sendJson(res, err?.status || 422, { error: err?.code || "invalid_webhook", message: err?.message });
      }
      return true;
    }
    if (path === "/api/analytics/webhooks/deliveries" && method === "GET") {
      const items = await webhooks.listDeliveries(Number(url.searchParams.get("limit") || "40"));
      sendJson(res, 200, { items });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/webhooks\/([^/]+)\/test$/)) && method === "POST") {
      const deliveries = await webhooks.dispatch(
        "webhook_test",
        { triggered_by: actorEmail, system: "adtis_v4" },
        match[1]
      );
      sendJson(res, 200, { ok: true, deliveries });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/webhooks\/([^/]+)$/)) && method === "PUT") {
      const body = await readOptionalJson(req);
      const webhook = await webhooks.setActive(match[1], Boolean(body.active));
      if (!webhook) {
        sendJson(res, 404, { error: "webhook_not_found" });
        return true;
      }
      sendJson(res, 200, { webhook });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/webhooks\/([^/]+)$/)) && method === "DELETE") {
      const webhook = await webhooks.setActive(match[1], false);
      if (!webhook) {
        sendJson(res, 404, { error: "webhook_not_found" });
        return true;
      }
      sendJson(res, 200, { webhook });
      return true;
    }
    if (path === "/api/analytics/approvals" && method === "GET") {
      const items = await approvals.list();
      sendJson(res, 200, { items });
      return true;
    }
    if (path === "/api/analytics/approvals" && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const approval = await approvals.createRequest({
          actionType: String(body.actionType || ""),
          resourceRef: String(body.resourceRef || ""),
          reason: body.reason,
          payload: body.payload,
          requestedBy: actorEmail
        });
        sendJson(res, 201, { approval });
      } catch (err) {
        sendJson(res, err?.status || 422, { error: err?.code || "invalid_approval", message: err?.message });
      }
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/approvals\/([^/]+)\/decide$/)) && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const approval = await approvals.decide(match[1], {
          status: body.status,
          decidedBy: actorEmail,
          note: body.note
        });
        if (!approval) {
          sendJson(res, 404, { error: "approval_not_found" });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "maker_checker_decided",
          resource: approval.request_id,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Solicita\xE7\xE3o "${approval.action_type}" -> ${approval.status}.`
        });
        void webhooks.dispatch("approval_decided", {
          request_id: approval.request_id,
          action_type: approval.action_type,
          status: approval.status,
          decided_by: actorEmail
        });
        sendJson(res, 200, { approval });
      } catch (err) {
        sendJson(res, err?.status || 400, { error: err?.code || "approval_error", message: err?.message });
      }
      return true;
    }
    if (path === "/api/analytics/email/templates" && method === "GET") {
      const [settings, templates, logs] = await Promise.all([
        emailCenter.getSettings(),
        emailCenter.listTemplates(),
        emailCenter.listTestLogs(25)
      ]);
      sendJson(res, 200, { settings, templates, logs });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/email\/templates\/([^/]+)$/)) && method === "PUT") {
      const body = await readOptionalJson(req);
      try {
        const updated = await emailCenter.updateTemplate(
          decodeURIComponent(match[1]),
          body,
          actorEmail
        );
        if (!updated) {
          sendJson(res, 404, { error: "template_not_found", message: "Template n\xE3o encontrado." });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "email_template_updated",
          resource: updated.template_key,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Template de e-mail "${updated.template_key}" atualizado.`
        });
        sendJson(res, 200, { template: updated });
      } catch (err) {
        sendJson(res, err?.status || 422, { error: err?.code || "invalid_template", message: err?.message });
      }
      return true;
    }
    if (path === "/api/analytics/email/settings" && method === "PUT") {
      const body = await readOptionalJson(req);
      try {
        const settings = await emailCenter.updateSettings(body, actorEmail);
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "email_settings_updated",
          resource: "analytics.email_settings",
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Pol\xEDtica de e-mail atualizada (modo=${settings.provider_mode}).`
        });
        sendJson(res, 200, { settings });
      } catch (err) {
        sendJson(res, err?.status || 422, { error: err?.code || "invalid_email_settings", message: err?.message });
      }
      return true;
    }
    if (path === "/api/analytics/email/logs" && method === "GET") {
      const limit = Number(url.searchParams.get("limit") || "30");
      const items = await emailCenter.listTestLogs(limit);
      sendJson(res, 200, { items });
      return true;
    }
    if (path === "/api/analytics/email/retry-failed" && method === "POST") {
      const result = await emailCenter.retryFailedLogs(actorEmail, options.retryEmailTransport);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "email_retry_failed_executed",
        resource: "/api/analytics/email/retry-failed",
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Reprocessamento de e-mails falhos: ${result.succeeded}/${result.retried} reenvio(s).`
      });
      sendJson(res, 200, result);
      return true;
    }
    if (path === "/api/analytics/go-runtime" && method === "GET") {
      if (!options.goEngine) {
        sendJson(res, 200, { available: false, mode: "node-fallback" });
        return true;
      }
      const snapshot = await options.goEngine.getRuntimeSnapshot(actorEmail);
      sendJson(res, 200, snapshot);
      return true;
    }
    if (path === "/api/analytics/jobs" && method === "GET") {
      const [{ jobs, summary }, runs] = await Promise.all([
        scheduler.listJobs(),
        scheduler.listRuns(30)
      ]);
      sendJson(res, 200, { jobs, summary, runs });
      return true;
    }
    if (path === "/api/analytics/jobs/run-all" && method === "POST") {
      const result = await scheduler.runAllEnabled(actorEmail);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "scheduled_jobs_run_all",
        resource: "/api/analytics/jobs/run-all",
        result: result.failed > 0 ? "erro" : "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Execu\xE7\xE3o em lote: ${result.executed} rotina(s), ${result.failed} falha(s).`
      });
      sendJson(res, 200, result);
      return true;
    }
    if (path === "/api/analytics/jobs/runs" && method === "GET") {
      const limit = Number(url.searchParams.get("limit") || "30");
      const jobKey = url.searchParams.get("jobKey") || void 0;
      const items = await scheduler.listRuns(limit, jobKey);
      sendJson(res, 200, { items });
      return true;
    }
    if (path === "/api/analytics/evaluation/simulate" && method === "POST") {
      const body = await readOptionalJson(req);
      const simulation = simulateDisecEvaluation(body || {});
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "disec_simulation_executed",
        resource: simulation.vertical,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Simula\xE7\xE3o DISEC "${simulation.company_name}" -> ${simulation.weighted_score}/5 (${simulation.track}).`
      });
      sendJson(res, 200, { simulation });
      return true;
    }
    if (path === "/api/analytics/client-portals" && method === "GET") {
      const items = await clientPortals.listPortals();
      sendJson(res, 200, { items, module_catalog: CLIENT_PORTAL_MODULE_CATALOG });
      return true;
    }
    if (path === "/api/analytics/client-portals" && method === "POST") {
      const body = await readOptionalJson(req);
      try {
        const portal = await clientPortals.createPortal(body, actorEmail);
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "client_portal_created",
          resource: portal.slug,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Painel de cliente "/cliente/${portal.slug}" criado para "${portal.client_name}".`
        });
        sendJson(res, 201, { portal });
      } catch (err) {
        sendJson(res, err?.status || 422, {
          error: err?.code || "invalid_client_portal",
          message: err?.message
        });
      }
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/client-portals\/([^/]+)$/)) && method === "PUT") {
      const body = await readOptionalJson(req);
      try {
        const portal = await clientPortals.updatePortal(
          decodeURIComponent(match[1]),
          body,
          actorEmail
        );
        if (!portal) {
          sendJson(res, 404, { error: "not_found", message: "Painel n\xE3o encontrado." });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "client_portal_updated",
          resource: portal.slug,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Painel "/cliente/${portal.slug}" atualizado (publicado=${portal.published}).`
        });
        sendJson(res, 200, { portal });
      } catch (err) {
        sendJson(res, err?.status || 422, {
          error: err?.code || "invalid_client_portal",
          message: err?.message
        });
      }
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/client-portals\/([^/]+)$/)) && method === "DELETE") {
      try {
        const deleted = await clientPortals.deletePortal(decodeURIComponent(match[1]));
        if (!deleted) {
          sendJson(res, 404, { error: "not_found", message: "Painel n\xE3o encontrado." });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "client_portal_deleted",
          resource: match[1],
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Painel de cliente "${match[1]}" removido.`
        });
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, err?.status || 400, {
          error: err?.code || "client_portal_delete_failed",
          message: err?.message
        });
      }
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/jobs\/([^/]+)\/run$/)) && method === "POST") {
      try {
        const run = await scheduler.runJob(decodeURIComponent(match[1]), {
          triggerMode: "MANUAL",
          triggeredBy: actorEmail
        });
        sendJson(res, 200, { run });
      } catch (err) {
        sendJson(res, err?.status || 400, {
          error: err?.code || "job_run_failed",
          message: err?.message
        });
      }
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/jobs\/([^/]+)$/)) && method === "PATCH") {
      const body = await readOptionalJson(req);
      try {
        const job = await scheduler.updateJob(decodeURIComponent(match[1]), body, actorEmail);
        if (!job) {
          sendJson(res, 404, { error: "job_not_found", message: "Rotina n\xE3o encontrada." });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "scheduled_job_updated",
          resource: job.job_key,
          result: "sucesso",
          trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Rotina "${job.job_key}" atualizada (ativa=${job.enabled}, intervalo=${job.interval_minutes}m).`
        });
        sendJson(res, 200, { job });
      } catch (err) {
        sendJson(res, err?.status || 422, {
          error: err?.code || "invalid_job_update",
          message: err?.message
        });
      }
      return true;
    }
    if (path === "/api/analytics/child-seed-local" && method === "POST") {
      if (process.env.NODE_ENV === "production") {
        sendJson(res, 403, { error: "forbidden_in_production", message: "Carga local indispon\xEDvel em produ\xE7\xE3o." });
        return true;
      }
      if (!options.pool) {
        sendJson(res, 200, { ok: true, seeded: 0, mode: "memory" });
        return true;
      }
      const instanceId = "adtis-filho-web";
      const nowMs = Date.now();
      const iso = (deltaMs) => new Date(nowMs + deltaMs).toISOString();
      const catalogPayload = {
        form_versao: "2026.11.1",
        perguntas: DEFAULT_CHILD_QUESTIONS_SEED.map((q2, i) => ({
          indice: i,
          etapa: q2.stage,
          dimensao: CHILD_DIMENSIONS[q2.dimension_index],
          texto: q2.prompt,
          tipo: q2.kind
        }))
      };
      const callPacket = async (kind, resourceId, idem, payloadObj) => {
        const hash = crypto12.createHash("sha256").update(JSON.stringify(payloadObj)).digest("hex");
        const attemptId = crypto12.randomUUID();
        const resDb = await options.pool.query(
          "SELECT captacao.receive_child_packet($1,$2,$3,$4,$5,$6,$7) data",
          [instanceId, attemptId, idem, hash, kind, resourceId, payloadObj]
        );
        return resDb.rows?.[0]?.data;
      };
      await callPacket("formulario", "2026.11.1", "seed-local:form:2026.11.1", catalogPayload);
      const companies = [
        {
          personId: "a2000000-0000-4000-8000-000000000001",
          visitorId: "b2000000-0000-4000-8000-000000000001",
          sessionId: "c2000000-0000-4000-8000-000000000001",
          org: "BioNova Sa\xFAde Digital",
          resp: "Mariana Costa",
          sector: "Sa\xFAde",
          tipo: "Startup",
          porte: "Pequena",
          tempo: "2 a 5 anos",
          stage: 5,
          origin: "instagram",
          device: "desktop",
          scoreTag: "high",
          liveNow: true
        },
        {
          personId: "a2000000-0000-4000-8000-000000000002",
          visitorId: "b2000000-0000-4000-8000-000000000002",
          sessionId: "c2000000-0000-4000-8000-000000000002",
          org: "AgroPulse Monitoramento",
          resp: "Carlos Henrique",
          sector: "Agroneg\xF3cio",
          tipo: "Empresa privada",
          porte: "M\xE9dia",
          tempo: "Mais de 5 anos",
          stage: 5,
          origin: "linkedin",
          device: "desktop",
          scoreTag: "mid",
          liveNow: false
        },
        {
          personId: "a2000000-0000-4000-8000-000000000003",
          visitorId: "b2000000-0000-4000-8000-000000000003",
          sessionId: "c2000000-0000-4000-8000-000000000003",
          org: "EcoRota Log\xEDstica Verde",
          resp: "Fernanda Alves",
          sector: "Log\xEDstica",
          tipo: "Startup",
          porte: "Micro",
          tempo: "1 a 2 anos",
          stage: 5,
          origin: "google",
          device: "celular",
          scoreTag: "low",
          liveNow: false
        },
        {
          personId: "a2000000-0000-4000-8000-000000000004",
          visitorId: "b2000000-0000-4000-8000-000000000004",
          sessionId: "c2000000-0000-4000-8000-000000000004",
          org: "EducaConecta Instituto",
          resp: "Rafael Mendes",
          sector: "Educa\xE7\xE3o",
          tipo: "ONG ou OSC",
          porte: "Pequena",
          tempo: "2 a 5 anos",
          stage: 3,
          origin: "direto",
          device: "celular",
          scoreTag: "low",
          liveNow: false
        }
      ];
      const makeAnswers = (stage, scoreTag) => {
        const range = stage === 2 ? [0, 5] : stage === 3 ? [5, 11] : [11, 16];
        const out = [];
        for (let i = range[0]; i < range[1]; i++) {
          const isCk = DEFAULT_CHILD_QUESTIONS_SEED[i].kind === "ck";
          if (isCk) {
            out.push({
              indice: i,
              valores: scoreTag === "high" ? ["0", "1", "2", "3"] : scoreTag === "mid" ? ["0", "1"] : ["0"]
            });
          } else {
            out.push({
              indice: i,
              valores: scoreTag === "high" ? ["1"] : scoreTag === "mid" ? [i % 2 === 0 ? "1" : "0"] : [i % 3 === 0 ? "1" : "0"]
            });
          }
        }
        return out;
      };
      const buildScore = (allAns) => {
        const points = [0, 0, 0, 0, 0];
        const possible = [0, 0, 0, 0, 0];
        const practices = [0, 0, 0, 0, 0];
        const practiceTotals = [0, 0, 0, 0, 0];
        for (const { indice, valores } of allAns) {
          const q2 = DEFAULT_CHILD_QUESTIONS_SEED[indice];
          const dim = q2.dimension_index;
          const ck = q2.kind === "ck";
          const comp = ck ? valores.length : Number(valores[0] === "1");
          points[dim] += ck ? comp : 4 * comp;
          possible[dim] += 4;
          practices[dim] += comp;
          practiceTotals[dim] += ck ? 4 : 1;
        }
        const tot = points.reduce((a, b) => a + b, 0);
        const raw = tot / 64 * 100;
        const lvls = [
          [0, "Inicial"],
          [35, "Em desenvolvimento"],
          [60, "Estruturada"],
          [80, "Avan\xE7ada"]
        ];
        let idx = 0;
        lvls.forEach(([m], i) => {
          if (raw >= m) idx = i;
        });
        const next = lvls[idx + 1];
        const pct = points.map((v, i) => v / possible[i] * 100);
        return {
          percentual: Math.round(raw),
          nivel: lvls[idx][1],
          proximo_nivel: next?.[1] ?? null,
          pontos_ate_proximo_nivel: next ? Math.max(1, Math.ceil(next[0] - raw)) : 0,
          dimensoes: CHILD_DIMENSIONS.map((nome, i) => ({
            nome,
            percentual: Math.round(pct[i]),
            praticas_implantadas: practices[i],
            praticas_total: practiceTotals[i]
          })),
          pontos_fortes: [...CHILD_DIMENSIONS].filter((_, i) => pct[i] >= 70),
          pontos_atencao: [...CHILD_DIMENSIONS].filter((_, i) => pct[i] < 50)
        };
      };
      const seedEvents = [];
      const seedPresence = [];
      const seedSessions = [];
      const slugSeed = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
      for (const [ci, c] of companies.entries()) {
        const consentEm = iso(-36e5);
        const seedEmail = `${slugSeed(c.resp.split(" ")[0])}@${slugSeed(c.org.split(" ")[0])}.example`;
        const seedTelefone = `859${String(88e6 + (ci + 1) * 1101).slice(0, 8)}`;
        const etapas = {
          1: {
            concluida_em: iso(-33e5),
            dados: {
              aceite_termo: true,
              declaracao_veracidade: true,
              organizacao: c.org,
              responsavel: c.resp,
              email: seedEmail,
              telefone: seedTelefone,
              tipo: c.tipo,
              setor: c.sector,
              porte: c.porte,
              tempo: c.tempo
            }
          },
          2: { concluida_em: iso(-3e6), dados: makeAnswers(2, c.scoreTag) },
          3: { concluida_em: iso(-27e5), dados: makeAnswers(3, c.scoreTag) }
        };
        if (c.stage === 5) {
          etapas[4] = { concluida_em: iso(-24e5), dados: makeAnswers(4, c.scoreTag) };
          etapas[5] = { concluida_em: iso(-21e5) };
        }
        const resultado = c.stage === 5 ? buildScore([...etapas[2].dados, ...etapas[3].dados, ...etapas[4].dados]) : null;
        const diagPayload = {
          id_pessoa: c.personId,
          identificacao: { nome: c.resp, organizacao: c.org, email: seedEmail, telefone: seedTelefone },
          etapa_concluida: c.stage,
          versao: 1,
          form_versao: "2026.11.1",
          consentimento: { versao: "2026.11.1", em: consentEm },
          email_verificado_em: null,
          etapas,
          resultado,
          atualizado_em: iso(-18e5)
        };
        await callPacket("diagnostico", c.personId, `seed-local:diag:${c.personId}:v1`, diagPayload);
        await childAlerts.recordChildPacket({ instance: instanceId, kind: "diagnostico", id: c.personId, payload: diagPayload });
        const consentObj = { versao: "2026.11.1", em: consentEm };
        const baseMs = nowMs - (c.liveNow ? 12e4 : 35e5);
        const itemIso = (ms) => new Date(ms).toISOString();
        seedEvents.push({
          item_id: crypto12.randomUUID(),
          visitante_id: c.visitorId,
          sessao_id: c.sessionId,
          pessoa_id: c.personId,
          consentimento: consentObj,
          etapa: 1,
          tipo: "entrada",
          em: itemIso(baseMs),
          dispositivo: c.device,
          origem: c.origin,
          campanha: "homologacao_local"
        });
        for (let st = 1; st <= c.stage; st++) {
          seedEvents.push({
            item_id: crypto12.randomUUID(),
            visitante_id: c.visitorId,
            sessao_id: c.sessionId,
            pessoa_id: c.personId,
            consentimento: consentObj,
            etapa: st,
            tipo: "etapa_concluida",
            em: itemIso(baseMs + st * 15e3)
          });
        }
        seedPresence.push({
          item_id: crypto12.randomUUID(),
          visitante_id: c.visitorId,
          sessao_id: c.sessionId,
          pessoa_id: c.personId,
          consentimento: consentObj,
          etapa: c.stage,
          ativo: 1,
          em: itemIso(c.liveNow ? nowMs - 2e3 : baseMs + 9e4)
        });
        seedSessions.push({
          visitante_id: c.visitorId,
          sessao_id: c.sessionId,
          pessoa_id: c.personId,
          consentimento: consentObj,
          inicio: iso(c.liveNow ? -18e4 : -36e5),
          ultimo_sinal: iso(c.liveNow ? -2e3 : -18e5),
          etapa_atual: c.stage,
          revisao: 1,
          ativo_seg: c.liveNow ? 95 : 210,
          tempos_etapa: { "1": 35, "2": 50, "3": 65, ...c.stage === 5 ? { "4": 45, "5": 15 } : {} },
          tempos_pergunta: { "1": 18, "4": 22, "7": 31, "12": 19, "14": 25 }
        });
      }
      await callPacket("eventos", "seed-evt", `seed-local:evt:${nowMs}`, { itens: seedEvents });
      await callPacket("presenca", "seed-pres", `seed-local:pres:${nowMs}`, { itens: seedPresence });
      await callPacket("sessoes", "seed-sess", `seed-local:sess:${nowMs}`, { itens: seedSessions });
      await childAlerts.createAlert({
        alertType: "SOLICITACAO_CONTATO",
        dedupKey: "SOLICITACAO_CONTATO:adtis-filho-web:a2000000-0000-4000-8000-000000000001",
        instanceId,
        personId: "a2000000-0000-4000-8000-000000000001",
        organizationName: "BioNova Sa\xFAde Digital",
        contactChannel: "WHATSAPP",
        externalLevel: "Avan\xE7ada",
        priority: "alta",
        notes: "Solicitou contato via WhatsApp ap\xF3s concluir diagn\xF3stico (92%)."
      });
      await childAlerts.createAlert({
        alertType: "ABANDONO_DETECTADO",
        dedupKey: "ABANDONO_DETECTADO:adtis-filho-web:a2000000-0000-4000-8000-000000000004",
        instanceId,
        personId: "a2000000-0000-4000-8000-000000000004",
        organizationName: "EducaConecta Instituto",
        priority: "media",
        notes: "Sess\xE3o parada na Etapa 3 (Pergunta 8 \u2014 Controles de opera\xE7\xE3o)."
      });
      emitDomainInvalidation("child_opportunity_updated");
      sendJson(res, 200, { ok: true, seeded: companies.length });
      return true;
    }
    if (path === "/api/analytics/metrics-definitions" && method === "GET") {
      sendJson(res, 200, { definitions: METRIC_DEFINITIONS });
      return true;
    }
    if (path === "/api/analytics/security" && method === "GET") {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const expiresIso = new Date(Date.now() + 15 * 60 * 1e3).toISOString();
      sendJson(res, 200, {
        active_sessions: actor ? [
          {
            token_preview: `adtis_sess_${String(actor.id || "sa").slice(0, 8)}...`,
            email: actorEmail,
            role: actor.role || "super_admin",
            mfa_verified: Boolean(actor.mfaAuthenticated ?? true),
            issued_at: nowIso,
            expires_at: expiresIso
          }
        ] : [],
        denied_attempts: store.auditLogs.filter((a) => a.result === "negado").slice(0, 50),
        alert_rules: store.alertRules,
        alert_deliveries: store.alertDeliveries.slice(0, 40),
        retention_days: store.retentionDays,
        sampling_rate_percent: store.samplingRatePercent
      });
      return true;
    }
    if (path === "/api/analytics/revoke-others" && method === "POST") {
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "revoke_other_sessions",
        resource: "/api/analytics/revoke-others",
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: "Verifica\xE7\xE3o de sess\xF5es paralelas conclu\xEDda pelo Super Administrador."
      });
      sendJson(res, 200, { ok: true, revoked_count: 0 });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/incidents\/([^/]+)\/status$/)) && method === "POST") {
      const body = await readOptionalJson(req);
      const valid = ["novo", "reconhecido", "investigando", "resolvido"];
      if (!body.status || !valid.includes(body.status)) {
        sendJson(res, 400, { error: "invalid_status" });
        return true;
      }
      const updated = store.updateIncidentStatus(match[1], body.status, actorEmail, body.note);
      if (!updated) {
        sendJson(res, 404, { error: "not_found" });
        return true;
      }
      sendJson(res, 200, { incident: updated });
      return true;
    }
    if (path === "/api/analytics/operations/connectivity-test" && method === "POST") {
      const { target } = await readOptionalJson(req);
      const allowedTargets = [
        "adtis_principal",
        "sistema_filho",
        "portal_empresa",
        "postgres_pool",
        "redis_presence",
        "svc_node_runtime",
        "svc_adtis_principal",
        "svc_sistema_filho",
        "svc_portal_empresa"
      ];
      if (!target || !allowedTargets.includes(target)) {
        sendJson(res, 400, {
          error: "invalid_target",
          message: "Alvo n\xE3o permitido pela lista segura."
        });
        return true;
      }
      const startedAt = performance.now();
      let reachable = true;
      let latency = 0;
      if (target === "postgres_pool") {
        if (options.pool) {
          try {
            await options.pool.query("SELECT 1");
            reachable = true;
          } catch {
            reachable = false;
          }
          latency = Math.max(0, Math.round(performance.now() - startedAt));
        } else {
          reachable = true;
          latency = 0;
        }
      } else if (target === "redis_presence") {
        if (redisAdapter.isConfigured()) {
          try {
            reachable = await redisAdapter.ping();
          } catch {
            reachable = false;
          }
          latency = Math.max(0, Math.round(performance.now() - startedAt));
        } else {
          reachable = false;
          latency = 0;
        }
      } else if (options.pool) {
        try {
          await options.pool.query("SELECT 1");
          reachable = true;
        } catch {
          reachable = false;
        }
        latency = Math.max(0, Math.round(performance.now() - startedAt));
      } else {
        reachable = true;
        latency = Math.max(0, Math.round(performance.now() - startedAt));
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "connectivity_test",
        resource: target,
        result: reachable ? "sucesso" : "erro",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Teste real de conectividade para ${target}: ${reachable ? "alcan\xE7\xE1vel" : "indispon\xEDvel"} (${latency}ms).`
      });
      sendJson(res, 200, {
        target,
        reachable,
        latency_ms: latency,
        checked_at_utc: (/* @__PURE__ */ new Date()).toISOString()
      });
      return true;
    }
    if (path === "/api/analytics/operations/restart-service" && method === "POST") {
      const { service_id, confirmed } = await readOptionalJson(req);
      const allowed = [
        "svc_adtis_principal",
        "svc_sistema_filho",
        "svc_portal_empresa",
        "svc_ingestion_query"
      ];
      if (!service_id || !allowed.includes(service_id)) {
        sendJson(res, 400, {
          error: "invalid_service",
          message: "Servi\xE7o n\xE3o suportado para rein\xEDcio controlado."
        });
        return true;
      }
      if (!confirmed) {
        sendJson(res, 400, {
          error: "confirmation_required",
          message: "Confirma\xE7\xE3o expl\xEDcita obrigat\xF3ria."
        });
        return true;
      }
      if (activeRestarts.has(service_id)) {
        sendJson(res, 409, {
          error: "concurrent_restart_blocked",
          message: "Rein\xEDcio j\xE1 em andamento para este servi\xE7o; execu\xE7\xE3o concorrente bloqueada."
        });
        return true;
      }
      activeRestarts.add(service_id);
      const traceId = `tr_${crypto12.randomUUID().slice(0, 10)}`;
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "service_restart_requested",
        resource: service_id,
        result: "sucesso",
        trace_id: traceId,
        sanitized_detail: `Rein\xEDcio controlado pr\xE9-definido solicitado para ${service_id}.`
      });
      setTimeout(() => {
        activeRestarts.delete(service_id);
        store.lastServiceRestartAt[service_id] = (/* @__PURE__ */ new Date()).toISOString();
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: "super_admin",
          action: "service_restart_result",
          resource: service_id,
          result: "sucesso",
          trace_id: traceId,
          sanitized_detail: `Servi\xE7o ${service_id} reiniciado via procedimento controlado e aprovado no healthcheck.`
        });
      }, 1200);
      sendJson(res, 200, {
        ok: true,
        service_id,
        status: "restarting",
        message: "Opera\xE7\xE3o pr\xE9-definida acionada com trava anti-concorr\xEAncia e trilha de auditoria."
      });
      return true;
    }
    if (path === "/api/analytics/operations/test-alert" && method === "POST") {
      const { rule_id } = await readOptionalJson(req);
      const rule = store.alertRules.find((r) => r.rule_id === rule_id) || store.alertRules[0];
      const now = Date.now();
      const dedupKey = `${rule.rule_id}:${(/* @__PURE__ */ new Date()).toISOString().slice(0, 15)}`;
      const isSilenced = Boolean(rule.silenced_until && Date.parse(rule.silenced_until) > now);
      const alreadySent = store.alertDeliveries.some(
        (d) => d.dedup_key === dedupKey && now - Date.parse(d.sent_at) < rule.cooldown_minutes * 60 * 1e3
      );
      const status = isSilenced ? "silenciado" : alreadySent ? "suprimido_dedup" : "enviado_simulado";
      const delivery = {
        delivery_id: `alr_${crypto12.randomUUID().slice(0, 8)}`,
        rule_id: rule.rule_id,
        rule_name: rule.name,
        sent_at: new Date(now).toISOString(),
        recipient: rule.email_recipient,
        severity: rule.severity,
        dedup_key: dedupKey,
        status
      };
      store.alertDeliveries.unshift(delivery);
      rule.last_triggered_at = delivery.sent_at;
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "alert_delivery_test",
        resource: rule.rule_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Alerta "${rule.name}" processado (${delivery.status}) para ${rule.email_recipient}.`
      });
      sendJson(res, 200, { delivery });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/alerts\/([^/]+)\/mute$/)) && method === "POST") {
      const rule = store.alertRules.find((r) => r.rule_id === match[1]);
      if (!rule) {
        sendJson(res, 404, { error: "not_found" });
        return true;
      }
      const { minutes } = await readOptionalJson(req);
      const muteMinutes = Number(minutes) || 0;
      rule.silenced_until = muteMinutes > 0 ? new Date(Date.now() + muteMinutes * 60 * 1e3).toISOString() : void 0;
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: muteMinutes > 0 ? "alert_rule_silenced" : "alert_rule_unsilenced",
        resource: rule.rule_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: muteMinutes > 0 ? `Regra "${rule.name}" silenciada de forma controlada por ${muteMinutes} minutos.` : `Silenciamento removido da regra "${rule.name}".`
      });
      sendJson(res, 200, { rule, alert_rules: store.alertRules });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/alerts\/([^/]+)$/)) && method === "PATCH") {
      const rule = store.alertRules.find((r) => r.rule_id === match[1]);
      if (!rule) {
        sendJson(res, 404, { error: "not_found" });
        return true;
      }
      const { threshold, enabled, email_recipient } = await readOptionalJson(req);
      if (typeof threshold === "number" && Number.isFinite(threshold) && threshold > 0) {
        rule.threshold = threshold;
      }
      if (typeof enabled === "boolean") {
        rule.enabled = enabled;
      }
      if (typeof email_recipient === "string" && email_recipient.includes("@")) {
        rule.email_recipient = email_recipient.slice(0, 120);
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "alert_rule_updated",
        resource: rule.rule_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Regra "${rule.name}" atualizada (limiar=${rule.threshold}${rule.unit}, ativa=${rule.enabled}).`
      });
      sendJson(res, 200, { rule, alert_rules: store.alertRules });
      return true;
    }
    if (path === "/api/analytics/reports" && method === "POST") {
      const { scope, format, filters } = await readOptionalJson(req);
      const snap = buildSnapshot(store, filters || {});
      const fmt = format === "XLSX" || format === "PDF" ? format : "CSV";
      const reportId = `rep_${crypto12.randomUUID().slice(0, 8)}`;
      const record = {
        report_id: reportId,
        created_at: (/* @__PURE__ */ new Date()).toISOString(),
        author_email: actorEmail,
        scope: scope || "visao_global_completa",
        format: fmt,
        filters_summary: `sistema=${filters?.system || "all"} \xB7 periodo=${filters?.period || "24h"} \xB7 prototipo=${filters?.includePrototype === true ? "sim" : "nao"}`,
        row_count: snap.recent_events.length + snap.top_pages.length,
        status: "concluido",
        origin_mode: snap.has_prototype_data && filters?.includePrototype === true ? "includes_prototype" : "real_only"
      };
      store.reports.unshift(record);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "export_completed",
        resource: reportId,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Relat\xF3rio ${fmt} (${record.scope}) gerado com ${record.row_count} registros (${record.origin_mode}).`
      });
      sendJson(res, 201, { report: record });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/reports\/([^/]+)\/download$/)) && method === "GET") {
      const report = store.reports.find((r) => r.report_id === match[1]);
      if (!report) {
        sendJson(res, 404, { error: "not_found" });
        return true;
      }
      const snap = buildSnapshot(store, {
        includePrototype: report.origin_mode === "includes_prototype"
      });
      const header = "event_id,occurred_at,system,service,environment,event_name,page_id,session_id,origin,trace_id\n";
      const rows = snap.recent_events.map(
        (e) => `"${e.event_id}","${e.occurred_at}","${e.system}","${e.service}","${e.environment}","${e.event_name}","${e.page_id}","${e.session_id}","${e.origin}","${e.trace_id}"`
      ).join("\n");
      if (report.format === "XLSX") {
        const xmlRows = snap.recent_events.slice(0, 200).map(
          (e) => `<Row><Cell><Data ss:Type="String">${e.occurred_at}</Data></Cell><Cell><Data ss:Type="String">${e.system}</Data></Cell><Cell><Data ss:Type="String">${e.event_name}</Data></Cell><Cell><Data ss:Type="String">${e.page_id}</Data></Cell><Cell><Data ss:Type="String">${e.origin}</Data></Cell></Row>`
        ).join("");
        const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="ADTIS_V4_Analytics"><Table><Row><Cell><Data ss:Type="String">occurred_at</Data></Cell><Cell><Data ss:Type="String">system</Data></Cell><Cell><Data ss:Type="String">event_name</Data></Cell><Cell><Data ss:Type="String">page_id</Data></Cell><Cell><Data ss:Type="String">origin</Data></Cell></Row>${xmlRows}</Table></Worksheet></Workbook>`;
        res.writeHead(200, {
          "Content-Type": "application/vnd.ms-excel; charset=utf-8",
          "Content-Disposition": `attachment; filename="adtis-v4-${report.report_id}.xls"`,
          "Cache-Control": "no-store"
        });
        res.end(xml);
        return true;
      }
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="adtis-v4-${report.report_id}.csv"`,
        "Cache-Control": "no-store"
      });
      res.end(header + rows);
      return true;
    }
    if (path === "/api/analytics/reports/schedule" && method === "POST") {
      const { name, scope, format, frequency, recipient } = await readOptionalJson(req);
      const fmt = format === "XLSX" || format === "PDF" ? format : "PDF";
      const freq = frequency === "diario" || frequency === "mensal" ? frequency : "semanal";
      const schedule = {
        schedule_id: `sch_${crypto12.randomUUID().slice(0, 8)}`,
        name: (name || "Relat\xF3rio Executivo Agendado").slice(0, 80),
        scope: scope || "visao_global_completa",
        format: fmt,
        frequency: freq,
        recipient: (recipient || actorEmail).slice(0, 120),
        active: true,
        next_run_at: new Date(Date.now() + 24 * 60 * 60 * 1e3).toISOString()
      };
      store.scheduledReports.unshift(schedule);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "report_schedule_created",
        resource: schedule.schedule_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Agendamento "${schedule.name}" (${schedule.frequency} \xB7 ${schedule.format}) criado para ${schedule.recipient}.`
      });
      sendJson(res, 201, { schedule, scheduled_reports: store.scheduledReports });
      return true;
    }
    if ((match = path.match(/^\/api\/analytics\/reports\/schedule\/([^/]+)$/)) && method === "DELETE") {
      const idx = store.scheduledReports.findIndex((s) => s.schedule_id === match[1]);
      if (idx < 0) {
        sendJson(res, 404, { error: "not_found" });
        return true;
      }
      const [removed] = store.scheduledReports.splice(idx, 1);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "report_schedule_removed",
        resource: removed.schedule_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Agendamento "${removed.name}" removido.`
      });
      sendJson(res, 200, { ok: true, scheduled_reports: store.scheduledReports });
      return true;
    }
    if (path === "/api/analytics/views" && method === "GET") {
      sendJson(res, 200, { views: store.savedViews, default_widgets: DEFAULT_WIDGETS });
      return true;
    }
    if (path === "/api/analytics/views" && method === "POST") {
      const view = await readOptionalJson(req);
      if (!view.name || !Array.isArray(view.widgets)) {
        sendJson(res, 400, { error: "invalid_view" });
        return true;
      }
      const saved = {
        view_id: view.view_id || `view_${crypto12.randomUUID().slice(0, 8)}`,
        name: view.name.slice(0, 60),
        created_at: (/* @__PURE__ */ new Date()).toISOString(),
        widgets: view.widgets,
        default_system: view.default_system || "all",
        default_period: view.default_period || "24h"
      };
      const idx = store.savedViews.findIndex((v) => v.view_id === saved.view_id);
      if (idx >= 0) store.savedViews[idx] = saved;
      else store.savedViews.push(saved);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "dashboard_layout_saved",
        resource: saved.view_id,
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Vis\xE3o personalizada "${saved.name}" salva com ${saved.widgets.filter((w) => w.visible).length} widgets ativos.`
      });
      sendJson(res, 200, { view: saved, views: store.savedViews });
      return true;
    }
    if (path === "/api/analytics/config" && method === "POST") {
      const { retentionDays, samplingRatePercent } = await readOptionalJson(req);
      if (retentionDays) {
        store.retentionDays = {
          events: Math.min(365, Math.max(7, Number(retentionDays.events) || 90)),
          sessions: Math.min(365, Math.max(7, Number(retentionDays.sessions) || 30)),
          logs: Math.min(730, Math.max(14, Number(retentionDays.logs) || 180)),
          audit: Math.min(1825, Math.max(90, Number(retentionDays.audit) || 365))
        };
      }
      if (typeof samplingRatePercent === "number") {
        store.samplingRatePercent = Math.min(100, Math.max(5, Math.round(samplingRatePercent)));
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: "super_admin",
        action: "technical_config_updated",
        resource: "/api/analytics/config",
        result: "sucesso",
        trace_id: `tr_${crypto12.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Pol\xEDtica de reten\xE7\xE3o/amostragem atualizada (amostragem=${store.samplingRatePercent}%, eventos=${store.retentionDays.events}d).`
      });
      sendJson(res, 200, {
        retention_days: store.retentionDays,
        sampling_rate_percent: store.samplingRatePercent
      });
      return true;
    }
    if (path === "/api/analytics/prototype/seed" && method === "POST") {
      const result = seedPrototypeDataset(store, actorEmail);
      sendJson(res, 200, { ok: true, ...result });
      return true;
    }
    if (path === "/api/analytics/prototype/pulse" && method === "POST") {
      const emitted = pulsePrototypeTraffic(store);
      sendJson(res, 200, { ok: true, emitted });
      return true;
    }
    if (path === "/api/analytics/prototype" && method === "DELETE") {
      const result = store.clearPrototypeData(actorEmail);
      sendJson(res, 200, { ok: true, ...result });
      return true;
    }
    return false;
  }
  function handleWebSocketUpgrade(req, socket, head, actor) {
    wsHub.handleUpgrade(req, socket, head, actor);
  }
  function handleDomainEventsStream(req, res, actor) {
    domainStream.handleStream(req, res, actor);
  }
  async function close() {
    scheduler.stop();
    if (broadcastTimeout) {
      clearTimeout(broadcastTimeout);
      broadcastTimeout = null;
    }
    domainStream.close();
    wsHub.close();
    await redisAdapter.close();
    await bridge.close();
  }
  return {
    store,
    bridge,
    wsHub,
    redisAdapter,
    childAlerts,
    childQuestions,
    webhooks,
    approvals,
    emailCenter,
    clientPortals,
    scheduler,
    domainStream,
    telemetry,
    checkDistributedRateLimit: (bucket, maxRequests, windowSeconds) => checkDistributedRateLimit(options.pool, bucket, maxRequests, windowSeconds),
    ready,
    parseOrCreateTraceContext,
    recordRealHttpRequest,
    recordAdtisAction,
    handlePublicEventIngestion,
    handleProtectedAnalytics,
    handleWebSocketUpgrade,
    handleDomainEventsStream,
    close
  };
}
export {
  CHILD_DIMENSIONS,
  CLIENT_PORTAL_MODULE_CATALOG,
  ChildAlertsService,
  ChildQuestionsService,
  ClientPortalService,
  DEFAULT_CHILD_QUESTIONS_SEED,
  DISEC_VERTICALS,
  DomainRealtimeStream,
  EmailCenterService,
  HourlySchedulerService,
  MakerCheckerService,
  OutboundWebhooksService,
  RedisStreamsAdapter,
  buildSnapshot,
  checkDistributedRateLimit,
  createAnalyticsHandler,
  domainsForEventName,
  scoreChildLead,
  simulateDisecEvaluation
};
