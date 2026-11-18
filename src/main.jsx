import { loginAdmin, logoutAdmin } from "./api.js";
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
  disecRoutes,
  stateNames,
  published,
  filterStartups,
  dateBR,
} from "./data";
import "./styles.css";
import "./onboarding.css";
import "./readability.css";
import Assessment from "./Assessment";
import V2App from "./v2/V2App";
import { api, connectSession, staticPreview } from "./api";
import EvaluationCharts, { DimensionSummary } from "./EvaluationCharts";
import EnvironmentSettings from "./EnvironmentSettings";
import AdminData, { RemovalConfirm, ClearConfirm } from "./AdminData";
import { rankingCsv } from "./csv";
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
  analyses: ClipboardCheck,
  documents: FileText,
  reports: BarChart3,
  criteria: SlidersHorizontal,
  team: Users,
  audit: ShieldCheck,
  settings: Settings2,
  data: Archive,
};
const names = {
  overview: "Visão geral",
  triage: "Triagem automatizada",
  pending: "Pendências",
  ranking: "Ranking de maturidade",
  startups: "Startups",
  analyses: "Análises",
  documents: "Documentos",
  reports: "Relatórios",
  criteria: "Critérios e versões",
  team: "Administrador",
  audit: "Auditoria",
  settings: "Configurações",
  data: "Gerenciar dados",
};
const sectors = filterSectorOptions();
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
    [read, setRead] = useState(false);
  const [advanced, setAdvanced] = useState({ ...defaultFilters });
  const [purposeDismissed, setPurposeDismissed] = usePreference(
    "adtis-purpose-dismissed-v1",
    false,
    (v) => v === true,
  );
  const [favorites, setFavorites] = usePreference(
    "adtis-favorites-v2",
    [],
    validFavorites,
  );
  const [views, setViews] = usePreference("adtis-views-v2", [], (v) =>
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
    "adtis-display-v2",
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
    [actor, setActor] = useState(null),
    [activeAnalysis, setActiveAnalysis] = useState(null),
    [connectionState, setConnectionState] = useState("loading"),
    [connectionError, setConnectionError] = useState(""),
    [auditRows, setAuditRows] = useState([]),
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
  const workspaceLoad = React.useRef(0);
  // Busca listas, indicadores e auditoria; evita que uma resposta antiga substitua um carregamento mais
  // recente.
  async function loadWorkspace(user = actor) {
    const loadId = ++workspaceLoad.current;
    const [list, stats, events, removed, stored, discarded] = await Promise.all(
      [
        api("/startups"),
        api("/metrics?months=" + (period === "Últimos 12 meses" ? 12 : 6)),
        user?.role === "ADMIN"
          ? api("/audit-events")
          : Promise.resolve({ items: [] }),
        user?.role === "ADMIN"
          ? api("/startups/archived")
          : Promise.resolve({ items: [] }),
        user?.role === "ADMIN"
          ? api("/startups/vault")
          : Promise.resolve({ items: [] }),
        user?.role === "ADMIN"
          ? api("/startups/trash")
          : Promise.resolve({ items: [] }),
      ],
    );
    if (loadId !== workspaceLoad.current) return;
    setStartups(list.items);
    setArchived(removed.items);
    setVault(stored.items);
    setTrash(discarded.items);
    setMetrics(stats);
    setAuditRows(events.items);
  }
  const [loginName, setLoginName] = useState("lsnADMIN");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginChallenge, setLoginChallenge] = useState(null);
  const [loginCode, setLoginCode] = useState("");
  const [v2Available, setV2Available] = useState(false);
  async function submitLogin(event) {
    event.preventDefault();
    setConnectionState("loading");
    setConnectionError("");
    try {
      const result = loginChallenge
        ? await api("/v2/auth/login", { method: "POST", body: { challengeToken: loginChallenge, code: loginCode } })
        : await loginAdmin(loginName, loginPassword);
      if (result.mfaRequired) {
        setLoginChallenge(result.challengeToken);
        setConnectionState("mfa");
        return;
      }
      setLoginChallenge(null);
      setLoginCode("");
      setLoginPassword("");
      await connect("ADMIN");
    } catch (error) {
      setConnectionState("error");
      setConnectionError(error.message);
    }
  }
  // Inicia a sessão demonstrativa e carrega o workspace; falhas são apresentadas ao usuário.
  async function connect(p = profile) {
    setConnectionState("loading");
    setConnectionError("");
    try {
      const session = await connectSession(p);
      setV2Available(session.features?.v2 === true);
      setActor(session.actor);
      setProfile(p);
      await loadWorkspace(session.actor);
      setConnectionState("connected");
    } catch (e) {
      setConnectionState("error");
      setConnectionError(e.message);
    }
  }
  useEffect(() => {
    connect("ADMIN");
  }, []);

  useEffect(() => {
    if (actor) loadWorkspace().catch((e) => notify(e.message));
  }, [period]);
  const ranked = published(startups),
    basicFiltered = filterStartups(
      page === "ranking" || profile === "USUÁRIO" ? ranked : startups,
      query,
      sector,
      range,
    ),
    filtered =
      page === "startups" && startupState
        ? basicFiltered.filter((s) => s.state === startupState)
        : page === "ranking"
          ? refineRanking(basicFiltered, advanced, favorites)
          : basicFiltered,
    canEdit = profile !== "USUÁRIO";
  const notify = (s) => {
    setToast(s);
    setTimeout(() => setToast(""), 4500);
  };
  // Troca a página e limpa filtros de contexto, pedindo confirmação quando existem alterações não
  // salvas.
  function go(p) {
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
    const content = rankingCsv(items);
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "adtis-ranking.csv";
    a.click();
    URL.revokeObjectURL(url);
    notify("Ranking exportado em CSV.");
  }
  // Abre a análise vinculada quando disponível; registros sem análise usam o resumo de detalhes.
  function openStartup(s) {
    if (s.analysisId && canEdit) {
      if (go("analyses")) setActiveAnalysis(s.analysisId);
    } else setModal({ type: "detail", startup: s });
  }
  const navGroups = [
    [
      "PLATAFORMA",
      [
        "overview",
        "ranking",
        "startups",
        ...(canEdit ? ["triage", "pending", "analyses", "documents"] : []),
        "reports",
      ],
    ],
    ...(profile === "ADMIN"
      ? [["GESTÃO", ["data", "criteria", "team", "audit", "settings"]]]
      : []),
  ];
  if (!staticPreview && (!actor || connectionState !== "connected"))
    return (
      <main className="auth-page">
        <form className="auth-form" onSubmit={submitLogin}>
          <h1>ADTIS</h1>
          <p>Acesso administrativo · Testes privados</p>
          <label htmlFor="admin-user">Usuário</label>
          <input
            id="admin-user"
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
            required={!loginChallenge}
          />
          {loginChallenge && <label>Código MFA ou recuperação<input aria-label="Código MFA ou recuperação" autoComplete="one-time-code" value={loginCode} onChange={e => setLoginCode(e.target.value)} required /></label>}
          {connectionError && <p role="alert">{connectionError}</p>}
          <button
            className="button primary"
            disabled={connectionState === "loading"}
          >
            Entrar
          </button>
        </form>
      </main>
    );
  return (
    <div
      className={`app-shell density-${preferences.density} ${preferences.contrast ? "contrast-strong" : ""}`}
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
          <Logo />
          <nav>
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
                      onClick={() => go(p)}
                    >
                      <Icon size={18} />
                      <span>{p === "ranking" ? "Ranking" : names[p]}</span>
                      {p === "analyses" && <b>{metrics.inProgress}</b>}
                      {p === "overview" && page === p && (
                        <span className="active-dot" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
            {v2Available && <a className="nav-item" href="/v2"><ShieldCheck size={18} /><span>ADTIS 2.0</span></a>}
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
                  {profile === "ADMIN"
                    ? "Administrador"
                    : profile === "REVISOR"
                      ? "Analista revisora"
                      : profile === "ANALISTA"
                        ? "Analista"
                        : "Usuário"}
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
            {!staticPreview && (
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    await logoutAdmin();
                    setActor(null);
                    setConnectionState("idle");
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
              {staticPreview ? "Ambiente demonstrativo" : "Testes privados"}
            </span>
            <div className="top-divider" />
            <div className="notification-wrap">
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
            </div>
            <span className="avatar small">{userInitial(actor?.name)}</span>
          </div>
        </header>
        <main>
          <div className="page-heading" id="workspace-content" tabIndex={-1}>
            <div>
              <div className="eyebrow">INTELIGÊNCIA DO ECOSSISTEMA</div>
              <h1>
                {page === "overview"
                  ? "Uma visão clara da inovação."
                  : names[page]}
              </h1>
              <p>
                {page === "overview"
                  ? "Acompanhe a maturidade, descubra potencial e transforme evidências em direção."
                  : page === "ranking"
                    ? "Evidências que revelam o potencial de cada startup."
                    : page === "startups"
                      ? "Conheça e acompanhe as startups do seu ecossistema."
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
                Administrador
              </span>
              {canEdit && ["overview", "startups"].includes(page) && (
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
              Conectando ao ambiente de demonstração…
            </div>
          )}
          {connectionState === "connected" && (
            <div className="connection-banner">
              <span className="live-dot" />{" "}
              {staticPreview
                ? "Demonstração do Administrador · Arquivamento local neste navegador"
                : "PostgreSQL conectado"}{" "}
              <span>·</span> Perfil demonstrativo: {actor?.name}
            </div>
          )}

          {["overview", "ranking", "reports"].includes(page) && (
            <div className="publication-bar">
              <div>
                <span className="live-dot" />

                <strong>
                  {metrics.published > 0
                    ? "Resultados DISEC aprovados"
                    : "Ranking DISEC aguardando avaliações"}
                </strong>

                <span className="bar-separator">/</span>

                <span>
                  {metrics.published} startup(s) com aprovação administrativa
                </span>
              </div>
            </div>
          )}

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
            <TriageQueue items={startups} onOpen={openStartup} />
          )}
          {page === "pending" && canEdit && (
            <PendingPanel items={startups} onOpen={openStartup} />
          )}
          {page === "overview" && (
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
                  foot={`${metrics.published} com DISEC aprovado`}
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
                  foot="Avaliações concluídas sem aprovação administrativa"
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
          {(page === "ranking" || page === "startups") && (
            <section className="card listing-card">
              <div className="listing-title">
                <div>
                  <h2>
                    {page === "ranking"
                      ? "Ranking publicado"
                      : "Todas as startups"}{" "}
                    <span className="count">{filtered.length}</span>
                  </h2>
                  <p>
                    {page === "ranking"
                      ? "Maturidade publicada · Consulte a versão de cada análise"
                      : "Dados fictícios para explorar a plataforma"}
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
                  total={ranked.length}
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
                            {s.disecApproved
                              ? "DISEC aprovado"
                              : s.state === "PUBLICADA"
                                ? "Publicada no histórico"
                                : stateNames[s.state] || "Em avaliação"}
                          </Badge>

                          <strong>
                            {s.disecApproved
                              ? `${s.disecApproved.result.final.toFixed(2)} pts DISEC`
                              : s.index != null
                                ? `${s.index} pts (legado)`
                                : "DISEC pendente"}
                          </strong>
                        </div>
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
                    ? "startups publicadas"
                    : "startups encontradas"}
                </span>
                <span>Dados demonstrativos · Novembro de 2026</span>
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
            </>
          )}
          {page === "documents" && (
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
          {page === "team" && (
            <section className="card">
              <div className="card-heading">
                <div>
                  <h2>Administrador do workspace</h2>
                  <p>
                    Somente o administrador está habilitado. Criação de usuários
                    e outros perfis ficará para uma próxima etapa.
                  </p>
                </div>
              </div>
              <div className="team-row">
                <span className="avatar">{userInitial(actor?.name)}</span>
                <div>
                  <strong>{actor?.name || "Carregando…"}</strong>
                  <span>Administrador</span>
                </div>
                <Badge tone="green">Único perfil ativo</Badge>
              </div>
              <div className="section-note">
                <ShieldCheck size={20} />
                <div>
                  <strong>Conta protegida</strong>
                  <span>
                    A remoção do administrador está indisponível para evitar
                    perder o acesso ao workspace.
                  </span>
                </div>
              </div>
            </section>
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
              <div className="audit-list">
                {auditRows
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
                      REQUEST_DENIED: "Operação negada",
                      DEMO_SESSION_STARTED: "Sessão demonstrativa iniciada",
                    }[row.action] || row.action,
                    row.target,
                    row.actor_name || row.actor_id,
                    row.id,
                  ])
                  .map(([t, n, d, a, eventId]) => (
                    <div className="audit-row" key={eventId}>
                      <span className="audit-dot" />
                      <div>
                        <strong>{n}</strong>
                        <p>{d}</p>
                        <small>{a}</small>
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
            <Badge tone="neutral">Dados fictícios</Badge>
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
                    ((positions[s.id] || i + 1) === 1 ? "first" : "")
                  }
                >
                  {String(positions[s.id] || i + 1).padStart(2, "0")}
                </span>
              </td>
              <td>
                <button className="company-link" onClick={() => onDetail(s)}>
                  <CompanyAvatar s={s} />
                  <span>
                    <strong>{s.name}</strong>
                    <small>{compact ? s.sector : s.city}</small>
                  </span>
                </button>
              </td>
              {!compact && <td>{s.sector}</td>}
              <td>
                <div className="score-cell">
                  <strong>
                    {s.disecApproved?.result?.final != null
                      ? s.disecApproved.result.final.toFixed(2)
                      : "—"}
                  </strong>

                  <span className="score-track">
                    <i
                      style={{
                        width: `${s.disecApproved?.result?.final ?? 0}%`,
                      }}
                    />
                  </span>
                </div>
              </td>

              <td>
                <strong style={{ color: "#12483F", fontWeight: 700 }}>
                  {String(
                    s.disecApproved?.result?.status || "Trilha indisponível",
                  )}
                </strong>
              </td>

              {!compact && <td>{dateBR(s.date)}</td>}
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
            aria-label="Filtrar por trilha DISEC ou maturidade legada"
            value={range}
            onChange={(e) => setRange(e.target.value)}
          >
            <option>Todas as faixas</option>
            <optgroup label="Trilhas DISEC aprovadas">
              {disecRoutes.map(name => <option key={name}>{name}</option>)}
            </optgroup>
            <optgroup label="Faixas de maturidade legada">
            {[
              "Madura",
              "Estruturada",
              "Em desenvolvimento",
              "Inicial",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
            </optgroup>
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
          {s.strengths.map((t) => (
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
      "Esta demonstração utiliza somente dados fictícios e apenas o Administrador está disponível. Na aplicação local, cadastros, avaliações e arquivamento são persistidos no PostgreSQL. No site hospedado, remover e restaurar exemplos afeta somente este navegador. O login OIDC de produção ainda não foi integrado.",
      "A versão de produção requer autenticação OIDC, autorização no servidor, RLS, auditoria, criptografia e políticas de retenção. Não envie dados pessoais ou de pacientes.",
    ],
    governance: [
      "Critérios versionados, decisões rastreáveis",
      "A avaliação DISEC tem três pilares e metodologia configurável pelo administrador. Pesos, escalas, médias, cortes e critérios são versionados. Pendências não recebem zero. O catálogo anterior permanece separado para consulta das avaliações legadas.",
      "Na metodologia DISEC, somente o administrador pode ativar versões, com justificativa e histórico. Avaliações iniciadas conservam a versão original; reavaliações criam novos registros.",
    ],
    "document-help": [
      "Proteção em todas as etapas",
      "Em produção, cada documento deve passar por validação de assinatura, limites de tamanho, varredura antimalware e extração isolada antes de ficar disponível.",
      "Esta versão não aceita uploads nem contém documentos reais. Dados de pacientes são proibidos. Downloads de originais exigirão autorização e URL temporária.",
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

createRoot(document.getElementById("root")).render(/^\/v2(?:\/|$)/.test(location.pathname) ? <V2App /> : <App />);
