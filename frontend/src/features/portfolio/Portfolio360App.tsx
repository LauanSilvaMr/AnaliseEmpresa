import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import {
  canOpenInternalPage,
  fetchCurrentSession,
} from '../../services/sessionService';
import type { AuthSession } from '../../types/session';
import { CompanyHeader360 } from './components/CompanyHeader360';
import {
  CompanyContextTab,
  EditProfileModal,
  TransferOwnerModal,
} from './components/CompanyContextModals';
import { DisecTrlPanel } from './components/DisecTrlPanel';
import { DocumentsMeetingsPanel } from './components/DocumentsMeetingsPanel';
import { NeedsPotentialsPanel } from './components/NeedsPotentialsPanel';
import { OpportunitiesPartnersPanel } from './components/OpportunitiesPartnersPanel';
import { PlansTasksGoalsPanel } from './components/PlansTasksGoalsPanel';
import { PortfolioGeneralView } from './components/PortfolioGeneralView';
import { Summary360View } from './components/Summary360View';
import { TimelineAlertsCommunicationPanel } from './components/TimelineAlertsCommunicationPanel';
import { buildPortfolioRows, filterPortfolioRows } from './portfolioMetrics';
import { buildCompanyTabs, canCompanyAction } from './portfolioPermissions';
import {
  fetchCompanyDocuments,
  fetchCompanyEngagement,
  fetchCompanyInsights,
  fetchCompanyIntelligence,
  fetchCompanyMessages,
  fetchCompanyOpportunities,
  fetchCompanyPeople,
  fetchCompanyPlans,
  fetchCompanyProfile,
  fetchCompanyTimeline,
  fetchIntelligenceOwners,
  fetchPublishedEvaluations,
  fetchRankingPositionHistory,
  fetchStartups,
} from './portfolioService';
import type {
  CompanyDetailData,
  PortfolioCompanyRow,
  PortfolioFilters,
  PortfolioTabId,
} from './types';

interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly type: 'success' | 'error' | 'info';
}

const DEFAULT_FILTERS: PortfolioFilters = {
  q: '',
  vertical: 'all',
  classification: 'all',
  operationalStatus: 'all',
  analyst: 'all',
  attention: 'all',
  sort: 'name',
};

function parseCompanyIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const match = hash.match(/^#empresa\/([^/?]+)/i);
  if (match?.[1]) {
    try {
      const decoded = decodeURIComponent(match[1]);
      return decoded.startsWith('CAD-') ? decoded.slice(4) : decoded;
    } catch {
      return match[1].startsWith('CAD-') ? match[1].slice(4) : match[1];
    }
  }
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get('company') || params.get('startup');
  return queryId && queryId.startsWith('CAD-') ? queryId.slice(4) : queryId;
}

const VALID_TABS: readonly PortfolioTabId[] = [
  'resumo',
  'inteligencia',
  'comparativo',
  'evidencias',
  'mensagens',
  'gestao',
  'plano',
  'historico',
  'avaliacoes',
  'jornada',
  'documentos',
  'relacionamento',
  'engajamento',
  'projetos',
  'pendencias',
  'anotacoes',
  'relatorios',
];

function parseInitialTabFromLocation(): PortfolioTabId {
  if (typeof window === 'undefined') return 'resumo';
  const raw = new URLSearchParams(window.location.search).get('tab');
  return raw && VALID_TABS.includes(raw as PortfolioTabId) ? (raw as PortfolioTabId) : 'resumo';
}

function navigateShellOrTop(panel: 'analises' | 'ranking', hashUrl: string): boolean {
  try {
    const parentWin = window.parent as unknown as {
      adtisMostrarPainel?: (view: string, updateUrl?: boolean) => void;
    };
    if (window.parent && window.parent !== window && typeof parentWin.adtisMostrarPainel === 'function') {
      parentWin.adtisMostrarPainel(panel, true);
      return true;
    }
  } catch {
    // Fallback to top/current navigation if cross-origin
  }
  if (window.top && window.top !== window) {
    window.top.location.assign(hashUrl);
    return true;
  }
  return false;
}

function notifyParentShell(startupId: string): void {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: 'adtis:records-changed', startupId },
        window.location.origin,
      );
    }
  } catch {
    // Ignore cross-origin parent notification issues when standalone
  }
}

/**
 * Main ADTIS V3 · Acompanhamento Empresarial 360° Application (Subphase 360.10).
 */
export function Portfolio360App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authStatus, setAuthStatus] = useState<
    'loading' | 'authorized' | 'unauthenticated' | 'forbidden' | 'preview' | 'error'
  >('loading');
  const [authMessage, setAuthMessage] = useState<string>('');

  const [companies, setCompanies] = useState<readonly PortfolioCompanyRow[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [filters, setFilters] = useState<PortfolioFilters>(DEFAULT_FILTERS);

  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(() =>
    parseCompanyIdFromLocation(),
  );
  const [activeTab, setActiveTab] = useState<PortfolioTabId>(() =>
    parseInitialTabFromLocation(),
  );
  const [detailState, setDetailState] = useState<{
    readonly companyId: string;
    readonly data: CompanyDetailData;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showTransferOwnerModal, setShowTransferOwnerModal] = useState(false);

  const [toasts, setToasts] = useState<readonly ToastItem[]>([]);
  const toastCounter = useRef(0);

  const pushToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = ++toastCounter.current;
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  // Sync browser hash navigation (#empresa/:id)
  useEffect(() => {
    function onHashChange() {
      setSelectedCompanyId(parseCompanyIdFromLocation());
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const loadPortfolio = useCallback(async (signal?: AbortSignal) => {
    setListLoading(true);
    setListError(null);
    try {
      const startups = await fetchStartups(signal);
      if (signal?.aborted) return;
      setCompanies(buildPortfolioRows(startups));
    } catch (err) {
      if (signal?.aborted) return;
      setListError(
        err instanceof ApiClientError
          ? err.message
          : 'Erro ao carregar a carteira de empresas.',
      );
    } finally {
      if (!signal?.aborted) {
        setListLoading(false);
      }
    }
  }, []);

  const runBootstrap = useCallback(async (signal?: AbortSignal) => {
    try {
      const s = await fetchCurrentSession(signal);
      if (signal?.aborted) return;
      setSession(s);

      if (s.activeContext?.type !== 'INTERNAL' || !canOpenInternalPage(s, 'acompanhamento')) {
        setAuthStatus('forbidden');
        setAuthMessage(
          s.activeContext?.type === 'ENTERPRISE'
            ? 'Sua sessão está em contexto Portal Empresa. Alterne para contexto interno para acessar a Carteira 360°.'
            : 'Seu perfil atual não possui permissão de leitura para o Acompanhamento Empresarial 360°.',
        );
        return;
      }

      setAuthStatus('authorized');
      await loadPortfolio(signal);
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          setAuthStatus('unauthenticated');
          setAuthMessage(
            'Autenticação obrigatória para acessar o Acompanhamento Empresarial 360°.',
          );
          return;
        }
        if (err.status === 403) {
          setAuthStatus('forbidden');
          setAuthMessage(err.message);
          return;
        }
        if (err.status === 404) {
          setAuthStatus('preview');
          setAuthMessage(
            'Ambiente estático de homologação sem servidor /api ativo. Nenhuma empresa fictícia é exibida no modo autenticado V3.',
          );
          return;
        }
        setAuthStatus('error');
        setAuthMessage(err.message);
        return;
      }
      setAuthStatus('error');
      setAuthMessage('Falha de comunicação ao verificar sessão.');
    }
  }, [loadPortfolio]);

  const handleRetryBootstrap = useCallback(() => {
    setAuthStatus('loading');
    setAuthMessage('');
    void runBootstrap();
  }, [runBootstrap]);

  useEffect(() => {
    const ac = new AbortController();
    void Promise.resolve().then(() => {
      if (!ac.signal.aborted) {
        return runBootstrap(ac.signal);
      }
      return undefined;
    });
    return () => ac.abort();
  }, [runBootstrap]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId) ?? null,
    [companies, selectedCompanyId],
  );

  const detail =
    selectedCompany && detailState?.companyId === selectedCompany.id ? detailState.data : null;

  const fetchDetailSnapshot = useCallback(
    async (
      company: PortfolioCompanyRow,
      activeSession: AuthSession,
      signal?: AbortSignal,
    ): Promise<CompanyDetailData | null> => {
      const canProfile = canCompanyAction(activeSession, 'startup.read', company.id);
      const canWorkflow = canCompanyAction(activeSession, 'workflow.read', company.id);
      const canDocs = canCompanyAction(activeSession, 'document.read', company.id);
      const canEval = canCompanyAction(activeSession, 'evaluation.read', company.id);
      const canRanking = canCompanyAction(activeSession, 'ranking.read', company.id);
      const canIntel = canWorkflow || canEval;

      const [
        profile,
        people,
        owners,
        plans,
        documents,
        timeline,
        messages,
        engagement,
        evaluations,
        rankingHistory,
        opportunities,
        intelligence,
        insights,
      ] = await Promise.all([
        canProfile ? fetchCompanyProfile(company.id, signal) : Promise.resolve(null),
        canWorkflow ? fetchCompanyPeople(company.id, signal) : Promise.resolve([]),
        canWorkflow ? fetchIntelligenceOwners(company.id, signal) : Promise.resolve([]),
        canWorkflow ? fetchCompanyPlans(company.id, signal) : Promise.resolve(null),
        canDocs ? fetchCompanyDocuments(company.id, signal) : Promise.resolve(null),
        canWorkflow ? fetchCompanyTimeline(company.id, signal) : Promise.resolve(null),
        canWorkflow ? fetchCompanyMessages(company.id, signal) : Promise.resolve(null),
        canWorkflow ? fetchCompanyEngagement(company.id, signal) : Promise.resolve(null),
        canEval && company.analysisId
          ? fetchPublishedEvaluations(company.analysisId, signal)
          : Promise.resolve([]),
        canRanking ? fetchRankingPositionHistory(company.id, signal) : Promise.resolve(null),
        canWorkflow ? fetchCompanyOpportunities(company.id, {}, signal) : Promise.resolve(null),
        canIntel ? fetchCompanyIntelligence(company.id, {}, signal) : Promise.resolve(null),
        canIntel ? fetchCompanyInsights(company.id, signal) : Promise.resolve(null),
      ]);

      if (signal?.aborted) return null;

      return {
        profile,
        people,
        owners,
        plans: plans ?? [],
        documents: documents ?? [],
        timeline: timeline ?? [],
        messages: messages ?? [],
        engagement,
        evaluations,
        rankingHistory,
        opportunities,
        intelligence,
        insights,
        access: {
          profile: canProfile && profile !== null,
          plans: canWorkflow && plans !== null,
          documents: canDocs && documents !== null,
          timeline: canWorkflow && timeline !== null,
          messages: canWorkflow && messages !== null,
          engagement: canWorkflow && engagement !== null,
          evaluations: canEval,
          opportunities: canWorkflow && opportunities !== null,
          intelligence: canIntel && intelligence !== null,
          insights: canIntel && insights !== null,
        },
      };
    },
    [],
  );

  useEffect(() => {
    if (authStatus !== 'authorized' || !session || !selectedCompany) {
      return undefined;
    }
    const ac = new AbortController();
    void fetchDetailSnapshot(selectedCompany, session, ac.signal)
      .then((snapshot) => {
        if (snapshot && !ac.signal.aborted) {
          setDetailState({ companyId: selectedCompany.id, data: snapshot });
          setDetailError(null);
        }
      })
      .catch((err) => {
        if (!ac.signal.aborted) {
          setDetailError(
            err instanceof ApiClientError
              ? err.message
              : 'Erro ao carregar o contexto detalhado da empresa.',
          );
        }
      });
    return () => ac.abort();
  }, [authStatus, fetchDetailSnapshot, selectedCompany, session]);

  const refreshCompanyAndList = useCallback(async () => {
    await loadPortfolio();
    if (session && selectedCompany) {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const snapshot = await fetchDetailSnapshot(selectedCompany, session);
        if (snapshot) {
          setDetailState({ companyId: selectedCompany.id, data: snapshot });
        }
        notifyParentShell(selectedCompany.id);
      } catch (err) {
        setDetailError(
          err instanceof ApiClientError
            ? err.message
            : 'Erro ao atualizar o contexto detalhado da empresa.',
        );
      } finally {
        setDetailLoading(false);
      }
    }
  }, [fetchDetailSnapshot, loadPortfolio, selectedCompany, session]);

  function openCompany(companyId: string) {
    setSelectedCompanyId(companyId);
    setActiveTab('resumo');
    setDetailError(null);
    window.scrollTo({ top: 0 });
    const targetHash = `#empresa/${encodeURIComponent(companyId)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }

  function backToPortfolio() {
    setSelectedCompanyId(null);
    setDetailState(null);
    setDetailError(null);
    window.scrollTo({ top: 0 });
    if (window.location.hash.startsWith('#empresa/')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  const filteredRows = useMemo(
    () => filterPortfolioRows(companies, filters),
    [companies, filters],
  );

  const companyTabs = useMemo(
    () => (session && selectedCompany ? buildCompanyTabs(session, selectedCompany.id) : []),
    [selectedCompany, session],
  );

  const effectiveTab: PortfolioTabId = useMemo(() => {
    const found = companyTabs.find((t) => t.id === activeTab && t.enabled);
    if (found) return found.id;
    return companyTabs.find((t) => t.enabled)?.id ?? 'resumo';
  }, [activeTab, companyTabs]);

  // --- Non-authorized screens (401 / 403 / Preview 404 / 500) ---
  if (authStatus === 'loading') {
    return (
      <div className="app">
        <div className="workspace">
          <main className="main">
            <div className="adtis-p360-auth-gate">
              <h2>Carregando Acompanhamento Empresarial 360°…</h2>
              <p className="sub">Validando sessão autenticada e escopo de empresas autorizadas.</p>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (authStatus !== 'authorized' || !session) {
    return (
      <div className="app">
        <div className="workspace">
          <main className="main">
            <div className="adtis-p360-auth-gate">
              <span className="badge b-amber">
                {authStatus === 'unauthenticated'
                  ? 'Sessão necessária (401)'
                  : authStatus === 'forbidden'
                    ? 'Acesso restrito (403)'
                    : authStatus === 'preview'
                      ? 'Modo homologação estática'
                      : 'Indisponibilidade técnica'}
              </span>
              <h2 className="adtis-p360-mt-sm">Acompanhamento Empresarial 360°</h2>
              <p className="adtis-p360-mt-xs">{authMessage}</p>
              <div className="action-row adtis-p360-mt">
                {authStatus === 'unauthenticated' ? (
                  <a href="/index.html" className="btn primary">
                    Ir para autenticação
                  </a>
                ) : null}
                {authStatus === 'forbidden' && session?.activeContext?.type === 'ENTERPRISE' ? (
                  <a href="/pages/portal-empresa.html" target="_top" className="btn primary">
                    Abrir Portal Empresa
                  </a>
                ) : null}
                <button
                  type="button"
                  className="btn ghost"
                  onClick={handleRetryBootstrap}
                >
                  Tentar novamente
                </button>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  // Capabilities for active company aligned with PostgreSQL / server/authorization.mjs
  const cid = selectedCompany?.id;
  const canTransferOwner =
    canCompanyAction(session, 'role.grant', cid) ||
    canCompanyAction(session, 'startup.owner.transfer', cid);
  const canManageTrl = canCompanyAction(session, 'workflow.manage', cid);
  const canManageNeeds = canCompanyAction(session, 'workflow.manage', cid);
  const canManageOpps = canCompanyAction(session, 'workflow.manage', cid);
  const canManagePartners = canCompanyAction(session, 'workflow.manage', cid);
  const canManagePlans = canCompanyAction(session, 'workflow.manage', cid);
  const canManageTasks = canCompanyAction(session, 'workflow.manage', cid);
  const canRequestDocs =
    canCompanyAction(session, 'document.request', cid) ||
    canCompanyAction(session, 'document.manage', cid);
  const canReviewDocs =
    canCompanyAction(session, 'document.review', cid) ||
    canCompanyAction(session, 'document.manage', cid);
  const canManageDocs = canRequestDocs || canReviewDocs;
  const canUploadTaskEvidence = canCompanyAction(session, 'workflow.manage', cid);
  const canUploadDocumentEvidence = canCompanyAction(session, 'enterprise.document.write', cid);
  const hasEnterpriseContext = Boolean(
    session.contexts?.some((c) => c.type === 'ENTERPRISE'),
  );
  const canManageMeetings = canCompanyAction(session, 'workflow.manage', cid);
  const canSendMessage = canCompanyAction(session, 'workflow.manage', cid);
  const canManageInteractions = canCompanyAction(session, 'workflow.manage', cid);

  return (
    <div className="app" id="app">
      <div className="workspace">
        <main className="main" id="main">
          {!selectedCompany ? (
            <div id="generalView">
              <PortfolioGeneralView
                allRows={companies}
                filteredRows={filteredRows}
                filters={filters}
                loading={listLoading}
                error={listError}
                isPreviewMode={false}
                onFiltersChange={setFilters}
                onRefresh={() => void loadPortfolio()}
                onOpenCompany={openCompany}
              />
            </div>
          ) : (
            <div id="detailView" className="adtis-p360-stack">
              <CompanyHeader360
                company={selectedCompany}
                allCompanies={companies}
                detail={detail}
                tabs={companyTabs}
                activeTab={effectiveTab}
                canTransferOwner={canTransferOwner}
                onBackToPortfolio={backToPortfolio}
                onSwitchCompany={openCompany}
                onSelectTab={setActiveTab}
                onOpenEditProfile={() => setShowEditProfileModal(true)}
                onOpenTransferOwner={() => setShowTransferOwnerModal(true)}
              />

              <div className="adtis-p360-cross-nav">
                <span>
                  Integração ADTIS V3: <strong>{selectedCompany.name}</strong>
                </span>
                <div className="adtis-p360-cross-links">
                  {selectedCompany.analysisId ? (
                    <a
                      href={`/#central-analise`}
                      target="_top"
                      className="btn ghost sm"
                      onClick={(e) => {
                        if (navigateShellOrTop('analises', `/#central-analise`)) {
                          e.preventDefault();
                        }
                      }}
                    >
                      Central de Análises
                    </a>
                  ) : null}
                  <a
                    href={`/#ranking-geral`}
                    target="_top"
                    className="btn ghost sm"
                    onClick={(e) => {
                      if (navigateShellOrTop('ranking', `/#ranking-geral`)) {
                        e.preventDefault();
                      }
                    }}
                  >
                    Ranking DISEC
                  </a>
                  {hasEnterpriseContext ? (
                    <a href="/pages/portal-empresa.html" target="_top" className="btn ghost sm">
                      Portal Empresa
                    </a>
                  ) : null}
                </div>
              </div>

              {detailLoading && !detail ? (
                <div className="panel">
                  <div className="panel-body">
                    <p className="adtis-p360-mt">Carregando dados completos da empresa…</p>
                  </div>
                </div>
              ) : null}

              {detailError ? (
                <div className="empty error">
                  {detailError}{' '}
                  <button
                    type="button"
                    className="btn ghost sm adtis-p360-ml-xs"
                    onClick={() => void refreshCompanyAndList()}
                  >
                    Recarregar
                  </button>
                </div>
              ) : null}

              {detail ? (
                <>
                  {effectiveTab === 'resumo' ? (
                    <Summary360View
                      company={selectedCompany}
                      detail={detail}
                      onSelectTab={setActiveTab}
                    />
                  ) : null}

                  {effectiveTab === 'inteligencia' ? (
                    <div className="adtis-p360-stack">
                      <DisecTrlPanel
                        company={selectedCompany}
                        detail={detail}
                        mode="trl"
                        canManageTrl={canManageTrl}
                        onRefreshDetail={refreshCompanyAndList}
                      />
                      <NeedsPotentialsPanel
                        company={selectedCompany}
                        detail={detail}
                        canManage={canManageNeeds}
                        onRefreshDetail={refreshCompanyAndList}
                        onNotify={pushToast}
                      />
                    </div>
                  ) : null}

                  {effectiveTab === 'avaliacoes' ? (
                    <DisecTrlPanel
                      company={selectedCompany}
                      detail={detail}
                      mode="avaliacoes"
                      canManageTrl={canManageTrl}
                      onRefreshDetail={refreshCompanyAndList}
                    />
                  ) : null}

                  {effectiveTab === 'comparativo' ? (
                    <DisecTrlPanel
                      company={selectedCompany}
                      detail={detail}
                      mode="comparativo"
                      canManageTrl={canManageTrl}
                      onRefreshDetail={refreshCompanyAndList}
                    />
                  ) : null}

                  {effectiveTab === 'plano' || effectiveTab === 'jornada' ? (
                    <PlansTasksGoalsPanel
                      company={selectedCompany}
                      detail={detail}
                      mode={effectiveTab}
                      canManagePlans={canManagePlans}
                      canManageTasks={canManageTasks}
                      canUploadEvidence={canUploadTaskEvidence}
                      onRefreshDetail={refreshCompanyAndList}
                      onNotify={pushToast}
                    />
                  ) : null}

                  {effectiveTab === 'projetos' ? (
                    <OpportunitiesPartnersPanel
                      company={selectedCompany}
                      detail={detail}
                      canManageOpportunities={canManageOpps}
                      canManagePartners={canManagePartners}
                      onRefreshDetail={refreshCompanyAndList}
                      onNotify={pushToast}
                    />
                  ) : null}

                  {effectiveTab === 'documentos' ||
                  effectiveTab === 'evidencias' ||
                  effectiveTab === 'relacionamento' ? (
                    <DocumentsMeetingsPanel
                      company={selectedCompany}
                      detail={detail}
                      mode={effectiveTab}
                      canManageDocuments={canManageDocs}
                      canRequestDocuments={canRequestDocs}
                      canReviewDocuments={canReviewDocs}
                      canUploadEvidence={canUploadTaskEvidence}
                      canUploadDocumentEvidence={canUploadDocumentEvidence}
                      canManageMeetings={canManageMeetings}
                      onRefreshDetail={refreshCompanyAndList}
                      onNotify={pushToast}
                    />
                  ) : null}

                  {effectiveTab === 'gestao' ? (
                    <CompanyContextTab
                      company={selectedCompany}
                      detail={detail}
                      canTransferOwner={canTransferOwner}
                      onOpenEditProfile={() => setShowEditProfileModal(true)}
                      onOpenTransferOwner={() => setShowTransferOwnerModal(true)}
                    />
                  ) : null}

                  {effectiveTab === 'historico' ||
                  effectiveTab === 'pendencias' ||
                  effectiveTab === 'mensagens' ||
                  effectiveTab === 'anotacoes' ||
                  effectiveTab === 'engajamento' ||
                  effectiveTab === 'relatorios' ? (
                    <TimelineAlertsCommunicationPanel
                      company={selectedCompany}
                      detail={detail}
                      mode={effectiveTab}
                      canSendMessage={canSendMessage}
                      canManageInteractions={canManageInteractions}
                      onRefreshDetail={refreshCompanyAndList}
                      onNotify={pushToast}
                    />
                  ) : null}
                </>
              ) : null}

              {showEditProfileModal && detail ? (
                <EditProfileModal
                  company={selectedCompany}
                  detail={detail}
                  onClose={() => setShowEditProfileModal(false)}
                  onSaved={async (msg) => {
                    await refreshCompanyAndList();
                    pushToast(msg, 'success');
                  }}
                />
              ) : null}

              {showTransferOwnerModal && detail ? (
                <TransferOwnerModal
                  company={selectedCompany}
                  detail={detail}
                  onClose={() => setShowTransferOwnerModal(false)}
                  onSaved={async (msg) => {
                    await refreshCompanyAndList();
                    pushToast(msg, 'success');
                  }}
                />
              ) : null}
            </div>
          )}
        </main>
      </div>

      <div id="toastZone" className="toast-zone" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.type === 'error' ? ' error' : ''}`}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
