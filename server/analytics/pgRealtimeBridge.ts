import type { AnalyticsEventEnvelope, AuditLogRecord } from '../../shared/analyticsTypes.ts';
import type { AnalyticsStore } from './analyticsStore.ts';

export const ANALYTICS_NOTIFY_CHANNEL = 'adtis_analytics_events';

export interface PgClientLike {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>;
  on?(event: string, listener: (...args: any[]) => void): unknown;
  removeListener?(event: string, listener: (...args: any[]) => void): unknown;
  release(destroy?: boolean): void;
}

export interface PgPoolLike {
  connect(): Promise<PgClientLike>;
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>;
}

export interface RealtimeTransportStatus {
  mode: 'postgres_listen_notify' | 'memory_fallback';
  listening: boolean;
  channel: string;
  persistedCount: number;
  notificationsReceived: number;
  hydratedEventsCount: number;
  lastError: string | null;
}

function mapEventRow(row: any): AnalyticsEventEnvelope {
  return {
    event_id: String(row.event_id),
    event_name: String(row.event_name),
    schema_version: '1.0',
    occurred_at: new Date(row.occurred_at).toISOString(),
    received_at: new Date(row.received_at).toISOString(),
    system: row.system,
    service: String(row.service),
    environment: row.environment,
    session_id: String(row.session_id),
    user_id: row.user_id ? String(row.user_id) : undefined,
    user_role_segment: row.user_role_segment === 'authenticated' ? 'authenticated' : 'anonymous',
    company_id: row.company_id ? String(row.company_id) : undefined,
    page_id: String(row.page_id || '/'),
    trace_id: String(row.trace_id),
    origin: row.origin === 'prototype_simulator' ? 'prototype_simulator' : 'real_telemetry',
    properties: row.properties && typeof row.properties === 'object' ? row.properties : {},
  };
}

function mapAuditRow(row: any): AuditLogRecord {
  return {
    audit_id: String(row.audit_id),
    occurred_at: new Date(row.occurred_at).toISOString(),
    actor_email: String(row.actor_email),
    actor_role: row.actor_role || 'super_admin',
    action: String(row.action),
    resource: String(row.resource),
    result: row.result === 'negado' || row.result === 'erro' ? row.result : 'sucesso',
    trace_id: String(row.trace_id),
    sanitized_detail: String(row.sanitized_detail || ''),
  };
}

function isMissingSchemaError(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000';
}

/**
 * Ponte durável em TypeScript entre AnalyticsStore (SSE) e PostgreSQL (LISTEN/NOTIFY + tabelas analytics.*).
 * Permite sobrevivência do histórico a reinícios e sincronização entre múltiplas instâncias Node.
 */
export class PgAnalyticsBridge {
  private readonly pool?: PgPoolLike;
  private readonly store: AnalyticsStore;
  private listenClient: PgClientLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private rollupTimer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private listening = false;
  private schemaAvailable = false;
  private rollupDirty = false;
  private persistedCount = 0;
  private notificationsReceived = 0;
  private hydratedEventsCount = 0;
  private lastError: string | null = null;
  private readonly onRemoteEvent?: (event: AnalyticsEventEnvelope) => void;

  constructor(
    store: AnalyticsStore,
    pool?: PgPoolLike,
    onRemoteEvent?: (event: AnalyticsEventEnvelope) => void,
  ) {
    this.store = store;
    this.pool = pool;
    this.onRemoteEvent = onRemoteEvent;
  }

  public async start(): Promise<void> {
    if (!this.pool || this.closed) return;
    await this.hydrateFromDatabase();
    if (this.schemaAvailable && !this.closed) {
      await this.attachListener();
      this.startRollupTimer();
    }
  }

  private startRollupTimer(): void {
    if (this.rollupTimer || this.closed || !this.pool) return;
    this.rollupTimer = setInterval(() => {
      if (!this.closed && this.schemaAvailable && this.rollupDirty) {
        void this.refreshRollups();
      }
    }, 60_000);
    this.rollupTimer.unref?.();
  }

  private async hydrateFromDatabase(): Promise<void> {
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
           LIMIT 4000`,
        ),
        this.pool.query(
          `SELECT audit_id, occurred_at, actor_email, actor_role, action, resource, result, trace_id, sanitized_detail
           FROM analytics.audit_logs
           ORDER BY occurred_at DESC
           LIMIT 100`,
        ),
      ]);
      this.schemaAvailable = true;
      this.lastError = null;

      // Hidrata do mais antigo para o mais recente para preservar ordem de eventos e sessões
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
    } catch (err: any) {
      if (isMissingSchemaError(err)) {
        this.schemaAvailable = false;
        this.lastError = 'Schema analytics não migrado; operando em memória até executar npm run db:migrate:analytics.';
        return;
      }
      this.lastError = String(err?.message || 'Erro ao hidratar analytics do PostgreSQL.');
    }
  }

  private readonly onNotification = async (msg: { channel?: string; payload?: string }) => {
    if (this.closed || msg?.channel !== ANALYTICS_NOTIFY_CHANNEL || !msg?.payload || !this.pool) return;
    this.notificationsReceived += 1;
    try {
      const parsed = JSON.parse(msg.payload) as { event_id?: string };
      if (!parsed?.event_id || this.store.seenEventIds.has(parsed.event_id)) {
        return;
      }
      const { rows } = await this.pool.query(
        `SELECT event_id, event_name, schema_version, occurred_at, received_at, system, service, environment,
                session_id, user_id, user_role_segment, company_id, page_id, trace_id, origin, properties
         FROM analytics.events
         WHERE event_id = $1`,
        [parsed.event_id],
      );
      if (rows[0]) {
        const mapped = mapEventRow(rows[0]);
        if (this.store.hydrateEvent(mapped, { notify: true })) {
          this.rollupDirty = true;
          this.onRemoteEvent?.(mapped);
        }
      }
    } catch (err: any) {
      this.lastError = String(err?.message || 'Falha ao processar notificação PostgreSQL.');
    }
  };

  private readonly onClientError = (err: Error) => {
    this.listening = false;
    this.lastError = err?.message || 'Conexão LISTEN interrompida.';
    this.detachListener(true);
    this.scheduleReconnect();
  };

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer || !this.pool) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closed) {
        void this.attachListener();
      }
    }, 3000);
    this.reconnectTimer.unref?.();
  }

  private detachListener(destroy = false): void {
    if (!this.listenClient) return;
    try {
      this.listenClient.removeListener?.('notification', this.onNotification);
      this.listenClient.removeListener?.('error', this.onClientError);
      this.listenClient.release(destroy);
    } catch {}
    this.listenClient = null;
    this.listening = false;
  }

  private async attachListener(): Promise<void> {
    if (!this.pool || this.closed || this.listenClient) return;
    try {
      const client = await this.pool.connect();
      if (this.closed) {
        client.release();
        return;
      }
      client.on?.('notification', this.onNotification);
      client.on?.('error', this.onClientError);
      await client.query(`LISTEN ${ANALYTICS_NOTIFY_CHANNEL}`);
      this.listenClient = client;
      this.listening = true;
      this.lastError = null;
    } catch (err: any) {
      this.listening = false;
      this.lastError = String(err?.message || 'Falha ao iniciar LISTEN PostgreSQL.');
      this.scheduleReconnect();
    }
  }

  public async persistEvent(event: AnalyticsEventEnvelope): Promise<void> {
    if (event.origin === 'prototype_simulator') return;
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
          event.user_role_segment ?? (event.user_id ? 'authenticated' : 'anonymous'),
          event.company_id ?? null,
          event.page_id,
          event.trace_id,
          event.origin,
          JSON.stringify(event.properties ?? {}),
        ],
      );
      this.persistedCount += 1;
      this.rollupDirty = true;
    } catch (err: any) {
      if (isMissingSchemaError(err)) {
        this.schemaAvailable = false;
        return;
      }
      this.lastError = String(err?.message || 'Falha ao persistir evento de analytics.');
    }
  }

  public async persistAudit(entry: AuditLogRecord): Promise<void> {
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
          JSON.stringify({}),
        ],
      );
    } catch (err: any) {
      if (!isMissingSchemaError(err)) {
        this.lastError = String(err?.message || 'Falha ao persistir auditoria de analytics.');
      }
    }
  }

  public async refreshRollups(): Promise<number> {
    if (!this.pool || !this.schemaAvailable || this.closed) return 0;
    this.rollupDirty = false;
    try {
      const { rows } = await this.pool.query('SELECT analytics.refresh_metrics_1m() AS buckets');
      return Number(rows[0]?.buckets ?? 0);
    } catch (err: any) {
      if (!isMissingSchemaError(err)) {
        this.rollupDirty = true;
        this.lastError = String(err?.message || 'Falha ao atualizar analytics.metrics_1m.');
      }
      return 0;
    }
  }

  public async getRecentRollups(limit = 60): Promise<{
    source: 'postgres_metrics_1m' | 'memory_fallback';
    buckets: Array<{
      bucket_start: string;
      system: string;
      total_events: number;
      pageviews: number;
      api_errors: number;
      disec_events: number;
      company_movements: number;
      updated_at: string;
    }>;
  }> {
    if (!this.pool || !this.schemaAvailable || this.closed) {
      return { source: 'memory_fallback', buckets: [] };
    }
    try {
      const safeLimit = Math.min(500, Math.max(1, Math.floor(limit)));
      const { rows } = await this.pool.query(
        `SELECT bucket_start, system, total_events, pageviews, api_errors, disec_events, company_movements, updated_at
         FROM analytics.metrics_1m
         ORDER BY bucket_start DESC, system ASC
         LIMIT $1`,
        [safeLimit],
      );
      return {
        source: 'postgres_metrics_1m',
        buckets: rows.map((r) => ({
          bucket_start: new Date(r.bucket_start).toISOString(),
          system: String(r.system),
          total_events: Number(r.total_events),
          pageviews: Number(r.pageviews),
          api_errors: Number(r.api_errors),
          disec_events: Number(r.disec_events),
          company_movements: Number(r.company_movements),
          updated_at: new Date(r.updated_at).toISOString(),
        })),
      };
    } catch (err: any) {
      if (isMissingSchemaError(err)) {
        return { source: 'memory_fallback', buckets: [] };
      }
      this.lastError = String(err?.message || 'Falha ao consultar analytics.metrics_1m.');
      return { source: 'memory_fallback', buckets: [] };
    }
  }

  public getStatus(): RealtimeTransportStatus {
    return {
      mode: this.pool && this.schemaAvailable ? 'postgres_listen_notify' : 'memory_fallback',
      listening: this.listening,
      channel: ANALYTICS_NOTIFY_CHANNEL,
      persistedCount: this.persistedCount,
      notificationsReceived: this.notificationsReceived,
      hydratedEventsCount: this.hydratedEventsCount,
      lastError: this.lastError,
    };
  }

  public async close(): Promise<void> {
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
        client.removeListener?.('notification', this.onNotification);
        client.removeListener?.('error', this.onClientError);
        await client.query(`UNLISTEN ${ANALYTICS_NOTIFY_CHANNEL}`);
      } catch {}
      try {
        client.release();
      } catch {}
    }
  }
}
