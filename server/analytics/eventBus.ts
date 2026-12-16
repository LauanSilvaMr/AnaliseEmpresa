import type { RealtimeTransportStatus } from './pgRealtimeBridge.ts';
import type { RedisStreamsStatus } from './redisStreamsAdapter.ts';

export interface EventBusStatus {
  primaryDriver: 'postgres_listen_notify' | 'memory_fallback';
  redisStreamsStatus: 'connected' | 'configured_disconnected' | 'not_configured_ready_for_scale';
  supportsHorizontalScaleWithRedis: true;
  channel: string;
  redis?: RedisStreamsStatus;
}

export interface RealtimeEventBus {
  readonly mode: 'postgres_listen_notify' | 'memory_fallback';
  getStatus(): EventBusStatus;
}

/**
 * Descritor do barramento de eventos: PostgreSQL LISTEN/NOTIFY como base durável
 * e Redis Streams ativo quando REDIS_URL estiver configurada.
 */
export function createEventBusDescriptor(
  pgStatus: RealtimeTransportStatus,
  redisStatus?: RedisStreamsStatus,
): RealtimeEventBus {
  return {
    mode: pgStatus.mode,
    getStatus(): EventBusStatus {
      let streamState: EventBusStatus['redisStreamsStatus'] = 'not_configured_ready_for_scale';
      if (redisStatus?.configured || process.env.REDIS_URL) {
        streamState = redisStatus?.connected ? 'connected' : 'configured_disconnected';
      }
      return {
        primaryDriver: pgStatus.mode,
        redisStreamsStatus: streamState,
        supportsHorizontalScaleWithRedis: true,
        channel: pgStatus.channel,
        ...(redisStatus ? { redis: redisStatus } : {}),
      };
    },
  };
}
