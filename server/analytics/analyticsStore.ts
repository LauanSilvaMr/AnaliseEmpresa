import crypto from 'node:crypto';
import type {
  ActiveSessionRecord,
  AlertRuleRecord,
  AnalyticsEventEnvelope,
  AuditLogRecord,
  DashboardWidgetConfig,
  EnvironmentId,
  EventOrigin,
  IncidentRecord,
  IncidentStatus,
  MetricDefinition,
  PeriodOption,
  ReportExportRecord,
  SavedDashboardView,
  ScheduledReportRecord,
  SystemId,
} from '../../shared/analyticsTypes.ts';

const SENSITIVE_KEY_PATTERN = /(password|senha|token|secret|cpf|cnpj|authorization|cookie|credit_card|api_key|raw_body|typed_value)/i;
const MAX_SEEN_EVENT_IDS = 20_000;
const MAX_SESSIONS = 2_000;

const ALLOWED_PROPERTY_KEYS = new Set([
  'feature',
  'button_id',
  'menu_item',
  'filter_name',
  'filter_value',
  'scroll_percent',
  'form_id',
  'step_number',
  'step_name',
  'duration_ms',
  'http_status',
  'endpoint',
  'route',
  'http_method',
  'latency_ms',
  'error_code',
  'error_signature',
  'lcp_ms',
  'inp_ms',
  'cls',
  'device_type',
  'os',
  'browser',
  'browser_version',
  'viewport',
  'acquisition_source',
  'utm_campaign',
  'geo_country',
  'geo_state',
  'geo_city',
  'geo_confidence',
  'target_system',
  'dashboard_id',
  'repeated_click_count',
  'note',
]);

export const METRIC_DEFINITIONS: MetricDefinition[] = [
  {
    key: 'online_users',
    label: 'Usuários Online',
    formula: 'COUNT(DISTINCT session_id) WHERE status = "ativa" AND now - last_activity_at <= 90s',
    source: 'Redis Presence Store (Heartbeat + TTL)',
    granularity: 'Instantâneo (TTL 90s)',
    window: 'Últimos 90 segundos',
    confidence: 'medida_direta',
    exclusions: 'Sessões ociosas (>90s sem heartbeat) e bots sem execução JS.',
  },
  {
    key: 'estimated_unique_visitors',
    label: 'Visitantes Únicos Estimados',
    formula: 'COUNT(DISTINCT COALESCE(user_id, session_id)) no período selecionado',
    source: 'analytics_session / analytics_event',
    granularity: 'Minuto / Hora / Dia',
    window: 'Janela do filtro global',
    confidence: 'estimada',
    exclusions: 'Não equivale a pessoas físicas; bloqueadores de rastreamento e troca de navegador criam novos session_id.',
  },
  {
    key: 'pageviews',
    label: 'Visualizações de Página',
    formula: 'COUNT(event_id) WHERE event_name = "page_view"',
    source: 'analytics_pageview',
    granularity: 'Evento / Minuto',
    window: 'Janela do filtro global',
    confidence: 'medida_direta',
    exclusions: 'Eventos duplicados filtrados por idempotência em event_id.',
  },
  {
    key: 'form_completion_rate',
    label: 'Taxa de Conclusão de Formulários',
    formula: '(COUNT(form_submit) / NULLIF(COUNT(form_start), 0)) * 100',
    source: 'Sistema Filho (analytics_event)',
    granularity: 'Por formulário / Dia',
    window: 'Janela do filtro global',
    confidence: 'agregada',
    exclusions: 'Abandonos são inferidos após 15 min sem avanço de etapa (form_abandon_estimated).',
  },
  {
    key: 'api_p95_latency',
    label: 'Latência API p95',
    formula: 'PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)',
    source: 'OpenTelemetry / Express Middleware + api_request_summary',
    granularity: '1–5 segundos / Minuto',
    window: 'Últimos 15m ou janela selecionada',
    confidence: 'medida_direta',
    exclusions: 'Healthchecks internos não distorcem métricas de endpoints de negócio.',
  },
];

export const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'sec_01', title: '01. Visão Global Executiva', category: 'trafego', visible: true, colSpan: 2, order: 1 },
  { id: 'sec_02', title: '02. Tráfego, Visitantes e Picos', category: 'trafego', visible: true, colSpan: 2, order: 2 },
  { id: 'sec_03', title: '03. Sessões ao Vivo', category: 'trafego', visible: true, colSpan: 1, order: 3 },
  { id: 'sec_04', title: '04. Geolocalização e Mapas', category: 'trafego', visible: true, colSpan: 1, order: 4 },
  { id: 'sec_05', title: '05. Analytics de Produto e Fluxos', category: 'produto', visible: true, colSpan: 2, order: 5 },
  { id: 'sec_06', title: '06. Funis, Jornadas e Coortes', category: 'produto', visible: true, colSpan: 2, order: 6 },
  { id: 'sec_07', title: '07. Experiência do Usuário (UX)', category: 'produto', visible: true, colSpan: 2, order: 7 },
  { id: 'sec_08', title: '08. Saúde de APIs e Endpoints', category: 'saude', visible: true, colSpan: 2, order: 8 },
  { id: 'sec_09', title: '09. Infraestrutura e Dados', category: 'saude', visible: true, colSpan: 2, order: 9 },
  { id: 'sec_10', title: '10. Erros e Incidentes', category: 'saude', visible: true, colSpan: 2, order: 10 },
  { id: 'sec_11', title: '11. Central Global de Logs', category: 'operacoes', visible: true, colSpan: 1, order: 11 },
  { id: 'sec_12', title: '12. Segurança e RBAC', category: 'operacoes', visible: true, colSpan: 1, order: 12 },
  { id: 'sec_13', title: '13. Central de Operações', category: 'operacoes', visible: true, colSpan: 1, order: 13 },
  { id: 'sec_14', title: '14. Relatórios e Agendamentos', category: 'operacoes', visible: true, colSpan: 1, order: 14 },
  { id: 'sec_15', title: '15. Personalização e Regras', category: 'operacoes', visible: true, colSpan: 1, order: 15 },
  { id: 'sec_16', title: '16. Inteligência (Depois)', category: 'operacoes', visible: true, colSpan: 1, order: 16 },
];

export interface AlertRule {
  rule_id: string;
  name: string;
  metric: string;
  threshold: number;
  unit: string;
  severity: 'medium' | 'high' | 'critical';
  enabled: boolean;
  email_recipient: string;
  cooldown_minutes: number;
  last_triggered_at?: string;
}

export interface AlertDelivery {
  delivery_id: string;
  rule_id: string;
  rule_name: string;
  sent_at: string;
  recipient: string;
  severity: string;
  dedup_key: string;
  status: 'enviado_simulado' | 'suprimido_dedup' | 'silenciado';
}

export class AnalyticsStore {
  public events: AnalyticsEventEnvelope[] = [];
  public seenEventIds = new Set<string>();
  public sessions = new Map<string, ActiveSessionRecord>();
  public incidents = new Map<string, IncidentRecord>();
  private incidentSessions = new Map<string, Set<string>>();
  public auditLogs: AuditLogRecord[] = [];
  public reports: ReportExportRecord[] = [];
  public scheduledReports: ScheduledReportRecord[] = [];
  public alertRules: AlertRuleRecord[] = [
    {
      rule_id: 'rule_err_rate',
      name: 'Taxa de erro HTTP 5xx elevada',
      metric: 'error_rate_percent',
      threshold: 2.0,
      unit: '%',
      severity: 'critical',
      enabled: true,
      email_recipient: 'superadmin@adtis.gov.br',
      cooldown_minutes: 15,
    },
    {
      rule_id: 'rule_p95_lat',
      name: 'Latência API p95 acima do SLA',
      metric: 'p95_ms',
      threshold: 450,
      unit: 'ms',
      severity: 'high',
      enabled: true,
      email_recipient: 'superadmin@adtis.gov.br',
      cooldown_minutes: 10,
    },
    {
      rule_id: 'rule_lag',
      name: 'Atraso de ingestão elevado',
      metric: 'ingestion_lag_ms',
      threshold: 2000,
      unit: 'ms',
      severity: 'medium',
      enabled: true,
      email_recipient: 'superadmin@adtis.gov.br',
      cooldown_minutes: 10,
    },
  ];
  public alertDeliveries: AlertDelivery[] = [];
  public savedViews: SavedDashboardView[] = [
    {
      view_id: 'view_default',
      name: 'Visão Padrão Super Admin',
      created_at: new Date().toISOString(),
      widgets: DEFAULT_WIDGETS,
      default_system: 'all',
      default_period: '24h',
    },
  ];

  public rejectedEventsCount = 0;
  public dlqEventsCount = 0;
  public completedJobsCount = 0;
  public lastIngestionLagMs = 0;
  public cursorCounter = 1;
  public realHttpDurationsMs: number[] = [];
  public realHttpStatusCounts = { s2xx: 0, s3xx: 0, s4xx: 0, s5xx: 0 };
  public lastServiceRestartAt: Record<string, string> = {};
  public retentionDays = {
    events: 90,
    sessions: 30,
    logs: 180,
    audit: 365,
  };
  public samplingRatePercent = 100;

  private listeners = new Set<() => void>();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }

  public appendAudit = (record: Omit<AuditLogRecord, 'audit_id' | 'occurred_at'>): AuditLogRecord => {
    const entry: AuditLogRecord = {
      audit_id: `aud_${crypto.randomUUID().slice(0, 10)}`,
      occurred_at: new Date().toISOString(),
      ...record,
    };
    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
    this.notify();
    return entry;
  };

  public recordRealHttpRequest(durationMs: number, statusCode: number): void {
    this.realHttpDurationsMs.push(durationMs);
    if (this.realHttpDurationsMs.length > 500) {
      this.realHttpDurationsMs.shift();
    }
    if (statusCode >= 500) this.realHttpStatusCounts.s5xx += 1;
    else if (statusCode >= 400) this.realHttpStatusCounts.s4xx += 1;
    else if (statusCode >= 300) this.realHttpStatusCounts.s3xx += 1;
    else this.realHttpStatusCounts.s2xx += 1;
  }

  public sanitizeProperties(rawProps: Record<string, unknown> | undefined): Record<string, string | number | boolean | null> {
    const clean: Record<string, string | number | boolean | null> = {};
    if (!rawProps || typeof rawProps !== 'object') return clean;

    for (const [k, v] of Object.entries(rawProps)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      if (!ALLOWED_PROPERTY_KEYS.has(k)) continue;
      if (typeof v === 'string') {
        clean[k] = v.slice(0, 240);
      } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
        clean[k] = v;
      }
    }
    return clean;
  }

  public sanitizePageId(rawPage: string): string {
    const cleaned = (rawPage || '/').split('?')[0].trim();
    return cleaned.startsWith('/') ? cleaned.slice(0, 160) : `/${cleaned.slice(0, 160)}`;
  }

  public ingestEvent(input: Partial<AnalyticsEventEnvelope>): {
    accepted: boolean;
    deduplicated?: boolean;
    reason?: string;
    event?: AnalyticsEventEnvelope;
  } {
    if (!input.event_name || !input.system || !input.session_id) {
      this.rejectedEventsCount += 1;
      this.dlqEventsCount += 1;
      return { accepted: false, reason: 'Envelope inválido: event_name, system e session_id são obrigatórios.' };
    }

    const eventId = input.event_id || `evt_${crypto.randomUUID()}`;
    if (this.seenEventIds.has(eventId)) {
      return { accepted: true, deduplicated: true };
    }

    const receivedAt = new Date().toISOString();
    const occurredAt = input.occurred_at && !Number.isNaN(Date.parse(input.occurred_at))
      ? new Date(input.occurred_at).toISOString()
      : receivedAt;

    const lagMs = Math.max(0, Date.parse(receivedAt) - Date.parse(occurredAt));
    this.lastIngestionLagMs = Math.min(lagMs, 60000);

    const origin: EventOrigin = input.origin === 'prototype_simulator' || input.environment === 'prototype' ? 'prototype_simulator' : 'real_telemetry';
    const system: SystemId = input.system;
    const environment: EnvironmentId = input.environment || (origin === 'prototype_simulator' ? 'prototype' : 'production');

    const event: AnalyticsEventEnvelope = {
      event_id: eventId,
      event_name: String(input.event_name).slice(0, 80),
      schema_version: '1.0',
      occurred_at: occurredAt,
      received_at: receivedAt,
      system,
      service: String(input.service || `${system}-web`).slice(0, 80),
      environment,
      session_id: String(input.session_id).slice(0, 80),
      user_id: input.user_id ? String(input.user_id).slice(0, 80) : undefined,
      user_role_segment: input.user_id ? 'authenticated' : 'anonymous',
      company_id: input.company_id ? String(input.company_id).slice(0, 80) : undefined,
      page_id: this.sanitizePageId(input.page_id || '/'),
      trace_id: String(input.trace_id || `tr_${crypto.randomUUID().slice(0, 12)}`),
      origin,
      properties: this.sanitizeProperties(input.properties as Record<string, unknown> | undefined),
    };

    this.rememberEventId(eventId);
    this.events.unshift(event);
    if (this.events.length > 4000) {
      this.events.length = 4000;
    }
    this.completedJobsCount += 1;
    this.cursorCounter += 1;

    this.updateSessionFromEvent(event);
    this.updateIncidentsFromEvent(event);
    this.notify();

    return { accepted: true, event };
  }

  private isServerSideEvent(event: AnalyticsEventEnvelope): boolean {
    return (
      event.service === 'adtis-core-api' ||
      event.service === 'adtis-child-api' ||
      event.session_id === 'adtis-http-api' ||
      event.session_id.startsWith('actor_')
    );
  }

  private updateSessionFromEvent(event: AnalyticsEventEnvelope): void {
    if (this.isServerSideEvent(event)) return;

    const existing = this.sessions.get(event.session_id);
    const props = event.properties;
    const eventTimeMs = Date.parse(event.occurred_at);

    const validAcq = ['direto', 'busca_organica', 'referencia', 'utm_campanha', 'interno'].includes(
      String(props.acquisition_source || ''),
    )
      ? (props.acquisition_source as ActiveSessionRecord['acquisition_source'])
      : '';
    const validDev = ['desktop', 'mobile', 'tablet'].includes(String(props.device_type || ''))
      ? (props.device_type as ActiveSessionRecord['device_type'])
      : '';
    const validGeoConf = ['alta', 'media', 'baixa'].includes(String(props.geo_confidence || ''))
      ? (props.geo_confidence as ActiveSessionRecord['geo_confidence'])
      : '';
    const strProp = (val: unknown) => (typeof val === 'string' ? val : '');

    if (!existing) {
      const session: ActiveSessionRecord = {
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
        status: event.event_name === 'session_end' ? 'encerrada' : 'ativa',
        user_id: event.user_id,
        user_type: event.user_id ? 'autenticado' : 'anonimo',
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
            summary: `${event.event_name} em ${event.page_id}`,
          },
        ],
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
      existing.user_type = 'autenticado';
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
      const deltaSec = Math.round((eventTimeMs - prevLastMs) / 1000);
      if (deltaSec > 0 && deltaSec <= 90) {
        existing.engagement_seconds += deltaSec;
      }
      existing.last_activity_at = event.occurred_at;
    }
    existing.duration_seconds = Math.max(
      0,
      Math.round((Date.parse(existing.last_activity_at) - Date.parse(existing.started_at)) / 1000),
    );
    existing.status = event.event_name === 'session_end' ? 'encerrada' : 'ativa';
    existing.events_count += 1;
    existing.timeline.unshift({
      event_id: event.event_id,
      event_name: event.event_name,
      page_id: event.page_id,
      occurred_at: event.occurred_at,
      summary: `${event.event_name}${props.feature ? ` (${props.feature})` : ''} em ${event.page_id}`,
    });
    if (existing.timeline.length > 30) existing.timeline.length = 30;
  }

  private updateIncidentsFromEvent(event: AnalyticsEventEnvelope): void {
    const isErrorEvent =
      event.event_name === 'http_error' ||
      (event.event_name === 'api_error' && Number(event.properties.http_status) >= 500) ||
      event.event_name === 'js_exception' ||
      event.event_name === 'maturity_calculation_failed' ||
      event.event_name === 'integration_failure' ||
      event.event_name === 'incident_created';

    if (!isErrorEvent) return;

    const signature = String(
      event.properties.error_signature ||
        `${event.system}:${event.event_name}:${event.page_id}`,
    );

    let sessSet = this.incidentSessions.get(signature);
    if (!sessSet) {
      sessSet = new Set<string>();
      this.incidentSessions.set(signature, sessSet);
    }
    sessSet.add(event.session_id);

    const existing = this.incidents.get(signature);
    if (existing) {
      existing.occurrences += 1;
      existing.last_seen_at = event.occurred_at;
      existing.affected_sessions = sessSet.size;
      if (existing.status === 'resolvido') {
        existing.status = 'novo';
        existing.history.unshift({
          at: event.occurred_at,
          actor: 'observability-worker',
          action: 'reopened',
          note: 'Recorrência detectada após resolução anterior.',
        });
      }
      return;
    }

    const severity: IncidentRecord['severity'] =
      (event.event_name === 'http_error' || event.event_name === 'api_error') &&
      Number(event.properties.http_status) >= 500
        ? 'critical'
        : event.event_name === 'maturity_calculation_failed'
          ? 'high'
          : 'medium';

    const incident: IncidentRecord = {
      incident_id: `inc_${crypto.randomUUID().slice(0, 8)}`,
      title:
        event.event_name === 'http_error' || event.event_name === 'api_error'
          ? `Falha HTTP ${event.properties.http_status || 500} em ${event.properties.endpoint || event.page_id}`
          : event.event_name === 'js_exception'
            ? `Exceção JS em ${event.page_id}`
            : `Falha operacional (${event.event_name}) em ${event.service}`,
      signature,
      system: event.system,
      service: event.service,
      severity,
      status: 'novo',
      first_seen_at: event.occurred_at,
      last_seen_at: event.occurred_at,
      occurrences: 1,
      affected_sessions: sessSet.size,
      trace_id: event.trace_id,
      origin: event.origin,
      history: [
        {
          at: event.occurred_at,
          actor: 'observability-worker',
          action: 'created',
          note: `Agrupado automaticamente pela assinatura ${signature}.`,
        },
      ],
    };

    this.incidents.set(signature, incident);
  }

  public updateIncidentStatus(
    incidentId: string,
    newStatus: IncidentStatus,
    actorEmail: string,
    note?: string,
  ): IncidentRecord | null {
    for (const inc of this.incidents.values()) {
      if (inc.incident_id === incidentId) {
        inc.status = newStatus;
        inc.assignee = actorEmail;
        inc.history.unshift({
          at: new Date().toISOString(),
          actor: actorEmail,
          action: `status_${newStatus}`,
          note: note || `Estado alterado para ${newStatus}.`,
        });
        this.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'incident_status_change',
          resource: incidentId,
          result: 'sucesso',
          trace_id: inc.trace_id,
          sanitized_detail: `Incidente ${incidentId} atualizado para "${newStatus}".`,
        });
        this.notify();
        return inc;
      }
    }
    return null;
  }

  public clearPrototypeData(actorEmail: string): { removedEvents: number; removedSessions: number } {
    const beforeEvents = this.events.length;
    this.events = this.events.filter((e) => e.origin !== 'prototype_simulator');

    let removedSessions = 0;
    for (const [sid, sess] of this.sessions.entries()) {
      if (sess.origin === 'prototype_simulator') {
        this.sessions.delete(sid);
        removedSessions += 1;
      }
    }

    for (const [sig, inc] of this.incidents.entries()) {
      if (inc.origin === 'prototype_simulator') {
        this.incidents.delete(sig);
        this.incidentSessions.delete(sig);
      }
    }

    const removedEvents = beforeEvents - this.events.length;
    this.cursorCounter += 1;
    this.appendAudit({
      actor_email: actorEmail,
      actor_role: 'super_admin',
      action: 'clear_prototype_data',
      resource: '/api/analytics/prototype',
      result: 'sucesso',
      trace_id: `tr_${crypto.randomUUID().slice(0, 12)}`,
      sanitized_detail: `Dados de protótipo removidos (${removedEvents} eventos, ${removedSessions} sessões). Telemetria real preservada.`,
    });
    this.notify();
    return { removedEvents, removedSessions };
  }

  public refreshSessionHeartbeats(): void {
    const now = Date.now();
    for (const s of this.sessions.values()) {
      if (s.status === 'encerrada') continue;
      const elapsedSec = (now - Date.parse(s.last_activity_at)) / 1000;
      if (elapsedSec > 600) {
        s.status = 'encerrada';
      } else if (elapsedSec > 90) {
        s.status = 'ociosa';
      } else {
        s.status = 'ativa';
      }
    }
  }

  private rememberEventId(eventId: string): void {
    this.seenEventIds.add(eventId);
    while (this.seenEventIds.size > MAX_SEEN_EVENT_IDS) {
      const oldest = this.seenEventIds.values().next().value;
      if (oldest === undefined) break;
      this.seenEventIds.delete(oldest);
    }
  }

  private pruneSessionsIfNeeded(): void {
    if (this.sessions.size <= MAX_SESSIONS) return;
    const candidates = Array.from(this.sessions.entries()).sort(([, a], [, b]) => {
      const endedA = a.status === 'encerrada' ? 0 : 1;
      const endedB = b.status === 'encerrada' ? 0 : 1;
      if (endedA !== endedB) return endedA - endedB;
      return (Date.parse(a.last_activity_at) || 0) - (Date.parse(b.last_activity_at) || 0);
    });
    const targetSize = Math.floor(MAX_SESSIONS * 0.9);
    const excess = this.sessions.size - targetSize;
    for (let i = 0; i < excess && i < candidates.length; i += 1) {
      this.sessions.delete(candidates[i][0]);
    }
  }

  public hydrateEvent(event: AnalyticsEventEnvelope, options: { notify?: boolean } = {}): boolean {
    if (!event?.event_id || this.seenEventIds.has(event.event_id)) {
      return false;
    }
    this.rememberEventId(event.event_id);
    this.events.unshift(event);
    if (this.events.length > 4000) {
      this.events.length = 4000;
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

  public hydrateAudit(entry: AuditLogRecord): boolean {
    if (!entry?.audit_id || this.auditLogs.some((a) => a.audit_id === entry.audit_id)) {
      return false;
    }
    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
    return true;
  }
}

export function getPeriodWindowMs(period: PeriodOption): number {
  switch (period) {
    case '15m':
      return 15 * 60 * 1000;
    case '1h':
      return 60 * 60 * 1000;
    case '24h':
      return 24 * 60 * 60 * 1000;
    case '7d':
      return 7 * 24 * 60 * 60 * 1000;
    case '30d':
      return 30 * 24 * 60 * 60 * 1000;
  }
}
