import crypto from 'node:crypto';
import type { PgPoolLike } from './pgRealtimeBridge.ts';

export interface OutboundWebhookRecord {
  webhook_id: string;
  name: string;
  target_url: string;
  events: string[];
  signing_secret_preview: string;
  active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryRecord {
  delivery_id: string;
  webhook_id: string;
  event_type: string;
  status_code: number | null;
  success: boolean;
  error_message: string;
  payload_digest: string;
  delivered_at: string;
}

export interface ApprovalRequestRecord {
  request_id: string;
  action_type: string;
  resource_ref: string;
  reason: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requested_by: string;
  decided_by: string | null;
  decision_note: string;
  created_at: string;
  decided_at: string | null;
}

function isMissingSchema(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000' || err?.code === '42883';
}

function validateWebhookUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw Object.assign(new Error('URL do webhook inválida.'), { status: 422, code: 'INVALID_WEBHOOK_URL' });
  }
  const prod = process.env.NODE_ENV === 'production';
  if (prod && parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Em produção, o webhook exige HTTPS.'), { status: 422, code: 'HTTPS_REQUIRED' });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw Object.assign(new Error('Protocolo não suportado para webhook.'), { status: 422, code: 'INVALID_PROTOCOL' });
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivateHost =
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (prod && isPrivateHost) {
    throw Object.assign(new Error('Destinos internos privados são bloqueados em produção.'), {
      status: 422,
      code: 'PRIVATE_WEBHOOK_BLOCKED',
    });
  }
  return parsed;
}

export class OutboundWebhooksService {
  private readonly pool?: PgPoolLike;
  private readonly memHooks = new Map<string, OutboundWebhookRecord & { signing_secret: string }>();
  private readonly memDeliveries: WebhookDeliveryRecord[] = [];

  constructor(pool?: PgPoolLike) {
    this.pool = pool;
  }

  public async list(): Promise<OutboundWebhookRecord[]> {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          'SELECT * FROM analytics.outbound_webhooks ORDER BY created_at DESC LIMIT 100',
        );
        return (res.rows || []).map((r: any) => ({
          webhook_id: String(r.webhook_id),
          name: String(r.name),
          target_url: String(r.target_url),
          events: Array.isArray(r.events) ? r.events.map(String) : [],
          signing_secret_preview: `${String(r.signing_secret || '').slice(0, 6)}...`,
          active: Boolean(r.active),
          created_by: String(r.created_by),
          created_at: new Date(r.created_at).toISOString(),
          updated_at: new Date(r.updated_at).toISOString(),
        }));
      } catch (err) {
        throw err;
      }
    }
    return [...this.memHooks.values()].map(({ signing_secret: _s, ...pub }) => pub);
  }

  public async create(input: {
    name: string;
    targetUrl: string;
    events?: string[];
    actorEmail: string;
  }): Promise<OutboundWebhookRecord & { signing_secret: string }> {
    const cleanName = String(input.name || '').trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw Object.assign(new Error('Nome do webhook deve ter entre 2 e 80 caracteres.'), {
        status: 422,
        code: 'INVALID_WEBHOOK_NAME',
      });
    }
    const url = validateWebhookUrl(input.targetUrl);
    const events = Array.isArray(input.events) && input.events.length
      ? input.events.map((e) => String(e).trim()).filter(Boolean).slice(0, 15)
      : ['diagnostic_completed', 'startup_converted', 'approval_decided'];
    const secret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    if (this.pool) {
      try {
        const res = await this.pool.query(
          `INSERT INTO analytics.outbound_webhooks
           (webhook_id, name, target_url, events, signing_secret, active, created_by)
           VALUES ($1::uuid, $2, $3, $4::jsonb, $5, true, $6)
           RETURNING *`,
          [id, cleanName, url.toString(), JSON.stringify(events), secret, input.actorEmail],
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
          updated_at: new Date(r.updated_at).toISOString(),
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
      updated_at: nowIso,
    };
    this.memHooks.set(id, rec);
    return rec;
  }

  public async setActive(webhookId: string, active: boolean): Promise<OutboundWebhookRecord | null> {
    if (!/^[0-9a-f-]{36}$/i.test(webhookId)) return null;
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `UPDATE analytics.outbound_webhooks
           SET active = $2, updated_at = now()
           WHERE webhook_id = $1::uuid
           RETURNING *`,
          [webhookId, active],
        );
        if (!res.rows?.length) return null;
        const r = res.rows[0];
        return {
          webhook_id: String(r.webhook_id),
          name: String(r.name),
          target_url: String(r.target_url),
          events: Array.isArray(r.events) ? r.events.map(String) : [],
          signing_secret_preview: `${String(r.signing_secret || '').slice(0, 6)}...`,
          active: Boolean(r.active),
          created_by: String(r.created_by),
          created_at: new Date(r.created_at).toISOString(),
          updated_at: new Date(r.updated_at).toISOString(),
        };
      } catch (err) {
        throw err;
      }
    }
    const item = this.memHooks.get(webhookId);
    if (!item) return null;
    item.active = active;
    item.updated_at = new Date().toISOString();
    const { signing_secret: _s, ...pub } = item;
    return pub;
  }

  public async listDeliveries(limit = 40): Promise<WebhookDeliveryRecord[]> {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 40));
    if (this.pool) {
      try {
        const res = await this.pool.query(
          'SELECT * FROM analytics.webhook_deliveries ORDER BY delivered_at DESC LIMIT $1',
          [safeLimit],
        );
        return (res.rows || []).map((r: any) => ({
          delivery_id: String(r.delivery_id),
          webhook_id: String(r.webhook_id),
          event_type: String(r.event_type),
          status_code: r.status_code == null ? null : Number(r.status_code),
          success: Boolean(r.success),
          error_message: String(r.error_message || ''),
          payload_digest: String(r.payload_digest),
          delivered_at: new Date(r.delivered_at).toISOString(),
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memDeliveries.slice(0, safeLimit);
  }

  public async dispatch(eventType: string, payload: Record<string, unknown>, targetWebhookId?: string): Promise<WebhookDeliveryRecord[]> {
    const bodyObj = {
      event_id: `wh_evt_${crypto.randomUUID()}`,
      event_type: eventType,
      occurred_at: new Date().toISOString(),
      payload,
    };
    const rawBody = JSON.stringify(bodyObj);
    const digest = crypto.createHash('sha256').update(rawBody).digest('hex');

    let targets: Array<{ webhook_id: string; target_url: string; signing_secret: string; events: string[]; active: boolean }> = [];
    if (this.pool) {
      try {
        const res = targetWebhookId
          ? await this.pool.query('SELECT * FROM analytics.outbound_webhooks WHERE webhook_id = $1::uuid', [targetWebhookId])
          : await this.pool.query('SELECT * FROM analytics.outbound_webhooks WHERE active = true');
        targets = (res.rows || []).map((r: any) => ({
          webhook_id: String(r.webhook_id),
          target_url: String(r.target_url),
          signing_secret: String(r.signing_secret),
          events: Array.isArray(r.events) ? r.events.map(String) : [],
          active: Boolean(r.active),
        }));
      } catch (err) {
        throw err;
      }
    } else {
      targets = [...this.memHooks.values()].filter((h) =>
        targetWebhookId ? h.webhook_id === targetWebhookId : h.active,
      );
    }

    const matching = targets.filter((t) => targetWebhookId || t.events.includes(eventType) || t.events.includes('*'));
    const results: WebhookDeliveryRecord[] = [];

    for (const hook of matching) {
      const signature = crypto.createHmac('sha256', hook.signing_secret).update(rawBody).digest('hex');
      let statusCode: number | null = null;
      let success = false;
      let errMsg = '';
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const resp = await fetch(hook.target_url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-ADTIS-Event': eventType,
              'X-ADTIS-Signature': `sha256=${signature}`,
            },
            body: rawBody,
            signal: controller.signal,
          });
          statusCode = resp.status;
          success = resp.ok;
          if (!resp.ok) errMsg = `HTTP ${resp.status}`;
        } finally {
          clearTimeout(timer);
        }
      } catch (err: any) {
        errMsg = String(err?.message || 'FETCH_ERROR').slice(0, 180);
      }

      const rec: WebhookDeliveryRecord = {
        delivery_id: crypto.randomUUID(),
        webhook_id: hook.webhook_id,
        event_type: eventType,
        status_code: statusCode,
        success,
        error_message: errMsg,
        payload_digest: digest,
        delivered_at: new Date().toISOString(),
      };
      if (this.pool) {
        try {
          await this.pool.query(
            `INSERT INTO analytics.webhook_deliveries
             (delivery_id, webhook_id, event_type, status_code, success, error_message, payload_digest)
             VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)`,
            [rec.delivery_id, rec.webhook_id, rec.event_type, rec.status_code, rec.success, rec.error_message, rec.payload_digest],
          );
        } catch {
          // Não bloqueia fluxo principal
        }
      } else {
        this.memDeliveries.unshift(rec);
        if (this.memDeliveries.length > 100) this.memDeliveries.length = 100;
      }
      results.push(rec);
    }

    return results;
  }
}

export class MakerCheckerService {
  private readonly pool?: PgPoolLike;
  private readonly memRequests = new Map<string, ApprovalRequestRecord>();

  constructor(pool?: PgPoolLike) {
    this.pool = pool;
  }

  public async list(): Promise<ApprovalRequestRecord[]> {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          'SELECT * FROM analytics.approval_requests ORDER BY created_at DESC LIMIT 100',
        );
        return (res.rows || []).map((r: any) => ({
          request_id: String(r.request_id),
          action_type: String(r.action_type),
          resource_ref: String(r.resource_ref),
          reason: String(r.reason || ''),
          payload: r.payload && typeof r.payload === 'object' ? r.payload : {},
          status: r.status,
          requested_by: String(r.requested_by),
          decided_by: r.decided_by ? String(r.decided_by) : null,
          decision_note: String(r.decision_note || ''),
          created_at: new Date(r.created_at).toISOString(),
          decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null,
        }));
      } catch (err) {
        throw err;
      }
    }
    return [...this.memRequests.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  public async createRequest(input: {
    actionType: string;
    resourceRef: string;
    reason?: string;
    payload?: Record<string, unknown>;
    requestedBy: string;
  }): Promise<ApprovalRequestRecord> {
    const actionType = String(input.actionType || '').trim().slice(0, 80);
    const resourceRef = String(input.resourceRef || '').trim().slice(0, 200);
    if (actionType.length < 3 || resourceRef.length < 1) {
      throw Object.assign(new Error('Informe tipo da ação e recurso alvo.'), {
        status: 422,
        code: 'INVALID_APPROVAL_REQUEST',
      });
    }
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const rec: ApprovalRequestRecord = {
      request_id: id,
      action_type: actionType,
      resource_ref: resourceRef,
      reason: String(input.reason || '').trim().slice(0, 350),
      payload: input.payload && typeof input.payload === 'object' ? input.payload : {},
      status: 'PENDING',
      requested_by: input.requestedBy,
      decided_by: null,
      decision_note: '',
      created_at: nowIso,
      decided_at: null,
    };
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.approval_requests
           (request_id, action_type, resource_ref, reason, payload, status, requested_by)
           VALUES ($1::uuid, $2, $3, $4, $5::jsonb, 'PENDING', $6)`,
          [id, rec.action_type, rec.resource_ref, rec.reason, JSON.stringify(rec.payload), rec.requested_by],
        );
        return rec;
      } catch (err) {
        throw err;
      }
    }
    this.memRequests.set(id, rec);
    return rec;
  }

  public async decide(
    requestId: string,
    input: { status: 'APPROVED' | 'REJECTED'; decidedBy: string; note?: string },
  ): Promise<ApprovalRequestRecord | null> {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return null;
    if (!['APPROVED', 'REJECTED'].includes(input.status)) {
      throw Object.assign(new Error('Decisão inválida (APPROVED ou REJECTED).'), { status: 422, code: 'INVALID_DECISION' });
    }
    if (this.pool) {
      try {
        const cur = await this.pool.query('SELECT * FROM analytics.approval_requests WHERE request_id = $1::uuid', [
          requestId,
        ]);
        if (!cur.rows?.length) return null;
        const row = cur.rows[0];
        if (row.status !== 'PENDING') {
          throw Object.assign(new Error('Esta solicitação já foi decidida.'), { status: 409, code: 'ALREADY_DECIDED' });
        }
        if (String(row.requested_by).toLowerCase() === String(input.decidedBy).toLowerCase()) {
          throw Object.assign(new Error('O solicitante não pode aprovar ou rejeitar o próprio pedido (Maker-Checker).'), {
            status: 403,
            code: 'SELF_APPROVAL_FORBIDDEN',
          });
        }
        const upd = await this.pool.query(
          `UPDATE analytics.approval_requests
           SET status = $2, decided_by = $3, decision_note = $4, decided_at = now()
           WHERE request_id = $1::uuid AND status = 'PENDING'
           RETURNING *`,
          [requestId, input.status, input.decidedBy, String(input.note || '').trim().slice(0, 350)],
        );
        const r = upd.rows[0];
        if (!r) {
          throw Object.assign(new Error('Esta solicitação já foi decidida.'), {
            status: 409,
            code: 'ALREADY_DECIDED',
          });
        }
        return {
          request_id: String(r.request_id),
          action_type: String(r.action_type),
          resource_ref: String(r.resource_ref),
          reason: String(r.reason || ''),
          payload: r.payload && typeof r.payload === 'object' ? r.payload : {},
          status: r.status,
          requested_by: String(r.requested_by),
          decided_by: r.decided_by ? String(r.decided_by) : null,
          decision_note: String(r.decision_note || ''),
          created_at: new Date(r.created_at).toISOString(),
          decided_at: r.decided_at ? new Date(r.decided_at).toISOString() : null,
        };
      } catch (err) {
        throw err;
      }
    }
    const existing = this.memRequests.get(requestId);
    if (!existing) return null;
    if (existing.status !== 'PENDING') {
      throw Object.assign(new Error('Esta solicitação já foi decidida.'), { status: 409, code: 'ALREADY_DECIDED' });
    }
    if (existing.requested_by.toLowerCase() === input.decidedBy.toLowerCase()) {
      throw Object.assign(new Error('O solicitante não pode aprovar ou rejeitar o próprio pedido (Maker-Checker).'), {
        status: 403,
        code: 'SELF_APPROVAL_FORBIDDEN',
      });
    }
    existing.status = input.status;
    existing.decided_by = input.decidedBy;
    existing.decision_note = String(input.note || '').trim().slice(0, 350);
    existing.decided_at = new Date().toISOString();
    return existing;
  }
}

export async function checkDistributedRateLimit(
  pool: PgPoolLike | undefined,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<boolean> {
  if (!pool) return true;
  try {
    const res = await pool.query('SELECT analytics.check_rate_limit($1,$2,$3) allowed', [
      bucket,
      maxRequests,
      windowSeconds,
    ]);
    return res.rows?.[0]?.allowed !== false;
  } catch (err) {
    if (isMissingSchema(err)) return true;
    throw err;
  }
}
