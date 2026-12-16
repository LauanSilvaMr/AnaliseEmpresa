import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { AnalyticsEventEnvelope } from '../../shared/analyticsTypes.ts';
import type { AnalyticsStore } from './analyticsStore.ts';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME_BYTES = 64 * 1024;

export interface WsActorLike {
  id?: string;
  name?: string;
  login?: string;
  email?: string;
}

export interface WsHubStatus {
  enabled: boolean;
  path: '/api/analytics/ws';
  activeConnections: number;
  messagesReceived: number;
  messagesBroadcast: number;
}

interface ConnectedClient {
  id: string;
  socket: Duplex;
  actorEmail: string;
  actorId?: string;
  buffer: Buffer;
}

function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function tryDecodeFrame(buf: Buffer): {
  opcode: number;
  payload: Buffer;
  consumed: number;
} | null {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let payloadLen = buf[1] & 0x7f;
  let offset = 2;

  if (payloadLen === 126) {
    if (buf.length < offset + 2) return null;
    payloadLen = buf.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLen === 127) {
    if (buf.length < offset + 8) return null;
    const big = buf.readBigUInt64BE(offset);
    if (big > BigInt(MAX_FRAME_BYTES)) {
      throw Object.assign(new Error('Frame exceeds limit'), { closeCode: 1009 });
    }
    payloadLen = Number(big);
    offset += 8;
  }

  if (payloadLen > MAX_FRAME_BYTES) {
    throw Object.assign(new Error('Frame exceeds limit'), { closeCode: 1009 });
  }

  const maskLen = masked ? 4 : 0;
  if (buf.length < offset + maskLen + payloadLen) return null;

  let maskKey: Buffer | null = null;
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
    consumed: offset + payloadLen,
  };
}

/**
 * Hub WebSocket RFC 6455 bidirecional em TypeScript puro para comunicação em tempo real
 * entre o servidor ADTIS e os dashboards React autenticados.
 */
export class RealtimeWsHub {
  private readonly store: AnalyticsStore;
  private readonly onPersistEvent?: (event: AnalyticsEventEnvelope) => void;
  private readonly clients = new Map<string, ConnectedClient>();
  private messagesReceived = 0;
  private messagesBroadcast = 0;

  constructor(
    store: AnalyticsStore,
    onPersistEvent?: (event: AnalyticsEventEnvelope) => void,
  ) {
    this.store = store;
    this.onPersistEvent = onPersistEvent;
  }

  public handleUpgrade(
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    actor?: WsActorLike,
  ): void {
    const rawKey = req.headers['sec-websocket-key'];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    if (!key || typeof key !== 'string' || !key.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(key.trim() + WS_GUID).digest('base64');
    const clientId = `ws_${crypto.randomUUID().slice(0, 12)}`;
    const actorEmail = actor?.login || actor?.email || actor?.id || 'superadmin@adtis.org.br';

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n'),
    );

    const client: ConnectedClient = {
      id: clientId,
      socket,
      actorEmail,
      actorId: actor?.id,
      buffer: Buffer.alloc(0),
    };
    this.clients.set(clientId, client);

    const cleanup = () => {
      this.clients.delete(clientId);
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
    socket.on('end', cleanup);
    socket.on('data', (chunk: Buffer) => {
      this.handleData(client, chunk);
    });

    this.sendToClient(client, {
      type: 'connected',
      clientId,
      actorEmail,
      serverTime: new Date().toISOString(),
      activeConnections: this.clients.size,
    });

    if (head && head.length > 0) {
      this.handleData(client, head);
    }
  }

  private sendToClient(client: ConnectedClient, payload: unknown): boolean {
    if (client.socket.destroyed || !client.socket.writable) {
      this.clients.delete(client.id);
      return false;
    }
    try {
      const json = Buffer.from(JSON.stringify(payload), 'utf8');
      client.socket.write(encodeWsFrame(0x1, json));
      return true;
    } catch {
      this.clients.delete(client.id);
      try {
        client.socket.destroy();
      } catch {}
      return false;
    }
  }

  private handleData(client: ConnectedClient, chunk: Buffer): void {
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

        if (frame.opcode === 0x8) {
          this.closeClient(client, 1000);
          return;
        }
        if (frame.opcode === 0x9) {
          if (!client.socket.destroyed && client.socket.writable) {
            client.socket.write(encodeWsFrame(0x0a, frame.payload));
          }
          continue;
        }
        if (frame.opcode === 0x0a) {
          continue;
        }
        if (frame.opcode === 0x1) {
          this.handleTextMessage(client, frame.payload.toString('utf8'));
        }
      }
    } catch (err: any) {
      this.closeClient(client, Number(err?.closeCode) || 1002);
    }
  }

  private handleTextMessage(client: ConnectedClient, rawText: string): void {
    this.messagesReceived += 1;
    let msg: any;
    try {
      msg = JSON.parse(rawText);
    } catch {
      this.sendToClient(client, { type: 'error', code: 'INVALID_JSON', message: 'Mensagem WebSocket inválida.' });
      return;
    }

    if (msg?.type === 'ping') {
      this.sendToClient(client, { type: 'pong', serverTime: new Date().toISOString() });
      return;
    }

    if (msg?.type === 'operational_note') {
      const cleanMessage = String(msg.message || '').trim().slice(0, 280);
      if (!cleanMessage) {
        this.sendToClient(client, { type: 'error', code: 'EMPTY_NOTE', message: 'Nota operacional vazia.' });
        return;
      }
      const incidentId = msg.incidentId ? String(msg.incidentId).slice(0, 64) : undefined;
      const occurredAt = new Date().toISOString();
      const result = this.store.ingestEvent({
        event_id: `ws_${crypto.randomUUID()}`,
        event_name: 'operational_note',
        occurred_at: occurredAt,
        system: 'adtis_v4_analytics',
        service: 'adtis-ws-hub',
        environment: process.env.NODE_ENV === 'production' ? 'production' : 'staging',
        session_id: client.id,
        user_id: client.actorId,
        page_id: '/analytics/ws',
        origin: 'real_telemetry',
        properties: {
          note: cleanMessage,
          ...(incidentId ? { error_signature: incidentId } : {}),
        },
      });
      if (result.accepted && !result.deduplicated && result.event) {
        this.onPersistEvent?.(result.event);
      }
      this.broadcast({
        type: 'operational_note',
        actorEmail: client.actorEmail,
        message: cleanMessage,
        incidentId,
        occurredAt,
      });
      return;
    }

    if (msg?.type === 'ack_incident') {
      const incidentId = String(msg.incidentId || '').trim().slice(0, 64);
      if (!incidentId) return;
      const updated = this.store.updateIncidentStatus(incidentId, 'reconhecido', client.actorEmail);
      if (updated) {
        this.broadcast({
          type: 'incident_updated',
          incident: updated,
        });
      } else {
        this.sendToClient(client, { type: 'error', code: 'INCIDENT_NOT_FOUND', message: 'Incidente não encontrado.' });
      }
    }
  }

  private closeClient(client: ConnectedClient, code = 1000): void {
    this.clients.delete(client.id);
    if (!client.socket.destroyed) {
      try {
        const buf = Buffer.alloc(2);
        buf.writeUInt16BE(code, 0);
        client.socket.end(encodeWsFrame(0x8, buf));
      } catch {
        try {
          client.socket.destroy();
        } catch {}
      }
    }
  }

  public broadcast(payload: unknown): number {
    if (this.clients.size === 0) return 0;
    const frame = encodeWsFrame(0x1, Buffer.from(JSON.stringify(payload), 'utf8'));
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

  public getStatus(): WsHubStatus {
    return {
      enabled: true,
      path: '/api/analytics/ws',
      activeConnections: this.clients.size,
      messagesReceived: this.messagesReceived,
      messagesBroadcast: this.messagesBroadcast,
    };
  }

  public close(): void {
    for (const client of Array.from(this.clients.values())) {
      this.closeClient(client, 1001);
    }
    this.clients.clear();
  }
}
