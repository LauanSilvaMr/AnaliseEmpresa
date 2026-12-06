import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { DashboardWidgetConfig, IncidentStatus, MetricDefinition, OverviewSnapshot, PeriodOption, SavedDashboardView, SystemId, TimezoneOption } from '../../../../shared/analyticsTypes';
import { adtisAnalytics } from '../../sdk/adtisAnalytics';
import { withAccountParam } from '../../utils/apiClient';
import { useModuleFetch } from '../shared/useModuleFetch';
import { formatTimestamp } from '../../utils/formatters';
import { connectAnalyticsWebSocket, type RealtimeWsClientHandle, type WsConnectionStatus, type WsServerMessage } from '../../utils/realtimeWsClient';
import { RealtimeWsPanel } from '../../components/RealtimeWsPanel';
import { UnifiedDashboard16 } from '../../components/UnifiedDashboard16';

const DEFAULT_WIDGETS_FALLBACK: DashboardWidgetConfig[] = [
  { id: 'sec_01', title: '01. Visão Global Executiva', category: 'trafego', visible: true, colSpan: 2, order: 1 },
  { id: 'sec_02', title: '02. Tráfego, Visitantes e Picos', category: 'trafego', visible: true, colSpan: 2, order: 2 },
  { id: 'sec_03', title: '03. Sessões ao Vivo', category: 'trafego', visible: true, colSpan: 1, order: 3 },
  { id: 'sec_04', title: '04. Geolocalização e Mapas', category: 'trafego', visible: true, colSpan: 1, order: 4 },
  { id: 'sec_05', title: '05. Analytics de Produto e Fluxos', category: 'produto', visible: true, colSpan: 2, order: 5 },
  { id: 'sec_06', title: '06. Funis, Jornadas e Coortes', category: 'produto', visible: true, colSpan: 2, order: 6 },
  { id: 'sec_07', title: '07. Experiência do Usuário (UX)', category: 'produto', visible: true, colSpan: 2, order: 7 },
  { id: 'sec_08', title: '08. Saúde de APIs e Endpoints', category: 'saude', visible: true, colSpan: 2, order: 8 },
  { id: 'sec_09', title: '09. Infraestrutura e Dados', category: 'saude', visible: true, colSpan: 2, order: 9 },
  { id: 'sec_10', title: '10. Erros e Incidentes', category: 'saude', visible: true, colSpan: 2, order: 10 },
  { id: 'sec_11', title: '11. Central Global de Logs', category: 'operacoes', visible: true, colSpan: 1, order: 11 },
  { id: 'sec_12', title: '12. Segurança e RBAC', category: 'operacoes', visible: true, colSpan: 1, order: 12 },
  { id: 'sec_13', title: '13. Central de Operações', category: 'operacoes', visible: true, colSpan: 1, order: 13 },
  { id: 'sec_14', title: '14. Relatórios e Agendamentos', category: 'operacoes', visible: true, colSpan: 1, order: 14 },
  { id: 'sec_15', title: '15. Personalização e Regras', category: 'operacoes', visible: true, colSpan: 1, order: 15 },
  { id: 'sec_16', title: '16. Inteligência (Depois)', category: 'operacoes', visible: true, colSpan: 1, order: 16 },
];

export default function GlobalAnalyticsPage({ session }: { session: any }) {
  const analyticsFetch = useModuleFetch();
  const snapshotRequest = useRef<AbortController | null>(null);
  const [runtimeError, setRuntimeError] = useState('');
  // Global Filters
  const [systemFilter, setSystemFilter] = useState<SystemId | 'all'>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodOption>('24h');
  const [environmentFilter, setEnvironmentFilter] = useState<'all' | 'production' | 'staging' | 'prototype'>('all');
  const [userTypeFilter, setUserTypeFilter] = useState<'all' | 'autenticado' | 'anonimo'>('all');
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'desktop' | 'mobile' | 'tablet'>('all');
  const [timezone, setTimezone] = useState<TimezoneOption>('America/Fortaleza');
  const [comparePrevious, setComparePrevious] = useState(false);
  const [includePrototype, setIncludePrototype] = useState(false);

  // Realtime SSE + WebSocket state
  const [snapshot, setSnapshot] = useState<OverviewSnapshot | null>(null);
  const [sseStatus, setSseStatus] = useState<'conectado' | 'reconectando' | 'pausado'>('reconectando');
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('reconectando');
  const [wsFeed, setWsFeed] = useState<WsServerMessage[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const wsClientRef = useRef<RealtimeWsClientHandle | null>(null);
  const [lastUpdateAt, setLastUpdateAt] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [protoAutoStream, setProtoAutoStream] = useState(false);

  // Customization & Metadata
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() => {
    try {
      const saved = localStorage.getItem('adtis_v4_widgets');
      if (saved) {
        const parsed = JSON.parse(saved) as DashboardWidgetConfig[];
        if (Array.isArray(parsed) && parsed.length === 16 && new Set(parsed.map(w => w.id)).size === 16 && parsed.every(w => DEFAULT_WIDGETS_FALLBACK.some(item => item.id === w.id))) {
          return parsed;
        }
      }
      return DEFAULT_WIDGETS_FALLBACK;
    } catch {
      return DEFAULT_WIDGETS_FALLBACK;
    }
  });
  const [savedViews, setSavedViews] = useState<SavedDashboardView[]>([]);
  const [defaultWidgets, setDefaultWidgets] = useState<DashboardWidgetConfig[]>(DEFAULT_WIDGETS_FALLBACK);
  const [metricDefinitions, setMetricDefinitions] = useState<MetricDefinition[]>([]);

  const eventSourceRef = useRef<EventSource | null>(null);
  const lastCursorRef = useRef<number>(0);



  useEffect(() => {
    adtisAnalytics.init(session?.login || session?.actor?.id);
    adtisAnalytics.trackPage('/web-analytics', 'global_analytics');
    return () => adtisAnalytics.dispose();
  }, [session]);
  // Load metric definitions & saved views
  useEffect(() => {
    
    const controller = new AbortController();
    analyticsFetch('/api/analytics/metrics-definitions', { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error('Não foi possível consultar as definições e visões (HTTP ' + r.status + ').'); return r.json(); })
      .then((d) => setMetricDefinitions(d.definitions || []))
      .catch(error => { if (!controller.signal.aborted) setRuntimeError(error.message); });

    analyticsFetch('/api/analytics/views', { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error('Não foi possível consultar as definições e visões (HTTP ' + r.status + ').'); return r.json(); })
      .then((d) => {
        if (d.views) setSavedViews(d.views);
        if (d.default_widgets) setDefaultWidgets(d.default_widgets);
      })
      .catch(error => { if (!controller.signal.aborted) setRuntimeError(error.message); });
    return () => controller.abort();
  }, [session, analyticsFetch]);

  // Persist layout changes locally
  const handleUpdateWidgets = (next: DashboardWidgetConfig[]) => {
    setWidgets(next);
    try {
      localStorage.setItem('adtis_v4_widgets', JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const fetchSnapshotOnce = useCallback(async () => {
    snapshotRequest.current?.abort();
    const controller = new AbortController();
    snapshotRequest.current = controller;
    const params = new URLSearchParams({
      system: systemFilter, period: periodFilter, environment: environmentFilter,
      userType: userTypeFilter, device: deviceFilter, includePrototype: String(includePrototype),
    });
    try {
      const res = await analyticsFetch(`/api/analytics/overview?${params}`, { signal: controller.signal });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) { setIsPaused(true); setSnapshot(null); }
        throw new Error(res.status === 401 ? 'Sessão expirada. Entre novamente no ADTIS.'
          : res.status === 403 ? 'Você não possui mais acesso a Web Analytics Global.' : 'Não foi possível atualizar as métricas.');
      }
      const data: OverviewSnapshot = await res.json();
      if (controller.signal.aborted) return;
      setSnapshot(data);
      lastCursorRef.current = data.cursor;
      setLastUpdateAt(new Date().toISOString());
      setIsStale(false);
      setRuntimeError('');
    } catch (error: any) {
      if (!controller.signal.aborted && error.name !== 'AbortError') setRuntimeError(error.message);
    }
  }, [analyticsFetch, systemFilter, periodFilter, environmentFilter, userTypeFilter, deviceFilter, includePrototype]);

  // Manage Real SSE Connection
  useEffect(() => {
    

    if (isPaused) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setSseStatus('pausado');
      return;
    }

    const params = new URLSearchParams({
      system: systemFilter,
      period: periodFilter,
      environment: environmentFilter,
      userType: userTypeFilter,
      device: deviceFilter,
      includePrototype: String(includePrototype),
      cursor: String(lastCursorRef.current),
    });

    const es = new EventSource(withAccountParam(`/api/analytics/stream?${params.toString()}`));
    eventSourceRef.current = es;
    setSseStatus('reconectando');

    es.addEventListener('snapshot', (ev) => {
      try {
        const data: OverviewSnapshot = JSON.parse((ev as MessageEvent).data);
        setSnapshot(data);
        lastCursorRef.current = data.cursor;
        setSseStatus('conectado');
        setLastUpdateAt(new Date().toISOString());
        setIsStale(false);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('heartbeat', () => {
      setSseStatus('conectado');
      setLastUpdateAt(new Date().toISOString());
      setIsStale(false);
    });

    es.onerror = () => {
      setSseStatus('reconectando');
      void fetchSnapshotOnce();
    };

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [session, isPaused, systemFilter, periodFilter, environmentFilter, userTypeFilter, deviceFilter, includePrototype, fetchSnapshotOnce]);

  // Manage Real Bidirectional WebSocket Connection
  useEffect(() => {
    
    if (isPaused) {
      wsClientRef.current = null;
      setWsStatus('pausado');
      return;
    }
    const handle = connectAnalyticsWebSocket({
      onStatus: setWsStatus,
      onMessage: (msg) => {
        if (
          msg.type === 'connected' ||
          msg.type === 'analytics_event' ||
          msg.type === 'incident_updated' ||
          msg.type === 'operational_note'
        ) {
          setWsFeed((prev) => [msg, ...prev].slice(0, 20));
          setLastUpdateAt(new Date().toISOString());
          setIsStale(false);
        }
      },
    });
    wsClientRef.current = handle;
    return () => {
      wsClientRef.current = null;
      handle.close();
    };
  }, [session, isPaused]);

  // Stale data detector (>16s without SSE snapshot/heartbeat)
  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      if (lastUpdateAt && Date.now() - Date.parse(lastUpdateAt) > 16000) {
        setIsStale(true);
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [session, isPaused, lastUpdateAt]);

  // Continuous Prototype Traffic Pulse (when explicitly toggled by Super Admin)
  useEffect(() => {
    if (!protoAutoStream) return;
    const timer = window.setInterval(() => {
      analyticsFetch('/api/analytics/prototype/pulse', { method: 'POST' }).then(response => {
        if (!response.ok) { setProtoAutoStream(false); setRuntimeError('Não foi possível gerar o pulso demonstrativo.'); }
      }).catch(error => { if (error.name !== 'AbortError') setRuntimeError('Falha de rede no pulso demonstrativo.'); });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [session, protoAutoStream]);

  const handleSeedPrototype = async () => {
    try {
      const response = await analyticsFetch('/api/analytics/prototype/seed', { method: 'POST' });
      if (!response.ok) throw new Error('Não foi possível gerar os dados demonstrativos.');
      setIncludePrototype(true);
      await fetchSnapshotOnce();
    } catch (error: any) { if (error.name !== 'AbortError') setRuntimeError(error.message); }
  };

  const handleClearPrototype = async () => {
    
    setProtoAutoStream(false);
    try {
      const response = await analyticsFetch('/api/analytics/prototype', { method: 'DELETE' });
      if (!response.ok) throw new Error('Não foi possível limpar os dados demonstrativos.');
      await fetchSnapshotOnce();
    } catch (error: any) { if (error.name !== 'AbortError') setRuntimeError(error.message); }
  };

  const handleUpdateIncidentStatus = async (incidentId: string, status: IncidentStatus) => {
    
    try {
    const response = await analyticsFetch(`/api/analytics/incidents/${encodeURIComponent(incidentId)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    if (!response.ok) throw new Error('Não foi possível atualizar o incidente.');
    await fetchSnapshotOnce();
    } catch (error: any) { if (error.name !== 'AbortError') setRuntimeError(error.message); }
  };


  return <main data-dashboard="analytics" className="min-h-screen bg-[#F1F5F3] text-[#0D2925]">
    {runtimeError && <p role="alert" className="p-4 text-red-800">{runtimeError}</p>}
          {/* Global Filters + Live Telemetry + Prototype Controls Bar */}
          <div className="bg-white border-b border-[#E1EAE6] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-[#4A6560] mr-1">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
                <span className="font-semibold text-[#0D2925]">Web Analytics Global</span>
              </div>

              <select
                value={systemFilter}
                onChange={(e) => {
                  const val = e.target.value as SystemId | 'all';
                  setSystemFilter(val);
                  adtisAnalytics.track('filter_apply', '/web-analytics', { filter_name: 'system', filter_value: val });
                }}
                aria-label="Filtrar sistema monitorado"
                className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
              >
                <option value="all">Sistema: Todos (3 + Console)</option>
                <option value="adtis_principal">ADTIS Principal</option>
                <option value="sistema_filho">Sistema Filho</option>
                <option value="portal_empresa">Portal Empresa</option>
                <option value="adtis_v4_analytics">ADTIS V4 Console (Real)</option>
              </select>

              <select
                value={periodFilter}
                onChange={(e) => {
                  const val = e.target.value as PeriodOption;
                  setPeriodFilter(val);
                  adtisAnalytics.track('filter_apply', '/web-analytics', { filter_name: 'period', filter_value: val });
                }}
                aria-label="Filtrar período"
                className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
              >
                <option value="15m">Últimos 15 min</option>
                <option value="1h">Última 1 hora</option>
                <option value="24h">Últimas 24 horas</option>
                <option value="7d">Últimos 7 dias</option>
                <option value="30d">Últimos 30 dias</option>
              </select>

              <select
                value={environmentFilter}
                onChange={(e) => setEnvironmentFilter(e.target.value as typeof environmentFilter)}
                aria-label="Filtrar ambiente"
                className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
              >
                <option value="all">Ambiente: Todos</option>
                <option value="production">Produção</option>
                <option value="staging">Homologação</option>
                <option value="prototype">Protótipo</option>
              </select>

              <select
                value={userTypeFilter}
                onChange={(e) => setUserTypeFilter(e.target.value as typeof userTypeFilter)}
                aria-label="Filtrar tipo de usuário"
                className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
              >
                <option value="all">Usuário: Todos</option>
                <option value="autenticado">Autenticados</option>
                <option value="anonimo">Anônimos</option>
              </select>

              <select
                value={deviceFilter}
                onChange={(e) => setDeviceFilter(e.target.value as typeof deviceFilter)}
                aria-label="Filtrar dispositivo"
                className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
              >
                <option value="all">Dispositivo: Todos</option>
                <option value="desktop">Desktop</option>
                <option value="mobile">Mobile</option>
                <option value="tablet">Tablet</option>
              </select>

              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value as TimezoneOption)}
                aria-label="Fuso horário da interface"
                className="px-2.5 py-1.5 text-xs bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-[#0D2925]"
              >
                <option value="America/Fortaleza">Fuso: America/Fortaleza</option>
                <option value="UTC">Fuso: UTC</option>
              </select>

              <label className="flex items-center gap-1.5 text-xs text-[#0D2925] px-2 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={comparePrevious}
                  onChange={(e) => setComparePrevious(e.target.checked)}
                  className="accent-[#14574B]"
                />
                <span>Comparar período</span>
              </label>
            </div>

            {/* Live Connection Status + Pause/Resume */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    sseStatus === 'conectado'
                      ? 'bg-[#16A34A]'
                      : sseStatus === 'pausado'
                        ? 'bg-[#4A6560]'
                        : 'bg-[#D97706]'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-medium text-[#0D2925]">
                  {sseStatus === 'conectado'
                    ? 'SSE Conectado'
                    : sseStatus === 'pausado'
                      ? 'Stream Pausado'
                      : 'Reconectando SSE'}
                </span>
                <span className="font-mono text-[#4A6560]">
                  · WS {wsStatus === 'conectado' ? 'OK' : wsStatus === 'pausado' ? 'Pausado' : '...'}
                  {snapshot?.realtime_transport?.mode === 'postgres_listen_notify' ? ' · PG LISTEN' : ''}
                </span>
                {lastUpdateAt && (
                  <span className="font-mono tabular-nums text-[#4A6560]">
                    · {formatTimestamp(lastUpdateAt, timezone)}
                  </span>
                )}
                {isStale && (
                  <span className="font-semibold text-[#B45309]">· Dados obsoletos</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsPaused(!isPaused)}
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] rounded-md flex items-center gap-1.5 whitespace-nowrap"
              >
                {isPaused ? <Play className="w-3.5 h-3.5 text-[#14574B]" /> : <Pause className="w-3.5 h-3.5 text-[#14574B]" />}
                <span>{isPaused ? 'Retomar' : 'Pausar'}</span>
              </button>
            </div>
          </div>

          {/* Clearly-Labeled Prototype Separation Bar */}
          <div className="bg-[#F1F5F3] border-b border-[#E1EAE6] px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[#0D2925]">
              <Sparkles className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
              <span className="font-semibold">Origem dos dados:</span>
              <span className="text-[#4A6560]">
                Reais capturados: <strong className="font-mono tabular-nums text-[#0D2925]">{snapshot?.counts.real_events ?? 0}</strong>
                {' · '}
                Simulados (Protótipo): <strong className="font-mono tabular-nums text-[#14574B]">{snapshot?.counts.prototype_events ?? 0}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-[#0D2925] cursor-pointer mr-1">
                <input
                  type="checkbox"
                  checked={includePrototype}
                  onChange={(e) => setIncludePrototype(e.target.checked)}
                  className="accent-[#14574B]"
                />
                <span>Exibir dados de protótipo</span>
              </label>
              <button
                type="button"
                onClick={handleSeedPrototype}
                className="px-2.5 py-1 text-xs font-medium bg-white border border-[#E1EAE6] hover:border-[#14574B] text-[#14574B] rounded-md whitespace-nowrap"
              >
                Gerar Carga Protótipo (3 Sistemas)
              </button>
              <button
                type="button"
                onClick={() => setProtoAutoStream(!protoAutoStream)}
                className={`px-2.5 py-1 text-xs font-medium border rounded-md whitespace-nowrap ${
                  protoAutoStream
                    ? 'bg-[#14574B] text-white border-[#14574B]'
                    : 'bg-white text-[#0D2925] border-[#E1EAE6]'
                }`}
              >
                {protoAutoStream ? 'Stream Protótipo: Ativo' : 'Stream Protótipo: Desligado'}
              </button>
              {snapshot?.has_prototype_data && (
                <button
                  type="button"
                  onClick={handleClearPrototype}
                  className="px-2.5 py-1 text-xs font-medium bg-white border border-[#E1EAE6] text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md whitespace-nowrap"
                >
                  Limpar Protótipo
                </button>
              )}
            </div>
          </div>


          {includePrototype && <div role="status" className="mx-4 mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Modo demonstrativo: os dados de protótipo incluídos não representam a operação real.</div>}
          {!includePrototype && snapshot?.counts.real_events === 0 && <div role="status" className="mx-4 mt-3 rounded border border-slate-200 p-3 text-sm">Nenhum dado real capturado neste ambiente. Métricas sem observação aparecem como indisponíveis.</div>}

    <div className="p-4 lg:p-6 w-full max-w-[1720px] mx-auto">
      {!snapshot ? <p role="status">Conectando ao canal SSE de Analytics em tempo real…</p> : <>
                  <RealtimeWsPanel
                    wsStatus={wsStatus}
                    wsFeed={wsFeed}
                    openIncidents={(snapshot.incidents || []).filter((i) => i.status === 'novo')}
                    transportStatus={snapshot.realtime_transport}
                    telemetrySummary={snapshot.telemetry_summary}
                    onSendNote={(message) =>
                      wsClientRef.current?.send({ type: 'operational_note', message }) ?? false
                    }
                    onAckIncident={(incidentId) =>
                      wsClientRef.current?.send({ type: 'ack_incident', incidentId }) ?? false
                    }
                  />
                  <UnifiedDashboard16
                    snapshot={snapshot}
                    timezone={timezone}
                    comparePrevious={comparePrevious}
                    isPaused={isPaused}
                    isStale={isStale}
                    onTogglePause={() => setIsPaused(!isPaused)}
                    onSeedPrototype={handleSeedPrototype}
                    onUpdateIncidentStatus={handleUpdateIncidentStatus}
                    onRefreshSnapshot={fetchSnapshotOnce}
                    metricDefinitions={metricDefinitions}
                    widgets={widgets}
                    savedViews={savedViews}
                    onUpdateWidgets={handleUpdateWidgets}
                    onRestoreDefaultWidgets={() => handleUpdateWidgets(defaultWidgets)}
                    onViewSaved={setSavedViews}
                  />

      </>}
    </div>
  </main>;
}
