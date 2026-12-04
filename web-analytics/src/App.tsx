import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Pause,
  Play,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DashboardWidgetConfig,
  IncidentStatus,
  MetricDefinition,
  OverviewSnapshot,
  PeriodOption,
  SavedDashboardView,
  SystemId,
  TimezoneOption,
} from '../../shared/analyticsTypes';
import {
  ANALYTICS_HORIZONTAL_TABS,
  type AnalyticsSubTabId,
} from '../../shared/navigationContract';
import { adtisAnalytics } from './sdk/adtisAnalytics';
import { canOpenHub } from '../../shared/hub-access.mjs';
import { analyticsFetch, withAccountParam } from './utils/apiClient';
import { formatTimestamp } from './utils/formatters';
import {
  connectAnalyticsWebSocket,
  type RealtimeWsClientHandle,
  type WsConnectionStatus,
  type WsServerMessage,
} from './utils/realtimeWsClient';
import { RealtimeWsPanel } from './components/RealtimeWsPanel';

const AdminGovernanceHub = lazy(() =>
  import('./components/AdminGovernanceHub').then((m) => ({ default: m.AdminGovernanceHub })),
);
const ChildDiagnosticHub = lazy(() =>
  import('./components/ChildDiagnosticHub').then((m) => ({ default: m.ChildDiagnosticHub })),
);
const PeopleGovernanceHub = lazy(() =>
  import('./components/PeopleGovernanceHub').then((m) => ({ default: m.PeopleGovernanceHub })),
);
const UnifiedDashboard16 = lazy(() =>
  import('./components/UnifiedDashboard16').then((m) => ({ default: m.UnifiedDashboard16 })),
);

interface SessionCapability {
  context?: string;
  action?: string;
}

interface AdtisSessionResponse {
  actor?: {
    id: string;
    name?: string;
    role?: string;
  };
  login?: string;
  activeContext?: {
    type?: string;
  };
  capabilities?: SessionCapability[];
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  roleLabel: string;
  session: AdtisSessionResponse;
}

interface NavItem {
  id: string;
  sectionId: string;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'd01_overview', sectionId: 'sec-01', label: 'Dashboard Geral', group: 'Central Global', icon: LayoutDashboard },
];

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

function hasSuperadminAccess(session: AdtisSessionResponse): boolean {
  if (!session?.actor) return false;
  if (Array.isArray(session.capabilities)) {
    return (
      session.activeContext?.type === 'INTERNAL' &&
      session.capabilities.some(
        (c) => c.context === 'INTERNAL' && c.action === 'superadmin.manage',
      )
    );
  }
  return session.actor.role === 'ADMIN';
}

function isValidSubTab(value: string | null): value is AnalyticsSubTabId {
  return (
    value === 'global_analytics' ||
    value === 'child_diagnostics' ||
    value === 'people_governance' ||
    value === 'admin_disec'
  );
}

function resolveInitialSubTab(): AnalyticsSubTabId {
  if (typeof window === 'undefined') return 'global_analytics';
  const param = new URLSearchParams(window.location.search).get('tab');
  if(!param && window.self!==window.top){
    try{
      if(window.parent.location.hash==='#diagnostico-empresarial')return 'child_diagnostics';
      const parentRoute=window.parent.location.hash.split('?')[0];
      if(parentRoute==='#administracao-disec'||parentRoute==='#administracao')return 'admin_disec';
    }catch{}
  }
  return isValidSubTab(param) ? param : 'global_analytics';
}

export default function App() {
  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('d01_overview');
  const [horizontalSection, setHorizontalSection] = useState<AnalyticsSubTabId>(resolveInitialSubTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
        if (Array.isArray(parsed) && parsed.length === 16 && parsed.every((w) => w.id?.startsWith('sec_'))) {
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
  const pendingHubTabRef=useRef<AnalyticsSubTabId|null>(null);

  // Validate real ADTIS session via cookie + selected browser slot
  useEffect(() => {
    analyticsFetch('/api/session')
      .then(async (res) => {
        if (res.status === 401) {
          setAuthUser(null);
          setForbidden(false);
          return;
        }
        if (!res.ok) {
          throw new Error('session_error');
        }
        const data = (await res.json()) as AdtisSessionResponse;
        if (!data?.actor) {
          setAuthUser(null);
          return;
        }
        if (!Object.keys({global_analytics:1,child_diagnostics:1,people_governance:1,admin_disec:1}).some(tab=>canOpenHub(data,tab))) {
          setForbidden(true);
          setAuthUser(null);
          return;
        }
        setForbidden(false);
        const requested=pendingHubTabRef.current||horizontalSection;
        setHorizontalSection(canOpenHub(data,requested)?requested:canOpenHub(data,'child_diagnostics')?'child_diagnostics':canOpenHub(data,'people_governance')?'people_governance':'global_analytics');
        setAuthUser({
          id: data.actor.id,
          name: data.actor.name || 'Superadmin',
          email: data.login || data.actor.id,
          roleLabel: hasSuperadminAccess(data) ? 'Superadmin' : 'Usuário autorizado',
          session:data,
        });
      })
      .catch(() => {
        setAuthUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  // Init Real Client SDK once authenticated
  useEffect(() => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
    adtisAnalytics.init(authUser.email);
  }, [authUser]);

  // Listen for sidebar module tab selections from parent ADTIS shell
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as { type?: string; tab?: string } | null;
      const nextTab = payload?.tab ?? null;
      if (event.source===window.parent && payload?.type === 'adtis:set-hub-tab' && isValidSubTab(nextTab)) {
        pendingHubTabRef.current=nextTab;
        if(authUser && canOpenHub(authUser.session,nextTab))setHorizontalSection(nextTab);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [authUser]);

  // Load metric definitions & saved views
  useEffect(() => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
    analyticsFetch('/api/analytics/metrics-definitions')
      .then((r) => r.json())
      .then((d) => setMetricDefinitions(d.definitions || []))
      .catch(() => {});

    analyticsFetch('/api/analytics/views')
      .then((r) => r.json())
      .then((d) => {
        if (d.views) setSavedViews(d.views);
        if (d.default_widgets) setDefaultWidgets(d.default_widgets);
      })
      .catch(() => {});
  }, [authUser]);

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
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
    const params = new URLSearchParams({
      system: systemFilter,
      period: periodFilter,
      environment: environmentFilter,
      userType: userTypeFilter,
      device: deviceFilter,
      includePrototype: String(includePrototype),
    });
    const res = await analyticsFetch(`/api/analytics/overview?${params.toString()}`);
    if (res.status === 401) {
      setAuthUser(null);
      return;
    }
    if (res.status === 403) {
      setForbidden(true);
      setAuthUser(null);
      return;
    }
    if (res.ok) {
      const data: OverviewSnapshot = await res.json();
      setSnapshot(data);
      lastCursorRef.current = data.cursor;
      setLastUpdateAt(new Date().toISOString());
      setIsStale(false);
    }
  }, [authUser, systemFilter, periodFilter, environmentFilter, userTypeFilter, deviceFilter, includePrototype]);

  // Manage Real SSE Connection
  useEffect(() => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;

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
    };

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [authUser, isPaused, systemFilter, periodFilter, environmentFilter, userTypeFilter, deviceFilter, includePrototype]);

  // Manage Real Bidirectional WebSocket Connection
  useEffect(() => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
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
  }, [authUser, isPaused]);

  // Stale data detector (>16s without SSE snapshot/heartbeat)
  useEffect(() => {
    if (!authUser || !hasSuperadminAccess(authUser.session) || isPaused) return;
    const timer = window.setInterval(() => {
      if (lastUpdateAt && Date.now() - Date.parse(lastUpdateAt) > 16000) {
        setIsStale(true);
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [authUser, isPaused, lastUpdateAt]);

  // Continuous Prototype Traffic Pulse (when explicitly toggled by Super Admin)
  useEffect(() => {
    if (!authUser || !hasSuperadminAccess(authUser.session) || !protoAutoStream) return;
    const timer = window.setInterval(() => {
      analyticsFetch('/api/analytics/prototype/pulse', {
        method: 'POST',
      }).catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [authUser, protoAutoStream]);

  const handleNavigate = (tabId: string) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    adtisAnalytics.trackPage(`/${tabId}`, tabId);
    const target = NAV_ITEMS.find((n) => n.id === tabId);
    if (target) {
      window.setTimeout(() => {
        document.getElementById(target.sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  };

  const navigateTop = (url: string) => {
    try {
      (window.top || window).location.assign(url);
    } catch {
      window.location.assign(url);
    }
  };

  const handleLogout = async () => {
    await analyticsFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setProtoAutoStream(false);
    setAuthUser(null);
    setSnapshot(null);
    navigateTop('/pages/acesso.html?mode=login');
  };

  const handleSeedPrototype = async () => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
    await analyticsFetch('/api/analytics/prototype/seed', { method: 'POST' });
    setIncludePrototype(true);
    await fetchSnapshotOnce();
  };

  const handleClearPrototype = async () => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
    setProtoAutoStream(false);
    await analyticsFetch('/api/analytics/prototype', { method: 'DELETE' });
    await fetchSnapshotOnce();
  };

  const handleUpdateIncidentStatus = async (incidentId: string, status: IncidentStatus) => {
    if (!authUser || !hasSuperadminAccess(authUser.session)) return;
    await analyticsFetch(`/api/analytics/incidents/${incidentId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    await fetchSnapshotOnce();
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F1F5F3] flex items-center justify-center text-sm text-[#4A6560]">
        Validando sessão ADTIS...
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-[#F1F5F3] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E1EAE6] rounded-xl p-7 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-[#B91C1C] font-semibold text-xs">
            <ShieldAlert className="w-4 h-4" />
            <span>Acesso Negado (HTTP 403)</span>
          </div>
          <h1 className="text-xl font-bold text-[#0D2925]">
            Módulo exclusivo do Super Administrador
          </h1>
          <p className="text-sm text-[#4A6560] leading-relaxed">
            A Central Global de Web Analytics exige uma sessão interna autenticada com permissão de Super Administrador.
          </p>
          <button
            type="button"
            onClick={() => navigateTop('/')}
            className="w-full py-2.5 px-4 bg-[#14574B] hover:bg-[#0E3A34] text-white text-sm font-semibold rounded-lg transition-colors"
          >
            Voltar ao Painel ADTIS
          </button>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-[#F1F5F3] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E1EAE6] rounded-xl p-7 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-[#14574B] font-semibold text-xs">
            <Lock className="w-4 h-4" />
            <span>ADTIS V4 · Acesso Protegido</span>
          </div>
          <h1 className="text-xl font-bold text-[#0D2925]">
            Autenticação necessária
          </h1>
          <p className="text-sm text-[#4A6560] leading-relaxed">
            Entre com sua conta institucional autorizada (e-mail, senha e MFA) para acessar a Central Global de Web Analytics.
          </p>
          <button
            type="button"
            onClick={() => navigateTop('/pages/acesso.html?mode=login')}
            className="w-full py-2.5 px-4 bg-[#14574B] hover:bg-[#0E3A34] text-white text-sm font-semibold rounded-lg transition-colors"
          >
            Entrar no sistema
          </button>
        </div>
      </div>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const groups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));

  return (
    <div className="min-h-screen bg-[#F1F5F3] text-[#0D2925] flex flex-col">
      {/* Top Bar (only when opened standalone outside main ADTIS shell) */}
      {!isEmbedded && (
        <header className="bg-white border-b border-[#E1EAE6] h-14 px-4 lg:px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-md border border-[#E1EAE6] text-[#0D2925]"
              aria-label="Abrir menu lateral"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <span className="text-base font-bold tracking-tight text-[#14574B] whitespace-nowrap shrink-0">
              ADTIS V4 Analytics
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#4A6560]" aria-label="Atalho principal">
            <button
              type="button"
              onClick={() => navigateTop('/')}
              className="whitespace-nowrap shrink-0 text-[#14574B] font-semibold flex items-center gap-1.5 hover:underline underline-offset-4"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voltar ao Painel ADTIS</span>
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-[#4A6560] whitespace-nowrap">
              {authUser.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#14574B] hover:bg-[#0E3A34] rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Encerrar Sessão</span>
            </button>
          </div>
        </header>
      )}

      <div className="flex-1 flex relative">
        {/* Left Sidebar Navigation (only when standalone) */}
        {!isEmbedded && (
          <aside
            className={`${
              mobileMenuOpen ? 'fixed inset-y-14 left-0 z-20 block' : 'hidden'
            } lg:block w-52 shrink-0 bg-white border-r border-[#E1EAE6] overflow-y-auto`}
            aria-label="Navegação"
          >
            <div className="p-3.5 space-y-4">
              {groups.map((group) => (
                <div key={group} className="space-y-1.5">
                  <div className="px-2.5 text-[11px] font-semibold text-[#4A6560] tracking-tight">
                    {group}
                  </div>
                  <div className="space-y-1">
                    {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNavigate(item.id)}
                          className={`w-full px-3 py-2.5 text-xs rounded-lg flex items-center gap-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#14574B] ${
                            active
                              ? 'bg-[#14574B] text-white font-semibold'
                              : 'text-[#0D2925] hover:bg-[#F1F5F3]'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 flex flex-col">
          {horizontalSection === 'global_analytics' && hasSuperadminAccess(authUser.session) && (
            <>
          {/* Global Filters + Live Telemetry + Prototype Controls Bar */}
          <div className="bg-white border-b border-[#E1EAE6] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-[#4A6560] mr-1">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#14574B]" aria-hidden="true" />
                <span className="font-semibold text-[#0D2925]">{activeNav.label}</span>
              </div>

              <select
                value={systemFilter}
                onChange={(e) => {
                  const val = e.target.value as SystemId | 'all';
                  setSystemFilter(val);
                  adtisAnalytics.track('filter_apply', `/${activeTab}`, { filter_name: 'system', filter_value: val });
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
                  adtisAnalytics.track('filter_apply', `/${activeTab}`, { filter_name: 'period', filter_value: val });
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
            </>
          )}

          {includePrototype && <div role="status" className="mx-4 mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Modo demonstrativo: os dados de protótipo incluídos não representam a operação real.</div>}
          {!includePrototype && snapshot?.counts.real_events === 0 && <div role="status" className="mx-4 mt-3 rounded border border-slate-200 p-3 text-sm">Nenhum dado real capturado neste ambiente. Métricas sem observação aparecem como indisponíveis.</div>}
          {/* Active Dashboard Content (Horizontal Tabs inside main content, single institutional sidebar) */}
          <div className="p-4 lg:p-6 w-full max-w-[1720px] mx-auto flex-1">
            <div
              className="flex flex-wrap items-center gap-2 mb-4 border-b border-[#E1EAE6] pb-3"
              role="tablist"
              aria-label="Módulos de Análise"
            >
              {ANALYTICS_HORIZONTAL_TABS.filter(tab=>canOpenHub(authUser.session,tab.id)).map((tab) => {
                const isActive = horizontalSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setHorizontalSection(tab.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                      isActive
                        ? 'bg-[#14574B] text-white border-[#14574B]'
                        : 'bg-white text-[#0D2925] border-[#E1EAE6] hover:bg-[#F1F5F3]'
                    }`}
                  >
                    {tab.title}
                  </button>
                );
              })}
            </div>

            <Suspense
              fallback={
                <div className="bg-white border border-[#E1EAE6] rounded-lg p-12 text-center text-sm text-[#4A6560]">
                  Carregando módulo...
                </div>
              }
            >
              {horizontalSection === 'child_diagnostics' ? (
                <ChildDiagnosticHub timezone={timezone} session={authUser.session} />
              ) : horizontalSection === 'people_governance' ? (
                <PeopleGovernanceHub timezone={timezone} />
              ) : horizontalSection === 'admin_disec' ? (
                <AdminGovernanceHub session={authUser.session} />
              ) : !snapshot ? (
                <div className="bg-white border border-[#E1EAE6] rounded-lg p-12 text-center text-sm text-[#4A6560]">
                  Conectando ao canal SSE de Analytics em tempo real...
                </div>
              ) : (
                <>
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
                </>
              )}
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
