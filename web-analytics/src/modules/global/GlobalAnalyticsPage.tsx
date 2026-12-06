import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DashboardWidgetConfig, IncidentStatus, MetricDefinition, OverviewSnapshot, PeriodOption, SavedDashboardView, SystemId, TimezoneOption } from '../../../../shared/analyticsTypes';
import { adtisAnalytics } from '../../sdk/adtisAnalytics';
import { withAccountParam } from '../../utils/apiClient';
import { useModuleFetch } from '../shared/useModuleFetch';
import { connectAnalyticsWebSocket, type RealtimeWsClientHandle, type WsConnectionStatus, type WsServerMessage } from '../../utils/realtimeWsClient';
import { Painel, type FiltrosPainel } from './painel/Painel';
import { rotulosSerie, type ContextoPainel } from './painel/contexto';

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


  const filtros: FiltrosPainel = {
    sistema: systemFilter, periodo: periodFilter, ambiente: environmentFilter, usuario: userTypeFilter,
    dispositivo: deviceFilter, fuso: timezone, comparar: comparePrevious,
  };
  const aoFiltrar = <K extends keyof FiltrosPainel>(chave: K, valor: FiltrosPainel[K]) => {
    switch (chave) {
      case 'sistema': setSystemFilter(valor as SystemId | 'all'); adtisAnalytics.track('filter_apply', '/web-analytics', { filter_name: 'system', filter_value: String(valor) }); break;
      case 'periodo': setPeriodFilter(valor as PeriodOption); adtisAnalytics.track('filter_apply', '/web-analytics', { filter_name: 'period', filter_value: String(valor) }); break;
      case 'ambiente': setEnvironmentFilter(valor as typeof environmentFilter); break;
      case 'usuario': setUserTypeFilter(valor as typeof userTypeFilter); break;
      case 'dispositivo': setDeviceFilter(valor as typeof deviceFilter); break;
      case 'fuso': setTimezone(valor as TimezoneOption); break;
      case 'comparar': setComparePrevious(Boolean(valor)); break;
    }
  };

  const rotulos = useMemo(() => (snapshot ? rotulosSerie(snapshot, timezone) : []), [snapshot, timezone]);
  const ctx: ContextoPainel | null = snapshot ? {
    snap: snapshot,
    tz: timezone,
    comparar: comparePrevious,
    pausado: isPaused,
    rotulos,
    api: analyticsFetch,
    atualizar: () => { void fetchSnapshotOnce(); },
    alterarIncidente: (id, status) => { void handleUpdateIncidentStatus(id, status); },
    enviarNota: (message) => wsClientRef.current?.send({ type: 'operational_note', message }) ?? false,
    reconhecerIncidente: (incidentId) => wsClientRef.current?.send({ type: 'ack_incident', incidentId }) ?? false,
    feedWs: wsFeed,
    definicoes: metricDefinitions,
    widgets,
    visoes: savedViews,
    aoAlterarWidgets: handleUpdateWidgets,
    aoRestaurarWidgets: () => handleUpdateWidgets(defaultWidgets),
    aoSalvarVisao: setSavedViews,
  } : null;

  return <Painel
    ctx={ctx}
    filtros={filtros}
    aoFiltrar={aoFiltrar}
    sse={sseStatus}
    ws={wsStatus}
    ultimaAtualizacao={lastUpdateAt}
    obsoleto={isStale}
    pausado={isPaused}
    aoPausar={() => setIsPaused(!isPaused)}
    erro={runtimeError}
    widgets={widgets}
    prototipo={{
      incluir: includePrototype,
      aoIncluir: setIncludePrototype,
      stream: protoAutoStream,
      aoStream: () => setProtoAutoStream(!protoAutoStream),
      aoGerar: () => { void handleSeedPrototype(); },
      aoLimpar: () => { void handleClearPrototype(); },
    }}
  />;
}
