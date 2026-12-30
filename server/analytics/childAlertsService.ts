import crypto from 'node:crypto';
import type { PgPoolLike } from './pgRealtimeBridge.ts';

export type ChildAlertType = 'DIAGNOSTICO_CONCLUIDO' | 'SOLICITACAO_CONTATO' | 'ABANDONO_DETECTADO';
export type ChildAlertPriority = 'baixa' | 'media' | 'alta' | 'critica';
export type ChildAlertStatus = 'NOVO' | 'LIDO' | 'EM_ATENDIMENTO' | 'RESOLVIDO';

export interface ChildAlertRecord {
  alert_id: string;
  alert_type: ChildAlertType;
  dedup_key: string;
  instance_id: string;
  person_id: string | null;
  organization_name: string | null;
  contact_channel: string | null;
  external_level: string | null;
  priority: ChildAlertPriority;
  status: ChildAlertStatus;
  owner_id: string | null;
  notes: string;
  details: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
  resolved_at: string | null;
  updated_at: string;
}

const VALID_TYPES = new Set<ChildAlertType>([
  'DIAGNOSTICO_CONCLUIDO',
  'SOLICITACAO_CONTATO',
  'ABANDONO_DETECTADO',
]);
const VALID_PRIORITIES = new Set<ChildAlertPriority>(['baixa', 'media', 'alta', 'critica']);
const VALID_STATUSES = new Set<ChildAlertStatus>(['NOVO', 'LIDO', 'EM_ATENDIMENTO', 'RESOLVIDO']);

function isMissingSchema(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000';
}

function mapAlertRow(r: any): ChildAlertRecord {
  return {
    alert_id: String(r.alert_id),
    alert_type: r.alert_type as ChildAlertType,
    dedup_key: String(r.dedup_key),
    instance_id: String(r.instance_id),
    person_id: r.person_id ? String(r.person_id) : null,
    organization_name: r.organization_name ? String(r.organization_name) : null,
    contact_channel: r.contact_channel ? String(r.contact_channel) : null,
    external_level: r.external_level ? String(r.external_level) : null,
    priority: (r.priority || 'media') as ChildAlertPriority,
    status: (r.status || 'NOVO') as ChildAlertStatus,
    owner_id: r.owner_id ? String(r.owner_id) : null,
    notes: String(r.notes || ''),
    details: r.details && typeof r.details === 'object' ? r.details : {},
    created_at: new Date(r.created_at).toISOString(),
    read_at: r.read_at ? new Date(r.read_at).toISOString() : null,
    resolved_at: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

/**
 * Serviço de alertas completos do Sistema Filho (conclusão, contato e abandono)
 * com deduplicação persistente em analytics.child_alerts e fallback em memória quando sem banco.
 */
export class ChildAlertsService {
  private readonly pool?: PgPoolLike;
  private readonly memoryAlerts = new Map<string, ChildAlertRecord>();
  private readonly memoryDedup = new Map<string, string>();

  constructor(pool?: PgPoolLike) {
    this.pool = pool;
  }

  public async createAlert(input: {
    alertType: ChildAlertType;
    dedupKey?: string;
    instanceId: string;
    personId?: string | null;
    organizationName?: string | null;
    contactChannel?: string | null;
    externalLevel?: string | null;
    priority?: ChildAlertPriority;
    notes?: string;
    details?: Record<string, unknown>;
  }): Promise<{ created: boolean; alert: ChildAlertRecord }> {
    if (!VALID_TYPES.has(input.alertType)) {
      throw Object.assign(new Error('Tipo de alerta inválido.'), { status: 400, code: 'INVALID_ALERT_TYPE' });
    }
    const instanceId = String(input.instanceId || '').trim().slice(0, 64);
    if (!instanceId) {
      throw Object.assign(new Error('instanceId é obrigatório.'), { status: 400, code: 'INVALID_INSTANCE_ID' });
    }
    const priority: ChildAlertPriority = input.priority && VALID_PRIORITIES.has(input.priority) ? input.priority : 'media';
    const personId = input.personId ? String(input.personId).slice(0, 64) : null;
    const contactChannel = input.contactChannel ? String(input.contactChannel).slice(0, 40) : null;
    const dedupKey = (
      input.dedupKey ||
      `${input.alertType}:${instanceId}:${personId || 'anon'}:${contactChannel || 'none'}`
    ).slice(0, 180);

    const recordPayload = {
      alertType: input.alertType,
      dedupKey,
      instanceId,
      personId,
      organizationName: input.organizationName ? String(input.organizationName).slice(0, 140) : null,
      contactChannel,
      externalLevel: input.externalLevel ? String(input.externalLevel).slice(0, 80) : null,
      priority,
      notes: String(input.notes || '').slice(0, 500),
      details: input.details ?? {},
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
            JSON.stringify(recordPayload.details),
          ],
        );
        if (ins.rows[0]) {
          return { created: true, alert: mapAlertRow(ins.rows[0]) };
        }
        const existing = await this.pool.query('SELECT * FROM analytics.child_alerts WHERE dedup_key = $1', [
          recordPayload.dedupKey,
        ]);
        if (existing.rows[0]) {
          return { created: false, alert: mapAlertRow(existing.rows[0]) };
        }
      } catch (err: any) {
        throw err;
      }
    }

    const existingId = this.memoryDedup.get(dedupKey);
    if (existingId && this.memoryAlerts.has(existingId)) {
      return { created: false, alert: this.memoryAlerts.get(existingId)! };
    }
    const now = new Date().toISOString();
    const rec: ChildAlertRecord = {
      alert_id: crypto.randomUUID(),
      alert_type: recordPayload.alertType,
      dedup_key: dedupKey,
      instance_id: instanceId,
      person_id: personId,
      organization_name: recordPayload.organizationName,
      contact_channel: contactChannel,
      external_level: recordPayload.externalLevel,
      priority,
      status: 'NOVO',
      owner_id: null,
      notes: recordPayload.notes,
      details: recordPayload.details,
      created_at: now,
      read_at: null,
      resolved_at: null,
      updated_at: now,
    };
    this.memoryAlerts.set(rec.alert_id, rec);
    this.memoryDedup.set(dedupKey, rec.alert_id);
    return { created: true, alert: rec };
  }

  public async listAlerts(filters: {
    type?: ChildAlertType | 'ALL';
    status?: ChildAlertStatus | 'ALL';
    limit?: number;
  } = {}): Promise<ChildAlertRecord[]> {
    const limit = Math.min(200, Math.max(1, Number(filters.limit || 50)));
    if (this.pool) {
      try {
        const clauses: string[] = [];
        const params: unknown[] = [];
        if (filters.type && filters.type !== 'ALL' && VALID_TYPES.has(filters.type)) {
          params.push(filters.type);
          clauses.push(`alert_type = $${params.length}`);
        }
        if (filters.status && filters.status !== 'ALL' && VALID_STATUSES.has(filters.status)) {
          params.push(filters.status);
          clauses.push(`status = $${params.length}`);
        }
        params.push(limit);
        const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const { rows } = await this.pool.query(
          `SELECT * FROM analytics.child_alerts ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
          params,
        );
        return rows.map(mapAlertRow);
      } catch (err: any) {
        throw err;
      }
    }

    return Array.from(this.memoryAlerts.values())
      .filter((a) => (!filters.type || filters.type === 'ALL' || a.alert_type === filters.type))
      .filter((a) => (!filters.status || filters.status === 'ALL' || a.status === filters.status))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, limit);
  }

  public async markRead(alertId: string, actorId?: string): Promise<ChildAlertRecord | null> {
    const cleanId = String(alertId || '').trim();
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
          [cleanId, actorId || null],
        );
        return rows[0] ? mapAlertRow(rows[0]) : null;
      } catch (err: any) {
        if (err?.code === '22P02') return null;
        throw err;
      }
    }

    const mem = this.memoryAlerts.get(cleanId);
    if (!mem) return null;
    if (mem.status === 'NOVO') mem.status = 'LIDO';
    mem.read_at = mem.read_at || new Date().toISOString();
    mem.owner_id = mem.owner_id || actorId || null;
    mem.updated_at = new Date().toISOString();
    return mem;
  }

  public async updateStatus(
    alertId: string,
    patch: { status: ChildAlertStatus; ownerId?: string | null; notes?: string },
  ): Promise<ChildAlertRecord | null> {
    if (!VALID_STATUSES.has(patch.status)) {
      throw Object.assign(new Error('Status de alerta inválido.'), { status: 400, code: 'INVALID_ALERT_STATUS' });
    }
    const cleanId = String(alertId || '').trim();
    if (!cleanId) return null;
    const owner = patch.ownerId ? String(patch.ownerId).slice(0, 120) : null;
    const notes = patch.notes !== undefined ? String(patch.notes).slice(0, 500) : undefined;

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
          [cleanId, patch.status, owner, notes ?? null],
        );
        return rows[0] ? mapAlertRow(rows[0]) : null;
      } catch (err: any) {
        if (err?.code === '22P02') return null;
        throw err;
      }
    }

    const mem = this.memoryAlerts.get(cleanId);
    if (!mem) return null;
    mem.status = patch.status;
    if (owner) mem.owner_id = owner;
    if (notes !== undefined) mem.notes = notes;
    mem.read_at = mem.read_at || new Date().toISOString();
    if (patch.status === 'RESOLVIDO') {
      mem.resolved_at = mem.resolved_at || new Date().toISOString();
    }
    mem.updated_at = new Date().toISOString();
    return mem;
  }

  public async recordChildPacket(packet: {
    instance: string;
    kind: string;
    id?: string;
    payload?: any;
  }): Promise<void> {
    const p = packet.payload;
    if (!p || typeof p !== 'object') return;
    if (packet.kind === 'diagnosticos' && Number(p.etapa ?? p.stage) === 5) {
      const pct = Number(p.resultado?.percentual);
      const priority: ChildAlertPriority = Number.isFinite(pct) && pct < 35 ? 'alta' : 'media';
      await this.createAlert({
        alertType: 'DIAGNOSTICO_CONCLUIDO',
        dedupKey: `DIAGNOSTICO_CONCLUIDO:${packet.instance}:${packet.id || p.id || 'unknown'}`,
        instanceId: packet.instance,
        personId: packet.id || p.id || null,
        organizationName: p.identificacao?.organizacao || null,
        externalLevel: p.resultado?.nivel || null,
        priority,
        notes: 'Diagnóstico concluído na etapa 5 pelo Sistema Filho.',
        details: { percentual: Number.isFinite(pct) ? pct : null },
      });
    } else if (packet.kind === 'eventos') {
      const items = Array.isArray(p) ? p : Array.isArray(p.events) ? p.events : [p];
      for (const ev of items.slice(0, 20)) {
        const action = ev?.metadata?.action || ev?.properties?.action;
        if (action === 'contato_email' || action === 'contato_whatsapp') {
          await this.createAlert({
            alertType: 'SOLICITACAO_CONTATO',
            dedupKey: `SOLICITACAO_CONTATO:${packet.instance}:${ev.event_id || ev.item_id || packet.id || 'ev'}`,
            instanceId: packet.instance,
            personId: ev.person_id || null,
            contactChannel: action === 'contato_whatsapp' ? 'WHATSAPP' : 'EMAIL',
            priority: 'alta',
            notes: `Solicitação de contato originada pelo Sistema Filho (${action}).`,
          });
        }
      }
    }
  }

  /** Sincroniza eventos recentes do Sistema Filho persistidos em analytics.events. */
  public async syncFromCaptacao(): Promise<{ synced: number; source: 'database' | 'memory' }> {
    if (!this.pool) return { synced: 0, source: 'memory' };
    let synced = 0;
    try {
      const { rows } = await this.pool.query(
        `SELECT event_id, event_name, page_id, received_at, properties
         FROM analytics.events
         WHERE system = 'sistema_filho'
           AND received_at >= now() - interval '24 hours'
         ORDER BY received_at DESC
         LIMIT 50`,
      );
      for (const row of rows) {
        if (row.event_name === 'company_registration_submitted') {
          const { created } = await this.createAlert({
            alertType: 'DIAGNOSTICO_CONCLUIDO',
            dedupKey: `SYNC_EVENT:${row.event_id}`,
            instanceId: 'sistema_filho',
            notes: `Submissão registrada em ${row.page_id}.`,
            priority: 'media',
          });
          if (created) synced += 1;
        }
      }
      return { synced, source: 'database' };
    } catch (err: any) {
      throw err;
    }
  }
}
