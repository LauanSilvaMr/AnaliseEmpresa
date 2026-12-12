import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export type DomainArea = 'overview' | 'analyses' | 'ranking' | 'people' | 'portfolio' | 'child' | 'methodology';

export interface DomainActorLike {
  id?: string;
  role?: string;
  activeContext?: { type?: string };
}

export interface DomainInvalidationStatus {
  activeClients: number;
  cursor: number;
  publishedCount: number;
}

const MAX_SEEN_EVENT_IDS = 500;

/**
 * Mapeia eventos de negócio/telemetria para os domínios de dashboard que devem invalidar cache e recarregar via API autorizada.
 */
export function domainsForEventName(eventName: string): DomainArea[] {
  switch (eventName) {
    case 'disec_evaluation_updated':
      return ['analyses', 'ranking', 'portfolio', 'overview'];
    case 'capture_journey_updated':
      return ['analyses', 'overview', 'portfolio'];
    case 'company_movement_recorded':
      return ['overview', 'portfolio', 'ranking', 'analyses'];
    case 'workflow_updated':
      return ['portfolio', 'overview'];
    case 'methodology_updated':
      return ['methodology', 'analyses', 'ranking', 'overview'];
    case 'child_questions_updated':
      return ['child'];
    case 'people_access_updated':
      return ['people', 'overview'];
    case 'company_registration_submitted':
    case 'child_opportunity_updated':
      return ['child', 'overview', 'analyses'];
    case 'auth_login_succeeded':
    case 'auth_login_failed':
      return ['people'];
    default:
      return [];
  }
}

/**
 * Canal SSE dedicado (/api/events/stream) para invalidação seletiva dos painéis do ADTIS.
 * Emite apenas metadados (eventName e domínios afetados) — sem dados empresariais ou PII; cada painel lê
 * seus dados exclusivamente pelas suas APIs autenticadas e sujeitas a RLS.
 */
export class DomainRealtimeStream {
  private readonly clients = new Map<
    string,
    { res: ServerResponse; heartbeatTimer: ReturnType<typeof setInterval> }
  >();
  private readonly seenOrder: string[] = [];
  private readonly seenSet = new Set<string>();
  private cursor = 0;
  private publishedCount = 0;

  public handleStream(req: IncomingMessage, res: ServerResponse, actor?: DomainActorLike): void {
    const clientId = crypto.randomUUID();

    req.setTimeout?.(0);
    res.setTimeout?.(0);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    res.write(`id: ${this.cursor}\n`);
    res.write(`event: connected\n`);
    res.write(
      `data: ${JSON.stringify({
        cursor: this.cursor,
        serverTime: new Date().toISOString(),
        actorId: actor?.id ?? null,
      })}\n\n`,
    );

    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`event: heartbeat\n`);
        res.write(
          `data: ${JSON.stringify({ cursor: this.cursor, serverTime: new Date().toISOString() })}\n\n`,
        );
      } catch {
        clearInterval(heartbeatTimer);
        this.clients.delete(clientId);
      }
    }, 25000);
    heartbeatTimer.unref?.();

    this.clients.set(clientId, { res, heartbeatTimer });

    req.on('close', () => {
      clearInterval(heartbeatTimer);
      this.clients.delete(clientId);
    });
  }

  public publishInvalidation(input: {
    eventId: string;
    eventName: string;
    occurredAt?: string;
  }): boolean {
    const domains = domainsForEventName(input.eventName);
    if (domains.length === 0) return false;
    if (!input.eventId || this.seenSet.has(input.eventId)) return false;

    this.seenSet.add(input.eventId);
    this.seenOrder.push(input.eventId);
    if (this.seenOrder.length > MAX_SEEN_EVENT_IDS) {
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
      occurredAt: input.occurredAt || new Date().toISOString(),
    });

    const frame = `id: ${this.cursor}\nevent: domain_invalidation\ndata: ${payload}\n\n`;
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

  public getStatus(): DomainInvalidationStatus {
    return {
      activeClients: this.clients.size,
      cursor: this.cursor,
      publishedCount: this.publishedCount,
    };
  }

  public close(): void {
    for (const client of this.clients.values()) {
      clearInterval(client.heartbeatTimer);
      try {
        client.res.end();
      } catch {}
    }
    this.clients.clear();
  }
}
