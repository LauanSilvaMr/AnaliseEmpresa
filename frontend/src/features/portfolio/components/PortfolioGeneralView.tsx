import { useMemo, useState } from 'react';
import {
  buildPortfolioCsv,
  CLASSIFICATION_COLORS,
  formatBrDate,
  formatScoreNumber,
  summarizePortfolio,
  VERTICAL_INFO,
} from '../portfolioMetrics';
import type {
  PortfolioCompanyRow,
  PortfolioDisplayMode,
  PortfolioFilters,
  PortfolioVerticalCode,
} from '../types';

export interface PortfolioGeneralViewProps {
  readonly allRows: readonly PortfolioCompanyRow[];
  readonly filteredRows: readonly PortfolioCompanyRow[];
  readonly filters: PortfolioFilters;
  readonly loading: boolean;
  readonly error: string | null;
  readonly isPreviewMode: boolean;
  readonly onFiltersChange: (next: PortfolioFilters) => void;
  readonly onRefresh: () => void;
  readonly onOpenCompany: (companyId: string) => void;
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

function routePillClass(route: PortfolioCompanyRow['publishedRoute']): string {
  switch (route) {
    case 'Converter':
      return 'pill convert';
    case 'Desenvolver':
      return 'pill develop';
    case 'Conectar':
      return 'pill connect';
    case 'Nutrir':
      return 'pill nurture';
    default:
      return 'pill none';
  }
}

function statusPillClass(status: string): string {
  if (status === 'Ativo') return 'pill active';
  if (status === 'Aguardando retorno') return 'pill wait';
  return 'pill none';
}

function triggerCsvDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * General 360° Portfolio View (Subphase 360.2).
 * Preserves the approved visual classes, institutional palette, and responsive layout.
 */
export function PortfolioGeneralView({
  allRows,
  filteredRows,
  filters,
  loading,
  error,
  isPreviewMode,
  onFiltersChange,
  onRefresh,
  onOpenCompany,
}: PortfolioGeneralViewProps) {
  const [displayMode, setDisplayMode] = useState<PortfolioDisplayMode>('table');
  const stats = useMemo(() => summarizePortfolio(allRows), [allRows]);

  const analysts = useMemo(
    () =>
      [...new Set(allRows.map((r) => r.responsible).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      ),
    [allRows],
  );

  const stageCounts = useMemo(
    () => [
      { key: 'all', label: 'Todas as empresas', color: '#0E3A34', count: allRows.length },
      {
        key: 'Ativo',
        label: 'Ativo',
        color: '#07866E',
        count: allRows.filter((r) => r.operationalStatusLabel === 'Ativo').length,
      },
      {
        key: 'Aguardando retorno',
        label: 'Aguardando retorno',
        color: '#B66B14',
        count: allRows.filter((r) => r.operationalStatusLabel === 'Aguardando retorno').length,
      },
      {
        key: 'Sem acompanhamento iniciado',
        label: 'Não iniciado',
        color: '#7956AD',
        count: allRows.filter((r) => r.operationalStatusLabel === 'Sem acompanhamento iniciado')
          .length,
      },
    ],
    [allRows],
  );

  const classificationOrder: readonly PortfolioCompanyRow['publishedRoute'][] = [
    'Converter',
    'Desenvolver',
    'Conectar',
    'Nutrir',
    'Sem classificação',
  ];

  const publishedRatio = stats.total ? Math.round((100 * stats.published) / stats.total) : 0;

  return (
    <div className="adtis-p360-general">
      <section className="hero-banner" aria-label="Acompanhamento Empresarial">
        <div className="hero-main">
          <h1>Acompanhamento Empresarial</h1>
          <p>
            Carteira de empresas, avaliações DISEC, TRL, planos individuais, oportunidades e
            relacionamento em um único dashboard.
          </p>
        </div>
        <div className="hero-actions adtis-local-actions">
          <a className="hero-btn light adtis-to-companies" href="#companiesSection">
            Consultar empresas
          </a>
          <button
            type="button"
            className="hero-btn"
            disabled={filteredRows.length === 0}
            onClick={() =>
              triggerCsvDownload(
                'adtis-acompanhamento-360-carteira.csv',
                buildPortfolioCsv(filteredRows),
              )
            }
          >
            Exportar CSV
          </button>
          <button type="button" className="hero-btn" onClick={onRefresh} disabled={loading}>
            {loading ? 'Atualizando…' : 'Atualizar dados'}
          </button>
        </div>
      </section>

      <section className="kpi-grid section-gap" aria-label="Indicadores da carteira">
        <div className="kpi">
          <div className="kpi-label">Empresas na carteira</div>
          <div className="kpi-value">{stats.total}</div>
          <div className="kpi-foot">Registros autorizados no escopo</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Publicações DISEC</div>
          <div className="kpi-value">{stats.published}</div>
          <div className="kpi-foot">{stats.unpublished} sem publicação oficial</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Planos ativos</div>
          <div className="kpi-value">{stats.withActivePlans}</div>
          <div className="kpi-foot">Empresas com acompanhamento ativo</div>
        </div>
        <div className="kpi attention">
          <div className="kpi-label">Com pendências</div>
          <div className="kpi-value">{stats.withPending}</div>
          <div className="kpi-foot">Aprovação, triagem ou retorno</div>
        </div>
        <div className="kpi danger">
          <div className="kpi-label">Pendências críticas</div>
          <div className="kpi-value">{stats.criticalPending}</div>
          <div className="kpi-foot">Prioridade alta aberta</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Sem responsável</div>
          <div className="kpi-value">{stats.unassigned}</div>
          <div className="kpi-foot">Aguardando atribuição</div>
        </div>
      </section>

      {error ? (
        <div className="panel section-gap" role="alert">
          <div className="panel-body adtis-p360-error-box">
            <strong>Não foi possível carregar a carteira</strong>
            <p>{error}</p>
            <button type="button" className="btn primary sm" onClick={onRefresh}>
              Tentar novamente
            </button>
          </div>
        </div>
      ) : null}

      <section className="panel section-gap" id="companiesSection">
        <div className="table-head">
          <div>
            <h2>Empresas em acompanhamento</h2>
            <p>
              Todas as organizações autorizadas, incluindo cadastros sem avaliação DISEC ou planos
              iniciados.
            </p>
          </div>
          <div className="segmented" role="group" aria-label="Visualização de empresas">
            <button
              type="button"
              data-display="table"
              className={displayMode === 'table' ? 'active' : ''}
              onClick={() => setDisplayMode('table')}
            >
              Tabela
            </button>
            <button
              type="button"
              data-display="cards"
              className={displayMode === 'cards' ? 'active' : ''}
              onClick={() => setDisplayMode('cards')}
            >
              Cartões
            </button>
          </div>
        </div>

        <div className="stage-strip" role="group" aria-label="Filtrar empresas por situação">
          {stageCounts.map((stage) => {
            const pct = stats.total ? Math.round((stage.count / stats.total) * 100) : 0;
            const selected = filters.operationalStatus === stage.key;
            return (
              <button
                key={stage.key}
                type="button"
                className={`stage-card${selected ? ' selected' : ''}`}
                style={{ '--stage-color': stage.color } as React.CSSProperties}
                aria-pressed={selected}
                onClick={() =>
                  onFiltersChange({ ...filters, operationalStatus: stage.key })
                }
              >
                <span className="stage-label">{stage.label}</span>
                <span className="stage-data">
                  <b>{stage.count}</b>
                  <small>{pct}%</small>
                </span>
                <span className="stage-bar">
                  <i style={{ width: `${pct}%` }} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="filters-shell companies-filters" aria-label="Busca e filtros das empresas">
          <div className="filters">
            <div className="filter-wrap search-grow">
              <label htmlFor="p360-search">Buscar empresa, setor, município ou responsável</label>
              <input
                id="p360-search"
                type="search"
                value={filters.q}
                placeholder="Digite o nome, setor, município ou ID..."
                onChange={(e) => onFiltersChange({ ...filters, q: e.target.value })}
              />
            </div>

            <div className="filter-wrap">
              <label htmlFor="p360-vertical">Vertical</label>
              <select
                id="p360-vertical"
                value={filters.vertical}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    vertical: e.target.value as PortfolioFilters['vertical'],
                  })
                }
              >
                <option value="all">Todas as verticais</option>
                {(Object.keys(VERTICAL_INFO) as PortfolioVerticalCode[]).map((code) => (
                  <option key={code} value={code}>
                    {code} · {VERTICAL_INFO[code].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-wrap">
              <label htmlFor="p360-class">Classificação DISEC</label>
              <select
                id="p360-class"
                value={filters.classification}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    classification: e.target.value as PortfolioFilters['classification'],
                  })
                }
              >
                <option value="all">Todas as classificações</option>
                {classificationOrder.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-wrap">
              <label htmlFor="p360-analyst">Responsável</label>
              <select
                id="p360-analyst"
                value={filters.analyst}
                onChange={(e) => onFiltersChange({ ...filters, analyst: e.target.value })}
              >
                <option value="all">Todos os responsáveis</option>
                {analysts.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-wrap">
              <label htmlFor="p360-attention">Foco operacional</label>
              <select
                id="p360-attention"
                value={filters.attention}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    attention: e.target.value as PortfolioFilters['attention'],
                  })
                }
              >
                <option value="all">Todas</option>
                <option value="pending">Com pendências</option>
                <option value="critical">Pendências críticas</option>
                <option value="activePlans">Com planos ativos</option>
                <option value="noeval">Sem publicação DISEC</option>
              </select>
            </div>
          </div>

          <div className="filter-bottom">
            <div className="filter-wrap adtis-p360-inline-sort">
              <label htmlFor="p360-sort">Ordenar por</label>
              <select
                id="p360-sort"
                value={filters.sort}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    sort: e.target.value as PortfolioFilters['sort'],
                  })
                }
              >
                <option value="name">Nome (A–Z)</option>
                <option value="score">Maior nota DISEC</option>
                <option value="pending">Mais pendências</option>
                <option value="newest">Cadastro mais recente</option>
              </select>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={() => onFiltersChange(DEFAULT_FILTERS)}
            >
              Limpar filtros
            </button>
          </div>
        </div>

        <div className="table-context">
          <span>
            <strong>{filteredRows.length}</strong> de {allRows.length} empresas encontradas
          </span>
          <span>Selecione uma empresa para consultar seu perfil 360°.</span>
        </div>

        {loading && allRows.length === 0 ? (
          <div className="loading" aria-busy="true">
            <div className="load-shimmer" />
            <div className="load-shimmer" />
            <div className="load-shimmer" />
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="empty">
            <strong>Nenhuma empresa encontrada</strong>
            <p>
              {allRows.length === 0
                ? 'Não existem empresas cadastradas ou autorizadas para este perfil.'
                : 'Altere a busca ou os filtros aplicados para visualizar registros.'}
            </p>
          </div>
        ) : displayMode === 'table' ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th>Vertical</th>
                  <th>Classificação DISEC</th>
                  <th>Nota publicada</th>
                  <th>Avaliação</th>
                  <th>Acompanhamento</th>
                  <th>Pendências</th>
                  <th>Responsável</th>
                  <th>Ação</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    tabIndex={0}
                    data-open-company={row.id}
                    onClick={() => onOpenCompany(row.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenCompany(row.id);
                      }
                    }}
                  >
                    <td>
                      <div className="company-cell">
                        <strong>{row.name}</strong>
                        <small>
                          {row.sector} · {row.city}
                        </small>
                      </div>
                    </td>
                    <td>
                      <span className="pill slate">
                        {row.vertical} · {VERTICAL_INFO[row.vertical].label}
                      </span>
                    </td>
                    <td>
                      <span className={routePillClass(row.publishedRoute)}>
                        {row.publishedRoute}
                      </span>
                    </td>
                    <td>
                      <strong>
                        {row.publishedScore === null ? '—' : formatScoreNumber(row.publishedScore)}
                      </strong>
                      {row.publishedAt ? (
                        <div className="td-secondary">{formatBrDate(row.publishedAt)}</div>
                      ) : null}
                    </td>
                    <td>
                      <span className="pill slate">{row.evalStatusLabel}</span>
                    </td>
                    <td>
                      <span className={statusPillClass(row.operationalStatusLabel)}>
                        {row.operationalStatusLabel}
                      </span>
                      <div className="td-secondary">{row.activePlans} plano(s) ativo(s)</div>
                    </td>
                    <td>
                      <span className={row.criticalPendingCount > 0 ? 'pill risk' : 'pill slate'}>
                        {row.pendingCount} em aberto
                      </span>
                    </td>
                    <td>{row.responsible}</td>
                    <td>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenCompany(row.id);
                        }}
                      >
                        Abrir 360°
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="company-cards">
            {filteredRows.map((row) => (
              <article key={row.id} className="company-card">
                <div className="company-head">
                  <div className="avatar" aria-hidden="true">
                    {row.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3>{row.name}</h3>
                    <p>
                      {row.sector} · {row.city}
                    </p>
                  </div>
                </div>
                <div className="flex-wrap">
                  <span className={routePillClass(row.publishedRoute)}>{row.publishedRoute}</span>
                  <span className={statusPillClass(row.operationalStatusLabel)}>
                    {row.operationalStatusLabel}
                  </span>
                </div>
                <div className="details">
                  <div>
                    <span className="card-label">Nota DISEC</span>
                    <span className="card-value">
                      {row.publishedScore === null ? '—' : formatScoreNumber(row.publishedScore)}
                    </span>
                  </div>
                  <div>
                    <span className="card-label">Responsável</span>
                    <span className="card-value">{row.responsible}</span>
                  </div>
                  <div>
                    <span className="card-label">Planos ativos</span>
                    <span className="card-value">{row.activePlans}</span>
                  </div>
                  <div>
                    <span className="card-label">Pendências</span>
                    <span className="card-value">{row.pendingCount}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={() => onOpenCompany(row.id)}
                >
                  Abrir perfil 360°
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="analytics-grid section-gap main-charts" id="adtisAnalytics">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Empresas por classificação</h2>
              <p>Trilhas DISEC publicadas e empresas sem classificação</p>
            </div>
          </div>
          <div className="panel-body">
            <div className="chart-overview-bar">
              <div>
                <b>{stats.published}</b>
                <span>com classificação publicada</span>
              </div>
              <div>
                <b>{stats.unpublished}</b>
                <span>sem classificação publicada</span>
              </div>
            </div>
            <div className="classification-linear">
              <div className="class-published-stat">
                <span>EMPRESAS COM CLASSIFICAÇÃO</span>
                <strong>{publishedRatio}%</strong>
                <div className="class-published-track">
                  <span style={{ width: `${publishedRatio}%` }} />
                </div>
                <small>
                  {stats.published} de {stats.total} empresas com classificação publicada
                </small>
              </div>
              <div className="class-legend">
                {classificationOrder.map((cls) => {
                  const count = stats.byClassification[cls];
                  const pct = stats.total ? (100 * count) / stats.total : 0;
                  const active = filters.classification === cls;
                  return (
                    <button
                      key={cls}
                      type="button"
                      className={`class-legend-row v3${active ? ' chosen' : ''}`}
                      onClick={() =>
                        onFiltersChange({
                          ...filters,
                          classification: active ? 'all' : cls,
                        })
                      }
                    >
                      <span className="class-legend-name">
                        <i
                          className="color-dot"
                          style={{ background: CLASSIFICATION_COLORS[cls] }}
                        />
                        {cls}
                      </span>
                      <span className="class-legend-metrics">
                        <strong>{count}</strong>
                        <small>{formatScoreNumber(pct)}%</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Empresas por vertical</h2>
              <p>Participação das verticais tecnológicas na carteira</p>
            </div>
          </div>
          <div className="panel-body">
            <div className="vertical-list v3">
              {(Object.keys(VERTICAL_INFO) as PortfolioVerticalCode[])
                .filter((code) => code !== 'V0' || stats.byVertical.V0 > 0)
                .map((code) => {
                  const count = stats.byVertical[code];
                  const pct = stats.total ? (100 * count) / stats.total : 0;
                  const active = filters.vertical === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      className={`vertical-tile${active ? ' chosen' : ''}`}
                      style={{ '--vc': VERTICAL_INFO[code].color } as React.CSSProperties}
                      aria-pressed={active}
                      onClick={() =>
                        onFiltersChange({
                          ...filters,
                          vertical: active ? 'all' : code,
                        })
                      }
                    >
                      <span className="vertical-tile-top">
                        <span className="vertical-code">{code}</span>
                        <span className="vertical-tile-count">
                          {count} <small>empresas</small>
                        </span>
                      </span>
                      <span className="vertical-tile-name">{VERTICAL_INFO[code].label}</span>
                      <span className="vertical-tile-bottom">
                        <span className="vertical-tile-line" />
                        <b>{formatScoreNumber(pct)}%</b>
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Resumo operacional</h2>
              <p>Indicadores reais sem fabricação de histórico</p>
            </div>
          </div>
          <div className="panel-body">
            <div className="stat-row">
              <span>Total de empresas autorizadas</span>
              <b>{stats.total}</b>
            </div>
            <div className="stat-row">
              <span>Avaliações DISEC publicadas</span>
              <b>{stats.published}</b>
            </div>
            <div className="stat-row">
              <span>Empresas com planos ativos</span>
              <b>{stats.withActivePlans}</b>
            </div>
            <div className="stat-row">
              <span>Empresas com pendências</span>
              <b>{stats.withPending}</b>
            </div>
            <div className="stat-row">
              <span>Sem responsável atribuído</span>
              <b>{stats.unassigned}</b>
            </div>
            <p className="panel-annotation">
              Avaliações DISEC e execução operacional são acompanhadas de forma independente.
            </p>
          </div>
        </section>
      </div>

      <footer className="demo-footer">
        {isPreviewMode
          ? 'ADTIS V3 · Prévia estrutural isolada (sem sessão autenticada).'
          : 'ADTIS V3 · Acompanhamento Empresarial 360° integrado ao PostgreSQL.'}
      </footer>
    </div>
  );
}
