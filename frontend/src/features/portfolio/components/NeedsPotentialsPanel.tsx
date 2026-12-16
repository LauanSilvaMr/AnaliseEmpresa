import { useCallback, useMemo, useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate } from '../portfolioMetrics';
import { fetchCompanyIntelligence, saveStrategicRecord } from '../portfolioService';
import type {
  CompanyDetailData,
  PortfolioCompanyRow,
  RecordPriority,
  StrategicAssessment,
  StrategicRecord,
  StrategicState,
} from '../types';

export interface NeedsPotentialsPanelProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly canManage: boolean;
  readonly onRefreshDetail: () => Promise<void>;
  readonly onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const PRIORITY_LABELS: Readonly<Record<RecordPriority, string>> = {
  HIGH: 'Alta',
  NORMAL: 'Média',
  LOW: 'Baixa',
};

const STATE_LABELS: Readonly<Record<StrategicState, string>> = {
  OPEN: 'Aberto',
  CONTACT: 'Em contato',
  NEGOTIATION: 'Em negociação',
  FORMALIZED: 'Formalizado',
  RESOLVED: 'Resolvido',
  CLOSED: 'Encerrado',
};

const ASSESSMENT_LABELS: Readonly<Record<StrategicAssessment, string>> = {
  DECLARED: 'Declarado',
  ANALYZED: 'Em análise',
  VALIDATED: 'Validado com evidência',
};

function assessmentBadgeClass(assessment: StrategicAssessment | string): string {
  if (assessment === 'VALIDATED') return 'badge b-teal';
  if (assessment === 'ANALYZED') return 'badge b-info';
  return 'badge b-amber';
}

function priorityBadgeClass(priority: RecordPriority): string {
  if (priority === 'HIGH') return 'badge b-rose';
  if (priority === 'NORMAL') return 'badge b-amber';
  return 'badge b-muted';
}

function stateBadgeClass(state: StrategicState): string {
  if (state === 'RESOLVED' || state === 'FORMALIZED') return 'badge b-teal';
  if (state === 'CLOSED') return 'badge b-muted';
  if (state === 'NEGOTIATION' || state === 'CONTACT') return 'badge b-info';
  return 'badge b-amber';
}

/**
 * Needs, Potentials, Strategic History & Grounded Insights Panel (Subphase 360.5).
 */
export function NeedsPotentialsPanel({
  company,
  detail,
  canManage,
  onRefreshDetail,
  onNotify,
}: NeedsPotentialsPanelProps) {
  const [kindFilter, setKindFilter] = useState<'ALL' | 'NEED' | 'POTENTIAL'>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | RecordPriority>('ALL');
  const [stateFilter, setStateFilter] = useState<'ALL' | StrategicState>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  const [serverPage, setServerPage] = useState<{
    readonly companyId: string;
    readonly intelRef: CompanyDetailData['intelligence'];
    readonly items: readonly StrategicRecord[];
    readonly nextCursor: string | null;
  } | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Readonly<Record<string, boolean>>>({});

  // Create / Edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState<StrategicRecord | null>(null);
  const [formKind, setFormKind] = useState<'NEED' | 'POTENTIAL'>('NEED');
  const [formCategory, setFormCategory] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formSource, setFormSource] = useState('');
  const [formPriority, setFormPriority] = useState<RecordPriority>('NORMAL');
  const [formState, setFormState] = useState<StrategicState>('OPEN');
  const [formAssessment, setFormAssessment] = useState<StrategicAssessment>('DECLARED');
  const [formDueOn, setFormDueOn] = useState('');
  const [formOwnerId, setFormOwnerId] = useState('');
  const [formOpportunityId, setFormOpportunityId] = useState('');
  const [formEvidenceId, setFormEvidenceId] = useState('');
  const [formResult, setFormResult] = useState('');
  const [formReason, setFormReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const approvedDocs = useMemo(
    () => detail.documents.filter((d) => d.state === 'APPROVED'),
    [detail.documents],
  );

  const activeServerPage =
    serverPage &&
    serverPage.companyId === company.id &&
    serverPage.intelRef === detail.intelligence
      ? serverPage
      : null;

  const loadFilteredPage = useCallback(
    async (queryText: string, kindVal: 'ALL' | 'NEED' | 'POTENTIAL', cursorVal: string | null, append: boolean) => {
      setLoadingPage(true);
      setListError(null);
      try {
        const res = await fetchCompanyIntelligence(company.id, {
          query: queryText.trim() || undefined,
          kind: kindVal === 'ALL' ? '' : kindVal,
          cursor: cursorVal,
        });
        if (!res) {
          setListError('Módulo de inteligência estratégica indisponível para este perfil.');
          return;
        }
        setServerPage((prev) => ({
          companyId: company.id,
          intelRef: detail.intelligence,
          items:
            append && prev && prev.companyId === company.id && prev.intelRef === detail.intelligence
              ? [...prev.items, ...res.items]
              : res.items,
          nextCursor: res.nextCursor ?? null,
        }));
      } catch (err) {
        const message =
          err instanceof ApiClientError ? err.message : 'Erro ao consultar necessidades e potencialidades.';
        setListError(message);
      } finally {
        setLoadingPage(false);
      }
    },
    [company.id, detail.intelligence],
  );

  const baseItems = useMemo(
    () => activeServerPage?.items ?? detail.intelligence?.items ?? [],
    [activeServerPage, detail.intelligence],
  );
  const nextCursor = activeServerPage ? activeServerPage.nextCursor : (detail.intelligence?.nextCursor ?? null);

  const visibleItems = useMemo(() => {
    return baseItems.filter((item) => {
      if (item.kind !== 'NEED' && item.kind !== 'POTENTIAL') return false;
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) return false;
      if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
      if (stateFilter !== 'ALL' && item.state !== stateFilter) return false;
      if (appliedQuery.trim() && !activeServerPage) {
        const q = appliedQuery.trim().toLowerCase();
        const hay = `${item.title} ${item.category} ${item.description ?? ''} ${item.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeServerPage, appliedQuery, baseItems, kindFilter, priorityFilter, stateFilter]);

  function toggleHistory(id: string) {
    setExpandedHistoryIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function openNewForm(kind: 'NEED' | 'POTENTIAL') {
    setEditingRecord(null);
    setFormKind(kind);
    setFormCategory(kind === 'NEED' ? 'Mercado e clientes' : 'Diferencial técnico');
    setFormTitle('');
    setFormDescription('');
    setFormSource('');
    setFormPriority('NORMAL');
    setFormState('OPEN');
    setFormAssessment('DECLARED');
    setFormDueOn('');
    setFormOwnerId('');
    setFormOpportunityId('');
    setFormEvidenceId('');
    setFormResult('');
    setFormReason('');
    setFormError(null);
    setShowForm(true);
  }

  function openEditForm(record: StrategicRecord) {
    setEditingRecord(record);
    setFormKind(record.kind === 'POTENTIAL' ? 'POTENTIAL' : 'NEED');
    setFormCategory(record.category);
    setFormTitle(record.title);
    setFormDescription(record.description ?? '');
    setFormSource(record.source);
    setFormPriority(record.priority);
    setFormState(record.state);
    setFormAssessment(record.assessment);
    setFormDueOn(record.due_on ? record.due_on.slice(0, 10) : '');
    setFormOwnerId(record.owner_id ?? '');
    setFormOpportunityId(record.opportunity_id ?? '');
    setFormEvidenceId(record.evidence_id ?? '');
    setFormResult(record.result ?? '');
    setFormReason('');
    setFormError(null);
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const title = formTitle.trim();
    const category = formCategory.trim();
    const source = formSource.trim();
    const reason = formReason.trim();

    if (title.length < 3) {
      setFormError('Informe um título com pelo menos 3 caracteres.');
      return;
    }
    if (!category) {
      setFormError('Informe a categoria do registro.');
      return;
    }
    if (source.length < 3) {
      setFormError('Informe a origem / fonte do registro com pelo menos 3 caracteres.');
      return;
    }
    if (formAssessment === 'VALIDATED' && !formEvidenceId) {
      setFormError('Classificação Validado exige selecionar um documento aprovado como evidência.');
      return;
    }
    if (editingRecord && reason.length < 8) {
      setFormError('Edições exigem justificativa de auditoria com pelo menos 8 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      await saveStrategicRecord(company.id, editingRecord?.id ?? null, {
        kind: formKind,
        category,
        title,
        description: formDescription.trim() || undefined,
        source,
        priority: formPriority,
        state: formState,
        assessment: formAssessment,
        dueOn: formDueOn || undefined,
        ownerId: formOwnerId || undefined,
        opportunityId: formOpportunityId || undefined,
        evidenceId: formAssessment === 'VALIDATED' ? formEvidenceId : undefined,
        result: formResult.trim() || undefined,
        revision: editingRecord?.revision,
        reason: editingRecord ? reason : undefined,
      });

      setShowForm(false);
      setEditingRecord(null);
      await onRefreshDetail();
      if (appliedQuery.trim() || kindFilter !== 'ALL') {
        await loadFilteredPage(appliedQuery, kindFilter, null, false);
      }
      onNotify?.(
        editingRecord
          ? 'Registro estratégico atualizado com revisão auditada.'
          : `${formKind === 'NEED' ? 'Necessidade' : 'Potencialidade'} registrada com sucesso.`,
        'success',
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setFormError(
          'Conflito de revisão (409): este registro foi alterado por outro usuário. Os dados serão atualizados.',
        );
        await onRefreshDetail();
      } else {
        setFormError(err instanceof ApiClientError ? err.message : 'Falha ao salvar registro estratégico.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedQuery(searchInput);
    void loadFilteredPage(searchInput, kindFilter, null, false);
  }

  function handleKindChange(nextKind: 'ALL' | 'NEED' | 'POTENTIAL') {
    setKindFilter(nextKind);
    void loadFilteredPage(appliedQuery, nextKind, null, false);
  }

  const metrics = detail.intelligence?.metrics;
  const declaredNeed = detail.intelligence?.declaredNeed;
  const insights = detail.insights;

  return (
    <div className="adtis-p360-stack">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>Necessidades e potencialidades estratégicas</h3>
            <div className="sub">
              Gargalos declarados, potencialidades técnicas e rastreabilidade com evidências e responsáveis
            </div>
          </div>
          {canManage ? (
            <div className="action-row">
              <button
                type="button"
                className="btn primary sm"
                onClick={() => openNewForm('NEED')}
              >
                + Nova necessidade
              </button>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => openNewForm('POTENTIAL')}
              >
                + Nova potencialidade
              </button>
            </div>
          ) : null}
        </div>

        <div className="kpi-grid kpi-grid--4 adtis-p360-mb">
          <div className="kpi">
            <span className="kpi-label">Necessidades abertas</span>
            <strong className="kpi-value">
              {metrics?.openNeeds ?? baseItems.filter((i) => i.kind === 'NEED' && i.state !== 'RESOLVED' && i.state !== 'CLOSED').length}
            </strong>
            <span className="kpi-note">Em acompanhamento</span>
          </div>
          <div className="kpi">
            <span className="kpi-label">Necessidades resolvidas</span>
            <strong className="kpi-value">
              {metrics?.resolvedNeeds ?? baseItems.filter((i) => i.kind === 'NEED' && (i.state === 'RESOLVED' || i.state === 'CLOSED')).length}
            </strong>
            <span className="kpi-note">Encerradas com registro</span>
          </div>
          <div className="kpi">
            <span className="kpi-label">Potencialidades mapeadas</span>
            <strong className="kpi-value">
              {baseItems.filter((i) => i.kind === 'POTENTIAL').length}
            </strong>
            <span className="kpi-note">Diferenciais e capacidades</span>
          </div>
          <div className="kpi">
            <span className="kpi-label">Parceiros formalizados</span>
            <strong className="kpi-value">{metrics?.formalizedPartners ?? 0}</strong>
            <span className="kpi-note">Vínculos institucionais</span>
          </div>
        </div>

        {declaredNeed ? (
          <div className="inline-note adtis-p360-mb">
            <strong>Demanda declarada pela empresa:</strong> {declaredNeed}
          </div>
        ) : null}

        <form className="filters-shell adtis-p360-mb" onSubmit={handleSearchSubmit}>
          <div className="filters-grid">
            <label className="field">
              <span>Buscar</span>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Título, categoria ou fonte..."
              />
            </label>
            <label className="field">
              <span>Tipo</span>
              <select
                value={kindFilter}
                onChange={(e) => handleKindChange(e.target.value as 'ALL' | 'NEED' | 'POTENTIAL')}
              >
                <option value="ALL">Necessidades e potencialidades</option>
                <option value="NEED">Somente necessidades</option>
                <option value="POTENTIAL">Somente potencialidades</option>
              </select>
            </label>
            <label className="field">
              <span>Prioridade</span>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | RecordPriority)}
              >
                <option value="ALL">Todas</option>
                <option value="HIGH">Alta</option>
                <option value="NORMAL">Média</option>
                <option value="LOW">Baixa</option>
              </select>
            </label>
            <label className="field">
              <span>Estado</span>
              <select
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value as 'ALL' | StrategicState)}
              >
                <option value="ALL">Todos</option>
                <option value="OPEN">Aberto</option>
                <option value="CONTACT">Em contato</option>
                <option value="NEGOTIATION">Em negociação</option>
                <option value="FORMALIZED">Formalizado</option>
                <option value="RESOLVED">Resolvido</option>
                <option value="CLOSED">Encerrado</option>
              </select>
            </label>
          </div>
          <div className="action-row adtis-p360-mt-sm">
            <button type="submit" className="btn ghost sm" disabled={loadingPage}>
              {loadingPage ? 'Filtrando...' : 'Aplicar filtro'}
            </button>
            {appliedQuery || kindFilter !== 'ALL' || priorityFilter !== 'ALL' || stateFilter !== 'ALL' ? (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setSearchInput('');
                  setAppliedQuery('');
                  setKindFilter('ALL');
                  setPriorityFilter('ALL');
                  setStateFilter('ALL');
                  void loadFilteredPage('', 'ALL', null, false);
                }}
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
        </form>

        {listError ? <div className="empty error">{listError}</div> : null}

        {visibleItems.length === 0 ? (
          <div className="empty">
            Nenhuma necessidade ou potencialidade encontrada para os filtros aplicados.
          </div>
        ) : (
          <div className="activity-list">
            {visibleItems.map((record) => {
              const isExpanded = Boolean(expandedHistoryIds[record.id]);
              return (
                <article key={record.id} className="activity-item">
                  <div className="activity-head">
                    <div>
                      <div className="tag-row">
                        <span className={`badge ${record.kind === 'NEED' ? 'b-amber' : 'b-teal'}`}>
                          {record.kind === 'NEED' ? 'Necessidade' : 'Potencialidade'}
                        </span>
                        <span className={priorityBadgeClass(record.priority)}>
                          Prioridade {PRIORITY_LABELS[record.priority]}
                        </span>
                        <span className={stateBadgeClass(record.state)}>
                          {STATE_LABELS[record.state] ?? record.state}
                        </span>
                        <span className={assessmentBadgeClass(record.assessment)}>
                          {ASSESSMENT_LABELS[record.assessment] ?? record.assessment}
                        </span>
                      </div>
                      <h4 className="adtis-p360-mt-xs">{record.title}</h4>
                      <div className="sub">
                        Categoria: {record.category} · Fonte: {record.source}
                      </div>
                    </div>
                    <div className="action-row">
                      {record.history && record.history.length > 0 ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => toggleHistory(record.id)}
                        >
                          {isExpanded ? 'Ocultar histórico' : `Histórico (${record.history.length})`}
                        </button>
                      ) : null}
                      {canManage ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => openEditForm(record)}
                        >
                          Editar
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {record.description ? <p className="adtis-p360-mt-xs">{record.description}</p> : null}

                  <div className="meta-row adtis-p360-mt-xs">
                    <span>Responsável: {record.owner_name ?? 'Não atribuído'}</span>
                    <span>Prazo: {record.due_on ? formatBrDate(record.due_on) : 'Sem prazo'}</span>
                    <span>Revisão: v{record.revision}</span>
                    {record.result ? <span>Resultado: {record.result}</span> : null}
                  </div>

                  {isExpanded && record.history ? (
                    <div className="adtis-p360-history-box">
                      <strong>Histórico auditado de alterações</strong>
                      <ul>
                        {record.history.map((hist, idx) => (
                          <li key={`${record.id}-h-${idx}`}>
                            <span>{formatBrDate(hist.at)}</span> · <strong>{hist.actor}</strong>: {hist.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}

        {nextCursor ? (
          <div className="action-row adtis-p360-mt">
            <button
              type="button"
              className="btn ghost sm"
              disabled={loadingPage}
              onClick={() => void loadFilteredPage(appliedQuery, kindFilter, nextCursor, true)}
            >
              {loadingPage ? 'Carregando...' : 'Carregar mais registros'}
            </button>
          </div>
        ) : null}
      </div>

      {/* Grounded Insights, Matches & Recommendations */}
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>Insights, aderências e recomendações</h3>
            <div className="sub">
              Cruzamento objetivo de necessidades, potencialidades e parceiros cadastrados no sistema
            </div>
          </div>
          {insights?.asOf ? (
            <span className="badge b-muted">Base: {formatBrDate(insights.asOf)}</span>
          ) : null}
        </div>

        {!insights ? (
          <div className="empty">
            Insights estratégicos indisponíveis ou sem permissão de leitura para este contexto.
          </div>
        ) : (
          <div className="adtis-p360-stack">
            <div className="kpi-grid kpi-grid--3">
              <div className="kpi">
                <span className="kpi-label">Aderências de parceria</span>
                <strong className="kpi-value">{insights.matchCount}</strong>
                <span className="kpi-note">Parceiros compatíveis</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Parceiros vinculados</span>
                <strong className="kpi-value">{insights.linkedPartners?.length ?? 0}</strong>
                <span className="kpi-note">Registros conectados</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Rota DISEC atual</span>
                <strong className="kpi-value">{insights.publication?.route ?? company.publishedRoute}</strong>
                <span className="kpi-note">Referência publicada</span>
              </div>
            </div>

            {insights.recommendations.length > 0 ? (
              <div>
                <h4>Recomendações prioritárias</h4>
                <div className="activity-list">
                  {insights.recommendations.map((rec, idx) => (
                    <div key={`rec-${idx}`} className="activity-item">
                      <strong>{rec.reason}</strong>
                      <div className="sub adtis-p360-mt-xs">Próxima ação: {rec.nextAction}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="empty">Nenhuma recomendação automática pendente no momento.</div>
            )}

            {insights.matches.length > 0 ? (
              <div>
                <h4>Parceiros aderentes encontrados</h4>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Parceiro</th>
                        <th>Critérios em comum</th>
                        <th>Status de vínculo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {insights.matches.map((match, idx) => (
                        <tr key={match.id ?? `match-${idx}`}>
                          <td>
                            <strong>{match.name}</strong>
                          </td>
                          <td>{match.criteria.join(', ') || 'Sem critérios detalhados'}</td>
                          <td>
                            <span className={`badge ${match.linked ? 'b-teal' : 'b-muted'}`}>
                              {match.linked ? 'Já vinculado' : 'Disponível para vínculo'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Create / Edit Strategic Record Modal */}
      {showForm ? (
        <div
          className="modal-backdrop open"
          role="dialog"
          aria-modal="true"
          aria-label={editingRecord ? 'Editar registro estratégico' : 'Novo registro estratégico'}
        >
          <div className="modal">
            <div className="modal-head">
              <h3>
                {editingRecord
                  ? `Editar ${formKind === 'NEED' ? 'necessidade' : 'potencialidade'}`
                  : `Registrar nova ${formKind === 'NEED' ? 'necessidade' : 'potencialidade'}`}
              </h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowForm(false)}
                disabled={submitting}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleSubmit(e)}>
              {formError ? <div className="empty error adtis-p360-mb">{formError}</div> : null}

              <div className="form-grid">
                <label className="field">
                  <span>Tipo</span>
                  <select
                    value={formKind}
                    disabled={Boolean(editingRecord)}
                    onChange={(e) => setFormKind(e.target.value as 'NEED' | 'POTENTIAL')}
                  >
                    <option value="NEED">Necessidade</option>
                    <option value="POTENTIAL">Potencialidade</option>
                  </select>
                </label>

                <label className="field">
                  <span>Categoria *</span>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                  />
                </label>

                <label className="field form-span-2">
                  <span>Título *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={180}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                  />
                </label>

                <label className="field form-span-2">
                  <span>Descrição detalhada</span>
                  <textarea
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                  />
                </label>

                <label className="field form-span-2">
                  <span>Fonte / origem do diagnóstico *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={2000}
                    value={formSource}
                    onChange={(e) => setFormSource(e.target.value)}
                    placeholder="Ex: Reunião de diagnóstico em campo, documento enviado pela empresa..."
                  />
                </label>

                <label className="field">
                  <span>Prioridade</span>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as RecordPriority)}
                  >
                    <option value="HIGH">Alta</option>
                    <option value="NORMAL">Média</option>
                    <option value="LOW">Baixa</option>
                  </select>
                </label>

                <label className="field">
                  <span>Estado</span>
                  <select
                    value={formState}
                    onChange={(e) => setFormState(e.target.value as StrategicState)}
                  >
                    <option value="OPEN">Aberto</option>
                    <option value="CONTACT">Em contato</option>
                    <option value="NEGOTIATION">Em negociação</option>
                    <option value="FORMALIZED">Formalizado</option>
                    <option value="RESOLVED">Resolvido</option>
                    <option value="CLOSED">Encerrado</option>
                  </select>
                </label>

                <label className="field">
                  <span>Classificação / validação</span>
                  <select
                    value={formAssessment}
                    onChange={(e) => setFormAssessment(e.target.value as StrategicAssessment)}
                  >
                    <option value="DECLARED">Declarado</option>
                    <option value="ANALYZED">Em análise</option>
                    <option value="VALIDATED">Validado com evidência</option>
                  </select>
                </label>

                <label className="field">
                  <span>Prazo alvo</span>
                  <input
                    type="date"
                    value={formDueOn}
                    onChange={(e) => setFormDueOn(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span>Responsável</span>
                  <select
                    value={formOwnerId}
                    onChange={(e) => setFormOwnerId(e.target.value)}
                  >
                    <option value="">Sem responsável específico</option>
                    {detail.owners.map((owner) => (
                      <option key={owner.id} value={owner.id}>
                        {owner.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Oportunidade vinculada</span>
                  <select
                    value={formOpportunityId}
                    onChange={(e) => setFormOpportunityId(e.target.value)}
                  >
                    <option value="">Nenhuma oportunidade vinculada</option>
                    {(detail.opportunities?.items ?? []).map((opp) => (
                      <option key={opp.id} value={opp.id}>
                        {opp.title}
                      </option>
                    ))}
                  </select>
                </label>

                {formAssessment === 'VALIDATED' ? (
                  <label className="field form-span-2">
                    <span>Documento aprovado comprobatório *</span>
                    <select
                      required
                      value={formEvidenceId}
                      onChange={(e) => setFormEvidenceId(e.target.value)}
                    >
                      <option value="">Selecione um documento aprovado...</option>
                      {approvedDocs.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <label className="field form-span-2">
                  <span>Resultado / desdobramento</span>
                  <input
                    type="text"
                    value={formResult}
                    onChange={(e) => setFormResult(e.target.value)}
                  />
                </label>

                {editingRecord ? (
                  <label className="field form-span-2">
                    <span>Justificativa da alteração (mín. 8 caracteres) *</span>
                    <textarea
                      required
                      minLength={8}
                      maxLength={1000}
                      rows={2}
                      value={formReason}
                      onChange={(e) => setFormReason(e.target.value)}
                      placeholder="Descreva o motivo técnico ou atualização registrada..."
                    />
                  </label>
                ) : null}
              </div>

              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowForm(false)}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={submitting}>
                  {submitting ? 'Salvando...' : editingRecord ? 'Salvar revisão' : 'Registrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
