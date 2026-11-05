import { foldText } from "../shared/workbench.mjs";
import { downloadCsv } from "./csv";
import { WorkspaceMetric, StageBadge } from "./WorkspaceDesign";
import React, { useState, useEffect } from "react";
import {
  Star,
  SlidersHorizontal,
  ArrowRight,
  Bookmark,
  Check,
  Clock3,
  X,
  ClipboardCheck,
  ShieldAlert,
  Search,
} from "lucide-react";
import { dimensionNames, stateNames, dateBR } from "./data";
import {
  defaultFilters,
  readPreference,
  validFilters,
  pendingStartups,
} from "./workspace";
export function usePreference(key, fallback, validate) {
  const [value, setValue] = useState(() => {
    try {
      return readPreference(key, fallback, validate, window.localStorage);
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* App remains usable when storage is blocked. */
    }
  }, [key, value]);
  return [value, setValue];
}
export function RankingTools({
  filters,
  setFilters,
  favorites,
  views,
  setViews,
  query,
  sector,
  range,
  onRestore,
  onReset,
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState(""),
    [message, setMessage] = useState("");
  const update = (key, value) =>
    setFilters(validFilters({ ...filters, [key]: value }));
  function save(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setViews(
      [
        ...views.filter((v) => v.name !== name.trim()),
        { name: name.trim().slice(0, 40), query, sector, range, filters },
      ].slice(-5),
    );
    setMessage("Visualização salva neste navegador.");
    setName("");
  }
  const active =
    filters.risk !== "all" ||
    filters.dimension !== "overall" ||
    filters.minimum > 0 ||
    filters.since ||
    filters.favoritesOnly ||
    filters.order !== "ranking";
  return (
    <div className="ranking-tools">
      <div className="tool-row">
        <div className="tool-buttons">
          <button
            className={"button " + (open ? "primary" : "secondary")}
            aria-expanded={open}
            aria-controls="advanced-ranking"
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal size={16} />
            Filtros avançados {active && <span className="filter-dot" />}
          </button>
          <button
            className={
              "button " + (filters.favoritesOnly ? "primary" : "secondary")
            }
            aria-pressed={filters.favoritesOnly}
            onClick={() => update("favoritesOnly", !filters.favoritesOnly)}
          >
            <Star size={16} />
            Favoritos ({favorites.length})
          </button>
        </div>
        <button className="text-action" onClick={onReset}>
          Limpar filtros
        </button>
      </div>
      {open && (
        <div id="advanced-ranking" className="advanced-ranking">
          <label>
            Pontos de atenção
            <select
              value={filters.risk}
              onChange={(e) => update("risk", e.target.value)}
            >
              <option value="all">Todos os indicadores</option>
              <option value="clear">Sem pontos de atenção</option>
              <option value="flagged">Com pontos de atenção</option>
            </select>
          </label>
          <label>
            Dimensão para filtrar
            <select
              value={filters.dimension}
              onChange={(e) => update("dimension", e.target.value)}
            >
              <option value="overall">Índice geral</option>
              {dimensionNames.map((n, i) => (
                <option value={String(i)} key={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Pontuação mínima · {filters.minimum}
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={filters.minimum}
              onChange={(e) => update("minimum", Number(e.target.value))}
            />
          </label>
          <label>
            Publicadas a partir de
            <input
              type="date"
              value={filters.since}
              onChange={(e) => update("since", e.target.value)}
            />
          </label>
          <label>
            Exibir por
            <select
              value={filters.order}
              onChange={(e) => update("order", e.target.value)}
            >
              <option value="ranking">Posição oficial</option>
              <option value="name">Nome A–Z</option>
              <option value="recent">Publicação mais recente</option>
              <option value="dimension">Pontuação da dimensão</option>
            </select>
          </label>
          <form onSubmit={save}>
            <label>
              Salvar esta visualização
              <input
                value={name}
                maxLength={40}
                placeholder="Ex.: Medtech em acompanhamento"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button
              className="button secondary"
              type="submit"
              disabled={!name.trim()}
              aria-label="Salvar visualização"
            >
              <Bookmark size={16} />
            </button>
          </form>
          <p className="tool-explanation">
            Os filtros e a ordenação não alteram o índice nem a posição oficial
            do ranking. Preferências ficam somente neste navegador.
          </p>
        </div>
      )}
      {views.length > 0 && (
        <div className="saved-views">
          <span>
            <Bookmark size={14} />
            Minhas visualizações
          </span>
          {views.map((v) => (
            <div key={v.name}>
              <button onClick={() => onRestore(v)}>{v.name}</button>
              <button
                aria-label={"Excluir visualização " + v.name}
                onClick={() => setViews(views.filter((x) => x.name !== v.name))}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
      <span role="status" className="sr-only">
        {message}
      </span>
    </div>
  );
}
export function FollowUp({ items, canEdit, onRanking, onPending, favorites }) {
  const pending = pendingStartups(items);
  return (
    <section className="followup">
      <div>
        <span className="section-kicker">SEU ESPAÇO DE ACOMPANHAMENTO</span>
        <h2>Do potencial à próxima decisão.</h2>
        <p>
          {canEdit
            ? `${pending.length} startups em avaliação. Priorize as revisões e acompanhe o ecossistema.`
            : "Explore o ranking e salve as startups que você quer acompanhar."}
        </p>
        <button className="button primary" onClick={onRanking}>
          Explorar ranking
          <ArrowRight size={16} />
        </button>
      </div>
      <div className="followup-actions">
        {canEdit && (
          <button onClick={onPending}>
            <span className="action-symbol">
              <ClipboardCheck size={22} />
            </span>
            <div>
              <b>
                {pending.filter((s) => s.state === "EM_REVISAO").length}{" "}
                aguardando revisão
              </b>
              <span>Abrir central de pendências</span>
            </div>
            <ArrowRight size={17} />
          </button>
        )}
        <button onClick={() => onRanking(true)}>
          <span className="action-symbol gold">
            <Star size={22} />
          </span>
          <div>
            <b>{favorites} startups favoritas</b>
            <span>Sua lista de acompanhamento</span>
          </div>
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}
export function PendingPanel({ items, onOpen }) {
  const [stage, setStage] = useState("all"),
    [search, setSearch] = useState(""),
    [onlyImpediments, setOnlyImpediments] = useState(false);
  const pending = pendingStartups(items),
    visible = pending.filter(
      (s) =>
        (stage === "all" || s.state === stage) &&
        foldText(s.name + " " + s.sector).includes(foldText(search)) &&
        (!onlyImpediments ||
          s.triageSummary?.status === "IMPEDIMENTO_CADASTRAL"),
    );
  const actions = {
    EM_REVISAO: "Realizar revisão independente",
    EM_AUDITORIA: "Completar notas e evidências",
    EM_TRIAGEM: "Verificar cadastro e CNAE",
  };
  return (
    <section className="card pending-panel">
      <div className="card-heading">
        <div>
          <span className="section-kicker">CENTRAL DE ACOMPANHAMENTO</span>
          <h2>
            Próximas ações <span className="count">{pending.length}</span>
          </h2>
          <p>
            Organizadas por etapa: revisão, auditoria e triagem. As permissões
            da análise continuam valendo.
          </p>
        </div>
        <label className="filter-select">
          <select
            aria-label="Filtrar pendências por etapa"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          >
            <option value="all">Todas as etapas</option>
            {Object.keys(actions).map((s) => (
              <option key={s} value={s}>
                {stateNames[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="workspace-metrics">
        <WorkspaceMetric
          icon={ClipboardCheck}
          label="Ações em aberto"
          value={pending.length}
          detail="Na fila completa de acompanhamento"
        />
        <WorkspaceMetric
          icon={Clock3}
          label="Aguardam revisão"
          value={pending.filter((s) => s.state === "EM_REVISAO").length}
          detail="Revisão independente da avaliação"
        />
        <WorkspaceMetric
          icon={ShieldAlert}
          label="Impedimentos cadastrais"
          value={
            pending.filter(
              (s) => s.triageSummary?.status === "IMPEDIMENTO_CADASTRAL",
            ).length
          }
          detail="Priorize a conferência dos dados"
          tone="amber"
        />
      </div>
      <div className="workbench-toolbar">
        <label className="toolbar-search">
          <Search size={16} />
          <input
            aria-label="Buscar pendência por startup ou setor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar startup ou setor…"
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={onlyImpediments}
            onChange={(e) => setOnlyImpediments(e.target.checked)}
          />
          Somente impedimentos
        </label>
        <button
          className="button secondary"
          disabled={!visible.length}
          onClick={() =>
            downloadCsv(
              "adtis-pendencias.csv",
              [
                "Startup",
                "Setor",
                "Etapa",
                "Situação da triagem",
                "Pendências",
              ],
              visible.map((s) => [
                s.name,
                s.sector,
                s.state,
                s.triageSummary?.status || "—",
                s.triageSummary?.pendingCount ?? "—",
              ]),
            )
          }
        >
          Exportar seleção
        </button>
        <span>{visible.length} pendências</span>
      </div>
      {visible.length ? (
        visible.map((s) => (
          <button key={s.id} className="pending-item" onClick={() => onOpen(s)}>
            <span className={"company-avatar " + s.color}>{s.initials}</span>
            <div>
              <strong>{s.name}</strong>
              <span>{actions[s.state]}</span>
            </div>
            <StageBadge state={s.state} />
            <span className="pending-date">
              <Clock3 size={14} />
              {dateBR(s.date)}
            </span>
            <ArrowRight size={17} />
          </button>
        ))
      ) : (
        <div className="pending-empty">
          <Check size={24} />
          <h3>Nenhuma pendência nesta etapa</h3>
          <p>As próximas análises aparecerão aqui.</p>
        </div>
      )}
    </section>
  );
}
export function ViewPreferences({ preferences, setPreferences }) {
  return (
    <div className="view-preferences">
      <p>
        Ajuste a leitura para o seu dia a dia. As preferências ficam salvas
        somente neste navegador.
      </p>
      <label>
        Espaçamento das listas
        <select
          value={preferences.density}
          onChange={(e) =>
            setPreferences({ ...preferences, density: e.target.value })
          }
        >
          <option value="comfortable">Confortável</option>
          <option value="compact">Compacto</option>
        </select>
      </label>
      <label className="preference-check">
        <input
          type="checkbox"
          checked={preferences.contrast}
          onChange={(e) =>
            setPreferences({ ...preferences, contrast: e.target.checked })
          }
        />
        <span>
          <strong>Contraste reforçado</strong>
          <small>Textos e bordas com maior definição.</small>
        </span>
      </label>
      <button
        className="button secondary"
        onClick={() =>
          setPreferences({ density: "comfortable", contrast: false })
        }
      >
        Restaurar padrão
      </button>
    </div>
  );
}
