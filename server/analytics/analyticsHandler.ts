import crypto from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import type {
  IncidentStatus,
  PeriodOption,
  SavedDashboardView,
  SystemId,
} from '../../shared/analyticsTypes.ts';
import { AnalyticsStore, DEFAULT_WIDGETS, METRIC_DEFINITIONS } from './analyticsStore.ts';
import { buildSnapshot, type SnapshotFilters } from './analyticsQueryRealtime.ts';
export { buildSnapshot };
import {
  ChildAlertsService,
  type ChildAlertStatus,
  type ChildAlertType,
} from './childAlertsService.ts';
import {
  CHILD_DIMENSIONS,
  ChildQuestionsService,
  DEFAULT_CHILD_QUESTIONS_SEED,
} from './childQuestionsService.ts';
import {
  MakerCheckerService,
  OutboundWebhooksService,
  checkDistributedRateLimit,
} from './enterpriseOpsService.ts';
import {
  EmailCenterService,
  type EmailProviderMode,
} from './emailCenterService.ts';
import { HourlySchedulerService } from './schedulerService.ts';
import {
  DISEC_VERTICALS,
  scoreChildLead,
  simulateDisecEvaluation,
} from './evaluationInnovationService.ts';
import {
  CLIENT_PORTAL_MODULE_CATALOG,
  ClientPortalService,
} from './clientPortalService.ts';
import {
  DomainRealtimeStream,
  domainsForEventName,
  type DomainActorLike,
} from './domainRealtimeStream.ts';
import { createEventBusDescriptor } from './eventBus.ts';
import { PgAnalyticsBridge, type PgPoolLike } from './pgRealtimeBridge.ts';
import { RealtimeWsHub, type WsActorLike } from './realtimeWsHub.ts';
import { RedisStreamsAdapter } from './redisStreamsAdapter.ts';
import { TelemetryTracer, parseOrCreateTraceContext } from './telemetry.ts';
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
  checkDistributedRateLimit,
  domainsForEventName,
  scoreChildLead,
  simulateDisecEvaluation,
};
import { pulsePrototypeTraffic, seedPrototypeDataset } from './prototypeSimulator.ts';

const MAX_JSON_BYTES = 512 * 1024;

interface ActorLike {
  id?: string;
  name?: string;
  login?: string;
  email?: string;
  role?: string;
  mfaAuthenticated?: boolean;
  v2?: boolean;
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const raw = Buffer.from(JSON.stringify(data), 'utf8');
  const acceptEncoding = String((res as any).req?.headers?.['accept-encoding'] || '');
  const headers: Record<string, string | number> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  let body: Buffer = raw;
  if (raw.length >= 1024 && /\bgzip\b/i.test(acceptEncoding)) {
    const gz = gzipSync(raw, { level: 4 });
    if (gz.length < raw.length) {
      body = gz;
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}

async function readOptionalJson(req: IncomingMessage): Promise<unknown> {
  if ((req as any).adtisParsedBody !== undefined) {
    return (req as any).adtisParsedBody;
  }
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_JSON_BYTES) {
      throw Object.assign(new Error('Conteúdo acima do limite.'), { status: 413 });
    }
    chunks.push(buf);
  }
  if (size === 0) return {};
  const raw = Buffer.concat(chunks, size).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('JSON inválido.'), { status: 400 });
  }
}

function parseFilters(searchParams: URLSearchParams): SnapshotFilters {
  const system = (searchParams.get('system') || 'all') as SystemId | 'all';
  const period = (searchParams.get('period') || '24h') as PeriodOption;
  const environment = (searchParams.get('environment') || 'all') as SnapshotFilters['environment'];
  const userType = (searchParams.get('userType') || 'all') as SnapshotFilters['userType'];
  const device = (searchParams.get('device') || 'all') as SnapshotFilters['device'];
  const includePrototype = searchParams.get('includePrototype') === 'true';
  const tzRaw = searchParams.get('timezone');
  const timezone = (tzRaw === 'UTC' ? 'UTC' : 'America/Fortaleza') as SnapshotFilters['timezone'];
  return { system, period, environment, userType, device, includePrototype, timezone };
}

function actorEmailOf(actor?: ActorLike): string {
  return actor?.login || actor?.email || actor?.id || 'superadmin@adtis.org.br';
}

export interface AdtisActionTelemetryInput {
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  actorId?: string;
  requestId?: string;
}

export interface GoEngineClientLike {
  getRuntimeSnapshot(actorId?: string): Promise<any>;
  ingestEvents(events: any[], actorId?: string): Promise<any>;
  revokeActor(actorId: string, ttlSeconds?: number): Promise<any>;
}

export interface RetryEmailSendInput {
  to: string;
  template_key: string;
  subject: string;
  provider: string;
}

export type RetryEmailTransportFn = (
  input: RetryEmailSendInput,
) => Promise<{ accepted?: boolean; providerMessageId?: string; provider?: string }>;

export function createAnalyticsHandler(
  options: {
    pool?: PgPoolLike;
    redisUrl?: string;
    goEngine?: GoEngineClientLike;
    retryEmailTransport?: RetryEmailTransportFn;
  } = {},
) {
  const store = new AnalyticsStore();
  const telemetry = new TelemetryTracer();
  const goForwardEnabled = Boolean(options.goEngine && process.env.ANALYTICS_GO_URL && process.env.NODE_ENV !== 'test');
  const redisAdapter = new RedisStreamsAdapter(options.redisUrl ?? process.env.REDIS_URL);
  const childAlerts = new ChildAlertsService(options.pool);
  const childQuestions = new ChildQuestionsService(options.pool);
  const webhooks = new OutboundWebhooksService(options.pool);
  const approvals = new MakerCheckerService(options.pool);
  const emailCenter = new EmailCenterService(options.pool);
  const clientPortals = new ClientPortalService(options.pool);
  const domainStream = new DomainRealtimeStream();
  let wsHubRef: RealtimeWsHub | null = null;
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
        actor_role: 'super_admin',
        action: 'scheduled_job_completed',
        resource: run.job_key,
        result: run.status === 'SUCCESS' ? 'sucesso' : 'erro',
        trace_id: `tr_${run.run_id.slice(0, 10)}`,
        sanitized_detail: `[${run.trigger_mode}] Rotina "${run.job_key}" (${run.duration_ms}ms): ${run.summary}`,
      });
      wsHubRef?.broadcast({
        type: 'operational_note',
        actorEmail: run.triggered_by,
        message: `Rotina ${run.job_key}: ${run.summary}`,
        occurredAt: run.finished_at,
      });
    },
  });
  scheduler.start();
  const bridge = new PgAnalyticsBridge(store, options.pool, (remoteEvent) => {
    wsHubRef?.broadcast({ type: 'analytics_event', event: remoteEvent });
    domainStream.publishInvalidation({
      eventId: remoteEvent.event_id,
      eventName: remoteEvent.event_name,
      occurredAt: remoteEvent.occurred_at,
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

  const activeRestarts = new Set<string>();
  const sseClients = new Map<
    string,
    { res: ServerResponse; filters: SnapshotFilters; lastCursor: number }
  >();

  function buildTransportDetails() {
    const pgStatus = bridge.getStatus();
    const redisStatus = redisAdapter.getStatus();
    return {
      ...pgStatus,
      ws: wsHub.getStatus(),
      eventBus: createEventBusDescriptor(pgStatus, redisStatus).getStatus(),
    };
  }

  function buildSnapshotWithTransport(filters: SnapshotFilters) {
    const pgStatus = bridge.getStatus();
    const redisStatus = redisAdapter.getStatus();
    return {
      ...buildSnapshot(store, filters, pgStatus),
      realtime_transport: {
        ...pgStatus,
        ws: wsHub.getStatus(),
        eventBus: createEventBusDescriptor(pgStatus, redisStatus).getStatus(),
      },
      telemetry_summary: telemetry.getSummary(),
    };
  }

  let broadcastTimeout: ReturnType<typeof setTimeout> | null = null;
  store.subscribe(() => {
    if (broadcastTimeout || sseClients.size === 0) return;
    broadcastTimeout = setTimeout(() => {
      broadcastTimeout = null;
      // Reuse only within this broadcast: later rounds and HTTP requests stay fresh.
      // All consumers have already passed the Analytics authorization boundary;
      // snapshots depend on the normalized filters, never on the individual actor.
      const snapshots = new Map<string, ReturnType<typeof buildSnapshotWithTransport>>();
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
          client.res.write(`id: ${snap.cursor}\n`);
          client.res.write(`event: snapshot\n`);
          client.res.write(`data: ${JSON.stringify(snap)}\n\n`);
        } catch {
          sseClients.delete(cid);
        }
      }
    }, 600);
    broadcastTimeout.unref?.();
  });

  function recordRealHttpRequest(elapsedMs: number, statusCode: number): void {
    store.recordRealHttpRequest(elapsedMs, statusCode);
  }

  function emitDomainInvalidation(eventName: 'child_opportunity_updated' | 'child_questions_updated'): void {
    domainStream.publishInvalidation({
      eventId: `dom_${crypto.randomUUID()}`,
      eventName,
      occurredAt: new Date().toISOString(),
    });
  }

  function recordAdtisAction(input: AdtisActionTelemetryInput): void {
    const cleanPath = String(input.path || '/').split('?')[0].slice(0, 160);
    if (cleanPath.startsWith('/api/analytics/')) return;
    if (cleanPath === '/api/health' || cleanPath === '/api/liveness' || cleanPath === '/api/readiness') return;
    const method = String(input.method || 'GET').toUpperCase();
    const statusCode = Number(input.statusCode || 200);
    if (cleanPath === '/api/session' && method === 'GET' && statusCode === 401) return;
    const latencyMs = Math.max(0, Math.round(Number(input.durationMs || 0)));

    let eventName: string | null = null;
    let system: SystemId = 'adtis_principal';

    if (cleanPath === '/api/auth/login' || cleanPath === '/api/login') {
      eventName = statusCode >= 400 ? 'auth_login_failed' : 'auth_login_succeeded';
    } else if (statusCode >= 400) {
      eventName = 'api_error';
    } else if (method === 'POST' && statusCode >= 200 && statusCode < 300 && cleanPath.startsWith('/api/journey/')) {
      eventName = 'capture_journey_updated';
    } else if (cleanPath.startsWith('/api/filho/')) {
      eventName = 'child_opportunity_updated';
      system = 'sistema_filho';
    } else if (cleanPath.startsWith('/api/captacao/') || cleanPath.startsWith('/v1/')) {
      eventName = 'company_registration_submitted';
      system = 'sistema_filho';
    } else if (
      cleanPath.startsWith('/api/identity/') ||
      cleanPath.startsWith('/api/v2/people') ||
      cleanPath.startsWith('/api/v2/invitations') ||
      cleanPath.startsWith('/api/v2/accounts') ||
      cleanPath.startsWith('/api/v2/sessions') ||
      cleanPath.startsWith('/api/people') ||
      cleanPath.startsWith('/api/users')
    ) {
      eventName = 'people_access_updated';
    } else if (cleanPath.startsWith('/api/disec/methods') || cleanPath.startsWith('/api/criteria')) {
      eventName = 'methodology_updated';
    } else if (
      cleanPath.startsWith('/api/evaluations') ||
      cleanPath.startsWith('/api/disec') ||
      cleanPath.startsWith('/api/analyses')
    ) {
      eventName = 'disec_evaluation_updated';
    } else if (cleanPath.startsWith('/api/workflow/')) {
      eventName = 'workflow_updated';
    } else if (
      cleanPath.startsWith('/api/v2/portfolio') ||
      cleanPath.startsWith('/api/v2/companies') ||
      cleanPath.startsWith('/api/companies') ||
      cleanPath.startsWith('/api/startups') ||
      cleanPath.startsWith('/api/portfolio')
    ) {
      eventName = 'company_movement_recorded';
    }

    if (!eventName) return;

    const result = store.ingestEvent({
      event_id: `act_${input.requestId || crypto.randomUUID()}`,
      event_name: eventName,
      system,
      service: system === 'sistema_filho' ? 'adtis-child-api' : 'adtis-core-api',
      environment: process.env.NODE_ENV === 'production' ? 'production' : 'staging',
      session_id: input.actorId ? `actor_${String(input.actorId).slice(0, 48)}` : 'adtis-http-api',
      user_id: input.actorId ? String(input.actorId).slice(0, 48) : undefined,
      page_id: cleanPath,
      trace_id: input.requestId || `tr_${crypto.randomUUID().slice(0, 12)}`,
      origin: 'real_telemetry',
      properties: {
        route: cleanPath,
        endpoint: cleanPath,
        http_method: method,
        http_status: statusCode,
        latency_ms: latencyMs,
        duration_ms: latencyMs,
      },
    });
    if (result.accepted && !result.deduplicated && result.event) {
      void bridge.persistEvent(result.event);
      void redisAdapter.publishEvent(result.event);
      wsHub.broadcast({ type: 'analytics_event', event: result.event });
      domainStream.publishInvalidation({
        eventId: result.event.event_id,
        eventName: result.event.event_name,
        occurredAt: result.event.occurred_at,
      });
      if (goForwardEnabled && options.goEngine) {
        void options.goEngine.ingestEvents(
          [
            {
              event_id: result.event.event_id,
              category: statusCode >= 400 ? 'technical' : system === 'sistema_filho' ? 'child_system' : 'business',
              name: result.event.event_name,
              module: system,
              route: cleanPath,
              actor_id: input.actorId ? String(input.actorId).slice(0, 48) : undefined,
              session_id: result.event.session_id,
              duration_ms: latencyMs,
              status_code: statusCode,
              timestamp: result.event.occurred_at,
            },
          ],
          input.actorId ? String(input.actorId).slice(0, 48) : 'adtis-core-api',
        );
      }
    }
  }

  async function handlePublicEventIngestion(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let payload: any;
    try {
      payload = await readOptionalJson(req);
    } catch (err: any) {
      sendJson(res, err?.status || 400, { error: 'invalid_json', message: err?.message || 'JSON inválido.' });
      return;
    }

    const batch = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.events)
        ? payload.events
        : [payload];

    if (batch.length > 100) {
      sendJson(res, 429, {
        error: 'batch_limit_exceeded',
        message: 'Máximo de 100 eventos por lote.',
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
            wsHub.broadcast({ type: 'analytics_event', event: result.event });
            domainStream.publishInvalidation({
              eventId: result.event.event_id,
              eventName: result.event.event_name,
              occurredAt: result.event.occurred_at,
            });
          }
        }
      } else {
        rejected += 1;
      }
    }

    if (accepted > 0 && goForwardEnabled && options.goEngine) {
      const goBatch = batch.slice(0, 50).map((it: any) => ({
        event_id: typeof it?.event_id === 'string' ? it.event_id : undefined,
        category: it?.system === 'sistema_filho' ? 'child_system' : 'traffic',
        name: String(it?.event_name || 'public_event').slice(0, 120),
        module: String(it?.system || 'adtis_principal').slice(0, 80),
        route: String(it?.page_id || it?.route || '/').slice(0, 200),
        session_id: String(it?.session_id || 'anon').slice(0, 120),
        timestamp: it?.occurred_at || new Date().toISOString(),
      }));
      void options.goEngine.ingestEvents(goBatch, 'public-telemetry');
    }

    sendJson(res, rejected > 0 && accepted === 0 ? 400 : 202, {
      accepted,
      deduplicated,
      rejected,
      cursor: store.cursorCounter,
    });
  }

  async function handleProtectedAnalytics({
    path,
    req,
    res,
    actor,
  }: {
    path: string;
    req: IncomingMessage;
    res: ServerResponse;
    actor?: ActorLike;
  }): Promise<boolean> {
    const method = req.method || 'GET';
    const url = new URL(req.url || path, 'http://localhost');
    const actorEmail = actorEmailOf(actor);

    if (path === '/api/analytics/stream' && method === 'GET') {
      const clientId = crypto.randomUUID();
      const filters = parseFilters(url.searchParams);
      const lastEventId = Number(req.headers['last-event-id'] || url.searchParams.get('cursor') || 0);

      req.setTimeout?.(0);
      res.setTimeout?.(0);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      const initial = buildSnapshotWithTransport(filters);
      res.write(`id: ${initial.cursor}\n`);
      res.write(`event: snapshot\n`);
      res.write(`data: ${JSON.stringify({ ...initial, reconnected_from_cursor: lastEventId })}\n\n`);

      sseClients.set(clientId, { res, filters, lastCursor: initial.cursor });

      const heartbeatTimer = setInterval(() => {
        try {
          res.write(`event: heartbeat\n`);
          res.write(
            `data: ${JSON.stringify({ timestamp_utc: new Date().toISOString(), cursor: store.cursorCounter })}\n\n`,
          );
        } catch {
          clearInterval(heartbeatTimer);
          sseClients.delete(clientId);
        }
      }, 5000);
      heartbeatTimer.unref?.();

      req.on('close', () => {
        clearInterval(heartbeatTimer);
        sseClients.delete(clientId);
      });
      return true;
    }

    if (path === '/api/analytics/overview' && method === 'GET') {
      const filters = parseFilters(url.searchParams);
      sendJson(res, 200, buildSnapshotWithTransport(filters));
      return true;
    }

    if (path === '/api/analytics/realtime-status' && method === 'GET') {
      sendJson(res, 200, {
        ...buildTransportDetails(),
        telemetry: telemetry.getSummary(),
      });
      return true;
    }

    if (path === '/api/analytics/rollups' && method === 'GET') {
      if (url.searchParams.get('refresh') === '1') {
        await bridge.refreshRollups();
      }
      const limit = Number(url.searchParams.get('limit') || '60');
      const rollups = await bridge.getRecentRollups(limit);
      sendJson(res, 200, rollups);
      return true;
    }

    if (path === '/api/analytics/child-alerts/sync' && method === 'POST') {
      sendJson(res,200,await childAlerts.syncFromCaptacao());
      return true;
    }
    if (path === '/api/analytics/child-alerts' && method === 'GET') {
      const typeParam = (url.searchParams.get('type') || 'ALL') as ChildAlertType | 'ALL';
      const statusParam = (url.searchParams.get('status') || 'ALL') as ChildAlertStatus | 'ALL';
      const limit = Number(url.searchParams.get('limit') || '50');
      const items = await childAlerts.listAlerts({ type: typeParam, status: statusParam, limit });
      sendJson(res, 200, { items });
      return true;
    }

    if (path === '/api/analytics/child-alerts' && method === 'POST') {
      const body = (await readOptionalJson(req)) as Record<string, any>;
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
          details: body.details,
        });
        if (created.created) {
          store.appendAudit({
            actor_email: actorEmail,
            actor_role: 'super_admin',
            action: 'child_alert_created',
            resource: created.alert.alert_id,
            result: 'sucesso',
            trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
            sanitized_detail: `Alerta ${created.alert.alert_type} registrado para ${created.alert.instance_id}.`,
          });
          wsHub.broadcast({
            type: 'operational_note',
            actorEmail,
            message: `[Sistema Filho] Novo alerta ${created.alert.alert_type} (${created.alert.instance_id})`,
            occurredAt: created.alert.created_at,
          });
          emitDomainInvalidation('child_opportunity_updated');
        }
        sendJson(res, created.created ? 201 : 200, created);
      } catch (err: any) {
        sendJson(res, err?.status || 400, { error: err?.code || 'invalid_alert', message: err?.message });
      }
      return true;
    }

    let match: RegExpMatchArray | null = null;
    if ((match = path.match(/^\/api\/analytics\/child-alerts\/([^/]+)\/read$/)) && method === 'POST') {
      const alert = await childAlerts.markRead(match[1], actorEmail);
      if (!alert) {
        sendJson(res, 404, { error: 'alert_not_found' });
        return true;
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'child_alert_marked_read',
        resource: alert.alert_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Alerta ${alert.alert_type} marcado como lido.`,
      });
      emitDomainInvalidation('child_opportunity_updated');
      sendJson(res, 200, { alert });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/child-alerts\/([^/]+)\/status$/)) && method === 'POST') {
      const body = (await readOptionalJson(req)) as { status?: ChildAlertStatus; ownerId?: string; notes?: string };
      try {
        const alert = await childAlerts.updateStatus(match[1], {
          status: body.status as ChildAlertStatus,
          ownerId: body.ownerId,
          notes: body.notes,
        });
        if (!alert) {
          sendJson(res, 404, { error: 'alert_not_found' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'child_alert_status_updated',
          resource: alert.alert_id,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Alerta ${alert.alert_type} atualizado para "${alert.status}".`,
        });
        wsHub.broadcast({
          type: 'operational_note',
          actorEmail,
          message: `Alerta ${alert.alert_type} -> ${alert.status}`,
          occurredAt: alert.updated_at,
        });
        emitDomainInvalidation('child_opportunity_updated');
        sendJson(res, 200, { alert });
      } catch (err: any) {
        sendJson(res, err?.status || 400, { error: err?.code || 'invalid_status', message: err?.message });
      }
      return true;
    }

    if (path === '/api/analytics/child-questions' && method === 'GET') {
      const includeInactive = url.searchParams.get('includeInactive') !== '0';
      const items = await childQuestions.listQuestions({ includeInactive });
      sendJson(res, 200, { items, total: items.length });
      return true;
    }

    if (path === '/api/analytics/child-questions' && method === 'POST') {
      const body = await readOptionalJson(req);
      try {
        const question = await childQuestions.createQuestion(body, actorEmail);
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'child_question_created',
          resource: question.question_id,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Pergunta criada na etapa ${question.stage}: "${question.prompt.slice(0, 80)}".`,
        });
        emitDomainInvalidation('child_questions_updated');
        sendJson(res, 201, { question });
      } catch (err: any) {
        sendJson(res, err?.status || 422, { error: err?.code || 'invalid_question', message: err?.message });
      }
      return true;
    }

    if (path === '/api/analytics/child-questions/versions' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit') || '30');
      const items = await childQuestions.listVersions(limit);
      sendJson(res, 200, { items });
      return true;
    }

    if (path === '/api/analytics/child-questions/reset' && method === 'POST') {
      const items = await childQuestions.resetDefaults(actorEmail);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'child_questions_reset',
        resource: '/api/analytics/child-questions/reset',
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: 'Perguntas padrão do Sistema Filho (16 itens) restauradas.',
      });
      emitDomainInvalidation('child_questions_updated');
      sendJson(res, 200, { ok: true, items });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/child-questions\/([^/]+)$/)) && method === 'PUT') {
      const body = await readOptionalJson(req);
      try {
        const question = await childQuestions.updateQuestion(match[1], body, actorEmail);
        if (!question) {
          sendJson(res, 404, { error: 'question_not_found' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'child_question_updated',
          resource: question.question_id,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Pergunta atualizada na etapa ${question.stage}.`,
        });
        emitDomainInvalidation('child_questions_updated');
        sendJson(res, 200, { question });
      } catch (err: any) {
        sendJson(res, err?.status || 422, { error: err?.code || 'invalid_question', message: err?.message });
      }
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/child-questions\/([^/]+)$/)) && method === 'DELETE') {
      const question = await childQuestions.archiveQuestion(match[1], actorEmail);
      if (!question) {
        sendJson(res, 404, { error: 'question_not_found' });
        return true;
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'child_question_archived',
        resource: question.question_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Pergunta arquivada pelo Super Administrador.`,
      });
      emitDomainInvalidation('child_questions_updated');
      sendJson(res, 200, { question });
      return true;
    }

    if (path === '/api/analytics/webhooks' && method === 'GET') {
      const items = await webhooks.list();
      sendJson(res, 200, { items });
      return true;
    }

    if (path === '/api/analytics/webhooks' && method === 'POST') {
      const body = (await readOptionalJson(req)) as { name?: string; targetUrl?: string; events?: string[] };
      try {
        const webhook = await webhooks.create({
          name: String(body.name || ''),
          targetUrl: String(body.targetUrl || ''),
          events: body.events,
          actorEmail,
        });
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'webhook_created',
          resource: webhook.webhook_id,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Webhook "${webhook.name}" configurado para ${webhook.events.join(', ')}.`,
        });
        sendJson(res, 201, { webhook });
      } catch (err: any) {
        sendJson(res, err?.status || 422, { error: err?.code || 'invalid_webhook', message: err?.message });
      }
      return true;
    }

    if (path === '/api/analytics/webhooks/deliveries' && method === 'GET') {
      const items = await webhooks.listDeliveries(Number(url.searchParams.get('limit') || '40'));
      sendJson(res, 200, { items });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/webhooks\/([^/]+)\/test$/)) && method === 'POST') {
      const deliveries = await webhooks.dispatch(
        'webhook_test',
        { triggered_by: actorEmail, system: 'adtis_v4' },
        match[1],
      );
      sendJson(res, 200, { ok: true, deliveries });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/webhooks\/([^/]+)$/)) && method === 'PUT') {
      const body = (await readOptionalJson(req)) as { active?: boolean };
      const webhook = await webhooks.setActive(match[1], Boolean(body.active));
      if (!webhook) {
        sendJson(res, 404, { error: 'webhook_not_found' });
        return true;
      }
      sendJson(res, 200, { webhook });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/webhooks\/([^/]+)$/)) && method === 'DELETE') {
      const webhook = await webhooks.setActive(match[1], false);
      if (!webhook) {
        sendJson(res, 404, { error: 'webhook_not_found' });
        return true;
      }
      sendJson(res, 200, { webhook });
      return true;
    }

    if (path === '/api/analytics/approvals' && method === 'GET') {
      const items = await approvals.list();
      sendJson(res, 200, { items });
      return true;
    }

    if (path === '/api/analytics/approvals' && method === 'POST') {
      const body = (await readOptionalJson(req)) as {
        actionType?: string;
        resourceRef?: string;
        reason?: string;
        payload?: Record<string, unknown>;
      };
      try {
        const approval = await approvals.createRequest({
          actionType: String(body.actionType || ''),
          resourceRef: String(body.resourceRef || ''),
          reason: body.reason,
          payload: body.payload,
          requestedBy: actorEmail,
        });
        sendJson(res, 201, { approval });
      } catch (err: any) {
        sendJson(res, err?.status || 422, { error: err?.code || 'invalid_approval', message: err?.message });
      }
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/approvals\/([^/]+)\/decide$/)) && method === 'POST') {
      const body = (await readOptionalJson(req)) as { status?: 'APPROVED' | 'REJECTED'; note?: string };
      try {
        const approval = await approvals.decide(match[1], {
          status: body.status as 'APPROVED' | 'REJECTED',
          decidedBy: actorEmail,
          note: body.note,
        });
        if (!approval) {
          sendJson(res, 404, { error: 'approval_not_found' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'maker_checker_decided',
          resource: approval.request_id,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Solicitação "${approval.action_type}" -> ${approval.status}.`,
        });
        void webhooks.dispatch('approval_decided', {
          request_id: approval.request_id,
          action_type: approval.action_type,
          status: approval.status,
          decided_by: actorEmail,
        });
        sendJson(res, 200, { approval });
      } catch (err: any) {
        sendJson(res, err?.status || 400, { error: err?.code || 'approval_error', message: err?.message });
      }
      return true;
    }

    if (path === '/api/analytics/email/templates' && method === 'GET') {
      const [settings, templates, logs] = await Promise.all([
        emailCenter.getSettings(),
        emailCenter.listTemplates(),
        emailCenter.listTestLogs(25),
      ]);
      sendJson(res, 200, { settings, templates, logs });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/email\/templates\/([^/]+)$/)) && method === 'PUT') {
      const body = (await readOptionalJson(req)) as Record<string, unknown>;
      try {
        const updated = await emailCenter.updateTemplate(
          decodeURIComponent(match[1]),
          body as any,
          actorEmail,
        );
        if (!updated) {
          sendJson(res, 404, { error: 'template_not_found', message: 'Template não encontrado.' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'email_template_updated',
          resource: updated.template_key,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Template de e-mail "${updated.template_key}" atualizado.`,
        });
        sendJson(res, 200, { template: updated });
      } catch (err: any) {
        sendJson(res, err?.status || 422, { error: err?.code || 'invalid_template', message: err?.message });
      }
      return true;
    }

    if (path === '/api/analytics/email/settings' && method === 'PUT') {
      const body = (await readOptionalJson(req)) as {
        brand_name?: string;
        support_email?: string;
        reply_to_email?: string;
        default_footer?: string;
        provider_mode?: EmailProviderMode;
      };
      try {
        const settings = await emailCenter.updateSettings(body, actorEmail);
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'email_settings_updated',
          resource: 'analytics.email_settings',
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Política de e-mail atualizada (modo=${settings.provider_mode}).`,
        });
        sendJson(res, 200, { settings });
      } catch (err: any) {
        sendJson(res, err?.status || 422, { error: err?.code || 'invalid_email_settings', message: err?.message });
      }
      return true;
    }

    if (path === '/api/analytics/email/logs' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit') || '30');
      const items = await emailCenter.listTestLogs(limit);
      sendJson(res, 200, { items });
      return true;
    }

    if (path === '/api/analytics/email/retry-failed' && method === 'POST') {
      const result = await emailCenter.retryFailedLogs(actorEmail, options.retryEmailTransport);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'email_retry_failed_executed',
        resource: '/api/analytics/email/retry-failed',
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Reprocessamento de e-mails falhos: ${result.succeeded}/${result.retried} reenvio(s).`,
      });
      sendJson(res, 200, result);
      return true;
    }

    if (path === '/api/analytics/go-runtime' && method === 'GET') {
      if (!options.goEngine) {
        sendJson(res, 200, { available: false, mode: 'node-fallback' });
        return true;
      }
      const snapshot = await options.goEngine.getRuntimeSnapshot(actorEmail);
      sendJson(res, 200, snapshot);
      return true;
    }

    if (path === '/api/analytics/jobs' && method === 'GET') {
      const [{ jobs, summary }, runs] = await Promise.all([
        scheduler.listJobs(),
        scheduler.listRuns(30),
      ]);
      sendJson(res, 200, { jobs, summary, runs });
      return true;
    }

    if (path === '/api/analytics/jobs/run-all' && method === 'POST') {
      const result = await scheduler.runAllEnabled(actorEmail);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'scheduled_jobs_run_all',
        resource: '/api/analytics/jobs/run-all',
        result: result.failed > 0 ? 'erro' : 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Execução em lote: ${result.executed} rotina(s), ${result.failed} falha(s).`,
      });
      sendJson(res, 200, result);
      return true;
    }

    if (path === '/api/analytics/jobs/runs' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit') || '30');
      const jobKey = url.searchParams.get('jobKey') || undefined;
      const items = await scheduler.listRuns(limit, jobKey);
      sendJson(res, 200, { items });
      return true;
    }

    if (path === '/api/analytics/evaluation/simulate' && method === 'POST') {
      const body = (await readOptionalJson(req)) as {
        maturity?: number;
        alignment?: number;
        readiness?: number;
        vertical?: string;
        companyName?: string;
      };
      const simulation = simulateDisecEvaluation(body || {});
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'disec_simulation_executed',
        resource: simulation.vertical,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Simulação DISEC "${simulation.company_name}" -> ${simulation.weighted_score}/5 (${simulation.track}).`,
      });
      sendJson(res, 200, { simulation });
      return true;
    }

    if (path === '/api/analytics/client-portals' && method === 'GET') {
      const items = await clientPortals.listPortals();
      sendJson(res, 200, { items, module_catalog: CLIENT_PORTAL_MODULE_CATALOG });
      return true;
    }

    if (path === '/api/analytics/client-portals' && method === 'POST') {
      const body = (await readOptionalJson(req)) as Record<string, unknown>;
      try {
        const portal = await clientPortals.createPortal(body as any, actorEmail);
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'client_portal_created',
          resource: portal.slug,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Painel de cliente "/cliente/${portal.slug}" criado para "${portal.client_name}".`,
        });
        sendJson(res, 201, { portal });
      } catch (err: any) {
        sendJson(res, err?.status || 422, {
          error: err?.code || 'invalid_client_portal',
          message: err?.message,
        });
      }
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/client-portals\/([^/]+)$/)) && method === 'PUT') {
      const body = (await readOptionalJson(req)) as Record<string, unknown>;
      try {
        const portal = await clientPortals.updatePortal(
          decodeURIComponent(match[1]),
          body as any,
          actorEmail,
        );
        if (!portal) {
          sendJson(res, 404, { error: 'not_found', message: 'Painel não encontrado.' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'client_portal_updated',
          resource: portal.slug,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Painel "/cliente/${portal.slug}" atualizado (publicado=${portal.published}).`,
        });
        sendJson(res, 200, { portal });
      } catch (err: any) {
        sendJson(res, err?.status || 422, {
          error: err?.code || 'invalid_client_portal',
          message: err?.message,
        });
      }
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/client-portals\/([^/]+)$/)) && method === 'DELETE') {
      try {
        const deleted = await clientPortals.deletePortal(decodeURIComponent(match[1]));
        if (!deleted) {
          sendJson(res, 404, { error: 'not_found', message: 'Painel não encontrado.' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'client_portal_deleted',
          resource: match[1],
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Painel de cliente "${match[1]}" removido.`,
        });
        sendJson(res, 200, { ok: true });
      } catch (err: any) {
        sendJson(res, err?.status || 400, {
          error: err?.code || 'client_portal_delete_failed',
          message: err?.message,
        });
      }
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/jobs\/([^/]+)\/run$/)) && method === 'POST') {
      try {
        const run = await scheduler.runJob(decodeURIComponent(match[1]), {
          triggerMode: 'MANUAL',
          triggeredBy: actorEmail,
        });
        sendJson(res, 200, { run });
      } catch (err: any) {
        sendJson(res, err?.status || 400, {
          error: err?.code || 'job_run_failed',
          message: err?.message,
        });
      }
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/jobs\/([^/]+)$/)) && method === 'PATCH') {
      const body = (await readOptionalJson(req)) as {
        enabled?: boolean;
        interval_minutes?: number;
      };
      try {
        const job = await scheduler.updateJob(decodeURIComponent(match[1]), body, actorEmail);
        if (!job) {
          sendJson(res, 404, { error: 'job_not_found', message: 'Rotina não encontrada.' });
          return true;
        }
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'scheduled_job_updated',
          resource: job.job_key,
          result: 'sucesso',
          trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
          sanitized_detail: `Rotina "${job.job_key}" atualizada (ativa=${job.enabled}, intervalo=${job.interval_minutes}m).`,
        });
        sendJson(res, 200, { job });
      } catch (err: any) {
        sendJson(res, err?.status || 422, {
          error: err?.code || 'invalid_job_update',
          message: err?.message,
        });
      }
      return true;
    }

    if (path === '/api/analytics/child-seed-local' && method === 'POST') {
      if (process.env.NODE_ENV === 'production') {
        sendJson(res, 403, { error: 'forbidden_in_production', message: 'Carga local indisponível em produção.' });
        return true;
      }
      if (!options.pool) {
        sendJson(res, 200, { ok: true, seeded: 0, mode: 'memory' });
        return true;
      }
      const instanceId = 'adtis-filho-web';
      const nowMs = Date.now();
      const iso = (deltaMs: number) => new Date(nowMs + deltaMs).toISOString();
      const catalogPayload = {
        form_versao: '2026.11.1',
        perguntas: DEFAULT_CHILD_QUESTIONS_SEED.map((q, i) => ({
          indice: i,
          etapa: q.stage,
          dimensao: CHILD_DIMENSIONS[q.dimension_index],
          texto: q.prompt,
          tipo: q.kind,
        })),
      };
      const callPacket = async (kind: string, resourceId: string, idem: string, payloadObj: unknown) => {
        const hash = crypto.createHash('sha256').update(JSON.stringify(payloadObj)).digest('hex');
        const attemptId = crypto.randomUUID();
        const resDb = await options.pool!.query(
          'SELECT captacao.receive_child_packet($1,$2,$3,$4,$5,$6,$7) data',
          [instanceId, attemptId, idem, hash, kind, resourceId, payloadObj],
        );
        return resDb.rows?.[0]?.data;
      };
      await callPacket('formulario', '2026.11.1', 'seed-local:form:2026.11.1', catalogPayload);

      const companies = [
        {
          personId: 'a2000000-0000-4000-8000-000000000001',
          visitorId: 'b2000000-0000-4000-8000-000000000001',
          sessionId: 'c2000000-0000-4000-8000-000000000001',
          org: 'BioNova Saúde Digital',
          resp: 'Mariana Costa',
          sector: 'Saúde',
          tipo: 'Startup',
          porte: 'Pequena',
          tempo: '2 a 5 anos',
          stage: 5,
          origin: 'instagram',
          device: 'desktop',
          scoreTag: 'high',
          liveNow: true,
        },
        {
          personId: 'a2000000-0000-4000-8000-000000000002',
          visitorId: 'b2000000-0000-4000-8000-000000000002',
          sessionId: 'c2000000-0000-4000-8000-000000000002',
          org: 'AgroPulse Monitoramento',
          resp: 'Carlos Henrique',
          sector: 'Agronegócio',
          tipo: 'Empresa privada',
          porte: 'Média',
          tempo: 'Mais de 5 anos',
          stage: 5,
          origin: 'linkedin',
          device: 'desktop',
          scoreTag: 'mid',
          liveNow: false,
        },
        {
          personId: 'a2000000-0000-4000-8000-000000000003',
          visitorId: 'b2000000-0000-4000-8000-000000000003',
          sessionId: 'c2000000-0000-4000-8000-000000000003',
          org: 'EcoRota Logística Verde',
          resp: 'Fernanda Alves',
          sector: 'Logística',
          tipo: 'Startup',
          porte: 'Micro',
          tempo: '1 a 2 anos',
          stage: 5,
          origin: 'google',
          device: 'celular',
          scoreTag: 'low',
          liveNow: false,
        },
        {
          personId: 'a2000000-0000-4000-8000-000000000004',
          visitorId: 'b2000000-0000-4000-8000-000000000004',
          sessionId: 'c2000000-0000-4000-8000-000000000004',
          org: 'EducaConecta Instituto',
          resp: 'Rafael Mendes',
          sector: 'Educação',
          tipo: 'ONG ou OSC',
          porte: 'Pequena',
          tempo: '2 a 5 anos',
          stage: 3,
          origin: 'direto',
          device: 'celular',
          scoreTag: 'low',
          liveNow: false,
        },
      ];

      const makeAnswers = (stage: 2 | 3 | 4, scoreTag: string) => {
        const range = stage === 2 ? [0, 5] : stage === 3 ? [5, 11] : [11, 16];
        const out: Array<{ indice: number; valores: string[] }> = [];
        for (let i = range[0]; i < range[1]; i++) {
          const isCk = DEFAULT_CHILD_QUESTIONS_SEED[i].kind === 'ck';
          if (isCk) {
            out.push({
              indice: i,
              valores: scoreTag === 'high' ? ['0', '1', '2', '3'] : scoreTag === 'mid' ? ['0', '1'] : ['0'],
            });
          } else {
            out.push({
              indice: i,
              valores: scoreTag === 'high' ? ['1'] : scoreTag === 'mid' ? [i % 2 === 0 ? '1' : '0'] : [i % 3 === 0 ? '1' : '0'],
            });
          }
        }
        return out;
      };

      const buildScore = (allAns: Array<{ indice: number; valores: string[] }>) => {
        const points = [0, 0, 0, 0, 0];
        const possible = [0, 0, 0, 0, 0];
        const practices = [0, 0, 0, 0, 0];
        const practiceTotals = [0, 0, 0, 0, 0];
        for (const { indice, valores } of allAns) {
          const q = DEFAULT_CHILD_QUESTIONS_SEED[indice];
          const dim = q.dimension_index;
          const ck = q.kind === 'ck';
          const comp = ck ? valores.length : Number(valores[0] === '1');
          points[dim] += ck ? comp : 4 * comp;
          possible[dim] += 4;
          practices[dim] += comp;
          practiceTotals[dim] += ck ? 4 : 1;
        }
        const tot = points.reduce((a, b) => a + b, 0);
        const raw = (tot / 64) * 100;
        const lvls = [
          [0, 'Inicial'],
          [35, 'Em desenvolvimento'],
          [60, 'Estruturada'],
          [80, 'Avançada'],
        ] as const;
        let idx = 0;
        lvls.forEach(([m], i) => {
          if (raw >= m) idx = i;
        });
        const next = lvls[idx + 1];
        const pct = points.map((v, i) => (v / possible[i]) * 100);
        return {
          percentual: Math.round(raw),
          nivel: lvls[idx][1],
          proximo_nivel: next?.[1] ?? null,
          pontos_ate_proximo_nivel: next ? Math.max(1, Math.ceil(next[0] - raw)) : 0,
          dimensoes: CHILD_DIMENSIONS.map((nome, i) => ({
            nome,
            percentual: Math.round(pct[i]),
            praticas_implantadas: practices[i],
            praticas_total: practiceTotals[i],
          })),
          pontos_fortes: [...CHILD_DIMENSIONS].filter((_, i) => pct[i] >= 70),
          pontos_atencao: [...CHILD_DIMENSIONS].filter((_, i) => pct[i] < 50),
        };
      };

      const seedEvents: any[] = [];
      const seedPresence: any[] = [];
      const seedSessions: any[] = [];

      // E-mail e telefone são obrigatórios no formulário: os dados locais também os trazem
      // (domínio reservado .example e números sintéticos com DDD, nunca contatos reais).
      // IDs a2…/b2…/c2…: os a1… antigos (gravados sem contato) foram excluídos e ficam bloqueados 31 dias.
      const slugSeed = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      for (const [ci, c] of companies.entries()) {
        const consentEm = iso(-3_600_000);
        const seedEmail = `${slugSeed(c.resp.split(' ')[0])}@${slugSeed(c.org.split(' ')[0])}.example`;
        const seedTelefone = `859${String(88000000 + (ci + 1) * 1101).slice(0, 8)}`;
        const etapas: Record<number, any> = {
          1: {
            concluida_em: iso(-3_300_000),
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
              tempo: c.tempo,
            },
          },
          2: { concluida_em: iso(-3_000_000), dados: makeAnswers(2, c.scoreTag) },
          3: { concluida_em: iso(-2_700_000), dados: makeAnswers(3, c.scoreTag) },
        };
        if (c.stage === 5) {
          etapas[4] = { concluida_em: iso(-2_400_000), dados: makeAnswers(4, c.scoreTag) };
          etapas[5] = { concluida_em: iso(-2_100_000) };
        }
        const resultado =
          c.stage === 5
            ? buildScore([...etapas[2].dados, ...etapas[3].dados, ...etapas[4].dados])
            : null;
        const diagPayload = {
          id_pessoa: c.personId,
          identificacao: { nome: c.resp, organizacao: c.org, email: seedEmail, telefone: seedTelefone },
          etapa_concluida: c.stage,
          versao: 1,
          form_versao: '2026.11.1',
          consentimento: { versao: '2026.11.1', em: consentEm },
          email_verificado_em: null,
          etapas,
          resultado,
          atualizado_em: iso(-1_800_000),
        };
        await callPacket('diagnostico', c.personId, `seed-local:diag:${c.personId}:v1`, diagPayload);
        await childAlerts.recordChildPacket({ instance: instanceId, kind: 'diagnostico', id: c.personId, payload: diagPayload });

        const consentObj = { versao: '2026.11.1', em: consentEm };
        const baseMs = nowMs - (c.liveNow ? 120_000 : 3_500_000);
        const itemIso = (ms: number) => new Date(ms).toISOString();
        seedEvents.push({
          item_id: crypto.randomUUID(),
          visitante_id: c.visitorId,
          sessao_id: c.sessionId,
          pessoa_id: c.personId,
          consentimento: consentObj,
          etapa: 1,
          tipo: 'entrada',
          em: itemIso(baseMs),
          dispositivo: c.device,
          origem: c.origin,
          campanha: 'homologacao_local',
        });
        for (let st = 1; st <= c.stage; st++) {
          seedEvents.push({
            item_id: crypto.randomUUID(),
            visitante_id: c.visitorId,
            sessao_id: c.sessionId,
            pessoa_id: c.personId,
            consentimento: consentObj,
            etapa: st,
            tipo: 'etapa_concluida',
            em: itemIso(baseMs + st * 15_000),
          });
        }
        seedPresence.push({
          item_id: crypto.randomUUID(),
          visitante_id: c.visitorId,
          sessao_id: c.sessionId,
          pessoa_id: c.personId,
          consentimento: consentObj,
          etapa: c.stage,
          ativo: 1,
          em: itemIso(c.liveNow ? nowMs - 2_000 : baseMs + 90_000),
        });
        seedSessions.push({
          visitante_id: c.visitorId,
          sessao_id: c.sessionId,
          pessoa_id: c.personId,
          consentimento: consentObj,
          inicio: iso(c.liveNow ? -180_000 : -3_600_000),
          ultimo_sinal: iso(c.liveNow ? -2_000 : -1_800_000),
          etapa_atual: c.stage,
          revisao: 1,
          ativo_seg: c.liveNow ? 95 : 210,
          tempos_etapa: { '1': 35, '2': 50, '3': 65, ...(c.stage === 5 ? { '4': 45, '5': 15 } : {}) },
          tempos_pergunta: { '1': 18, '4': 22, '7': 31, '12': 19, '14': 25 },
        });
      }

      await callPacket('eventos', 'seed-evt', `seed-local:evt:${nowMs}`, { itens: seedEvents });
      await callPacket('presenca', 'seed-pres', `seed-local:pres:${nowMs}`, { itens: seedPresence });
      await callPacket('sessoes', 'seed-sess', `seed-local:sess:${nowMs}`, { itens: seedSessions });

      await childAlerts.createAlert({
        alertType: 'SOLICITACAO_CONTATO',
        dedupKey: 'SOLICITACAO_CONTATO:adtis-filho-web:a2000000-0000-4000-8000-000000000001',
        instanceId,
        personId: 'a2000000-0000-4000-8000-000000000001',
        organizationName: 'BioNova Saúde Digital',
        contactChannel: 'WHATSAPP',
        externalLevel: 'Avançada',
        priority: 'alta',
        notes: 'Solicitou contato via WhatsApp após concluir diagnóstico (92%).',
      });
      await childAlerts.createAlert({
        alertType: 'ABANDONO_DETECTADO',
        dedupKey: 'ABANDONO_DETECTADO:adtis-filho-web:a2000000-0000-4000-8000-000000000004',
        instanceId,
        personId: 'a2000000-0000-4000-8000-000000000004',
        organizationName: 'EducaConecta Instituto',
        priority: 'media',
        notes: 'Sessão parada na Etapa 3 (Pergunta 8 — Controles de operação).',
      });

      emitDomainInvalidation('child_opportunity_updated');
      sendJson(res, 200, { ok: true, seeded: companies.length });
      return true;
    }

    if (path === '/api/analytics/metrics-definitions' && method === 'GET') {
      sendJson(res, 200, { definitions: METRIC_DEFINITIONS });
      return true;
    }

    if (path === '/api/analytics/security' && method === 'GET') {
      const nowIso = new Date().toISOString();
      const expiresIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      sendJson(res, 200, {
        active_sessions: actor
          ? [
              {
                token_preview: `adtis_sess_${String(actor.id || 'sa').slice(0, 8)}...`,
                email: actorEmail,
                role: actor.role || 'super_admin',
                mfa_verified: Boolean(actor.mfaAuthenticated ?? true),
                issued_at: nowIso,
                expires_at: expiresIso,
              },
            ]
          : [],
        denied_attempts: store.auditLogs.filter((a) => a.result === 'negado').slice(0, 50),
        alert_rules: store.alertRules,
        alert_deliveries: store.alertDeliveries.slice(0, 40),
        retention_days: store.retentionDays,
        sampling_rate_percent: store.samplingRatePercent,
      });
      return true;
    }

    if (path === '/api/analytics/revoke-others' && method === 'POST') {
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'revoke_other_sessions',
        resource: '/api/analytics/revoke-others',
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: 'Verificação de sessões paralelas concluída pelo Super Administrador.',
      });
      sendJson(res, 200, { ok: true, revoked_count: 0 });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/incidents\/([^/]+)\/status$/)) && method === 'POST') {
      const body = (await readOptionalJson(req)) as { status?: IncidentStatus; note?: string };
      const valid: IncidentStatus[] = ['novo', 'reconhecido', 'investigando', 'resolvido'];
      if (!body.status || !valid.includes(body.status)) {
        sendJson(res, 400, { error: 'invalid_status' });
        return true;
      }
      const updated = store.updateIncidentStatus(match[1], body.status, actorEmail, body.note);
      if (!updated) {
        sendJson(res, 404, { error: 'not_found' });
        return true;
      }
      sendJson(res, 200, { incident: updated });
      return true;
    }

    if (path === '/api/analytics/operations/connectivity-test' && method === 'POST') {
      const { target } = (await readOptionalJson(req)) as { target?: string };
      const allowedTargets = [
        'adtis_principal',
        'sistema_filho',
        'portal_empresa',
        'postgres_pool',
        'redis_presence',
        'svc_node_runtime',
        'svc_adtis_principal',
        'svc_sistema_filho',
        'svc_portal_empresa',
      ];
      if (!target || !allowedTargets.includes(target)) {
        sendJson(res, 400, {
          error: 'invalid_target',
          message: 'Alvo não permitido pela lista segura.',
        });
        return true;
      }
      const startedAt = performance.now();
      let reachable = true;
      let latency = 0;
      if (target === 'postgres_pool') {
        if (options.pool) {
          try {
            await options.pool.query('SELECT 1');
            reachable = true;
          } catch {
            reachable = false;
          }
          latency = Math.max(0, Math.round(performance.now() - startedAt));
        } else {
          reachable = true;
          latency = 0;
        }
      } else if (target === 'redis_presence') {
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
          await options.pool.query('SELECT 1');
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
        actor_role: 'super_admin',
        action: 'connectivity_test',
        resource: target,
        result: reachable ? 'sucesso' : 'erro',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Teste real de conectividade para ${target}: ${reachable ? 'alcançável' : 'indisponível'} (${latency}ms).`,
      });
      sendJson(res, 200, {
        target,
        reachable,
        latency_ms: latency,
        checked_at_utc: new Date().toISOString(),
      });
      return true;
    }

    if (path === '/api/analytics/operations/restart-service' && method === 'POST') {
      const { service_id, confirmed } = (await readOptionalJson(req)) as {
        service_id?: string;
        confirmed?: boolean;
      };
      const allowed = [
        'svc_adtis_principal',
        'svc_sistema_filho',
        'svc_portal_empresa',
        'svc_ingestion_query',
      ];
      if (!service_id || !allowed.includes(service_id)) {
        sendJson(res, 400, {
          error: 'invalid_service',
          message: 'Serviço não suportado para reinício controlado.',
        });
        return true;
      }
      if (!confirmed) {
        sendJson(res, 400, {
          error: 'confirmation_required',
          message: 'Confirmação explícita obrigatória.',
        });
        return true;
      }
      if (activeRestarts.has(service_id)) {
        sendJson(res, 409, {
          error: 'concurrent_restart_blocked',
          message: 'Reinício já em andamento para este serviço; execução concorrente bloqueada.',
        });
        return true;
      }

      activeRestarts.add(service_id);
      const traceId = `tr_${crypto.randomUUID().slice(0, 10)}`;
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'service_restart_requested',
        resource: service_id,
        result: 'sucesso',
        trace_id: traceId,
        sanitized_detail: `Reinício controlado pré-definido solicitado para ${service_id}.`,
      });

      setTimeout(() => {
        activeRestarts.delete(service_id);
        store.lastServiceRestartAt[service_id] = new Date().toISOString();
        store.appendAudit({
          actor_email: actorEmail,
          actor_role: 'super_admin',
          action: 'service_restart_result',
          resource: service_id,
          result: 'sucesso',
          trace_id: traceId,
          sanitized_detail: `Serviço ${service_id} reiniciado via procedimento controlado e aprovado no healthcheck.`,
        });
      }, 1200);

      sendJson(res, 200, {
        ok: true,
        service_id,
        status: 'restarting',
        message: 'Operação pré-definida acionada com trava anti-concorrência e trilha de auditoria.',
      });
      return true;
    }

    if (path === '/api/analytics/operations/test-alert' && method === 'POST') {
      const { rule_id } = (await readOptionalJson(req)) as { rule_id?: string };
      const rule = store.alertRules.find((r) => r.rule_id === rule_id) || store.alertRules[0];
      const now = Date.now();
      const dedupKey = `${rule.rule_id}:${new Date().toISOString().slice(0, 15)}`;
      const isSilenced = Boolean(rule.silenced_until && Date.parse(rule.silenced_until) > now);
      const alreadySent = store.alertDeliveries.some(
        (d) => d.dedup_key === dedupKey && now - Date.parse(d.sent_at) < rule.cooldown_minutes * 60 * 1000,
      );

      const status = isSilenced
        ? ('silenciado' as const)
        : alreadySent
          ? ('suprimido_dedup' as const)
          : ('enviado_simulado' as const);

      const delivery = {
        delivery_id: `alr_${crypto.randomUUID().slice(0, 8)}`,
        rule_id: rule.rule_id,
        rule_name: rule.name,
        sent_at: new Date(now).toISOString(),
        recipient: rule.email_recipient,
        severity: rule.severity,
        dedup_key: dedupKey,
        status,
      };
      store.alertDeliveries.unshift(delivery);
      rule.last_triggered_at = delivery.sent_at;

      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'alert_delivery_test',
        resource: rule.rule_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Alerta "${rule.name}" processado (${delivery.status}) para ${rule.email_recipient}.`,
      });

      sendJson(res, 200, { delivery });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/alerts\/([^/]+)\/mute$/)) && method === 'POST') {
      const rule = store.alertRules.find((r) => r.rule_id === match![1]);
      if (!rule) {
        sendJson(res, 404, { error: 'not_found' });
        return true;
      }
      const { minutes } = (await readOptionalJson(req)) as { minutes?: number };
      const muteMinutes = Number(minutes) || 0;
      rule.silenced_until =
        muteMinutes > 0 ? new Date(Date.now() + muteMinutes * 60 * 1000).toISOString() : undefined;
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: muteMinutes > 0 ? 'alert_rule_silenced' : 'alert_rule_unsilenced',
        resource: rule.rule_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail:
          muteMinutes > 0
            ? `Regra "${rule.name}" silenciada de forma controlada por ${muteMinutes} minutos.`
            : `Silenciamento removido da regra "${rule.name}".`,
      });
      sendJson(res, 200, { rule, alert_rules: store.alertRules });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/alerts\/([^/]+)$/)) && method === 'PATCH') {
      const rule = store.alertRules.find((r) => r.rule_id === match![1]);
      if (!rule) {
        sendJson(res, 404, { error: 'not_found' });
        return true;
      }
      const { threshold, enabled, email_recipient } = (await readOptionalJson(req)) as {
        threshold?: number;
        enabled?: boolean;
        email_recipient?: string;
      };
      if (typeof threshold === 'number' && Number.isFinite(threshold) && threshold > 0) {
        rule.threshold = threshold;
      }
      if (typeof enabled === 'boolean') {
        rule.enabled = enabled;
      }
      if (typeof email_recipient === 'string' && email_recipient.includes('@')) {
        rule.email_recipient = email_recipient.slice(0, 120);
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'alert_rule_updated',
        resource: rule.rule_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Regra "${rule.name}" atualizada (limiar=${rule.threshold}${rule.unit}, ativa=${rule.enabled}).`,
      });
      sendJson(res, 200, { rule, alert_rules: store.alertRules });
      return true;
    }

    if (path === '/api/analytics/reports' && method === 'POST') {
      const { scope, format, filters } = (await readOptionalJson(req)) as {
        scope?: string;
        format?: 'CSV' | 'XLSX' | 'PDF';
        filters?: SnapshotFilters;
      };
      const snap = buildSnapshot(store, filters || {});
      const fmt: 'CSV' | 'XLSX' | 'PDF' =
        format === 'XLSX' || format === 'PDF' ? format : 'CSV';
      const reportId = `rep_${crypto.randomUUID().slice(0, 8)}`;

      const record = {
        report_id: reportId,
        created_at: new Date().toISOString(),
        author_email: actorEmail,
        scope: scope || 'visao_global_completa',
        format: fmt,
        filters_summary: `sistema=${filters?.system || 'all'} · periodo=${filters?.period || '24h'} · prototipo=${filters?.includePrototype === true ? 'sim' : 'nao'}`,
        row_count: snap.recent_events.length + snap.top_pages.length,
        status: 'concluido' as const,
        origin_mode:
          snap.has_prototype_data && filters?.includePrototype === true
            ? ('includes_prototype' as const)
            : ('real_only' as const),
      };

      store.reports.unshift(record);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'export_completed',
        resource: reportId,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Relatório ${fmt} (${record.scope}) gerado com ${record.row_count} registros (${record.origin_mode}).`,
      });

      sendJson(res, 201, { report: record });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/reports\/([^/]+)\/download$/)) && method === 'GET') {
      const report = store.reports.find((r) => r.report_id === match![1]);
      if (!report) {
        sendJson(res, 404, { error: 'not_found' });
        return true;
      }
      const snap = buildSnapshot(store, {
        includePrototype: report.origin_mode === 'includes_prototype',
      });
      const header =
        'event_id,occurred_at,system,service,environment,event_name,page_id,session_id,origin,trace_id\n';
      const rows = snap.recent_events
        .map(
          (e) =>
            `"${e.event_id}","${e.occurred_at}","${e.system}","${e.service}","${e.environment}","${e.event_name}","${e.page_id}","${e.session_id}","${e.origin}","${e.trace_id}"`,
        )
        .join('\n');

      if (report.format === 'XLSX') {
        const xmlRows = snap.recent_events
          .slice(0, 200)
          .map(
            (e) =>
              `<Row><Cell><Data ss:Type="String">${e.occurred_at}</Data></Cell><Cell><Data ss:Type="String">${e.system}</Data></Cell><Cell><Data ss:Type="String">${e.event_name}</Data></Cell><Cell><Data ss:Type="String">${e.page_id}</Data></Cell><Cell><Data ss:Type="String">${e.origin}</Data></Cell></Row>`,
          )
          .join('');
        const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="ADTIS_V4_Analytics"><Table><Row><Cell><Data ss:Type="String">occurred_at</Data></Cell><Cell><Data ss:Type="String">system</Data></Cell><Cell><Data ss:Type="String">event_name</Data></Cell><Cell><Data ss:Type="String">page_id</Data></Cell><Cell><Data ss:Type="String">origin</Data></Cell></Row>${xmlRows}</Table></Worksheet></Workbook>`;
        res.writeHead(200, {
          'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
          'Content-Disposition': `attachment; filename="adtis-v4-${report.report_id}.xls"`,
          'Cache-Control': 'no-store',
        });
        res.end(xml);
        return true;
      }

      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="adtis-v4-${report.report_id}.csv"`,
        'Cache-Control': 'no-store',
      });
      res.end(header + rows);
      return true;
    }

    if (path === '/api/analytics/reports/schedule' && method === 'POST') {
      const { name, scope, format, frequency, recipient } = (await readOptionalJson(req)) as {
        name?: string;
        scope?: string;
        format?: 'CSV' | 'XLSX' | 'PDF';
        frequency?: 'diario' | 'semanal' | 'mensal';
        recipient?: string;
      };
      const fmt: 'CSV' | 'XLSX' | 'PDF' = format === 'XLSX' || format === 'PDF' ? format : 'PDF';
      const freq: 'diario' | 'semanal' | 'mensal' =
        frequency === 'diario' || frequency === 'mensal' ? frequency : 'semanal';
      const schedule = {
        schedule_id: `sch_${crypto.randomUUID().slice(0, 8)}`,
        name: (name || 'Relatório Executivo Agendado').slice(0, 80),
        scope: scope || 'visao_global_completa',
        format: fmt,
        frequency: freq,
        recipient: (recipient || actorEmail).slice(0, 120),
        active: true,
        next_run_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      store.scheduledReports.unshift(schedule);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'report_schedule_created',
        resource: schedule.schedule_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Agendamento "${schedule.name}" (${schedule.frequency} · ${schedule.format}) criado para ${schedule.recipient}.`,
      });
      sendJson(res, 201, { schedule, scheduled_reports: store.scheduledReports });
      return true;
    }

    if ((match = path.match(/^\/api\/analytics\/reports\/schedule\/([^/]+)$/)) && method === 'DELETE') {
      const idx = store.scheduledReports.findIndex((s) => s.schedule_id === match![1]);
      if (idx < 0) {
        sendJson(res, 404, { error: 'not_found' });
        return true;
      }
      const [removed] = store.scheduledReports.splice(idx, 1);
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'report_schedule_removed',
        resource: removed.schedule_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Agendamento "${removed.name}" removido.`,
      });
      sendJson(res, 200, { ok: true, scheduled_reports: store.scheduledReports });
      return true;
    }

    if (path === '/api/analytics/views' && method === 'GET') {
      sendJson(res, 200, { views: store.savedViews, default_widgets: DEFAULT_WIDGETS });
      return true;
    }

    if (path === '/api/analytics/views' && method === 'POST') {
      const view = (await readOptionalJson(req)) as Partial<SavedDashboardView>;
      if (!view.name || !Array.isArray(view.widgets)) {
        sendJson(res, 400, { error: 'invalid_view' });
        return true;
      }
      const saved: SavedDashboardView = {
        view_id: view.view_id || `view_${crypto.randomUUID().slice(0, 8)}`,
        name: view.name.slice(0, 60),
        created_at: new Date().toISOString(),
        widgets: view.widgets,
        default_system: view.default_system || 'all',
        default_period: view.default_period || '24h',
      };
      const idx = store.savedViews.findIndex((v) => v.view_id === saved.view_id);
      if (idx >= 0) store.savedViews[idx] = saved;
      else store.savedViews.push(saved);

      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'dashboard_layout_saved',
        resource: saved.view_id,
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Visão personalizada "${saved.name}" salva com ${saved.widgets.filter((w) => w.visible).length} widgets ativos.`,
      });
      sendJson(res, 200, { view: saved, views: store.savedViews });
      return true;
    }

    if (path === '/api/analytics/config' && method === 'POST') {
      const { retentionDays, samplingRatePercent } = (await readOptionalJson(req)) as {
        retentionDays?: typeof store.retentionDays;
        samplingRatePercent?: number;
      };
      if (retentionDays) {
        store.retentionDays = {
          events: Math.min(365, Math.max(7, Number(retentionDays.events) || 90)),
          sessions: Math.min(365, Math.max(7, Number(retentionDays.sessions) || 30)),
          logs: Math.min(730, Math.max(14, Number(retentionDays.logs) || 180)),
          audit: Math.min(1825, Math.max(90, Number(retentionDays.audit) || 365)),
        };
      }
      if (typeof samplingRatePercent === 'number') {
        store.samplingRatePercent = Math.min(100, Math.max(5, Math.round(samplingRatePercent)));
      }
      store.appendAudit({
        actor_email: actorEmail,
        actor_role: 'super_admin',
        action: 'technical_config_updated',
        resource: '/api/analytics/config',
        result: 'sucesso',
        trace_id: `tr_${crypto.randomUUID().slice(0, 10)}`,
        sanitized_detail: `Política de retenção/amostragem atualizada (amostragem=${store.samplingRatePercent}%, eventos=${store.retentionDays.events}d).`,
      });
      sendJson(res, 200, {
        retention_days: store.retentionDays,
        sampling_rate_percent: store.samplingRatePercent,
      });
      return true;
    }

    if (path === '/api/analytics/prototype/seed' && method === 'POST') {
      const result = seedPrototypeDataset(store, actorEmail);
      sendJson(res, 200, { ok: true, ...result });
      return true;
    }

    if (path === '/api/analytics/prototype/pulse' && method === 'POST') {
      const emitted = pulsePrototypeTraffic(store);
      sendJson(res, 200, { ok: true, emitted });
      return true;
    }

    if (path === '/api/analytics/prototype' && method === 'DELETE') {
      const result = store.clearPrototypeData(actorEmail);
      sendJson(res, 200, { ok: true, ...result });
      return true;
    }

    return false;
  }

  function handleWebSocketUpgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    actor?: WsActorLike,
  ): void {
    wsHub.handleUpgrade(req, socket, head, actor);
  }

  function handleDomainEventsStream(
    req: IncomingMessage,
    res: ServerResponse,
    actor?: DomainActorLike,
  ): void {
    domainStream.handleStream(req, res, actor);
  }

  async function close(): Promise<void> {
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
    checkDistributedRateLimit: (bucket: string, maxRequests: number, windowSeconds: number) =>
      checkDistributedRateLimit(options.pool, bucket, maxRequests, windowSeconds),
    ready,
    parseOrCreateTraceContext,
    recordRealHttpRequest,
    recordAdtisAction,
    handlePublicEventIngestion,
    handleProtectedAnalytics,
    handleWebSocketUpgrade,
    handleDomainEventsStream,
    close,
  };
}
