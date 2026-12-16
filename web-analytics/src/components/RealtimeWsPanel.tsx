import { useState, type FormEvent } from 'react';
import { Activity, AlertCircle, CheckCircle2, Radio, Send } from 'lucide-react';
import type { IncidentRecord, OverviewSnapshot } from '../../../shared/analyticsTypes';
import type { WsConnectionStatus, WsServerMessage } from '../utils/realtimeWsClient';

interface RealtimeWsPanelProps {
  wsStatus: WsConnectionStatus;
  wsFeed: WsServerMessage[];
  openIncidents: IncidentRecord[];
  transportStatus?: OverviewSnapshot['realtime_transport'];
  telemetrySummary?: OverviewSnapshot['telemetry_summary'];
  onSendNote: (message: string) => boolean;
  onAckIncident: (incidentId: string) => boolean;
}

export function RealtimeWsPanel({
  wsStatus,
  wsFeed,
  openIncidents,
  transportStatus,
  telemetrySummary,
  onSendNote,
  onAckIncident,
}: RealtimeWsPanelProps) {
  const [noteInput, setNoteInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = noteInput.trim();
    if (!text) return;
    const sent = onSendNote(text);
    if (sent) {
      setNoteInput('');
      setFeedback('Nota enviada por WebSocket em tempo real.');
      window.setTimeout(() => setFeedback(null), 2500);
    } else {
      setFeedback('WebSocket ainda reconectando. Tente novamente em instantes.');
    }
  };

  return (
    <section
      aria-label="Canal Bidirecional WebSocket e OpenTelemetry"
      className="mb-4 bg-white border border-[#E1EAE6] rounded-lg p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E1EAE6] pb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0D2925]">
          <Radio className="w-4 h-4 text-[#14574B]" aria-hidden="true" />
          <span>Tempo Real (TypeScript · PostgreSQL LISTEN/NOTIFY · SSE · WebSocket · OpenTelemetry)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#4A6560]">
          <span className="px-2 py-0.5 rounded bg-[#F1F5F3] border border-[#E1EAE6]">
            WS: <strong className="text-[#0D2925]">{wsStatus}</strong>
          </span>
          <span className="px-2 py-0.5 rounded bg-[#F1F5F3] border border-[#E1EAE6]">
            PG:{' '}
            <strong className="text-[#0D2925]">
              {transportStatus?.mode === 'postgres_listen_notify' ? 'LISTEN ativo' : 'memória'}
            </strong>
          </span>
          <span className="px-2 py-0.5 rounded bg-[#F1F5F3] border border-[#E1EAE6]">
            Redis:{' '}
            <strong className="text-[#0D2925]">
              {transportStatus?.eventBus?.redisStreamsStatus === 'connected'
                ? 'Streams conectado'
                : transportStatus?.eventBus?.redisStreamsStatus === 'configured_disconnected'
                  ? 'configurado'
                  : 'pronto p/ escala'}
            </strong>
          </span>
          <span className="px-2 py-0.5 rounded bg-[#F1F5F3] border border-[#E1EAE6]">
            Spans OTel: <strong className="text-[#0D2925]">{telemetrySummary?.totalSpans ?? 0}</strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor="ws-op-note" className="block text-[11px] font-semibold uppercase tracking-wide text-[#4A6560]">
            Nota Operacional ao Vivo (WebSocket)
          </label>
          <div className="flex gap-1.5">
            <input
              id="ws-op-note"
              type="text"
              maxLength={280}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Registrar ocorrência ou aviso em tempo real..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
            />
            <button
              type="submit"
              disabled={!noteInput.trim()}
              className="px-2.5 py-1.5 text-xs font-semibold bg-[#14574B] hover:bg-[#0E3A34] disabled:opacity-50 text-white rounded-md inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enviar</span>
            </button>
          </div>
          {feedback && <p className="text-[11px] text-[#14574B]">{feedback}</p>}
          {openIncidents.length > 0 && (
            <div className="pt-1 space-y-1">
              <div className="text-[11px] font-semibold text-[#B45309] flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reconhecimento rápido via WebSocket ({openIncidents.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {openIncidents.slice(0, 3).map((inc) => (
                  <button
                    key={inc.incident_id}
                    type="button"
                    onClick={() => onAckIncident(inc.incident_id)}
                    className="px-2 py-1 text-[11px] bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    <span className="truncate max-w-[180px]">{inc.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4A6560] flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
            <span>Feed Push WebSocket ({wsFeed.length})</span>
          </div>
          <div className="max-h-24 overflow-y-auto bg-[#F1F5F3] border border-[#E1EAE6] rounded-md p-2 space-y-1 text-[11px] font-mono">
            {wsFeed.length === 0 ? (
              <div className="text-[#4A6560]">Aguardando mensagens do canal /api/analytics/ws...</div>
            ) : (
              wsFeed.slice(0, 6).map((item, idx) => (
                <div key={idx} className="truncate text-[#0D2925]">
                  <span className="text-[#14574B] font-semibold">[{item.type}]</span>{' '}
                  {item.type === 'operational_note'
                    ? `${String(item.actorEmail || '')}: ${String(item.message || '')}`
                    : item.type === 'analytics_event'
                      ? `${String((item.event as any)?.event_name || '')} (${String((item.event as any)?.page_id || '/')})`
                      : item.type === 'incident_updated'
                        ? `Incidente ${(item.incident as any)?.incident_id || ''} -> ${(item.incident as any)?.status || ''}`
                        : `Sessão ${String(item.clientId || '')}`}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4A6560]">
            Spans Recentes (W3C traceparent · {telemetrySummary?.exporterMode || 'local_ring_buffer'})
          </div>
          <div className="max-h-24 overflow-y-auto bg-[#F1F5F3] border border-[#E1EAE6] rounded-md p-2 space-y-1 text-[11px] font-mono">
            {!telemetrySummary?.recentSpans?.length ? (
              <div className="text-[#4A6560]">Nenhum span HTTP registrado nesta janela ainda.</div>
            ) : (
              telemetrySummary.recentSpans.slice(0, 5).map((sp) => (
                <div key={sp.spanId} className="flex items-center justify-between gap-2 text-[#0D2925]">
                  <span className="truncate">{sp.name}</span>
                  <span className="shrink-0 text-[#4A6560]">
                    {sp.statusCode} · {sp.durationMs}ms
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
