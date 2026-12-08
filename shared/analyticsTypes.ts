export type SystemId =
  | 'adtis_principal'
  | 'sistema_filho'
  | 'portal_empresa'
  | 'adtis_v4_analytics';

export type EnvironmentId = 'production' | 'staging' | 'prototype';

export type UserRole = 'super_admin' | 'admin' | 'analyst' | 'company_user';

export type EventOrigin = 'real_telemetry' | 'prototype_simulator';

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export type IncidentStatus = 'novo' | 'reconhecido' | 'investigando' | 'resolvido';

export type PeriodOption = '15m' | '1h' | '24h' | '7d' | '30d';

export type TimezoneOption = 'America/Fortaleza' | 'UTC';

export interface AnalyticsEventEnvelope {
  event_id: string;
  event_name: string;
  schema_version: '1.0';
  occurred_at: string;
  received_at: string;
  system: SystemId;
  service: string;
  environment: EnvironmentId;
  session_id: string;
  user_id?: string;
  user_role_segment?: 'authenticated' | 'anonymous';
  company_id?: string;
  page_id: string;
  trace_id: string;
  origin: EventOrigin;
  properties: Record<string, string | number | boolean | null>;
}

export interface ActiveSessionRecord {
  session_id: string;
  system: SystemId;
  environment: EnvironmentId;
  origin: EventOrigin;
  current_page: string;
  previous_pages: string[];
  started_at: string;
  last_activity_at: string;
  duration_seconds: number;
  engagement_seconds: number;
  status: 'ativa' | 'ociosa' | 'encerrada';
  user_id?: string;
  user_type: 'autenticado' | 'anonimo';
  acquisition_source: 'direto' | 'busca_organica' | 'referencia' | 'utm_campanha' | 'interno' | '';
  device_type: 'desktop' | 'mobile' | 'tablet' | '';
  os: string;
  browser: string;
  browser_version: string;
  viewport: string;
  geo_country: string;
  geo_state: string;
  geo_city: string;
  geo_confidence: 'alta' | 'media' | 'baixa' | '';
  events_count: number;
  timeline: Array<{
    event_id: string;
    event_name: string;
    page_id: string;
    occurred_at: string;
    summary: string;
  }>;
}

export interface ServiceHealthRecord {
  service_id: string;
  name: string;
  system: SystemId;
  status: 'operacional' | 'degradado' | 'indisponivel' | 'sem_dados';
  uptime_percent: number | null;
  requests_per_min: number;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
  http_2xx: number;
  http_3xx: number;
  http_4xx: number;
  http_5xx: number;
  error_rate_percent: number;
  timeouts: number;
  cpu_percent: number | null;
  memory_mb: number | null;
  last_checked_at: string;
  dependencies: string[];
  data_source: 'real_process' | 'prototype_telemetry' | 'real_telemetry' | 'no_data';
}

export interface IncidentRecord {
  incident_id: string;
  title: string;
  signature: string;
  system: SystemId;
  service: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  first_seen_at: string;
  last_seen_at: string;
  occurrences: number;
  affected_sessions: number;
  trace_id: string;
  origin: EventOrigin;
  assignee?: string;
  history: Array<{
    at: string;
    actor: string;
    action: string;
    note: string;
  }>;
}

export interface AuditLogRecord {
  audit_id: string;
  occurred_at: string;
  actor_email: string;
  actor_role: UserRole | 'anonymous';
  action: string;
  resource: string;
  result: 'sucesso' | 'negado' | 'erro';
  trace_id: string;
  sanitized_detail: string;
}

export interface MetricDefinition {
  key: string;
  label: string;
  formula: string;
  source: string;
  granularity: string;
  window: string;
  confidence: 'medida_direta' | 'estimada' | 'agregada';
  exclusions: string;
}

export interface ReportExportRecord {
  report_id: string;
  created_at: string;
  author_email: string;
  scope: string;
  format: 'CSV' | 'XLSX' | 'PDF';
  filters_summary: string;
  row_count: number;
  status: 'concluido' | 'processando';
  origin_mode: 'real_only' | 'includes_prototype';
}

export interface ScheduledReportRecord {
  schedule_id: string;
  name: string;
  scope: string;
  format: 'CSV' | 'XLSX' | 'PDF';
  frequency: 'diario' | 'semanal' | 'mensal';
  recipient: string;
  active: boolean;
  next_run_at: string;
}

export interface AlertRuleRecord {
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
  silenced_until?: string;
}

export interface DashboardWidgetConfig {
  id: string;
  title: string;
  category: 'trafego' | 'produto' | 'saude' | 'operacoes';
  visible: boolean;
  colSpan: 1 | 2;
  order: number;
}

export interface SavedDashboardView {
  view_id: string;
  name: string;
  created_at: string;
  widgets: DashboardWidgetConfig[];
  default_system: SystemId | 'all';
  default_period: PeriodOption;
}

export interface OverviewSnapshot {
  generated_at: string;
  cursor: number;
  has_prototype_data: boolean;
  counts: {
    real_events: number;
    prototype_events: number;
    rejected_events: number;
    dlq_events: number;
    ingestion_lag_ms: number;
  };
  kpis: {
    online_users: number;
    estimated_unique_visitors: number;
    pageviews: number;
    sessions_total: number;
    sessions_active: number;
    events_per_minute: number;
    forms_started: number;
    forms_completed: number;
    critical_errors: number;
    service_availability_percent: number | null;
    requests_per_minute: number;
    open_incidents: number;
  };
  kpi_deltas: {
    pageviews_percent: number;
    visitors_percent: number;
    events_percent: number;
    errors_percent: number;
  };
  system_summary: Array<{
    system: SystemId;
    sessions: number;
    pageviews: number;
    events: number;
    errors: number;
    availability_percent: number | null;
  }>;
  timeseries: Array<{
    bucket: string;
    pageviews: number;
    events: number;
    errors: number;
    prev_pageviews: number;
    real_events: number;
    prototype_events: number;
  }>;
  top_pages: Array<{
    page_id: string;
    system: SystemId;
    views: number;
    unique_visitors: number;
    avg_engagement_sec: number | null;
    exit_rate_percent: number;
    trend_percent: number;
  }>;
  traffic_breakdown: {
    new_sessions: number;
    returning_sessions: number;
    authenticated_sessions: number;
    anonymous_sessions: number;
    avg_pages_per_session: number;
    avg_session_duration_sec: number;
    peak_hours_heatmap: Array<{ day: string; hour: number; events: number }>;
    entry_pages: Array<{ page_id: string; system: SystemId; count: number }>;
    exit_pages: Array<{ page_id: string; system: SystemId; count: number }>;
  };
  acquisition: Array<{
    source: string;
    sessions: number;
    share_percent: number;
  }>;
  devices: Array<{
    device: string;
    os: string;
    browser: string;
    browser_version: string;
    viewport: string;
    sessions: number;
    share_percent: number;
  }>;
  geo_regions: Array<{
    country: string;
    state: string;
    city: string;
    confidence: 'alta' | 'media' | 'baixa';
    sessions: number;
    active_sessions: number;
    suppressed_small_cell: boolean;
  }>;
  funnel_steps: Array<{
    step_id: string;
    label: string;
    sessions: number;
    unique_companies: number;
    conversion_from_prev_percent: number;
    abandon_estimated: number;
    median_seconds: number | null;
  }>;
  cohort_retention: Array<{
    cohort: string;
    sessions: number;
    d1_percent: number | null;
    d7_percent: number | null;
    d30_percent: number | null;
  }>;
  navigation_flows: Array<{
    source: string;
    target: string;
    value: number;
  }>;
  product_features: Array<{
    feature: string;
    system: SystemId;
    uses: number;
    unique_sessions: number;
    repeated_clicks: number;
    ui_errors: number;
    adoption_percent: number;
  }>;
  product_engagement: {
    dau: number;
    wau: number;
    mau: number;
    returning_rate_percent: number;
    least_used_features: Array<{
      feature: string;
      system: SystemId;
      uses: number;
      adoption_percent: number;
    }>;
  };
  ux_vitals: {
    lcp_ms: number | null;
    inp_ms: number | null;
    cls: number | null;
    js_exceptions: number;
    repeated_clicks_signals: number;
    form_validation_errors: number;
    scroll_avg_percent: number | null;
    scroll_buckets: Array<{ range: string; events: number }>;
    load_by_system: Array<{ system: SystemId; avg_lcp_ms: number; avg_inp_ms: number }>;
    attention_by_page: Array<{
      page_id: string;
      system: SystemId;
      interactions: number;
      avg_scroll_percent: number | null;
      friction_signals: number;
    }>;
  };
  services: ServiceHealthRecord[];
  slow_endpoints: Array<{
    endpoint: string;
    system: SystemId;
    requests: number;
    avg_ms: number;
    p95_ms: number;
    errors: number;
  }>;
  infra: {
    host_cpu_percent: number | null;
    host_memory_rss_mb: number;
    host_memory_heap_used_mb: number;
    host_uptime_sec: number;
    postgres_status: string;
    postgres_connections_used: number | null;
    postgres_connections_max: number | null;
    postgres_slow_queries: number | null;
    redis_status: string;
    redis_memory_mb: number | null;
    redis_evictions: number | null;
    bullmq_pending: number | null;
    bullmq_active: number | null;
    bullmq_completed: number | null;
    bullmq_failed: number | null;
    bullmq_dlq: number | null;
    external_integrations: Array<{
      name: string;
      status: 'operacional' | 'degradado';
      latency_ms: number;
      failures: number;
    }>;
    self_observability: {
      rejection_rate_percent: number;
      buffer_events_count: number;
      buffer_capacity: number;
      avg_aggregation_ms: number | null;
    };
  };
  sessions: ActiveSessionRecord[];
  incidents: IncidentRecord[];
  recent_events: AnalyticsEventEnvelope[];
  audit_logs: AuditLogRecord[];
  reports: ReportExportRecord[];
  scheduled_reports: ScheduledReportRecord[];
  alert_rules: AlertRuleRecord[];
  alert_deliveries: Array<{
    delivery_id: string;
    rule_id: string;
    rule_name: string;
    sent_at: string;
    recipient: string;
    severity: string;
    dedup_key: string;
    status: 'enviado_simulado' | 'suprimido_dedup' | 'silenciado';
  }>;
  realtime_transport?: {
    mode: 'postgres_listen_notify' | 'memory_fallback';
    listening: boolean;
    channel: string;
    persistedCount: number;
    notificationsReceived: number;
    hydratedEventsCount: number;
    lastError: string | null;
    ws?: {
      enabled: boolean;
      path: string;
      activeConnections: number;
      messagesReceived: number;
      messagesBroadcast: number;
    };
    eventBus?: {
      primaryDriver: 'postgres_listen_notify' | 'memory_fallback';
      redisStreamsStatus: 'connected' | 'configured_disconnected' | 'not_configured_ready_for_scale';
      supportsHorizontalScaleWithRedis: true;
      channel: string;
      redis?: {
        configured: boolean;
        connected: boolean;
        streamKey: string;
        publishedCount: number;
        lastError: string | null;
      };
    };
  };
  telemetry_summary?: {
    exporterMode: 'otlp_http' | 'local_ring_buffer';
    endpointConfigured: boolean;
    totalSpans: number;
    recentSpans: Array<{
      traceId: string;
      spanId: string;
      parentSpanId?: string;
      name: string;
      startedAt: string;
      durationMs: number;
      statusCode: number;
      attributes: Record<string, string | number | boolean>;
    }>;
  };
}
