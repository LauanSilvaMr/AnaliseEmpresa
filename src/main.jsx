import BrowserAccounts from "./BrowserAccounts.jsx";
import RegistrationRequest from "./RegistrationRequest.jsx";
import { accountRoleLabel, contextLabel, canOpenPage, firstAvailablePage, loginGuidance } from "../shared/access-experience.mjs";
import { buildDashboardNavigation } from "../shared/dashboard-navigation.mjs";
import {NotificationBell, CampaignManager} from './GovernancePanels.jsx';
import SecurityDialogs from "./SecurityDialogs.jsx";
import CaptureEntry from "./CaptureEntry.jsx";
import V2Workspace, { AccessAcceptance, QuestionnaireBuilder } from "./V2Workspace.jsx";
import AccessManager from "./AccessManager.jsx";
import StaffOperations from "./StaffOperations.jsx";
import Portfolio360 from "./Portfolio360.jsx";
import { loginAdmin, logoutAdmin, selectAccount, detachAccount } from "./api.js";
/**
 * GUIA DE LEITURA — src/main.jsx
 * Função: Composição principal da interface: navegação, sessão, listas, modais e integração dos módulos.
 * Efeitos: Mantém estado React e chama a API; preferências visuais ficam no navegador.
 * Manutenção: Navegação, organização das telas e eventos. Regras obrigatórias precisam ser validadas
 *   também na API e no banco.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import DisecApproach from "./DisecApproach";
import RankingSummary from "./RankingSummary";
import ReportsPanel from "./ReportsPanel";
import { TriageQueue } from "./TriageWorkspace";
import { filterSectorOptions } from "../shared/sectors.mjs";
import { foldText } from "../shared/workbench.mjs";
import StartupOnboarding from "./StartupOnboarding";
import CriteriaManager from "./CriteriaManager";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Archive,
  Trash2,
  Star,
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Flag,
  HelpCircle,
  LayoutDashboard,
  Layers3,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  initialStartups,
  dimensionNames,
  stateNames,
  published,
  filterStartups,
  dateBR,
} from "./data";
import "./styles.css";
import "./onboarding.css";
import "./readability.css";
import "./adtis-2-premium.css";
import "./adtis-2-dashboard-shell.css";
import Assessment from "./Assessment";
import { api, startSession, staticPreview } from "./api";
import EvaluationCharts, { DimensionSummary } from "./EvaluationCharts";
import EnvironmentSettings from "./EnvironmentSettings";
import AdminData, { RemovalConfirm, ClearConfirm } from "./AdminData";
import { csvCell } from "./csv";
import {
  RankingTools,
  FollowUp,
  PendingPanel,
  ViewPreferences,
  usePreference,
} from "./WorkspaceTools";
import {
  defaultFilters,
  validFilters,
  validFavorites,
  refineRanking,
} from "./workspace";
const icons = {
  overview: LayoutDashboard,
  triage: ClipboardCheck,
  pending: Clock3,
  ranking: Trophy,
  startups: Building2,
  acompanhamento: Activity,
  analyses: ClipboardCheck,
  documents: FileText,
  reports: BarChart3,
  criteria: SlidersHorizontal,
  team: Users,
  audit: ShieldCheck,
  settings: Settings2,
  data: Archive,
  people: Users,
  campaigns: Activity,
  supervision: ShieldCheck,
};
const names = {
  overview: "Visão Geral",
  triage: "Triagem Automatizada",
  pending: "Pendências",
  ranking: "Ranking Geral",
  startups: "Startups",
  acompanhamento: "Acompanhamento Empresarial 360°",
  analyses: "Central de Análises",
  documents: "Documentos",
  reports: "Relatórios",
  criteria: "Critérios e Versões",
  team: "Administrador",
  audit: "Auditoria",
  settings: "Configurações",
  data: "Gerenciar Dados",
  people: "Gestão de Pessoas",
  campaigns: "Campanhas e questionários",
  supervision: "Supervisão e autorizações",
};
const sectors = filterSectorOptions();
const blankMetrics=()=>({pendingApprovals:0,approved:0,published:0,inProgress:0,inReview:0,average:0,flags:0,flagged:0,bands:[],evaluation:null});
function Badge({ children, tone = "blue" }) {
  return <span className={"badge " + tone}>{children}</span>;
}
function userInitial(name) {
  return name?.trim().charAt(0).toLocaleUpperCase("pt-BR") || "…";
}
function Logo() {
  return (
    <div className="brand brand-official" role="img" aria-label="ADTIS">
      <span className="brand-logo-symbol" aria-hidden="true" />
      <span className="brand-logo-wordmark" aria-hidden="true" />
    </div>
  );
}

function App() {
  const [actor,setActor]=useState(null),[sessionInfo,setSessionInfo]=useState(null);
  const canAction=action=>!sessionInfo?.capabilities || sessionInfo.capabilities.some(c=>c.action===action);
  const preferenceKey=base=>staticPreview || actor?.id==='lsnADMIN'?base:base+':'+(actor?.id||'signed-out')+':'+JSON.stringify(sessionInfo?.activeContext||{});

  const [page, setPage] = useState("overview"),
    [profile, setProfile] = useState("ADMIN"),
    [query, setQuery] = useState(""),
    [sector, setSector] = useState(sectors[0]),
    [range, setRange] = useState("Todas as faixas"),
    [period, setPeriod] = useState("Últimos 6 meses"),
    [startupState, setStartupState] = useState(""),
    [modal, setModal] = useState(null),
    [selected, setSelected] = useState([]),
    [toast, setToast] = useState(""),
    [notifications, setNotifications] = useState(false),
    [menu, setMenu] = useState(false),
    [sidebarCollapsed, setSidebarCollapsed] = useState(false),
    [read, setRead] = useState(false);
  const [advanced, setAdvanced] = useState({ ...defaultFilters });
  const [purposeDismissed, setPurposeDismissed] = usePreference(
    preferenceKey("adtis-purpose-dismissed-v1"),
    false,
    (v) => v === true,
  );
  const [favorites, setFavorites] = usePreference(
    preferenceKey("adtis-favorites-v2"),
    [],
    validFavorites,
  );
  const [views, setViews] = usePreference(preferenceKey("adtis-views-v2"), [], (v) =>
    Array.isArray(v)
      ? v
          .filter(
            (x) =>
              x &&
              typeof x.name === "string" &&
              typeof x.query === "string" &&
              typeof x.sector === "string" &&
              typeof x.range === "string",
          )
          .slice(0, 5)
          .map((x) => ({
            ...x,
            name: x.name.slice(0, 40),
            filters: validFilters(x.filters),
          }))
      : [],
  );
  const [preferences, setPreferences] = usePreference(
    preferenceKey("adtis-display-v2"),
    { density: "comfortable", contrast: false },
    (v) => ({
      density: v?.density === "compact" ? "compact" : "comfortable",
      contrast: v?.contrast === true,
    }),
  );
  function toggleFavorite(id) {
    setFavorites(
      favorites.includes(id)
        ? favorites.filter((x) => x !== id)
        : [...favorites, id].slice(-100),
    );
  }
  function resetFilters() {
    setQuery("");
    setSector(sectors[0]);
    setRange("Todas as faixas");
    setAdvanced({ ...defaultFilters });
  }
  const [archived, setArchived] = useState([]);
  const [vault, setVault] = useState([]);
  const [trash, setTrash] = useState([]);
  const [analysisDirty, setAnalysisDirty] = useState(false);
  const [startups, setStartups] = useState([]),
        [activeAnalysis, setActiveAnalysis] = useState(null),
    [connectionState, setConnectionState] = useState("loading"),
    [connectionError, setConnectionError] = useState(""),
    [auditRows, setAuditRows] = useState([]),
    [auditSearch, setAuditSearch] = useState(""),
    [auditAction, setAuditAction] = useState(""),
    [metrics, setMetrics] = useState({
      pendingApprovals: 0,
      published: 0,
      inProgress: 0,
      inReview: 0,
      average: 0,
      flags: 0,
      flagged: 0,
      bands: [],
    });
  const [v2Target,setV2Target]=useState(null);
  const [accessToken, setAccessToken] = useState(() => {
    const m = window.location.hash.match(
      /^#acesso\/(?:invite|recovery)\/([a-f0-9]{64})$/,
    );
    if (m) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      return m[1];
    }
    return null;
  });
  const [captureSlug,setCaptureSlug]=useState(()=>window.location.hash.match(/^#captacao\/([a-f0-9-]{36})$/)?.[1]||null);
  useEffect(() => {
    const changed = () => {
      const invitation = window.location.hash.match(/^#acesso\/(?:invite|recovery)\/([a-f0-9]{64})$/);
      if (invitation) {
        setAccessToken(invitation[1]);
        setCaptureSlug(null);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } else {
        setCaptureSlug(window.location.hash.match(/^#captacao\/([a-f0-9-]{36})$/)?.[1] || null);
      }
    };
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, []);
  const workspaceLoad = React.useRef(0);
  const identityEpoch = React.useRef(0);
  function clearIdentity() {
    identityEpoch.current++;
    workspaceLoad.current++;
    setActor(null);setSessionInfo(null);setStartups([]);setArchived([]);setVault([]);setTrash([]);setAuditRows([]);setMetrics(blankMetrics());
    setActiveAnalysis(null);setAnalysisDirty(false);setModal(null);setV2Target(null);setPage("overview");setSelected([]);
    setLoginPassword("");setLoginCode("");setConnectionError("");setConnectionState("idle");
  }
  async function switchBrowserAccount(slot) {
    selectAccount(slot);
    clearIdentity();
    await connect();
  }
  async function refreshWorkspace() {
    const epoch = identityEpoch.current;
    const s = await api("/session");
    if (epoch !== identityEpoch.current) return;
    workspaceLoad.current++;
    setStartups([]);setArchived([]);setVault([]);setTrash([]);setAuditRows([]);setMetrics(blankMetrics());setActiveAnalysis(null);setModal(null);
    setSessionInfo(s);setActor({...s.actor,capabilities:s.capabilities});setProfile(s.actor.role);
    await loadWorkspace(s.actor,s);
  }
  // Busca listas, indicadores e auditoria; evita que uma resposta antiga substitua um carregamento mais
  // recente.
  async function loadWorkspace(user = actor, permissions = sessionInfo) {
    if (permissions?.activeContext && permissions.activeContext.type!=="INTERNAL") return;
    const allowed = (action) =>
      !permissions?.capabilities ||
      permissions.capabilities.some(
        (c) => c.action === action && c.context === "INTERNAL",
      );
    const optional = async (action, path, fallback) => {
      if (!allowed(action)) return fallback;
      try {
        return await api(path);
      } catch (e) {
        if (e.status === 403) return fallback;
        throw e;
      }
    };
    const loadId = ++workspaceLoad.current;
    const [list, stats, events, removed, stored, discarded] = await Promise.allSettled(
      [
        optional("startup.read", "/startups", { items: [] }),
        optional(
          "reports.read",
          "/metrics?months=" + (period === "Últimos 12 meses" ? 12 : 6),
          null,
        ),
        optional("audit.read", "/audit-events", { items: [] }),
        optional("retention.read", "/startups/archived", { items: [] }),
        optional("retention.read", "/startups/vault", { items: [] }),
        optional("retention.read", "/startups/trash", { items: [] }),
      ],
    );
    if (loadId !== workspaceLoad.current) return;
    const results=[list,stats,events,removed,stored,discarded];
    const expired=results.find(r=>r.status==='rejected'&&r.reason.status===401);if(expired)throw expired.reason;
    const values=results.map((r,i)=>r.status==='fulfilled'?r.value:(i===1?null:{items:[]}));
    const [loadedList,loadedStats,loadedEvents,loadedRemoved,loadedStored,loadedDiscarded]=values;
    if(results.some(r=>r.status==='rejected'))notify('Um módulo não pôde ser carregado. Os demais continuam disponíveis.');
    setStartups(loadedList.items);
    setArchived(loadedRemoved.items);
    setVault(loadedStored.items);
    setTrash(loadedDiscarded.items);
    if(loadedStats)setMetrics(loadedStats);
    setAuditRows(loadedEvents.items);
  }
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginCode, setLoginCode] = useState("");
  const loginPending = React.useRef(false);
  async function submitLogin(event) {
    event.preventDefault();
    if (loginPending.current) return;
    loginPending.current = true;
    setConnectionState("loading");
    setConnectionError("");
    setLoginCode("");
    try {
      await loginAdmin(loginName.trim(), loginPassword);
      setLoginPassword("");
      await connect("ADMIN");
    } catch (error) {
      setConnectionState("error");
      setLoginPassword("");
      setLoginCode(error.code || "");
      setConnectionError(error.message);
    } finally {
      loginPending.current = false;
    }
  }
  // Inicia a sessão demonstrativa e carrega o workspace; falhas são apresentadas ao usuário.
  async function connect(p = profile) {
    const epoch = ++identityEpoch.current;
    setConnectionState("loading");
    setConnectionError("");
    try {
      const session = staticPreview
        ? await startSession(p)
        : await api("/session");
      if (epoch !== identityEpoch.current) return;
      setStartups([]);
      setArchived([]);
      setVault([]);
      setTrash([]);
      setAuditRows([]);setMetrics(blankMetrics());
      setActiveAnalysis(null);
      setActor({...session.actor,capabilities:session.capabilities});
      setSessionInfo(session);
      setProfile(staticPreview?p:session.actor.role);
      await loadWorkspace(session.actor, session);
      if (epoch !== identityEpoch.current) return;
      setConnectionState("connected");
    } catch (e) {
      if (epoch !== identityEpoch.current) return;
      setConnectionState("error");
      setConnectionError(e.message);
    }
  }
  useEffect(() => {
    connect("ADMIN");
  }, []);
  useEffect(()=>{
    const refresh=async()=>{const epoch=identityEpoch.current;try{const s=await api('/session');if(epoch!==identityEpoch.current)return;
      const changed=s.authorizationVersion!==sessionInfo?.authorizationVersion || JSON.stringify(s.activeContext)!==JSON.stringify(sessionInfo?.activeContext);
      if(changed){
        workspaceLoad.current++;setStartups([]);setArchived([]);setVault([]);setTrash([]);setAuditRows([]);setMetrics(blankMetrics());setActiveAnalysis(null);
      }
      setSessionInfo(s);setActor({...s.actor,capabilities:s.capabilities});if(changed)await loadWorkspace(s.actor,s);
    }catch(e){notify(e.message);}};
    const restored=async event=>{try{
      let s=event.detail.session;
      if(s.actor.id!==actor?.id){setStartups([]);setArchived([]);setVault([]);setTrash([]);setAuditRows([]);setMetrics(blankMetrics());setActiveAnalysis(null);setPage('overview');}
      else if(sessionInfo?.activeContext?.type!=='NONE' && s.capabilities && s.activeContext.type==='NONE') {
        await api('/identity/context',{method:'POST',body:{type:sessionInfo.activeContext.type,startupId:sessionInfo.activeContext.startupId}});s=await api('/session');
      }
      setActor({...s.actor,capabilities:s.capabilities});setSessionInfo(s);setProfile(s.actor.role);
      await loadWorkspace(s.actor,s);setConnectionState("connected");event.detail.resolve();
    }catch(e){event.detail.reject(e);}};
    addEventListener('adtis:authorization-changed',refresh);addEventListener('adtis:session-restored',restored);
    return()=>{removeEventListener('adtis:authorization-changed',refresh);removeEventListener('adtis:session-restored',restored);};
  },[actor?.id,JSON.stringify(sessionInfo?.activeContext),sessionInfo?.authorizationVersion]);
  useEffect(() => {
    if (sessionInfo?.capabilities && sessionInfo.activeContext.type === "INTERNAL" && !canOpenPage(sessionInfo, page)) {
      setPage(firstAvailablePage(sessionInfo));
      setModal(null);
      setActiveAnalysis(null);
      setAnalysisDirty(false);
    }
  }, [sessionInfo, page]);

  useEffect(() => {
    if (actor) loadWorkspace().catch((e) => notify(e.message));
  }, [period]);
  const rankingRows = startups.map(s=>({...s,rankingReference:s.disecPublished || s.disecApproved,index:(s.disecPublished || s.disecApproved)?.result?.final ?? null}));
  const ranked = published(rankingRows),
    basicFiltered = filterStartups(
      profile === "USUÁRIO" ? ranked : page === "ranking" ? rankingRows : startups,
      query,
      sector,
      range,
    ),
    filtered =
      page === "startups" && startupState
        ? basicFiltered.filter((s) => s.state === startupState)
        : page === "ranking"
          ? refineRanking(basicFiltered, advanced, favorites, {administrative: profile !== "USUÁRIO"})
          : basicFiltered,
    canEdit = sessionInfo?.capabilities ? canAction("evaluation.read") : profile !== "USUÁRIO";
  const notify = (s) => {
    setToast(s);
    setTimeout(() => setToast(""), 4500);
  };
  // Troca a página e limpa filtros de contexto, pedindo confirmação quando existem alterações não
  // salvas.
  function go(p) {
    if (!canOpenPage(sessionInfo, p)) {
      notify("Esta função não está disponível nas suas permissões atuais.");
      return false;
    }
    if (
      analysisDirty &&
      !window.confirm(
        "Há alterações não salvas na avaliação ou triagem. Deseja sair sem salvar?",
      )
    )
      return false;
    setAnalysisDirty(false);
    setStartupState("");
    setPage(p);
    setQuery("");
    setSector(sectors[0]);
    setRange("Todas as faixas");
    setAdvanced({ ...defaultFilters });
    setMenu(false);
    setSelected([]);
    setActiveAnalysis(null);
    return true;
  }
  // Escolhe o endpoint de arquivar, excluir ou recuperar conforme o estado recebido e atualiza as listas
  // após confirmação da API.
  async function archiveStartup(
    startup,
    restore,
    body,
    remove = false,
    permanent = false,
  ) {
    await api(
      `/startups/${startup.id}/${permanent ? "permanent-delete" : restore ? (startup.storageState === "VAULT" ? "restore-vault" : startup.storageState === "TRASH" ? "restore-trash" : "restore") : remove ? "delete" : "archive"}`,
      {
        method: "POST",
        body,
      },
    );
    await loadWorkspace();
    setSelected((current) => current.filter((id) => id !== startup.id));
    setActiveAnalysis(null);
    setModal(null);
    if (permanent)
      setFavorites((current) => current.filter((id) => id !== startup.id));
    notify(
      permanent
        ? "Cópia excluída definitivamente. Outros cadastros não foram alterados."
        : restore
          ? "Startup restaurada."
          : staticPreview
            ? "Exemplo removido neste navegador. Você pode restaurá-lo em Gerenciar dados."
            : remove
              ? "Empresa enviada à lixeira por 15 dias; depois ficará no Baú para consulta."
              : "Startup arquivada e registrada na auditoria.",
    );
  }
  // Limpa apenas preferências deste navegador; não remove cadastros, avaliações nem auditoria do
  // servidor.
  function clearLocalData(kind) {
    if (kind === "favorites") setFavorites([]);
    if (kind === "views") setViews([]);
    if (kind === "preferences")
      setPreferences({ density: "comfortable", contrast: false });
    setModal(null);
    notify("Dados locais removidos.");
  }
  // Exporta a coleção selecionada do navegador, protegendo células contra fórmulas de planilha.
  function exportCSV(items) {
    const cols = ["Startup", "Setor", "Índice", "Faixa", "Publicação"];
    const cell = csvCell;
    const content =
      "\ufeff" +
      [
        cols,
        ...items.map((s) => [
          s.name,
          s.sector,
          s.index,
          s.maturity,
          dateBR(s.date),
        ]),
      ]
        .map((r) => r.map(cell).join(";"))
        .join("\n");
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "adtis-ranking-demo-v12.csv";
    a.click();
    URL.revokeObjectURL(url);
    notify("Ranking demonstrativo exportado em CSV.");
  }
  // Abre a análise vinculada quando disponível; registros sem análise usam o resumo de detalhes.
  function openStartup(s) {
    if (s.analysisId && canEdit) {
      if (go("analyses")) setActiveAnalysis(s.analysisId);
    } else setModal({ type: "detail", startup: s });
  }
  const navGroups = buildDashboardNavigation({
    canAction,
    canOpenPage,
    session: sessionInfo,
    hasCapabilities: Boolean(sessionInfo?.capabilities),
    profile,
  });
  if (accessToken)
    return (
      <main className="auth-page">
        <AccessAcceptance
          initialToken={accessToken}
          onDone={async (slug, login) => {detachAccount();clearIdentity();setLoginName(login || '');setAccessToken(null);window.history.replaceState(null,'',window.location.pathname+(slug?'#captacao/'+slug:''));if(slug)setCaptureSlug(slug);}}
        />
      </main>
    );
  if(captureSlug) return <CaptureEntry key={captureSlug+':'+(actor?.id||'anonymous')+JSON.stringify(sessionInfo?.activeContext)} slug={captureSlug} session={sessionInfo} onBack={()=>{window.history.replaceState(null,'',window.location.pathname);setCaptureSlug(null);}}/>;
  if (actor && sessionInfo?.capabilities && sessionInfo.activeContext.type!=="INTERNAL")
    return (
      <div className="app-shell">
        <main style={{ gridColumn: "1 / -1", width: "100%" }}>
          <V2Workspace target={v2Target}
            key={actor.id+JSON.stringify(sessionInfo.activeContext)+sessionInfo.authorizationVersion}
            session={sessionInfo}
            onRefresh={refreshWorkspace}
          />
          <BrowserAccounts actor={actor} onSwitch={switchBrowserAccount} />
          <button
            className="button secondary"
            onClick={async () => {
              await logoutAdmin();
              clearIdentity();
            }}
          >
            Sair
          </button>
        </main>
      </div>
    );
  if (!staticPreview && (!actor || connectionState !== "connected"))
    return (
      <main className="auth-page">
        <div className="auth-form">
        <form className="auth-form" onSubmit={submitLogin}>
          <h1>ADTIS</h1>
          <p>Acesso seguro à ADTIS</p>
          <p id="login-help">Contas convidadas entram com o e-mail do convite e a senha própria definida na ativação.</p>
          <label htmlFor="admin-user">Usuário</label>
          <input
            id="admin-user"
            aria-describedby="login-help"
            placeholder="Seu e-mail ou usuário"
            autoComplete="username"
            value={loginName}
            onChange={(e) => setLoginName(e.target.value)}
            required
            maxLength={100}
          />
          <label htmlFor="admin-password">Senha</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            required
          />
          {connectionError && <p role="alert">{connectionError}</p>}{loginGuidance(loginCode) && <p role="status">{loginGuidance(loginCode)}</p>}<button type="button" className="text-button" onClick={()=>dispatchEvent(new CustomEvent('adtis:recovery-required', {detail:{login:loginName.trim()}}))}>Recuperar acesso</button>
          <button
            type="submit"
            className="button primary"
            disabled={connectionState === "loading"}
          >
            Entrar
          </button>
        </form>
        <BrowserAccounts onSwitch={switchBrowserAccount} />
        <RegistrationRequest />
        </div>
      </main>
    );
  return (
    <div
      className={`app-shell adtis-new-dashboard-shell ${sidebarCollapsed ? "adtis-is-collapsed" : ""} density-${preferences.density} ${preferences.contrast ? "contrast-strong" : ""}`}
    >
      <a className="skip-link" href="#workspace-content">
        Ir para o conteúdo
      </a>
      {menu && (
        <button
          className="sidebar-overlay"
          aria-label="Fechar menu"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="sidebar-column">
        <aside className={"sidebar " + (menu ? "open" : "")}>
          <div className="adtis-sidebar-brand"><Logo /><button type="button" className="adtis-sidebar-collapse" aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"} title={sidebarCollapsed ? "Expandir menu" : "Recolher menu"} aria-pressed={sidebarCollapsed} onClick={() => setSidebarCollapsed(value => !value)}><Menu size={19} /></button></div>
          <nav aria-label="Navegação principal ADTIS 2.0">
            {navGroups.map(([label, items]) => (
              <div className="nav-group" key={label}>
                <p>{label}</p>
                {items.map((p) => {
                  const Icon = icons[p];
                  return (
                    <button
                      key={p}
                      aria-current={page === p ? "page" : undefined}
                      className={"nav-item " + (page === p ? "active" : "")}
                      title={names[p]}
                      onClick={() => go(p)}
                    >
                      <Icon size={18} />
                      <span>{names[p]}</span>
                      {p === "analyses" && <b>{metrics.inProgress}</b>}
                      {p === "overview" && page === p && (
                        <span className="active-dot" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <button
              className="help-link"
              onClick={() => setModal({ type: "help" })}
            >
              <HelpCircle size={17} /> Central de ajuda{" "}
              <ArrowUpRight size={14} />
            </button>
            <div className="sidebar-user">
              <span className="avatar">{userInitial(actor?.name)}</span>
              <div>
                <strong>{actor?.name || "Carregando…"}</strong>
                <span>
                  {accountRoleLabel(sessionInfo || {actor})}
                </span>
              </div>
              <span className="online-dot" />
            </div>
          </div>
        </aside>
      </div>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Abrir menu"
              onClick={() => setMenu(true)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{names[page]}</strong>
          </div>
          <div className="top-actions">
            {!staticPreview && <BrowserAccounts actor={actor} onSwitch={switchBrowserAccount} />}
            {sessionInfo?.contexts?.length > 1 && <label>Contexto<select aria-label="Contexto" value="" onChange={async e => {if(e.target.value === "")return;try{const c=sessionInfo.contexts[Number(e.target.value)];await api("/identity/context",{method:"POST",body:{type:c.type,startupId:c.startupId}});await refreshWorkspace();}catch(error){notify(error.message);}}}><option value="">{contextLabel(sessionInfo.activeContext)}</option>{sessionInfo.contexts.map((c,i)=><option key={i} value={i}>{contextLabel(c)}</option>)}</select></label>}
            {!staticPreview && (
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    await logoutAdmin();
                    clearIdentity();
                  } catch (error) {
                    notify(error.message);
                  }
                }}
              >
                Sair
              </button>
            )}
            <span className="demo-indicator">
              <span />{" "}
              {staticPreview ? "Ambiente demonstrativo" : "Ambiente autenticado"}
            </span>
            <div className="top-divider" />
            {sessionInfo?.capabilities ? <NotificationBell key={actor?.id+JSON.stringify(sessionInfo.activeContext)} onNavigate={item=>{setV2Target(item);go("supervision");}}/> : (            <div className="notification-wrap">
              <button
                className="icon-button notification"
                aria-label="Notificações"
                aria-expanded={notifications}
                onClick={() => setNotifications(!notifications)}
              >
                <Bell size={19} />
                {!read && <i />}
              </button>
              {notifications && (
                <div className="notification-panel">
                  <div className="panel-title">
                    Notificações{" "}
                    <button
                      aria-label="Marcar todas como lidas"
                      onClick={() => setRead(true)}
                    >
                      <CheckCheck size={17} />
                    </button>
                  </div>
                  <small>ATIVIDADES DE EXEMPLO</small>
                  <p>
                    <b>Pulse AI aguarda revisão</b>
                    <span>Uma análise está pronta para revisão humana.</span>
                  </p>
                  <p>
                    <b>Ranking v12 publicado</b>
                    <span>5 startups compõem a versão demonstrativa.</span>
                  </p>
                  {read && <Badge tone="green">Todas lidas</Badge>}
                </div>
              )}
            </div>)}
            <span className="avatar small">{userInitial(actor?.name)}</span>
          </div>
        </header>
        <main className={"adtis-premium-content adtis-dashboard-" + (page || "none")}>
          <div className="page-heading adtis-premium-heading" id="workspace-content" tabIndex={-1}>
            <div>
              <div className="eyebrow">ADTIS 2.0 · PAINEL DE GESTÃO</div>
              <h1>
                {page === "overview"
                  ? "Visão Geral"
                  : names[page]}
              </h1>
              <p>
                {page === "overview"
                  ? "Acompanhe a maturidade, descubra potencial e transforme evidências em direção."
                  : page === "ranking"
                    ? "Evidências que revelam o potencial de cada startup."
                    : page === "startups"
                      ? "Conheça e acompanhe as startups do seu ecossistema."
                      : page === "acompanhamento"
                        ? "Carteira empresarial, planos, documentos e reavaliações vinculados ao banco de dados."
                      : page === "analyses"
                        ? "Da triagem à revisão humana. Cada etapa, com rastreabilidade."
                        : page === "reports"
                          ? "Transforme avaliações em uma perspectiva do ecossistema."
                          : "Uma base consistente para decisões mais seguras."}
              </p>
            </div>
            <div className="heading-actions">
              <button
                className="button secondary display-button"
                aria-label="Preferências de leitura"
                onClick={() => setModal({ type: "preferences" })}
              >
                <Settings2 size={16} />
                <span>Visualização</span>
              </button>
              <span className="admin-only-badge">
                <ShieldCheck size={16} />
                {accountRoleLabel(sessionInfo || {actor})}
              </span>
              {canAction("startup.analysis.create") && ["overview", "startups"].includes(page) && (
                <button
                  className="button primary"
                  onClick={() => setModal({ type: "new" })}
                >
                  <Plus size={17} /> Nova startup
                </button>
              )}
              {page === "ranking" && (
                <button
                  className="button primary"
                  onClick={() => exportCSV(filtered)}
                >
                  <Download size={16} /> Exportar ranking
                </button>
              )}
            </div>
          </div>
          {connectionState === "error" && (
            <div className="workflow-alert error" role="alert">
              <Flag size={18} />
              <div>
                <strong>API indisponível</strong>
                <p>{connectionError}</p>
              </div>
              <button className="button secondary" onClick={() => connect()}>
                Reconectar
              </button>
            </div>
          )}
          {connectionState === "loading" && (
            <div className="connection-banner" role="status">
              {staticPreview ? "Carregando a prévia demonstrativa…" : "Conectando ao ambiente autenticado…"}
            </div>
          )}
          {connectionState === "connected" && (
            <div className="connection-banner">
              <span className="live-dot" />{" "}
              {staticPreview
                ? "Demonstração do Administrador · Arquivamento local neste navegador"
                : "PostgreSQL conectado"}{" "}
              <span>·</span>{" "}
              {staticPreview ? "Perfil demonstrativo" : "Sessão ativa"}: {actor?.name}
            </div>
          )}

          {["overview", "ranking", "reports"].includes(page) && (
            <div className="publication-bar">
              <div>
                <span className="live-dot" />

                <strong>
                  {metrics.published > 0
                    ? "Resultados DISEC publicados"
                    : "Ranking DISEC aguardando avaliações"}
                </strong>

                <span className="bar-separator">/</span>

                <span>
                  {metrics.published} startup(s) com resultado publicado
                </span>
              </div>
            </div>
          )}

          {!page && <section className="card"><h2>Acesso sem módulos disponíveis</h2><p>Você entrou, mas não há funções liberadas neste contexto. Solicite ao administrador a revisão das permissões.</p></section>}
          {page === "data" && (
            <AdminData
              items={startups}
              archived={archived}
              vault={vault}
              trash={trash}
              onInspect={openStartup}
              onRefresh={() => loadWorkspace().catch((e) => notify(e.message))}
              onDelete={(startup) => setModal({ type: "delete", startup })}
              onPurge={(startup) =>
                setModal({ type: "permanent-delete", startup })
              }
              onArchive={(startup) => setModal({ type: "archive", startup })}
              onRestore={(startup) => setModal({ type: "restore", startup })}
              onClear={(kind, label) =>
                setModal({ type: "clear-data", kind, label })
              }
              favoritesCount={favorites.length}
              viewsCount={views.length}
            />
          )}
          {page === "triage" && canEdit && (
            <>
              <TriageQueue items={startups} onOpen={openStartup} />
              {sessionInfo?.capabilities && (
                <StaffOperations session={sessionInfo} focus="capture" />
              )}
            </>
          )}
          {page === "pending" && canEdit && (
            <PendingPanel items={startups} onOpen={openStartup} onNavigate={go} />
          )}
          {page === "overview" && canAction("reports.read") && (
            <>
              <FollowUp
                items={startups}
                canEdit={canEdit}
                favorites={
                  ranked.filter((s) => favorites.includes(s.id)).length
                }
                onPending={() => go("pending")}
                onRanking={(favoriteOnly = false) => {
                  go("ranking");
                  setAdvanced({
                    ...defaultFilters,
                    favoritesOnly: favoriteOnly === true,
                  });
                }}
              />
              <div className="stats-grid">
                <Stat
                  icon={Building2}
                  label="Startups no ecossistema"
                  value={startups.length.toString().padStart(2, "0")}
                  foot={`${metrics.approved ?? 0} com DISEC aprovado · ${metrics.published} publicado(s)`}
                  change="Ecossistema"
                  tone="blue"
                />
                <Stat
                  icon={ClipboardCheck}
                  label="Análises em andamento"
                  value={metrics.inProgress.toString().padStart(2, "0")}
                  foot={`${metrics.inReview} aguardando revisão humana`}
                  change="Em acompanhamento"
                  tone="purple"
                />
                <Stat
                  icon={TrendingUp}
                  label="Índice médio de maturidade"
                  value={metrics.evaluation?.average ?? "—"}
                  suffix="/ 100"
                  foot={`${metrics.evaluation?.count || 0} avaliações calculadas no período`}
                  change="Somente avaliações DISEC aprovadas"
                  tone="teal"
                />

                <Stat
                  icon={ClipboardCheck}
                  label="Aguardando aprovação DISEC"
                  value={String(metrics.pendingApprovals ?? 0).padStart(2, "0")}
                  foot="Avaliações atuais concluídas sem aprovação administrativa"
                  change="Decisão do administrador"
                  tone="orange"
                />
              </div>

              <EvaluationCharts
                evaluation={metrics.evaluation}
                period={period}
                onPeriodChange={setPeriod}
              />
              <div className="lower-grid">
                <section className="card ranking-card">
                  <div className="card-heading">
                    <div>
                      <h2>
                        <Trophy size={17} className="blue-text" /> Destaques do
                        ranking
                      </h2>
                      <p>As startups que estão à frente em maturidade.</p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => go("ranking")}
                    >
                      Ver ranking completo <ArrowRight size={15} />
                    </button>
                  </div>
                  <RankingTable
                    items={ranked.slice(0, 4)}
                    onDetail={(s) => setModal({ type: "detail", startup: s })}
                    compact
                  />
                </section>
                <section className="card pipeline-card">
                  <div className="card-heading">
                    <div>
                      <h2>Jornada de avaliação</h2>
                      <p>Da primeira análise à publicação.</p>
                    </div>
                    <button
                      className="icon-button"
                      aria-label="Ver jornada de avaliação"
                      onClick={() =>
                        canEdit ? go("analyses") : setModal({ type: "journey" })
                      }
                    >
                      <ArrowUpRight size={17} />
                    </button>
                  </div>
                  <div className="journey">
                    {[
                      [
                        "Triagem",
                        "Validação cadastral",
                        startups.filter((s) => s.state === "EM_TRIAGEM").length,
                        "blue",
                      ],
                      [
                        "Auditoria",
                        "Análise de evidências",
                        startups.filter((s) => s.state === "EM_AUDITORIA")
                          .length,
                        "purple",
                      ],
                      [
                        "Revisão humana",
                        "Validação por especialistas",
                        startups.filter((s) => s.state === "EM_REVISAO").length,
                        "orange",
                      ],
                      [
                        "Publicadas",
                        "Maturidade disponível",
                        metrics.published,
                        "teal",
                      ],
                    ].map(([n, d, v, c], i) => (
                      <div className="journey-step" key={n}>
                        <span className={"step-icon " + c}>
                          {i === 3 ? <Check size={14} /> : i + 1}
                        </span>
                        <div>
                          <strong>{n}</strong>
                          <span>{d}</span>
                        </div>
                        <b>{v.toString().padStart(2, "0")}</b>
                      </div>
                    ))}
                  </div>
                  <div className="pipeline-note">
                    <ShieldCheck size={15} /> Toda publicação passa por revisão
                    humana.
                  </div>
                </section>
              </div>
            </>
          )}
          {page === "ranking" && (
            <section className="adtis-ranking-panorama" aria-label="Panorama do ranking geral">
              <div className="adtis-dashboard-section-title">
                <div><span className="section-kicker">PANORAMA DO ECOSSISTEMA</span><h2>Ranking Geral</h2><p>Resultados oficiais, avaliações em andamento e empresas que ainda precisam ser analisadas.</p></div>
                <div className="adtis-dashboard-section-actions">
                  {canOpenPage(sessionInfo, "startups") && <button type="button" className="button secondary" onClick={() => go("startups")}><Building2 size={16}/> Ver todas as empresas</button>}
                  {canOpenPage(sessionInfo, "acompanhamento") && <button type="button" className="button secondary" onClick={() => go("acompanhamento")}><Activity size={16}/> Acompanhamento 360°</button>}
                </div>
              </div>
              <div className="adtis-dashboard-metrics">
                <div><small>Empresas cadastradas</small><strong>{startups.length}</strong><span>Carteira autorizada</span></div>
                <div><small>DISEC aprovado</small><strong>{metrics.approved ?? 0}</strong><span>Aprovações registradas</span></div>
                <div><small>Resultados publicados</small><strong>{metrics.published ?? 0}</strong><span>Visíveis no ranking oficial</span></div>
                <div><small>Em análise</small><strong>{metrics.inProgress ?? 0}</strong><span>Ainda sem publicação atual</span></div>
              </div>
              <div className="adtis-dashboard-chart-wrap">
                <div className="adtis-dashboard-chart-title"><h3>Distribuição e evolução</h3><p>Indicadores calculados a partir dos registros disponíveis; nenhuma série fictícia foi acrescentada.</p></div>
                <EvaluationCharts evaluation={metrics.evaluation} period={period} onPeriodChange={setPeriod} />
              </div>
            </section>
          )}
          {(page === "ranking" || page === "startups") && (
            <section className="card listing-card">
              <div className="listing-title">
                <div>
                  <h2>
                    {page === "ranking"
                      ? "Ranking administrativo"
                      : "Todas as startups"}{" "}
                    <span className="count">{filtered.length}</span>
                  </h2>
                  <p>
                    {page === "ranking"
                      ? "Todas as empresas autorizadas · posições somente para resultados elegíveis e publicados"
                      : staticPreview
                        ? "Dados fictícios para explorar a plataforma"
                        : "Empresas cadastradas, inclusive as que ainda não possuem avaliação DISEC"}
                  </p>
                </div>
                {page === "ranking" && (
                  <button
                    disabled={selected.length < 2}
                    className="button secondary"
                    onClick={() => setModal({ type: "compare" })}
                  >
                    <Layers3 size={16} /> Comparar{" "}
                    {selected.length > 0 && `(${selected.length})`}
                  </button>
                )}
              </div>
              <Filters
                {...{ query, setQuery, sector, setSector, range, setRange }}
                sectorOptions={filterSectorOptions(startups)}
                showRange={page === "ranking"}
              />
              {page === "startups" && (
                <div className="workbench-toolbar">
                  <select
                    aria-label="Filtrar startups por etapa"
                    value={startupState}
                    onChange={(e) => setStartupState(e.target.value)}
                  >
                    <option value="">Todas as etapas</option>
                    {[
                      "EM_TRIAGEM",
                      "EM_AUDITORIA",
                      "EM_REVISAO",
                      "CONCLUIDA",
                      "PUBLICADA",
                      "REPROVADA_TRIAGEM",
                    ].map((st) => (
                      <option key={st} value={st}>
                        {stateNames[st] || st}
                      </option>
                    ))}
                  </select>
                  <span>{filtered.length} startups nesta seleção</span>
                </div>
              )}
              {page === "ranking" && (
                <RankingTools
                  filters={advanced}
                  setFilters={setAdvanced}
                  favorites={favorites.filter((id) =>
                    ranked.some((s) => s.id === id),
                  )}
                  views={views}
                  setViews={setViews}
                  query={query}
                  sector={sector}
                  range={range}
                  onRestore={(v) => {
                    setQuery(v.query);
                    setSector(v.sector);
                    setRange(v.range);
                    setAdvanced(validFilters(v.filters));
                  }}
                  onReset={resetFilters}
                />
              )}
              {page === "ranking" && (
                <RankingSummary
                  items={filtered}
                  total={startups.length}
                  favorites={favorites}
                  selected={selected}
                  onSelect={setSelected}
                  onClear={() => setSelected([])}
                  positions={Object.fromEntries(
                    ranked.map((s, i) => [s.id, i + 1]),
                  )}
                />
              )}
              {page === "ranking" && selected.length > 0 && (
                <div className="comparison-tray">
                  <span>{selected.length}/3 para comparar</span>
                  {ranked
                    .filter((s) => selected.includes(s.id))
                    .map((s) => (
                      <button
                        key={s.id}
                        onClick={() =>
                          setSelected(selected.filter((id) => id !== s.id))
                        }
                      >
                        {s.name}
                        <X size={13} />
                        <span className="sr-only">Remover da comparação</span>
                      </button>
                    ))}
                  <button
                    className="button primary"
                    disabled={selected.length < 2}
                    onClick={() => setModal({ type: "compare" })}
                  >
                    Comparar agora
                    <ArrowRight size={15} />
                  </button>
                  <button
                    className="text-action"
                    onClick={() => setSelected([])}
                  >
                    Limpar
                  </button>
                </div>
              )}
              {page === "ranking" ? (
                <RankingTable
                  favorites={favorites}
                  onFavorite={toggleFavorite}
                  positions={Object.fromEntries(
                    ranked.map((s, i) => [s.id, i + 1]),
                  )}
                  onArchive={(startup) =>
                    setModal({ type: "archive", startup })
                  }
                  items={filtered}
                  onDetail={(s) => setModal({ type: "detail", startup: s })}
                  selected={selected}
                  onSelect={(id) => {
                    if (selected.includes(id))
                      setSelected(selected.filter((i) => i !== id));
                    else if (selected.length < 3)
                      setSelected([...selected, id]);
                    else notify("Compare no máximo 3 startups por vez.");
                  }}
                />
              ) : (
                <div className="startup-grid">
                  {filtered.map((s) => (
                    <div className="startup-card-wrap" key={s.id}>
                      <button
                        className="startup-card"
                        onClick={() => openStartup(s)}
                      >
                        <div className="startup-card-top">
                          <CompanyAvatar s={s} />
                          <ArrowUpRight size={18} />
                        </div>
                        <h3>{s.name}</h3>
                        <p>
                          {s.sector} <span>·</span> {s.city}
                        </p>

                        <div className="startup-card-bottom">
                          <Badge tone={s.disecApproved ? "green" : "blue"}>
                            {s.evaluationLabel || (s.disecApproved
                              ? "DISEC aprovado"
                              : s.state === "PUBLICADA"
                                ? "Publicada no histórico"
                                : stateNames[s.state] || "Em avaliação")}
                          </Badge>

                          <strong>
                            {s.disecApproved
                              ? `${s.disecApproved.result.final.toFixed(2)} pts DISEC · v${s.disecApproved.methodVersion}${s.disecApproved.currentAnalysis ? "" : " · anterior"}`
                              : s.index != null
                                ? `${s.index} pts (legado)`
                                : "DISEC pendente"}
                          </strong>
                        </div>
                        {page === "startups" && (
                          <div className="startup-oversight">
                            <span>
                              Responsável: {s.responsible || "Não atribuído"}
                            </span>
                            <span>
                              Origem: {s.campaignOrigin || "Cadastro administrativo"}
                            </span>
                            <span>
                              Próxima ação: {s.nextAction || "Sem ação pendente"}
                            </span>
                          </div>
                        )}
                      </button>
                      <button
                        className="startup-remove button secondary danger"
                        onClick={() =>
                          setModal({ type: "archive", startup: s })
                        }
                      >
                        <Archive size={15} />
                        Arquivar startup
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {filtered.length === 0 && (
                <Empty
                  onClear={() => {
                    resetFilters();
                  }}
                />
              )}
              <div className="table-bottom">
                <span>
                  {filtered.length}{" "}
                  {page === "ranking"
                    ? "empresas autorizadas"
                    : "startups encontradas"}
                </span>
                <span>
                  {staticPreview
                    ? "Dados demonstrativos · Novembro de 2026"
                    : page === "ranking"
                      ? "Cadastro completo autorizado; classificação somente após publicação"
                      : "Cadastro e classificação são exibidos separadamente"}
                </span>
              </div>
              {page === "startups" &&
                sessionInfo?.capabilities &&
                canAction("workflow.read") && (
                  <StaffOperations session={sessionInfo} focus="workflow" />
                )}
            </section>
          )}
          {page === "analyses" && !activeAnalysis && (
            <section className="adtis-analyses-panorama" aria-label="Situação da central de análises">
              <div className="adtis-dashboard-section-title">
                <div><span className="section-kicker">OPERAÇÃO E VALIDAÇÃO</span><h2>Fila de Análises</h2><p>Triagem, auditoria, revisão e encaminhamento DISEC, com atualização a partir da API.</p></div>
                {canOpenPage(sessionInfo, "pending") && <button type="button" className="button secondary" onClick={() => go("pending")}><Clock3 size={16}/> Ver pendências</button>}
              </div>
              <div className="adtis-dashboard-metrics">
                <div><small>Em triagem</small><strong>{startups.filter(s => s.state === "EM_TRIAGEM").length}</strong><span>Verificação inicial</span></div>
                <div><small>Em auditoria</small><strong>{startups.filter(s => s.state === "EM_AUDITORIA").length}</strong><span>Conferência de evidências</span></div>
                <div><small>Aguardando revisão</small><strong>{metrics.inReview ?? 0}</strong><span>Decisão humana</span></div>
                <div><small>DISEC pendente de aprovação</small><strong>{metrics.pendingApprovals ?? 0}</strong><span>Liberação administrativa</span></div>
              </div>
            </section>
          )}
          {page === "analyses" && activeAnalysis && actor && (
            <Assessment
              key={activeAnalysis + actor.id}
              id={activeAnalysis}
              actor={actor}
              onBack={() => {
                setAnalysisDirty(false);
                setActiveAnalysis(null);
              }}
              onDirtyChange={setAnalysisDirty}
              onUpdated={loadWorkspace}
            />
          )}
          {page === "analyses" && !activeAnalysis && <DisecApproach />}
          {page === "analyses" && !activeAnalysis && (
            <>
              <div className="section-note">
                <ShieldCheck size={18} />
                <div>
                  <strong>
                    A avaliação é um processo humano, apoiado por evidências.
                  </strong>
                  <span>
                    O motor sugere. O analista revisa. O comitê decide.
                  </span>
                </div>
              </div>
              <div className="workbench-toolbar">
                <label>
                  <Search size={16} />
                  <input
                    aria-label="Buscar análises por startup ou setor"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar análise por startup ou setor…"
                  />
                </label>
                <span>{basicFiltered.length} startups encontradas</span>
              </div>
              <div className="kanban">
                {[
                  "EM_TRIAGEM",
                  "EM_AUDITORIA",
                  "EM_REVISAO",
                  "CONCLUIDA",
                  "PUBLICADA",
                  "REPROVADA_TRIAGEM",
                ]
                  .filter(
                    (state) =>
                      !["CONCLUIDA", "REPROVADA_TRIAGEM"].includes(state) ||
                      startups.some((s) => s.state === state),
                  )
                  .map((state, i) => (
                    <section className="kanban-column" key={state}>
                      <h2>
                        <i
                          style={{
                            background: [
                              "#246660",
                              "#69a4a0",
                              "#e4b66c",
                              "#45bba7",
                            ][i],
                          }}
                        />
                        {stateNames[state] ||
                          {
                            CONCLUIDA: "Concluída",
                            REPROVADA_TRIAGEM: "Reprovada",
                          }[state]}
                        <span>
                          {
                            basicFiltered.filter((s) => s.state === state)
                              .length
                          }
                        </span>
                      </h2>
                      {basicFiltered
                        .filter((s) => s.state === state)
                        .map((s) => (
                          <button
                            className="kanban-card"
                            key={s.id}
                            onClick={() => openStartup(s)}
                          >
                            <CompanyAvatar s={s} />
                            <h3>{s.name}</h3>
                            <p>{s.sector}</p>
                            <p>{s.evaluationLabel || stateNames[s.state]}</p>
                            {s.disecApproved && !s.disecApproved.currentAnalysis && <small>Referência aprovada anterior · método v{s.disecApproved.methodVersion}</small>}
                            <div>
                              <span>
                                <Clock3 size={12} /> {dateBR(s.date)}
                              </span>
                              <ArrowUpRight size={14} />
                            </div>
                          </button>
                        ))}
                    </section>
                  ))}
              </div>
              {sessionInfo?.capabilities && (
                <StaffOperations session={sessionInfo} focus="disec" />
              )}
            </>
          )}
          {page === "acompanhamento" && (
            sessionInfo?.capabilities
              ? <Portfolio360 session={sessionInfo} onNavigate={go} />
              : <section className="card portfolio360-empty">Acompanhamento disponível somente com acesso autenticado.</section>
          )}
          {page === "documents" && canOpenPage(sessionInfo, "documents") && sessionInfo?.capabilities && (
            <StaffOperations session={sessionInfo} focus="documents" />
          )}
          {page === "documents" && !sessionInfo?.capabilities && (
            <section className="card">
              <div className="card-heading">
                <div>
                  <h2>Central de documentos</h2>
                  <p>
                    Fluxo ilustrativo de inspeção e extração. Nenhum arquivo
                    real armazenado.
                  </p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => setModal({ type: "document-help" })}
                >
                  <ShieldCheck size={16} /> Política de envio
                </button>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Documento de exemplo</th>
                      <th>Startup</th>
                      <th>Tipo</th>
                      <th>Etapa demonstrativa</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      [
                        "Pitch deck institucional",
                        "Vitta Health",
                        "PDF",
                        "Aprovado",
                      ],
                      ["Relatório técnico", "NeuroSync", "PDF", "Aprovado"],
                      [
                        "Apresentação comercial",
                        "Pulse AI",
                        "PDF",
                        "Em extração",
                      ],
                      [
                        "Projeções financeiras",
                        "Nexo Medical",
                        "XLSX",
                        "Em inspeção",
                      ],
                    ].map(([n, s, t, st]) => (
                      <tr key={n}>
                        <td>
                          <span className="file-name">
                            <FileText size={19} />
                            {n}
                          </span>
                        </td>
                        <td>{s}</td>
                        <td>{t}</td>
                        <td>
                          <Badge tone={st === "Aprovado" ? "green" : "orange"}>
                            {st}
                          </Badge>
                        </td>
                        <td>
                          <button
                            className="icon-button"
                            aria-label={"Informações de " + n}
                            onClick={() => setModal({ type: "document-help" })}
                          >
                            <ArrowUpRight size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {page === "reports" && (
            <ReportsPanel
              evaluation={metrics.evaluation}
              items={startups}
              period={period}
              setPeriod={setPeriod}
            />
          )}
          {page === "criteria" && (
            <CriteriaManager onDirtyChange={setAnalysisDirty} />
          )}
          {page === "people" && sessionInfo?.capabilities && (
            <section className="adtis-people-dashboard-intro" aria-label="Navegação da gestão de pessoas">
              <div className="adtis-dashboard-section-title"><div><span className="section-kicker">GESTÃO DE ACESSOS</span><h2>Gestão de Pessoas</h2><p>Convites, contas, aprovação, permissões e equipes preservados no mesmo módulo autorizado.</p></div></div>
              <nav className="adtis-people-quicknav" aria-label="Áreas da gestão de pessoas">
                <a href="#adtis-people-registration">Solicitações</a>
                <a href="#adtis-people-accounts">Pessoas e convites</a>
                <a href="#adtis-people-invites">Novo convite</a>
                <a href="#adtis-people-teams">Equipes e vínculos</a>
                <a href="#adtis-people-audit">Auditoria da conta</a>
              </nav>
            </section>
          )}
          {(page === "people" || page === "team") && sessionInfo?.capabilities && (
            <AccessManager
              key={actor?.id+":"+sessionInfo.authorizationVersion+":"+JSON.stringify(sessionInfo.activeContext)}
              session={sessionInfo}
              onRefresh={refreshWorkspace}
            />
          )}
          {page === "campaigns" && sessionInfo?.capabilities && (
            <>
              <QuestionnaireBuilder session={sessionInfo} />
              <CampaignManager session={sessionInfo} />
            </>
          )}
          {page === "supervision" && sessionInfo?.capabilities && (
            <StaffOperations session={sessionInfo} target={v2Target} focus="supervision" />
          )}
          {page === "audit" && (
            <section className="card">
              <div className="card-heading">
                <div>
                  <h2>Trilha de auditoria</h2>
                  <p>
                    {staticPreview
                      ? "Ações locais desta aba. Não representam auditoria de produção."
                      : "Eventos persistidos no banco. Aplicação sem permissão para alterar ou apagar eventos."}
                  </p>
                </div>
                <ShieldCheck size={22} className="blue-text" />
              </div>
              <div className="workbench-toolbar">
                <input
                  aria-label="Buscar no histórico de auditoria"
                  placeholder="Buscar ação, responsável ou referência…"
                  value={auditSearch}
                  onChange={(event) => setAuditSearch(event.target.value)}
                />
                <select
                  aria-label="Filtrar histórico por ação"
                  value={auditAction}
                  onChange={(event) => setAuditAction(event.target.value)}
                >
                  <option value="">Todas as ações</option>
                  {[...new Set(auditRows.map((row) => row.action))]
                    .sort()
                    .map((action) => (
                      <option key={action} value={action}>
                        {action.replaceAll("_", " ")}
                      </option>
                    ))}
                </select>
                <span>{auditRows.length} eventos recentes</span>
              </div>
              <div className="audit-list">
                {auditRows
                  .filter(
                    (row) =>
                      (!auditAction || row.action === auditAction) &&
                      (!auditSearch ||
                        foldText(
                          `${row.action} ${row.actor_name || row.actor_id || ""} ${row.target || ""}`,
                        ).includes(foldText(auditSearch))),
                  )
                  .map((row) => [
                    new Date(row.created_at).toLocaleString("pt-BR"),
                    {
                      STARTUP_CREATED: "Startup cadastrada",
                      STARTUP_ARCHIVED:
                        "Startup removida das listas (arquivada)",
                      STARTUP_RESTORED: "Startup restaurada",
                      SCORES_SAVED: "Avaliação salva",
                      ANALYSIS_TRANSITIONED: "Estado da análise alterado",
                      FLAG_CREATED: "Alerta registrado",
                      FLAG_RESOLVED: "Alerta resolvido",
                      COMMENT_CREATED: "Comentário registrado",
                      INVITATION_CREATED: "Convite criado",
                      INVITATION_RESEND_REQUESTED: "Reenvio de convite solicitado",
                      INVITATION_REVOKED: "Convite revogado",
                      INVITATION_EXPIRATION_UPDATED: "Validade do convite alterada",
                      ACTIVATION_PHRASE_CONFIGURED: "Palavra-chave de ativação configurada",
                      ACTIVATION_PHRASE_REPLACED: "Palavra-chave de ativação substituída",
                      ACTIVATION_PHRASE_REVOKED: "Palavra-chave de ativação revogada",
                      ACTIVATION_PHRASE_LOCKED: "Palavra-chave de ativação bloqueada",
                      ACTIVATION_PHRASE_VERIFIED: "Palavra-chave de ativação verificada",
                      EMAIL_VERIFICATION_SENT: "Verificação de e-mail enviada",
                      EMAIL_VERIFIED: "E-mail verificado",
                      INVITATION_ACCEPTED: "Conta ativada por convite",
                      ACCOUNT_PROVISIONED: "Conta provisionada",
                      ACCOUNT_STATE_CHANGED: "Estado da conta alterado",
                      ACCOUNT_ACCESS_UPDATED: "Prazo de acesso alterado",
                      TEMPORARY_ACCESS_ENDED: "Acesso temporário encerrado",
                      SESSIONS_REVOKED: "Sessões revogadas",
                      ROLE_GRANTED: "Permissão concedida",
                      ROLE_REVOKED: "Permissão revogada",
                      PORTFOLIO_TRANSFERRED: "Carteira transferida",
                      EVALUATOR_ASSIGNED: "Analista atribuído",
                      REVIEWER_ASSIGNED: "Revisor independente atribuído",
                      ADMISSION_DECIDED: "Decisão de admissão registrada",
                      EVALUATION_REOPEN_REQUESTED: "Reavaliação solicitada",
                      RESULT_PUBLISHED: "Resultado DISEC liberado",
                      REQUEST_DENIED: "Operação negada",
                      DEMO_SESSION_STARTED: "Sessão demonstrativa iniciada",
                    }[row.action] || row.action,
                    row.target,
                    row.actor_name || row.actor_id || "Solicitante ainda não autenticado",
                    row.id,
                    row.source,
                  ])
                  .map(([t, n, d, a, eventId, source]) => (
                    <div className="audit-row" key={eventId}>
                      <span className="audit-dot" />
                      <div>
                        <strong>{n}</strong>
                        <p>
                          {source === "SECURITY"
                            ? "Evento de identidade e segurança"
                            : "Evento operacional"}
                        </p>
                        <small>Responsável: {a}</small>
                        <details>
                          <summary>Referência técnica</summary>
                          <code>{d}</code>
                        </details>
                      </div>
                      <time>{t}</time>
                    </div>
                  ))}
              </div>
            </section>
          )}
          {page === "settings" && <EnvironmentSettings />}
          <div className="responsibility-note">
            <ShieldCheck size={16} />
            <span>
              O ranking indica maturidade auditada e não substitui a decisão do
              comitê.
            </span>
            <Badge tone="neutral">
              {staticPreview ? "Dados fictícios" : "Dados autorizados"}
            </Badge>
          </div>
        </main>
      </div>
      <footer className="site-footer unified-footer">
        <div className="footer-brand">
          <strong>© 2026 ADTIS</strong>
          <span>Inovação em saúde, com evidências.</span>
        </div>
        <div className="footer-links">
          <button onClick={() => setPurposeDismissed(false)}>
            <Sparkles size={14} /> Sobre a plataforma
          </button>
          <button onClick={() => setModal({ type: "privacy" })}>
            Privacidade e segurança <ArrowUpRight size={12} />
          </button>
        </div>
      </footer>
      {!purposeDismissed && (
        <aside className="purpose-popup" aria-labelledby="purpose-title">
          <button
            className="icon-button purpose-close"
            aria-label="Fechar mensagem de inovação"
            onClick={() => setPurposeDismissed(true)}
          >
            <X size={18} />
          </button>
          <span className="purpose-symbol">
            <Sparkles size={22} />
          </span>
          <h2 id="purpose-title">Inovação com propósito.</h2>
          <p>Dados que conectam potencial a novas possibilidades.</p>
          <button
            className="text-button"
            onClick={() => {
              setPurposeDismissed(true);
              setModal({ type: "help" });
            }}
          >
            Conheça a plataforma <ArrowUpRight size={14} />
          </button>
        </aside>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <button aria-label="Fechar aviso" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {modal && (
        <Modal
          title={
            modal.type === "permanent-delete"
              ? "Excluir cópia definitivamente"
              : modal.type === "delete"
                ? "Enviar empresa à lixeira"
                : modal.type === "archive"
                  ? "Arquivar startup"
                  : modal.type === "restore"
                    ? "Restaurar startup"
                    : modal.type === "clear-data"
                      ? "Limpar " + modal.label
                      : modal.type === "preferences"
                        ? "Preferências de leitura"
                        : modal.type === "detail"
                          ? modal.startup.name
                          : modal.type === "new"
                            ? "Adicionar startup"
                            : modal.type === "compare"
                              ? "Comparar maturidade"
                              : modal.type === "version"
                                ? "Publicação do ranking"
                                : modal.type === "report"
                                  ? modal.title
                                  : modal.type === "reset"
                                    ? "Reiniciar visualização"
                                    : modal.type === "governance"
                                      ? "Governança dos critérios"
                                      : modal.type === "privacy"
                                        ? "Privacidade e segurança"
                                        : modal.type === "document-help"
                                          ? "Documentos protegidos"
                                          : "Conheça a plataforma ADTIS"
          }
          onClose={() => setModal(null)}
        >
          {["archive", "restore", "delete", "permanent-delete"].includes(
            modal.type,
          ) ? (
            <RemovalConfirm
              startup={modal.startup}
              restore={modal.type === "restore"}
              remove={modal.type === "delete"}
              permanent={modal.type === "permanent-delete"}
              onCancel={() => setModal(null)}
              onConfirm={(body) =>
                archiveStartup(
                  modal.startup,
                  modal.type === "restore",
                  body,
                  modal.type === "delete",
                  modal.type === "permanent-delete",
                )
              }
            />
          ) : modal.type === "clear-data" ? (
            <ClearConfirm
              label={modal.label}
              onCancel={() => setModal(null)}
              onConfirm={() => clearLocalData(modal.kind)}
            />
          ) : modal.type === "preferences" ? (
            <ViewPreferences
              preferences={preferences}
              setPreferences={setPreferences}
            />
          ) : modal.type === "new" ? (
            <StartupOnboarding
              onCancel={() => setModal(null)}
              onSaved={async () => {
                await loadWorkspace();
                setModal(null);
                go("startups");
                notify(
                  "Startup cadastrada e pré-triagem gerada. Abra a análise para revisar.",
                );
              }}
            />
          ) : modal.type === "detail" ? (
            <Detail s={modal.startup} profile={profile} />
          ) : modal.type === "compare" ? (
            <div className="comparison">
              {ranked
                .filter((s) => selected.includes(s.id))
                .map((s) => (
                  <div key={s.id}>
                    <CompanyAvatar s={s} />
                    <h3>{s.name}</h3>
                    <strong className="compare-index">
                      {s.index}
                      <small>/100</small>
                    </strong>
                    <Badge tone={s.index >= 80 ? "green" : "blue"}>
                      {s.maturity}
                    </Badge>
                    {dimensionNames.map((n, i) => (
                      <div className="compare-dimension" key={n}>
                        <span>{n}</span>
                        <b>
                          {s.dimensions[i]}
                          <small>/100</small>
                        </b>
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          ) : modal.type === "reset" ? (
            <>
              <p>
                A navegação será reiniciada. Cadastros e avaliações salvos no
                PostgreSQL serão preservados.
              </p>
              <div className="modal-actions">
                <button
                  className="button secondary"
                  onClick={() => setModal(null)}
                >
                  Cancelar
                </button>
                <button
                  className="button primary"
                  onClick={() => {
                    go("overview");
                    setModal(null);
                    notify(
                      "Visualização reiniciada. Startups e avaliações preservadas.",
                    );
                  }}
                >
                  Reiniciar visualização
                </button>
              </div>
            </>
          ) : modal.type === "version" ? (
            <div className="info-content">
              <Badge tone="green">Snapshot demonstrativo · v12</Badge>
              <p>
                Publicado em 28 de outubro de 2026, com 5 startups e revisão
                humana representada por dados de exemplo.
              </p>
              <dl>
                <div>
                  <dt>Critérios</dt>
                  <dd>Catálogo versionado</dd>
                </div>
                <div>
                  <dt>Motor de auditoria</dt>
                  <dd>v1.0 · ilustrativo</dd>
                </div>
                <div>
                  <dt>Código de cálculo</dt>
                  <dd>Não conectado ao backend</dd>
                </div>
                <div>
                  <dt>Histórico e imutabilidade</dt>
                  <dd>Disponíveis após integração</dd>
                </div>
              </dl>
            </div>
          ) : modal.type === "report" ? (
            <div className="info-content">
              <Badge>Relatório das avaliações salvas</Badge>
              <p>
                {metrics.evaluation?.count || 0} avaliações calculadas no
                período. Índice médio:{" "}
                {metrics.evaluation?.average ?? "sem dados"}. As dimensões são
                agregadas dos resultados salvos; análises em andamento são
                provisórias.
              </p>
              <DimensionSummary evaluation={metrics.evaluation} />
              <button
                className="button primary"
                onClick={() => exportCSV(ranked)}
              >
                <Download size={16} /> Exportar dados do ranking
              </button>
            </div>
          ) : (
            <InfoContent type={modal.type} />
          )}
        </Modal>
      )}
    </div>
  );
}
function CompanyAvatar({ s }) {
  return <span className={"company-avatar " + s.color}>{s.initials}</span>;
}
function Stat({ icon: Icon, label, value, suffix, foot, change, tone }) {
  return (
    <section className="card stat">
      <div className="stat-top">
        <span>{label}</span>
        <span className={"stat-icon " + tone}>
          <Icon size={19} />
        </span>
      </div>
      <div className="stat-value">
        {value}
        <small>{suffix}</small>
      </div>
      <div className={"stat-change " + tone}>
        {tone === "teal" ? (
          <ArrowUpRight size={13} />
        ) : (
          <span className="tiny-dot" />
        )}
        {change}
      </div>
      <p>{foot}</p>
    </section>
  );
}
function RankingTable({
  items,
  onDetail,
  compact = false,
  selected = [],
  onSelect,
  onArchive,
  favorites = [],
  onFavorite,
  positions = {},
}) {
  return (
    <div className="table-scroll">
      <table className="ranking-table">
        <thead>
          <tr>
            {!compact && (
              <th className="check-cell">
                <span className="sr-only">Selecionar</span>
              </th>
            )}
            {onFavorite && (
              <th>
                <span className="sr-only">Favorito</span>
              </th>
            )}
            <th className="rank-col">#</th>
            <th>Startup</th>
            {!compact && <th>Setor</th>}
            <th>
              Índice <ArrowDown size={11} />
            </th>
            <th>Trilha DISEC</th>
            {!compact && <th>Publicação</th>}
            <th />
            {onArchive && (
              <th>
                <span className="sr-only">Arquivar startup</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((s, i) => (
            <tr key={s.id}>
              {!compact && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={"Comparar " + s.name}
                    checked={selected.includes(s.id)}
                    disabled={!positions[s.id]}
                    onChange={() => onSelect(s.id)}
                  />
                </td>
              )}
              {onFavorite && (
                <td>
                  <button
                    className={
                      "favorite-button " +
                      (favorites.includes(s.id) ? "is-favorite" : "")
                    }
                    aria-label={
                      (favorites.includes(s.id)
                        ? "Remover dos favoritos: "
                        : "Favoritar: ") + s.name
                    }
                    aria-pressed={favorites.includes(s.id)}
                    onClick={() => onFavorite(s.id)}
                  >
                    <Star
                      size={18}
                      fill={favorites.includes(s.id) ? "currentColor" : "none"}
                    />
                  </button>
                </td>
              )}
              <td className="rank-col">
                <span
                  className={
                    "position " +
                    (positions[s.id] === 1 ? "first" : "")
                  }
                >
                  {positions[s.id] ? String(positions[s.id]).padStart(2, "0") : "—"}
                </span>
              </td>
              <td>
                <button className="company-link" onClick={() => onDetail(s)}>
                  <CompanyAvatar s={s} />
                  <span>
                    <strong>{s.name}</strong>
                    <small>{compact ? s.sector : s.city}</small>
                    {!compact && <small>{s.evaluationLabel || stateNames[s.state] || "Sem avaliação"}{s.independentReviewPending ? " · Revisão independente pendente" : ""}</small>}
                    {!compact && (s.rankingReference || s.disecApproved) && !(s.rankingReference || s.disecApproved).currentAnalysis && <small>Referência aprovada anterior · método v{(s.rankingReference || s.disecApproved).methodVersion}</small>}
                  </span>
                </button>
              </td>
              {!compact && <td>{s.sector}</td>}
              <td>
                <div className="score-cell">
                  <strong>
                    {(s.rankingReference || s.disecApproved)?.result?.final != null
                      ? (s.rankingReference || s.disecApproved).result.final.toFixed(2)
                      : "—"}
                  </strong>

                  {(s.rankingReference || s.disecApproved)?.methodVersion && <small>Método v{(s.rankingReference || s.disecApproved).methodVersion}</small>}
                  <span className="score-track">
                    <i
                      style={{
                        width: `${(s.rankingReference || s.disecApproved)?.result?.final ?? 0}%`,
                      }}
                    />
                  </span>
                </div>
              </td>

              <td>
                <strong style={{ color: "#12483F", fontWeight: 700 }}>
                  {String(
                    (s.rankingReference || s.disecApproved)?.result?.status || "Trilha indisponível",
                  )}
                </strong>
              </td>

              {!compact && <td>{dateBR((s.rankingReference || s.disecApproved)?.publishedAt)}</td>}
              <td>
                <button
                  className="icon-button"
                  aria-label={"Ver perfil de " + s.name}
                  onClick={() => onDetail(s)}
                >
                  <ChevronRight size={16} />
                </button>
              </td>
              {onArchive && (
                <td>
                  <button
                    className="icon-button danger"
                    aria-label={"Arquivar " + s.name}
                    onClick={() => onArchive(s)}
                  >
                    <Archive size={17} />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Filters({
  query,
  setQuery,
  sector,
  setSector,
  range,
  setRange,
  showRange,
  sectorOptions = sectors,
}) {
  return (
    <div className="filters">
      <label className="search-input">
        <Search size={17} />
        <input
          aria-label="Buscar startups"
          placeholder="Buscar por nome, setor ou cidade..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button aria-label="Limpar busca" onClick={() => setQuery("")}>
            <X size={14} />
          </button>
        )}
      </label>
      <label className="filter-select">
        <Filter size={14} />
        <select
          aria-label="Filtrar por setor"
          value={sector}
          onChange={(e) => setSector(e.target.value)}
        >
          {sectorOptions.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {showRange && (
        <label className="filter-select">
          <select
            aria-label="Filtrar por maturidade"
            value={range}
            onChange={(e) => setRange(e.target.value)}
          >
            {[
              "Todas as faixas",
              "Madura",
              "Estruturada",
              "Em desenvolvimento",
              "Inicial",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
function Empty({ onClear }) {
  return (
    <div className="empty-state">
      <Search size={28} />
      <h3>Nenhuma startup encontrada</h3>
      <p>Tente outro nome ou ajuste os filtros.</p>
      <button className="button secondary" onClick={onClear}>
        Limpar filtros
      </button>
    </div>
  );
}
function Modal({ title, children, onClose }) {
  const dialogRef = React.useRef(null);
  React.useEffect(() => {
    const previous = document.activeElement;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    function key(e) {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const el = [
          ...dialogRef.current.querySelectorAll(
            'button,input,select,a[href],[tabindex="0"]',
          ),
        ].filter((el) => !el.disabled);
        const first = el[0],
          last = el.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === dialogRef.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === dialogRef.current)
        ) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="modal"
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Fechar janela"
          >
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  );
}
function Detail({ s, profile }) {
  const [tab, setTab] = useState("Maturidade");
  return (
    <>
      <div className="detail-intro">
        <CompanyAvatar s={s} />
        <div>
          <p>{s.sector}</p>
          <span>{s.city}</span>
        </div>
        <Badge tone={s.state === "PUBLICADA" ? "green" : "blue"}>
          {stateNames[s.state] || { CONCLUIDA: "Concluída" }[s.state]}
        </Badge>
      </div>
      <div className="detail-tabs">
        {[
          "Maturidade",
          "Pontos fortes",
          ...(profile !== "USUÁRIO" ? ["Rastreabilidade"] : []),
        ].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {s.index === null ? (
        <div className="empty-state">
          <ClipboardCheck size={30} />
          <h3>Avaliação em andamento</h3>
          <p>
            O índice será disponibilizado somente após revisão e publicação.
          </p>
          <Badge>
            {stateNames[s.state] || { CONCLUIDA: "Concluída" }[s.state]}
          </Badge>
        </div>
      ) : tab === "Maturidade" ? (
        <>
          <div className="detail-score">
            <div>
              <span>ÍNDICE DE MATURIDADE</span>
              <strong>
                {s.index}
                <small>/100</small>
              </strong>
            </div>
            <Badge tone={s.index >= 80 ? "green" : "blue"}>{s.maturity}</Badge>
          </div>
          <p className="detail-summary">{s.summary}</p>
          <h3 className="subheading">Maturidade por dimensão</h3>
          {dimensionNames.map((n, i) => (
            <div className="dimension-row" key={n}>
              <span>{n}</span>
              <div>
                <i style={{ width: s.dimensions[i] + "%" }} />
              </div>
              <b>{s.dimensions[i]}</b>
            </div>
          ))}
          <div className="risk-note">
            <Flag size={17} />
            {s.flags
              ? `${s.flags} ponto(s) de atenção no relatório demonstrativo.`
              : "Nenhum ponto de atenção no relatório demonstrativo."}
          </div>
          <small className="detail-meta">
            Publicado em {dateBR(s.date)} · Ranking v12 · Dados fictícios
          </small>
        </>
      ) : tab === "Pontos fortes" ? (
        <div className="strengths">
          {(s.strengths || []).map((t) => (
            <p key={t}>
              <Check size={18} />
              {t}
            </p>
          ))}
          <small>Resumo demonstrativo, sem evidências documentais reais.</small>
        </div>
      ) : (
        <div className="info-content">
          <p>
            Origem: publicação fictícia pré-carregada no PostgreSQL. Critérios e
            motor ilustrativos.
          </p>
          <p>
            Em produção, esta área exibirá versões, hashes, revisões, evidências
            autorizadas e decisão do comitê recebidas pela API.
          </p>
          <Badge tone="orange">
            Snapshot de exemplo · não é uma auditoria real
          </Badge>
        </div>
      )}
    </>
  );
}
function InfoContent({ type }) {
  const map = {
    privacy: [
      "Privacidade desde o início",
      staticPreview
        ? "Esta demonstração utiliza somente dados fictícios e alterações locais afetam apenas este navegador."
        : "A sessão usa autenticação integrada, autorização por capacidade, RLS, auditoria e políticas de retenção. Cada perfil visualiza somente os recursos autorizados.",
      "Não envie dados de pacientes. Use somente informações empresariais necessárias e autorizadas.",
    ],
    governance: [
      "Critérios versionados, decisões rastreáveis",
      "A avaliação DISEC tem três pilares e metodologia configurável pelo administrador. Pesos, escalas, médias, cortes e critérios são versionados. Pendências não recebem zero. O catálogo anterior permanece separado para consulta das avaliações legadas.",
      "Na metodologia DISEC, somente o administrador pode ativar versões, com justificativa e histórico. Avaliações iniciadas conservam a versão original; reavaliações criam novos registros.",
    ],
    "document-help": [
      "Proteção em todas as etapas",
      "Cada documento passa por limites de tamanho e tipo, armazenamento privado, inspeção antimalware e autorização no download.",
      staticPreview
        ? "A demonstração não aceita uploads reais."
        : "O envio falha de forma fechada quando o serviço de inspeção não está disponível. Dados de pacientes são proibidos.",
    ],
    journey: [
      "Uma jornada baseada em evidências",
      "Triagem → auditoria → revisão humana → decisão → publicação. A classificação considera somente análises publicadas.",
      "A IA poderá sugerir evidências e notas; o cálculo será feito no servidor. Nenhuma publicação deve ocorrer automaticamente.",
    ],
    help: [
      "Inovação em saúde, com evidências",
      "A ADTIS conecta a análise de startups a uma visão clara de maturidade técnica, operacional, comercial e financeira. Explore o ranking, compare startups e consulte os relatórios.",
      "Você está no modo exclusivo do Administrador. Outros perfis e criação de usuários estão desativados nesta etapa. Acesse Gerenciar dados para remover ou restaurar startups e limpar preferências locais.",
    ],
  };
  const [title, a, b] = map[type] || map.help;
  return (
    <div className="info-content">
      <div className="info-illustration">
        <Layers3 size={40} />
      </div>
      <h3>{title}</h3>
      <p>{a}</p>
      <p>{b}</p>
      <div className="form-note">
        <ShieldCheck size={17} /> Maturidade auditada não substitui a decisão do
        comitê.
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<><App /><SecurityDialogs /></>);
