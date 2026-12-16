import { useState } from 'react';
import { formatBrDate, VERTICAL_INFO } from '../portfolioMetrics';
import {
  groupForPortfolioTab,
  PORTFOLIO_TAB_GROUPS,
} from '../portfolioPermissions';
import type {
  CompanyDetailData,
  PortfolioCompanyRow,
  PortfolioTabDescriptor,
  PortfolioTabGroupName,
  PortfolioTabId,
} from '../types';

export interface CompanyHeader360Props {
  readonly company: PortfolioCompanyRow;
  readonly allCompanies: readonly PortfolioCompanyRow[];
  readonly detail: CompanyDetailData | null;
  readonly tabs: readonly PortfolioTabDescriptor[];
  readonly activeTab: PortfolioTabId;
  readonly canTransferOwner: boolean;
  readonly onBackToPortfolio: () => void;
  readonly onSwitchCompany: (companyId: string) => void;
  readonly onSelectTab: (tabId: PortfolioTabId) => void;
  readonly onOpenEditProfile: () => void;
  readonly onOpenTransferOwner: () => void;
}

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

function profileFieldText(
  detail: CompanyDetailData | null,
  field: string,
  fallback = 'Não informado',
): string {
  const profile = detail?.profile;
  if (!profile?.fields?.[field]?.read) return fallback;
  const val = profile.data?.[field];
  return typeof val === 'string' && val.trim() ? val.trim() : fallback;
}

/**
 * 360° Individual Company Header & Grouped Tab Navigation (Subphase 360.3).
 */
export function CompanyHeader360({
  company,
  allCompanies,
  detail,
  tabs,
  activeTab,
  canTransferOwner,
  onBackToPortfolio,
  onSwitchCompany,
  onSelectTab,
  onOpenEditProfile,
  onOpenTransferOwner,
}: CompanyHeader360Props) {
  const [selectedGroup, setSelectedGroup] = useState<PortfolioTabGroupName>(() =>
    groupForPortfolioTab(activeTab),
  );
  const [actionsOpen, setActionsOpen] = useState(false);

  const verticalColor = VERTICAL_INFO[company.vertical].color;
  const softMap: Readonly<Record<PortfolioCompanyRow['vertical'], string>> = {
    V1: '#e8f7ef',
    V2: '#eaf4fc',
    V3: '#fff4e7',
    V4: '#f1f0ff',
    V5: '#faeef5',
    V6: '#ecf7ee',
    V0: '#eef4f1',
  };

  const profileEditable = Boolean(
    detail?.profile?.fields &&
      Object.values(detail.profile.fields).some((f) => f.read && f.write),
  );

  const legalName = profileFieldText(detail, 'legalName', company.sector);
  const representative = profileFieldText(detail, 'contactName');
  const cnpj =
    detail?.profile?.fields?.legalName?.read &&
    detail.profile.identity?.type === 'CNPJ' &&
    detail.profile.identity.document
      ? detail.profile.identity.document
      : 'Não informado';

  const currentGroup = selectedGroup || groupForPortfolioTab(activeTab);
  const visibleGroupTabs = tabs.filter((t) => t.group === currentGroup);

  const nextTask = (detail?.plans ?? [])
    .flatMap((p) => p.tasks ?? [])
    .filter((t) => t.state !== 'DONE' && t.state !== 'CANCELLED')
    .sort((a, b) => (a.due_at || '9999').localeCompare(b.due_at || '9999'))[0];

  return (
    <>
      <div className="adtis-profile-utility">
        <button type="button" className="page-return" onClick={onBackToPortfolio}>
          ← Voltar à carteira de empresas
        </button>
        <label className="adtis-company-switch-label">
          Trocar empresa
          <select
            aria-label="Selecionar outra empresa"
            value={company.id}
            onChange={(e) => {
              if (e.target.value && e.target.value !== company.id) {
                onSwitchCompany(e.target.value);
              }
            }}
          >
            {allCompanies.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section
        className="company-profile profile-hero"
        style={
          {
            '--profile-accent': verticalColor,
            '--profile-soft': softMap[company.vertical],
            '--profile-light': `${verticalColor}33`,
          } as React.CSSProperties
        }
      >
        <div className="profile-hero-grid">
          <div className="profile-identity">
            <div className="profile-intro">
              <div className="adtis-p360-grow">
                <div className="eyebrow">PERFIL EMPRESARIAL 360° · {company.id}</div>
                <h1 className="profile-name">{company.name}</h1>
                <div className="profile-sub">{legalName}</div>
                <div className="flex-wrap">
                  <span className={routePillClass(company.publishedRoute)}>
                    {company.publishedRoute}
                  </span>
                  <span className="pill active">{company.operationalStatusLabel}</span>
                  <span className="pill slate">{company.evalStatusLabel}</span>
                  {company.criticalPendingCount > 0 ? (
                    <span className="pill risk">Atenção prioritária</span>
                  ) : null}
                </div>
                <details className="adtis-company-details" open>
                  <summary>Dados cadastrais e responsável</summary>
                  <div className="meta-grid">
                    <span>
                      <b>Vertical:</b> {company.vertical} · {VERTICAL_INFO[company.vertical].label}
                    </span>
                    <span>
                      <b>Local:</b> {company.city}
                    </span>
                    <span>
                      <b>CNPJ:</b> {cnpj}
                    </span>
                    <span>
                      <b>Representante:</b> {representative}
                    </span>
                    <span>
                      <b>Ingresso:</b> {formatBrDate(company.createdAt)}
                    </span>
                    <span>
                      <b>Analista:</b> {company.responsible}
                    </span>
                    <span>
                      <b>Planos ativos:</b> {company.activePlans}
                    </span>
                  </div>
                  <div className="flex-wrap adtis-p360-mt-sm">
                    {profileEditable ? (
                      <button
                        type="button"
                        className="btn soft sm"
                        onClick={onOpenEditProfile}
                      >
                        Editar cadastro
                      </button>
                    ) : null}
                    {canTransferOwner ? (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={onOpenTransferOwner}
                      >
                        {company.responsible === 'Não atribuído'
                          ? 'Atribuir responsável'
                          : 'Transferir responsável'}
                      </button>
                    ) : null}
                  </div>
                </details>
              </div>
            </div>
          </div>

          <aside className="profile-focus">
            <div>
              <div className="profile-focus-label">Próximo encaminhamento</div>
              <h3>
                {nextTask
                  ? nextTask.title
                  : company.responsible === 'Não atribuído'
                    ? 'Designar analista responsável'
                    : 'Consultar plano e pendências'}
              </h3>
              <div className="profile-focus-date">
                <span>
                  {nextTask?.due_at
                    ? `Prazo: ${formatBrDate(nextTask.due_at)}`
                    : 'Prazo ainda não definido'}
                </span>
                {company.pendingCount > 0 ? (
                  <span className="pill risk">{company.pendingCount} pendência(s)</span>
                ) : (
                  <span className="pill active">Sem pendências</span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => onSelectTab(nextTask ? 'jornada' : 'pendencias')}
            >
              Ver encaminhamentos
            </button>
          </aside>
        </div>

        <div className="profile-actions adtis-actions-cluster">
          <button type="button" className="btn soft" onClick={() => onSelectTab('gestao')}>
            Contexto e responsável
          </button>
          <button type="button" className="btn soft" onClick={() => onSelectTab('plano')}>
            Plano individual
          </button>
          <button type="button" className="btn soft" onClick={() => onSelectTab('inteligencia')}>
            Inteligência & TRL
          </button>
          <button type="button" className="btn primary" onClick={() => onSelectTab('projetos')}>
            Oportunidades & Parcerias
          </button>
          <button
            type="button"
            className="btn adtis-toggle-actions"
            aria-expanded={actionsOpen}
            onClick={() => setActionsOpen((open) => !open)}
          >
            {actionsOpen ? 'Menos ações' : 'Mais áreas'}
          </button>
          <div className={`adtis-more-actions${actionsOpen ? ' is-open' : ''}`}>
            <button type="button" className="btn" onClick={() => onSelectTab('documentos')}>
              Documentos
            </button>
            <button type="button" className="btn" onClick={() => onSelectTab('relacionamento')}>
              Reuniões e mentorias
            </button>
            <button type="button" className="btn" onClick={() => onSelectTab('mensagens')}>
              Mensagens
            </button>
            <button type="button" className="btn" onClick={() => onSelectTab('avaliacoes')}>
              Avaliações DISEC
            </button>
            <button type="button" className="btn" onClick={() => onSelectTab('historico')}>
              Linha do tempo
            </button>
            <button type="button" className="btn" onClick={() => onSelectTab('relatorios')}>
              Relatórios
            </button>
          </div>
        </div>
      </section>

      <div className="adtis-nav-wrap">
        <nav className="adtis-group-nav" aria-label="Áreas do perfil empresarial">
          {PORTFOLIO_TAB_GROUPS.map((groupName) => {
            const count = tabs.filter((t) => t.group === groupName && t.enabled).length;
            const active = currentGroup === groupName;
            return (
              <button
                key={groupName}
                type="button"
                className={active ? 'active' : ''}
                aria-pressed={active}
                onClick={() => {
                  setSelectedGroup(groupName);
                  const firstEnabled = tabs.find(
                    (t) => t.group === groupName && t.enabled,
                  );
                  if (firstEnabled && firstEnabled.group !== groupForPortfolioTab(activeTab)) {
                    onSelectTab(firstEnabled.id);
                  }
                }}
              >
                {groupName}
                <small>{count}</small>
              </button>
            );
          })}
        </nav>

        <nav className="tabs adtis-secondary-nav" aria-label={`Funcionalidades de ${currentGroup}`}>
          {visibleGroupTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={!tab.enabled}
              className={tab.id === activeTab ? 'active' : ''}
              aria-current={tab.id === activeTab ? 'page' : undefined}
              title={
                tab.enabled
                  ? tab.label
                  : `Requer permissão ${tab.permission} para esta empresa`
              }
              onClick={() => {
                if (tab.enabled) onSelectTab(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>
    </>
  );
}
