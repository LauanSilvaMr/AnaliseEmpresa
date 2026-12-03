import { withAccountParam } from './apiClient';

export type WsConnectionStatus = 'conectado' | 'reconectando' | 'pausado';

export interface WsServerMessage {
  type: 'connected' | 'pong' | 'analytics_event' | 'operational_note' | 'incident_updated' | 'error';
  [key: string]: unknown;
}

export interface RealtimeWsClientHandle {
  send(payload: Record<string, unknown>): boolean;
  close(): void;
}

/**
 * Cliente WebSocket bidirecional em TypeScript para o painel React do Web Analytics.
 */
export function connectAnalyticsWebSocket(options: {
  onStatus: (status: WsConnectionStatus) => void;
  onMessage?: (message: WsServerMessage) => void;
}): RealtimeWsClientHandle {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    options.onStatus('pausado');
    return {
      send: () => false,
      close: () => {},
    };
  }

  let closed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let attempts = 0;

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const connect = () => {
    if (closed) return;
    options.onStatus('reconectando');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const path = withAccountParam('/api/analytics/ws');
    const ws = new WebSocket(`${proto}//${window.location.host}${path}`);
    socket = ws;

    ws.onopen = () => {
      attempts = 0;
      options.onStatus('conectado');
      pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 20000);
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as WsServerMessage;
        options.onMessage?.(parsed);
      } catch {
        // Ignora frames malformados
      }
    };

    ws.onclose = () => {
      clearTimers();
      socket = null;
      if (!closed) {
        options.onStatus('reconectando');
        attempts = Math.min(attempts + 1, 5);
        const delayMs = Math.min(10000, 1000 * attempts);
        reconnectTimer = window.setTimeout(connect, delayMs);
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  };

  connect();

  return {
    send(payload: Record<string, unknown>): boolean {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(payload));
      return true;
    },
    close(): void {
      closed = true;
      clearTimers();
      if (socket) {
        try {
          socket.close();
        } catch {}
        socket = null;
      }
      options.onStatus('pausado');
    },
  };
}
