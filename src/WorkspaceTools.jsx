/**
 * GUIA DE LEITURA — src/WorkspaceTools.jsx
 * Função: Ferramentas de filtros, preferências, pendências e acompanhamento visual.
 * Efeitos: Mantém preferências no navegador e organiza as coleções recebidas.
 * Manutenção: Filtros e preferências de leitura. As listas não constituem um CRM ou plano de
 *   desenvolvimento completo.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { foldText } from "../shared/workbench.mjs";
import { api } from "./api.js";
import { downloadCsv } from "./csv";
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
} from "lucide-react";
import { dimensionNames, stateNames, dateBR } from "./data";
import {
  defaultFilters,
  readPreference,
  validFilters,
  pendingStartups,
} from "./workspace";
export function usePreference(key, fallback, validate) {
  const read = () => {
    try {
      return readPreference(key, fallback, validate, window.localStorage);
    } catch {
      return fallback;
    }
  };
  const [state, setState] = useState(() => ({key,value:read()}));
  const value=state.key===key?state.value:read();
  useEffect(()=>{if(state.key!==key)setState({key,value:read()});},[key]);
  useEffect(() => {
    if(state.key!==key)return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* App remains usable when storage is blocked. */
    }
  }, [key, state]);
  return [value, update=>setState(previous=>({key,value:typeof update==='function'?update(previous.key===key?previous.value:read()):update}))];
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
export function PendingPanel({ items, onOpen, onNavigate }) {
  const [type, setType] = useState("all"),
    [search, setSearch] = useState(""),
    [severity, setSeverity] = useState("all"),
    [responsible, setResponsible] = useState("all"),
    [onlyImpediments, setOnlyImpediments] = useState(false),
    [invitations, setInvitations] = useState([]);
  useEffect(() => {
    let active = true;
    api("/identity/invitations")
      .then((response) => active && setInvitations(response.items || []))
      .catch(() => active && setInvitations([]));
    return () => {
      active = false;
    };
  }, []);
  const actions = {
    EM_REVISAO: "Realizar revisão independente",
    EM_AUDITORIA: "Completar notas e evidências",
    EM_TRIAGEM: "Verificar cadastro e CNAE",
  };
  const legacy = pendingStartups(items).map((startup) => ({
    id: `${startup.id}:legacy`,
    type: startup.state,
    label: actions[startup.state],
    severity:
      startup.triageSummary?.status === "IMPEDIMENTO_CADASTRAL"
        ? "HIGH"
        : "NORMAL",
    blocking: startup.triageSummary?.status === "IMPEDIMENTO_CADASTRAL",
    responsible: startup.responsible || null,
    dueAt: startup.date || null,
    route: "analyses",
    startup,
  }));
  const operational = items.flatMap((startup) =>
    (startup.pendingItems || []).map((pending) => ({ ...pending, startup })),
  );
  const invitationItems = invitations
    .filter((invitation) => !invitation.consumed_at && !invitation.revoked_at)
    .map((invitation) => ({
      id: `${invitation.id}:invitation`,
      type: "INVITATION",
      label:
        invitation.deliveryState === "FAILED"
          ? "Falha na entrega do convite"
          : invitation.phraseState === "LOCKED"
            ? "Palavra-chave de ativação bloqueada"
            : "Convite aguardando ativação",
      severity:
        invitation.deliveryState === "FAILED" || invitation.phraseState === "LOCKED"
          ? "HIGH"
          : new Date(invitation.expires_at).getTime() - Date.now() <= 86400000
            ? "ATTENTION"
            : "NORMAL",
      blocking:
        invitation.deliveryState === "FAILED" ||
        ["LOCKED", "REVOKED", "EXPIRED", "MISSING"].includes(
          invitation.phraseState,
        ),
      responsible: invitation.login,
      dueAt: invitation.expires_at,
      route: "people",
      startup: null,
    }));
  const pending = operational.length
    ? [...operational, ...invitationItems]
    : [...legacy, ...invitationItems];
  const types = [...new Set(pending.map((item) => item.type))].sort();
  const responsibles = [
    ...new Set(pending.map((item) => item.responsible).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const visible = pending.filter(
    (item) =>
      (type === "all" || item.type === type) &&
      (severity === "all" || item.severity === severity) &&
      (responsible === "all" || item.responsible === responsible) &&
      foldText(
        `${item.startup?.name || ""} ${item.startup?.sector || ""} ${item.label} ${item.responsible || ""}`,
      ).includes(foldText(search)) &&
      (!onlyImpediments || item.blocking),
  );
  const typeNames = {
    CAPTURE: "Captação",
    INTERVIEW: "Entrevista",
    TRIAGE: "Triagem",
    EVALUATION: "Avaliação",
    REVIEW: "Revisão",
    APPROVAL: "Aprovação",
    PUBLICATION: "Liberação e publicação",
    DOCUMENT: "Documentação",
    REEVALUATION: "Reavaliação",
    TASK: "Tarefa",
    PLAN: "Plano",
    MENTORING: "Mentoria",
    INVITATION: "Convite e acesso",
    EM_TRIAGEM: "Triagem",
    EM_AUDITORIA: "Avaliação",
    EM_REVISAO: "Revisão",
  };
  const safeDate = (value) => {
    if (!value || Number.isNaN(new Date(value).getTime())) return "Sem prazo";
    return dateBR(value);
  };
  return (
    <section className="card pending-panel">
      <div className="card-heading">
        <div>
          <h2>
            Próximas ações <span className="count">{pending.length}</span>
          </h2>
          <p>
            Dados operacionais de captação, DISEC, documentos, planos, tarefas,
            mentorias, convites e prazos. As permissões de cada recurso continuam valendo.
          </p>
        </div>
        <label className="filter-select">
          <select
            aria-label="Filtrar pendências por tipo"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="all">Todos os tipos</option>
            {types.map((value) => (
              <option key={value} value={value}>
                {typeNames[value] || value}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="workbench-toolbar">
        <input
          aria-label="Buscar pendência por startup ou setor"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar startup ou setor…"
        />
        <label>
          <input
            type="checkbox"
            checked={onlyImpediments}
            onChange={(e) => setOnlyImpediments(e.target.checked)}
          />
          Somente impedimentos
        </label>
        <select
          aria-label="Filtrar pendências por urgência"
          value={severity}
          onChange={(event) => setSeverity(event.target.value)}
        >
          <option value="all">Todas as urgências</option>
          <option value="HIGH">Alta</option>
          <option value="ATTENTION">Atenção</option>
          <option value="NORMAL">Normal</option>
        </select>
        <select
          aria-label="Filtrar pendências por responsável"
          value={responsible}
          onChange={(event) => setResponsible(event.target.value)}
        >
          <option value="all">Todos os responsáveis</option>
          {responsibles.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <button
          className="button secondary"
          disabled={!visible.length}
          onClick={() =>
            downloadCsv(
              "adtis-pendencias.csv",
              [
                "Empresa ou conta",
                "Setor",
                "Tipo",
                "Situação",
                "Urgência",
                "Responsável",
                "Prazo",
              ],
              visible.map((item) => [
                item.startup?.name || item.responsible || "Acesso",
                item.startup?.sector || "—",
                typeNames[item.type] || item.type,
                item.label,
                item.severity,
                item.responsible || "Não atribuído",
                item.dueAt || "",
              ]),
            )
          }
        >
          Exportar seleção
        </button>
        <span>{visible.length} pendências</span>
      </div>
      {visible.length ? (
        visible.map((item) => (
          <button
            key={item.id}
            className="pending-item"
            onClick={() =>
              item.startup ? onOpen(item.startup) : onNavigate?.(item.route)
            }
          >
            <span className={"company-avatar " + (item.startup?.color || "blue")}>
              {item.startup?.initials || "AC"}
            </span>
            <div>
              <strong>{item.startup?.name || "Convite de acesso"}</strong>
              <span>{item.label}</span>
              <small>{item.responsible || "Responsável não atribuído"}</small>
            </div>
            <span className="pending-stage">
              {typeNames[item.type] || item.type} · {item.blocking ? "Impeditivo" : "Informativo"}
            </span>
            <span className="pending-date">
              <Clock3 size={14} />
              {safeDate(item.dueAt)}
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
