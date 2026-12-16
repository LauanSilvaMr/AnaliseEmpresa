import { Component, Suspense, lazy, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import AccessLoading from './components/AccessLoading';
import { useDashboardSession, type DashboardSession } from './modules/shared/useDashboardSession';
import { canAccessDashboard, getDashboard, resolveDashboardRoute } from '../../frontend/src/shell/dashboard-registry.js';

type Session = DashboardSession;
type ModulePage = ComponentType<{ session: Session; reportCompanyId?: string | null; mailboxRequestId?: string | null; onClearReportCompany?: () => void }>;
const PAGE_LOADERS = {
  analytics: () => import('./modules/global/GlobalAnalyticsPage'),
  diagnostico: () => import('./modules/diagnosis/EnterpriseDiagnosticsPage'),
  empresas: () => import('./modules/empresas/DashGeralPage'),
  ranking: () => import('./modules/ranking/index.jsx'),
  acompanhamento: () => import('./modules/acompanhamento/index.jsx'),
  usuarios: () => import('./modules/usuarios/ControleUsuariosPage'),
  comunicados: () => import('./modules/comunicados/EmailGlobalPage'),
};
const PAGES = Object.fromEntries(Object.entries(PAGE_LOADERS).map(([id, load]) => [id, lazy(load as () => Promise<{ default: ModulePage }>)]));
function initialRoute() {
  // Unknown explicit module ids stay unknown so they cannot silently load Global.
  const query = new URLSearchParams(window.location.search);
  const resolved = resolveDashboardRoute('/web-analytics/index.html' + window.location.search);
  return { ...resolved, id: query.has('module') ? query.get('module') || '' : resolved?.id || 'analytics' };
}
class ModuleBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p role="alert">Não foi possível carregar o módulo. Atualize a página para tentar novamente.</p> : this.props.children;
  }
}

export default function App() {
  const [route, setRoute] = useState(initialRoute);
  const moduleId = route.id;
  const { session, status, generation, revalidate } = useDashboardSession();
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const message = event.data;
      if (message?.type === 'adtis:domain-invalidated' && Array.isArray(message.domains)) {
        window.dispatchEvent(new CustomEvent('adtis:domain-invalidated', { detail: { domains: message.domains } }));
        return;
      }
      if (message?.type === 'adtis:prefetch-dashboard' && typeof message.module === 'string') {
        const curSession = sessionRef.current;
        if (curSession && Object.hasOwn(PAGE_LOADERS, message.module) && canAccessDashboard(curSession, message.module)) {
          void PAGE_LOADERS[message.module as keyof typeof PAGE_LOADERS]();
        }
        return;
      }
      if (message?.type === 'adtis:session-changed') { revalidate(); return; }
      const id = message?.type === 'adtis:set-dashboard' ? message.module
        : message?.type === 'adtis:set-hub-tab' ? resolveDashboardRoute('/web-analytics/index.html?tab=' + encodeURIComponent(message.tab))?.id : null;
      if (typeof id === 'string') {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        url.searchParams.set('module', id);
        if (typeof message.companyId === 'string' && message.companyId) url.searchParams.set('empresa', message.companyId);
        else url.searchParams.delete('empresa');
        if (typeof message.mailboxRequestId === 'string' && message.mailboxRequestId) url.searchParams.set('mailboxRequest', message.mailboxRequestId);
        else url.searchParams.delete('mailboxRequest');
        history.replaceState(null, '', url);
        revalidate();
        setRoute(initialRoute());
      }
    };
    const onPopState = () => { revalidate(); setRoute(initialRoute()); };
    window.addEventListener('message', onMessage);
    window.addEventListener('popstate', onPopState);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'adtis:module-host-ready' }, window.location.origin);
    }
    return () => { window.removeEventListener('message', onMessage); window.removeEventListener('popstate', onPopState); };
  }, [revalidate]);
  const dashboard = getDashboard(moduleId);
  const loadingTitle = dashboard ? `Preparando ${dashboard.title}` : 'Preparando o painel';
  const loadingSteps = [
    'Verificando sua sessão',
    'Confirmando permissões de acesso',
    'Carregando dados do painel',
    loadingTitle,
  ];
  const doneSubtitle = dashboard ? `Abrindo ${dashboard.title}…` : 'Abrindo painel…';
  if (status === 'loading') return <AccessLoading title="Verificando acesso" steps={loadingSteps} doneSubtitle={doneSubtitle} ready={false} onRetry={revalidate} />;
  if (status === 'error') return <p role="alert" className="p-6">Não foi possível validar a sessão. Atualize a página para tentar novamente.</p>;
  if (status === 'unauthenticated') return <div className="p-6"><p>Autenticação necessária.</p><a href="/pages/acesso.html?mode=login" target="_top">Entrar no ADTIS</a></div>;
  if (!session) return <p role="alert">Autenticação necessária.</p>;
  const Page = PAGES[moduleId];
  if (!dashboard || !Page) return <p role="alert" className="p-6">Módulo não encontrado.</p>;
  if (!canAccessDashboard(session, moduleId)) return <p role="alert" className="p-6">Acesso negado. Sua sessão não possui permissão para {dashboard.title}.</p>;
  return <div className="min-h-screen bg-[#f1f5f3] text-[#0d2925]" data-module-host={moduleId}>
    {!['analytics', 'empresas', 'ranking', 'acompanhamento', 'diagnostico', 'usuarios', 'comunicados'].includes(moduleId) && <header className="border-b border-[#e1eae6] bg-white px-5 py-4"><h1 className="text-xl font-bold">{dashboard.title}</h1></header>}
    <ModuleBoundary key={moduleId}><Suspense fallback={<AccessLoading title="Verificando acesso" steps={loadingSteps} doneSubtitle={doneSubtitle} ready={false} />}>
      <Page key={`${moduleId}:${generation}:${session.actor?.id}:${route.companyId || ''}:${route.mailboxRequestId || ''}`} session={session} reportCompanyId={route.companyId} mailboxRequestId={route.mailboxRequestId} onClearReportCompany={() => {
        const url = new URL(window.location.href);
        url.searchParams.delete('empresa');
        history.replaceState(null, '', url);
        setRoute(initialRoute());
      }} />
    </Suspense></ModuleBoundary>
  </div>;
}
