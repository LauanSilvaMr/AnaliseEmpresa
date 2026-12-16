import net from 'node:net';
import tls from 'node:tls';
import type { AnalyticsEventEnvelope } from '../../shared/analyticsTypes.ts';

export interface RedisStreamsStatus {
  configured: boolean;
  connected: boolean;
  streamKey: string;
  publishedCount: number;
  lastError: string | null;
}

function encodeRespCommand(args: Array<string | number>): Buffer {
  const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const strBuf = Buffer.from(String(arg), 'utf8');
    parts.push(Buffer.from(`$${strBuf.length}\r\n`, 'utf8'), strBuf, Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(parts);
}

/**
 * Adaptador leve RESP2 para Redis Streams em TypeScript puro (sem dependências externas).
 * Opera somente quando REDIS_URL estiver configurada; fora disso reporta configured=false.
 */
export class RedisStreamsAdapter {
  private readonly redisUrl: string | undefined;
  private readonly streamKey: string;
  private socket: net.Socket | tls.TLSSocket | null = null;
  private connectPromise: Promise<boolean> | null = null;
  private connected = false;
  private closed = false;
  private publishedCount = 0;
  private lastError: string | null = null;
  private waiters: Array<{ resolve: (line: string) => void; reject: (err: Error) => void }> = [];
  private readBuf = '';

  constructor(redisUrl = process.env.REDIS_URL, streamKey = 'adtis:analytics:events') {
    const trimmed = typeof redisUrl === 'string' ? redisUrl.trim() : '';
    this.redisUrl = /^rediss?:\/\//i.test(trimmed) ? trimmed : undefined;
    this.streamKey = streamKey;
  }

  public isConfigured(): boolean {
    return Boolean(this.redisUrl);
  }

  private handleSocketData = (chunk: Buffer) => {
    this.readBuf += chunk.toString('utf8');
    while (true) {
      const idx = this.readBuf.indexOf('\r\n');
      if (idx === -1) break;
      const line = this.readBuf.slice(0, idx);
      this.readBuf = this.readBuf.slice(idx + 2);
      // Descarta linhas de bulk string payload caso receba $<n> seguidas do dado
      if (line.startsWith('$') && Number(line.slice(1)) >= 0) {
        continue;
      }
      const waiter = this.waiters.shift();
      if (waiter) {
        if (line.startsWith('-')) {
          waiter.reject(new Error(line.slice(1)));
        } else {
          waiter.resolve(line);
        }
      }
    }
  };

  private sendCommand(args: Array<string | number>): Promise<string> {
    if (!this.socket || !this.connected || this.socket.destroyed) {
      return Promise.reject(new Error('Redis socket indisponível'));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.resolve === resolve);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error('Timeout de resposta Redis'));
      }, 2000);
      timer.unref?.();

      this.waiters.push({
        resolve: (line) => {
          clearTimeout(timer);
          resolve(line);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.socket!.write(encodeRespCommand(args));
    });
  }

  private async ensureConnected(): Promise<boolean> {
    if (!this.redisUrl || this.closed) return false;
    if (this.connected && this.socket && !this.socket.destroyed) return true;
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      let url: URL;
      try {
        url = new URL(this.redisUrl!);
      } catch (err: any) {
        this.lastError = String(err?.message || 'REDIS_URL inválida.');
        return false;
      }

      const useTls = url.protocol === 'rediss:';
      const host = url.hostname || '127.0.0.1';
      const port = Number(url.port || (useTls ? 6380 : 6379));
      const password = url.password ? decodeURIComponent(url.password) : '';
      const username = url.username ? decodeURIComponent(url.username) : '';

      return await new Promise<boolean>((resolve) => {
        const sock = useTls
          ? tls.connect({ host, port, rejectUnauthorized: true })
          : net.connect({ host, port });

        const cleanupWaiters = (errMsg: string) => {
          this.connected = false;
          this.lastError = errMsg;
          while (this.waiters.length > 0) {
            this.waiters.shift()!.reject(new Error(errMsg));
          }
        };

        const timer = setTimeout(() => {
          sock.destroy();
          cleanupWaiters('Timeout ao conectar no Redis.');
          resolve(false);
        }, 2500);
        timer.unref?.();

        sock.once('error', (err) => {
          clearTimeout(timer);
          cleanupWaiters(String(err?.message || 'Falha na conexão Redis.'));
          this.socket = null;
          resolve(false);
        });

        sock.on('close', () => {
          this.connected = false;
          this.socket = null;
        });

        sock.on('data', this.handleSocketData);

        sock.once(useTls ? 'secureConnect' : 'connect', async () => {
          clearTimeout(timer);
          this.socket = sock;
          this.connected = true;
          this.lastError = null;
          try {
            if (password) {
              const authArgs = username ? ['AUTH', username, password] : ['AUTH', password];
              await this.sendCommand(authArgs);
            }
            resolve(true);
          } catch (err: any) {
            cleanupWaiters(String(err?.message || 'Falha AUTH Redis.'));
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

  public async ping(): Promise<boolean> {
    if (!this.redisUrl || this.closed) return false;
    const ok = await this.ensureConnected();
    if (!ok) return false;
    try {
      const resp = await this.sendCommand(['PING']);
      return resp.startsWith('+PONG');
    } catch (err: any) {
      this.lastError = String(err?.message || 'PING Redis falhou.');
      return false;
    }
  }

  public async publishEvent(event: AnalyticsEventEnvelope): Promise<boolean> {
    if (!this.redisUrl || this.closed) return false;
    const ok = await this.ensureConnected();
    if (!ok) return false;
    try {
      await this.sendCommand([
        'XADD',
        this.streamKey,
        'MAXLEN',
        '~',
        '10000',
        '*',
        'event_id',
        event.event_id,
        'event_name',
        event.event_name,
        'system',
        event.system,
        'payload',
        JSON.stringify(event),
      ]);
      this.publishedCount += 1;
      this.lastError = null;
      return true;
    } catch (err: any) {
      this.lastError = String(err?.message || 'XADD Redis Streams falhou.');
      return false;
    }
  }

  public getStatus(): RedisStreamsStatus {
    return {
      configured: this.isConfigured(),
      connected: this.connected,
      streamKey: this.streamKey,
      publishedCount: this.publishedCount,
      lastError: this.lastError,
    };
  }

  public async close(): Promise<void> {
    this.closed = true;
    this.connected = false;
    while (this.waiters.length > 0) {
      this.waiters.shift()!.reject(new Error('Redis adapter fechado'));
    }
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this.socket = null;
  }
}
