import { useCallback, useMemo, useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate } from '../portfolioMetrics';
import {
  changeOpportunityStage,
  createOpportunity,
  fetchCompanyOpportunities,
  fetchOpportunityReferences,
  fetchPartnerDirectory,
  linkStrategicPartner,
  mutateOpportunityReference,
  savePartnerDirectoryItem,
  saveStrategicRecord,
  updateOpportunityDetails,
} from '../portfolioService';
import type {
  CompanyDetailData,
  OpportunityCategory,
  OpportunityRecord,
  OpportunityReferencesResponse,
  OpportunityStage,
  PartnerDirectoryItem,
  PartnerDirectoryResponse,
  PortfolioCompanyRow,
  RecordPriority,
  ReferenceKind,
  StrategicAssessment,
  StrategicRecord,
  StrategicState,
} from '../types';

export interface OpportunitiesPartnersPanelProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly canManageOpportunities: boolean;
  readonly canManagePartners: boolean;
  readonly onRefreshDetail: () => Promise<void>;
  readonly onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STAGE_ORDER: readonly OpportunityStage[] = [
  'IDENTIFIED',
  'CONTACT',
  'NEGOTIATION',
  'WON',
  'LOST',
];

const STAGE_LABELS: Readonly<Record<OpportunityStage, string>> = {
  IDENTIFIED: 'Identificada',
  CONTACT: 'Em contato',
  NEGOTIATION: 'Em negociação',
  WON: 'Formalizada',
  LOST: 'Arquivada',
};

const CATEGORY_LABELS: Readonly<Record<OpportunityCategory, string>> = {
  UNCLASSIFIED: 'Não classificada',
  PILOT: 'Projeto piloto / PoC',
  PARTNERSHIP: 'Parceria estratégica',
  FUNDING: 'Fomento / investimento',
  MARKET: 'Abertura de mercado',
  TECHNICAL_SUPPORT: 'Apoio técnico',
  OTHER: 'Outros',
};

const PRIORITY_LABELS: Readonly<Record<RecordPriority, string>> = {
  HIGH: 'Alta',
  NORMAL: 'Média',
  LOW: 'Baixa',
};

const STRATEGIC_STATE_LABELS: Readonly<Record<StrategicState, string>> = {
  OPEN: 'Aberto',
  CONTACT: 'Em contato',
  NEGOTIATION: 'Em negociação',
  FORMALIZED: 'Formalizado',
  RESOLVED: 'Resolvido',
  CLOSED: 'Encerrado',
};

function stageBadgeClass(stage: OpportunityStage): string {
  if (stage === 'WON') return 'badge b-teal';
  if (stage === 'NEGOTIATION' || stage === 'CONTACT') return 'badge b-info';
  if (stage === 'LOST') return 'badge b-muted';
  return 'badge b-amber';
}

/**
 * Opportunities Funnel, References, Strategic Partners & Partner Directory Panel (Subphase 360.6).
 */
export function OpportunitiesPartnersPanel({
  company,
  detail,
  canManageOpportunities,
  canManagePartners,
  onRefreshDetail,
  onNotify,
}: OpportunitiesPartnersPanelProps) {
  const [subTab, setSubTab] = useState<'funil' | 'parcerias' | 'diretorio'>('funil');

  // --- Opportunities state ---
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'' | OpportunityStage>('');
  const [categoryFilter, setCategoryFilter] = useState<'' | OpportunityCategory>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | RecordPriority>('');
  const [loadingOpps, setLoadingOpps] = useState(false);
  const [oppsError, setOppsError] = useState<string | null>(null);
  const [oppPage, setOppPage] = useState<{
    readonly companyId: string;
    readonly ref: CompanyDetailData['opportunities'];
    readonly items: readonly OpportunityRecord[];
    readonly nextCursor: string | null;
  } | null>(null);
  const [expandedHistory, setExpandedHistory] = useState<Readonly<Record<string, boolean>>>({});

  // Opportunity modal state (create / edit)
  const [showOppModal, setShowOppModal] = useState(false);
  const [editingOpp, setEditingOpp] = useState<OpportunityRecord | null>(null);
  const [oppTitle, setOppTitle] = useState('');
  const [oppPartner, setOppPartner] = useState('');
  const [oppCategory, setOppCategory] = useState<OpportunityCategory>('PARTNERSHIP');
  const [oppPriority, setOppPriority] = useState<RecordPriority>('NORMAL');
  const [oppDueOn, setOppDueOn] = useState('');
  const [oppOwnerId, setOppOwnerId] = useState('');
  const [oppObjective, setOppObjective] = useState('');
  const [oppNextAction, setOppNextAction] = useState('');
  const [oppDescription, setOppDescription] = useState('');
  const [oppResult, setOppResult] = useState('');
  const [oppReason, setOppReason] = useState('');
  const [oppModalError, setOppModalError] = useState<string | null>(null);
  const [oppSubmitting, setOppSubmitting] = useState(false);

  // Stage transition modal
  const [stageTargetOpp, setStageTargetOpp] = useState<OpportunityRecord | null>(null);
  const [nextStage, setNextStage] = useState<OpportunityStage>('CONTACT');
  const [stageReason, setStageReason] = useState('');
  const [stageError, setStageError] = useState<string | null>(null);
  const [stageSubmitting, setStageSubmitting] = useState(false);

  // Opportunity references modal
  const [refTargetOpp, setRefTargetOpp] = useState<OpportunityRecord | null>(null);
  const [refData, setRefData] = useState<OpportunityReferencesResponse | null>(null);
  const [refKind, setRefKind] = useState<ReferenceKind>('INSTITUTION');
  const [refChoiceQuery, setRefChoiceQuery] = useState('');
  const [refSelectedId, setRefSelectedId] = useState('');
  const [refReason, setRefReason] = useState('');
  const [refLoading, setRefLoading] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  // --- Strategic PARTNER modal ---
  const [showPartnerRecordModal, setShowPartnerRecordModal] = useState(false);
  const [editingPartnerRecord, setEditingPartnerRecord] = useState<StrategicRecord | null>(null);
  const [prTitle, setPrTitle] = useState('');
  const [prCategory, setPrCategory] = useState('Parceria institucional');
  const [prSource, setPrSource] = useState('Prospecção ativa');
  const [prPriority, setPrPriority] = useState<RecordPriority>('NORMAL');
  const [prState, setPrState] = useState<StrategicState>('CONTACT');
  const [prAssessment, setPrAssessment] = useState<StrategicAssessment>('DECLARED');
  const [prContact, setPrContact] = useState('');
  const [prInterest, setPrInterest] = useState('');
  const [prCompetencies, setPrCompetencies] = useState('');
  const [prDueOn, setPrDueOn] = useState('');
  const [prReason, setPrReason] = useState('');
  const [prError, setPrError] = useState<string | null>(null);
  const [prSubmitting, setPrSubmitting] = useState(false);

  // Link strategic partner -> directory modal
  const [linkRecordTarget, setLinkRecordTarget] = useState<StrategicRecord | null>(null);
  const [linkDirectoryId, setLinkDirectoryId] = useState('');
  const [linkReason, setLinkReason] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSubmitting, setLinkSubmitting] = useState(false);

  // --- Institutional Partner Directory ---
  const [dirQuery, setDirQuery] = useState('');
  const [dirData, setDirData] = useState<PartnerDirectoryResponse | null>(null);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirError, setDirError] = useState<string | null>(null);

  const [showDirModal, setShowDirModal] = useState(false);
  const [editingDirPartner, setEditingDirPartner] = useState<PartnerDirectoryItem | null>(null);
  const [dirName, setDirName] = useState('');
  const [dirLegalId, setDirLegalId] = useState('');
  const [dirCategory, setDirCategory] = useState('Instituição Científica / ICT');
  const [dirTags, setDirTags] = useState('');
  const [dirContact, setDirContact] = useState('');
  const [dirActive, setDirActive] = useState(true);
  const [dirReason, setDirReason] = useState('');
  const [dirFormError, setDirFormError] = useState<string | null>(null);
  const [dirSubmitting, setDirSubmitting] = useState(false);

  const activeOppPage =
    oppPage && oppPage.companyId === company.id && oppPage.ref === detail.opportunities
      ? oppPage
      : null;

  const opportunities = useMemo(
    () => activeOppPage?.items ?? detail.opportunities?.items ?? [],
    [activeOppPage, detail.opportunities],
  );
  const oppNextCursor = activeOppPage
    ? activeOppPage.nextCursor
    : (detail.opportunities?.nextCursor ?? null);

  const oppMetrics = detail.opportunities?.metrics;

  const partnerRecords = useMemo(
    () => (detail.intelligence?.items ?? []).filter((item) => item.kind === 'PARTNER'),
    [detail.intelligence],
  );

  const loadOpportunitiesPage = useCallback(
    async (
      queryVal: string,
      stageVal: '' | OpportunityStage,
      catVal: '' | OpportunityCategory,
      prioVal: '' | RecordPriority,
      cursorVal: string | null,
      append: boolean,
    ) => {
      setLoadingOpps(true);
      setOppsError(null);
      try {
        const res = await fetchCompanyOpportunities(company.id, {
          query: queryVal.trim() || undefined,
          stage: stageVal,
          category: catVal,
          priority: prioVal,
          cursor: cursorVal,
        });
        if (!res) {
          setOppsError('Módulo de oportunidades indisponível para este usuário.');
          return;
        }
        setOppPage((prev) => ({
          companyId: company.id,
          ref: detail.opportunities,
          items:
            append && prev && prev.companyId === company.id && prev.ref === detail.opportunities
              ? [...prev.items, ...res.items]
              : res.items,
          nextCursor: res.nextCursor ?? null,
        }));
      } catch (err) {
        setOppsError(err instanceof ApiClientError ? err.message : 'Erro ao listar oportunidades.');
      } finally {
        setLoadingOpps(false);
      }
    },
    [company.id, detail.opportunities],
  );

  const loadDirectory = useCallback(async (queryText: string, cursorVal: string | null, append: boolean) => {
    setDirLoading(true);
    setDirError(null);
    try {
      const res = await fetchPartnerDirectory({
        query: queryText.trim() || undefined,
        cursor: cursorVal,
      });
      if (!res) {
        setDirError('Diretório de parceiros indisponível para este perfil.');
        return;
      }
      setDirData((prev) =>
        append && prev
          ? {
              ...res,
              items: [...prev.items, ...res.items],
            }
          : res,
      );
    } catch (err) {
      setDirError(err instanceof ApiClientError ? err.message : 'Erro ao carregar diretório de parceiros.');
    } finally {
      setDirLoading(false);
    }
  }, []);

  function openNewOpp() {
    setEditingOpp(null);
    setOppTitle('');
    setOppPartner('');
    setOppCategory('PARTNERSHIP');
    setOppPriority('NORMAL');
    setOppDueOn('');
    setOppOwnerId('');
    setOppObjective('');
    setOppNextAction('');
    setOppDescription('');
    setOppResult('');
    setOppReason('');
    setOppModalError(null);
    setShowOppModal(true);
  }

  function openEditOpp(opp: OpportunityRecord) {
    setEditingOpp(opp);
    setOppTitle(opp.title);
    setOppPartner(opp.partner ?? '');
    setOppCategory((opp.category as OpportunityCategory) || 'PARTNERSHIP');
    setOppPriority(opp.priority ?? 'NORMAL');
    const rawDue = opp.dueOn ?? opp.due_on ?? '';
    setOppDueOn(rawDue ? rawDue.slice(0, 10) : '');
    setOppOwnerId(opp.ownerId ?? '');
    setOppObjective(opp.objective ?? '');
    setOppNextAction(opp.nextAction ?? '');
    setOppDescription(opp.description ?? '');
    setOppResult(opp.result ?? '');
    setOppReason('');
    setOppModalError(null);
    setShowOppModal(true);
  }

  async function handleSaveOpp(e: React.FormEvent) {
    e.preventDefault();
    setOppModalError(null);
    const title = oppTitle.trim();
    if (title.length < 3) {
      setOppModalError('Informe um título com pelo menos 3 caracteres.');
      return;
    }
    if (editingOpp && oppReason.trim().length < 8) {
      setOppModalError('Alterações em oportunidades exigem justificativa com pelo menos 8 caracteres.');
      return;
    }

    setOppSubmitting(true);
    try {
      if (editingOpp) {
        await updateOpportunityDetails(company.id, editingOpp.id, {
          title,
          partner: oppPartner.trim() || undefined,
          description: oppDescription.trim() || undefined,
          category: oppCategory,
          priority: oppPriority,
          dueOn: oppDueOn || undefined,
          ownerId: oppOwnerId || undefined,
          objective: oppObjective.trim() || undefined,
          nextAction: oppNextAction.trim() || undefined,
          result: oppResult.trim() || undefined,
          revision: editingOpp.revision,
          reason: oppReason.trim(),
        });
        onNotify?.('Detalhes da oportunidade atualizados.', 'success');
      } else {
        await createOpportunity(company.id, {
          title,
          partner: oppPartner.trim() || undefined,
          description: oppDescription.trim() || undefined,
          dueOn: oppDueOn || undefined,
          category: oppCategory,
          priority: oppPriority,
          ownerId: oppOwnerId || undefined,
          objective: oppObjective.trim() || undefined,
          nextAction: oppNextAction.trim() || undefined,
          result: oppResult.trim() || undefined,
        });
        onNotify?.('Nova oportunidade criada no funil.', 'success');
      }
      setShowOppModal(false);
      await onRefreshDetail();
      if (appliedQuery || stageFilter || categoryFilter || priorityFilter) {
        await loadOpportunitiesPage(appliedQuery, stageFilter, categoryFilter, priorityFilter, null, false);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setOppModalError('Conflito de revisão (409): oportunidade alterada por outro usuário. Atualizando...');
        await onRefreshDetail();
      } else {
        setOppModalError(err instanceof ApiClientError ? err.message : 'Falha ao salvar oportunidade.');
      }
    } finally {
      setOppSubmitting(false);
    }
  }

  function openStageModal(opp: OpportunityRecord) {
    setStageTargetOpp(opp);
    const currentIdx = STAGE_ORDER.indexOf(opp.stage);
    const candidate = STAGE_ORDER[Math.min(currentIdx + 1, STAGE_ORDER.length - 1)] ?? 'CONTACT';
    setNextStage(candidate === opp.stage ? 'IDENTIFIED' : candidate);
    setStageReason('');
    setStageError(null);
  }

  async function handleStageSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stageTargetOpp) return;
    if (stageReason.trim().length < 8) {
      setStageError('Justificativa obrigatória (mínimo de 8 caracteres).');
      return;
    }
    setStageSubmitting(true);
    setStageError(null);
    try {
      await changeOpportunityStage(company.id, stageTargetOpp.id, {
        stage: nextStage,
        revision: stageTargetOpp.revision,
        reason: stageReason.trim(),
      });
      setStageTargetOpp(null);
      await onRefreshDetail();
      onNotify?.(`Estágio atualizado para ${STAGE_LABELS[nextStage]}.`, 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setStageError('Conflito de revisão (409). Recarregue e tente novamente.');
        await onRefreshDetail();
      } else {
        setStageError(err instanceof ApiClientError ? err.message : 'Erro ao alterar estágio.');
      }
    } finally {
      setStageSubmitting(false);
    }
  }

  const loadReferencesModal = useCallback(
    async (opp: OpportunityRecord, kindVal: ReferenceKind, queryVal: string) => {
      setRefLoading(true);
      setRefError(null);
      try {
        const res = await fetchOpportunityReferences(company.id, opp.id, {
          kind: kindVal,
          query: queryVal.trim() || undefined,
        });
        setRefData(res);
        setRefSelectedId(res.choices?.[0]?.id ?? '');
      } catch (err) {
        setRefError(err instanceof ApiClientError ? err.message : 'Erro ao carregar referências.');
      } finally {
        setRefLoading(false);
      }
    },
    [company.id],
  );

  function openReferences(opp: OpportunityRecord) {
    setRefTargetOpp(opp);
    setRefKind('INSTITUTION');
    setRefChoiceQuery('');
    setRefReason('');
    setRefData(null);
    void loadReferencesModal(opp, 'INSTITUTION', '');
  }

  async function handleMutateRef(
    action: 'LINK' | 'UNLINK',
    kind: ReferenceKind,
    referenceId: string,
  ) {
    if (!refTargetOpp) return;
    if (!referenceId) {
      setRefError('Selecione uma referência para vincular.');
      return;
    }
    if (refReason.trim().length < 8) {
      setRefError('Informe uma justificativa com pelo menos 8 caracteres para registrar o vínculo.');
      return;
    }
    setRefLoading(true);
    setRefError(null);
    try {
      await mutateOpportunityReference(company.id, refTargetOpp.id, {
        kind,
        referenceId,
        action,
        revision: refData?.revision ?? refTargetOpp.revision,
        reason: refReason.trim(),
      });
      setRefReason('');
      await loadReferencesModal(refTargetOpp, refKind, refChoiceQuery);
      await onRefreshDetail();
      onNotify?.(
        action === 'LINK' ? 'Referência vinculada à oportunidade.' : 'Referência desvinculada.',
        'success',
      );
    } catch (err) {
      setRefError(err instanceof ApiClientError ? err.message : 'Falha ao atualizar referência.');
    } finally {
      setRefLoading(false);
    }
  }

  // --- Strategic Partner Records ---
  function openNewPartnerRecord() {
    setEditingPartnerRecord(null);
    setPrTitle('');
    setPrCategory('Parceria institucional');
    setPrSource('Prospecção estratégica');
    setPrPriority('NORMAL');
    setPrState('CONTACT');
    setPrAssessment('DECLARED');
    setPrContact('');
    setPrInterest('');
    setPrCompetencies('');
    setPrDueOn('');
    setPrReason('');
    setPrError(null);
    setShowPartnerRecordModal(true);
  }

  function openEditPartnerRecord(record: StrategicRecord) {
    setEditingPartnerRecord(record);
    setPrTitle(record.title);
    setPrCategory(record.category);
    setPrSource(record.source);
    setPrPriority(record.priority);
    setPrState(record.state);
    setPrAssessment(record.assessment);
    setPrContact(record.partner_contact ?? '');
    setPrInterest(record.partner_interest ?? '');
    setPrCompetencies(record.partner_competencies ?? '');
    setPrDueOn(record.due_on ? record.due_on.slice(0, 10) : '');
    setPrReason('');
    setPrError(null);
    setShowPartnerRecordModal(true);
  }

  async function handleSavePartnerRecord(e: React.FormEvent) {
    e.preventDefault();
    setPrError(null);
    if (prTitle.trim().length < 3) {
      setPrError('Informe o nome/título da parceria com pelo menos 3 caracteres.');
      return;
    }
    if (editingPartnerRecord && prReason.trim().length < 8) {
      setPrError('Edições exigem justificativa de pelo menos 8 caracteres.');
      return;
    }
    setPrSubmitting(true);
    try {
      await saveStrategicRecord(company.id, editingPartnerRecord?.id ?? null, {
        kind: 'PARTNER',
        category: prCategory.trim() || 'Parceria',
        title: prTitle.trim(),
        source: prSource.trim() || 'Mapeamento 360°',
        priority: prPriority,
        state: prState,
        assessment: prAssessment,
        dueOn: prDueOn || undefined,
        partnerContact: prContact.trim() || undefined,
        partnerInterest: prInterest.trim() || undefined,
        partnerCompetencies: prCompetencies.trim() || undefined,
        revision: editingPartnerRecord?.revision,
        reason: editingPartnerRecord ? prReason.trim() : undefined,
      });
      setShowPartnerRecordModal(false);
      await onRefreshDetail();
      onNotify?.('Registro de parceria atualizado.', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setPrError('Conflito de revisão (409). Os dados foram atualizados.');
        await onRefreshDetail();
      } else {
        setPrError(err instanceof ApiClientError ? err.message : 'Erro ao salvar parceria.');
      }
    } finally {
      setPrSubmitting(false);
    }
  }

  async function openLinkModal(record: StrategicRecord) {
    setLinkRecordTarget(record);
    setLinkDirectoryId('');
    setLinkReason('');
    setLinkError(null);
    if (!dirData) {
      await loadDirectory('', null, false);
    }
  }

  async function handleLinkPartnerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!linkRecordTarget) return;
    if (linkReason.trim().length < 8) {
      setLinkError('Informe justificativa de auditoria com pelo menos 8 caracteres.');
      return;
    }
    setLinkSubmitting(true);
    setLinkError(null);
    try {
      await linkStrategicPartner(company.id, linkRecordTarget.id, {
        partnerId: linkDirectoryId || null,
        revision: linkRecordTarget.revision,
        reason: linkReason.trim(),
      });
      setLinkRecordTarget(null);
      await onRefreshDetail();
      onNotify?.('Vínculo com diretório institucional atualizado.', 'success');
    } catch (err) {
      setLinkError(err instanceof ApiClientError ? err.message : 'Erro ao vincular parceiro.');
    } finally {
      setLinkSubmitting(false);
    }
  }

  // --- Institutional Directory Modal ---
  function openNewDirPartner() {
    setEditingDirPartner(null);
    setDirName('');
    setDirLegalId('');
    setDirCategory('Instituição Científica / ICT');
    setDirTags('');
    setDirContact('');
    setDirActive(true);
    setDirReason('');
    setDirFormError(null);
    setShowDirModal(true);
  }

  function openEditDirPartner(item: PartnerDirectoryItem) {
    setEditingDirPartner(item);
    setDirName(item.name);
    setDirLegalId(item.legal_id ?? '');
    setDirCategory(item.category);
    setDirTags((item.tags ?? []).join(', '));
    setDirContact(item.private_contact ?? '');
    setDirActive(item.active);
    setDirReason('');
    setDirFormError(null);
    setShowDirModal(true);
  }

  async function handleSaveDirPartner(e: React.FormEvent) {
    e.preventDefault();
    setDirFormError(null);
    if (dirName.trim().length < 2) {
      setDirFormError('Informe o nome do parceiro institucional.');
      return;
    }
    if (editingDirPartner && dirReason.trim().length < 8) {
      setDirFormError('Atualizações no diretório exigem justificativa de pelo menos 8 caracteres.');
      return;
    }
    setDirSubmitting(true);
    try {
      const tags = dirTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await savePartnerDirectoryItem(editingDirPartner?.id ?? null, {
        name: dirName.trim(),
        legalId: dirLegalId.trim() || undefined,
        category: dirCategory.trim() || 'Parceiro',
        tags,
        privateContact: dirContact.trim() || undefined,
        active: dirActive,
        revision: editingDirPartner?.revision,
        reason: editingDirPartner ? dirReason.trim() : undefined,
      });
      setShowDirModal(false);
      await loadDirectory(dirQuery, null, false);
      onNotify?.('Diretório institucional de parceiros atualizado.', 'success');
    } catch (err) {
      setDirFormError(err instanceof ApiClientError ? err.message : 'Erro ao salvar parceiro no diretório.');
    } finally {
      setDirSubmitting(false);
    }
  }

  return (
    <div className="adtis-p360-stack">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>Oportunidades, referências e rede de parcerias</h3>
            <div className="sub">
              Funil comercial e institucional em 5 estágios, vínculos auditados e catálogo compartilhado de parceiros
            </div>
          </div>
          <div className="tabs" role="tablist" aria-label="Subseções de oportunidades e parcerias">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'funil'}
              className={`tab${subTab === 'funil' ? ' active' : ''}`}
              onClick={() => setSubTab('funil')}
            >
              Funil de Oportunidades ({oppMetrics?.total ?? opportunities.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'parcerias'}
              className={`tab${subTab === 'parcerias' ? ' active' : ''}`}
              onClick={() => setSubTab('parcerias')}
            >
              Parceiros da Empresa ({partnerRecords.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'diretorio'}
              className={`tab${subTab === 'diretorio' ? ' active' : ''}`}
              onClick={() => {
                setSubTab('diretorio');
                if (!dirData && !dirLoading) {
                  void loadDirectory(dirQuery, null, false);
                }
              }}
            >
              Diretório Institucional
            </button>
          </div>
        </div>

        {/* SUB-TAB 1: FUNIL DE OPORTUNIDADES */}
        {subTab === 'funil' ? (
          <div className="adtis-p360-stack">
            <div className="ops-funnel">
              {STAGE_ORDER.map((stage) => {
                const countFromServer =
                  stage === 'IDENTIFIED'
                    ? oppMetrics?.identified
                    : stage === 'CONTACT'
                      ? oppMetrics?.contact
                      : stage === 'NEGOTIATION'
                        ? oppMetrics?.negotiation
                        : stage === 'WON'
                          ? oppMetrics?.won
                          : oppMetrics?.lost;
                const count =
                  countFromServer ?? opportunities.filter((opp) => opp.stage === stage).length;
                return (
                  <button
                    key={stage}
                    type="button"
                    className={`ops-funnel-step${stageFilter === stage ? ' is-selected' : ''}`}
                    onClick={() => {
                      const next = stageFilter === stage ? '' : stage;
                      setStageFilter(next);
                      void loadOpportunitiesPage(
                        appliedQuery,
                        next,
                        categoryFilter,
                        priorityFilter,
                        null,
                        false,
                      );
                    }}
                  >
                    <span className="kpi-label">{STAGE_LABELS[stage]}</span>
                    <strong className="kpi-value">{count}</strong>
                  </button>
                );
              })}
            </div>

            {oppMetrics ? (
              <div className="meta-row">
                <span>Vencidas: <strong>{oppMetrics.overdue ?? 0}</strong></span>
                <span>Alta prioridade: <strong>{oppMetrics.highPriority ?? 0}</strong></span>
                <span>Sem prazo definido: <strong>{oppMetrics.withoutDeadline ?? 0}</strong></span>
              </div>
            ) : null}

            <div className="filters-shell">
              <div className="filters-grid">
                <label className="field">
                  <span>Buscar oportunidade</span>
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Título, parceiro ou objetivo..."
                  />
                </label>
                <label className="field">
                  <span>Estágio</span>
                  <select
                    value={stageFilter}
                    onChange={(e) => {
                      const next = e.target.value as '' | OpportunityStage;
                      setStageFilter(next);
                      void loadOpportunitiesPage(
                        appliedQuery,
                        next,
                        categoryFilter,
                        priorityFilter,
                        null,
                        false,
                      );
                    }}
                  >
                    <option value="">Todos</option>
                    {STAGE_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {STAGE_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Categoria</span>
                  <select
                    value={categoryFilter}
                    onChange={(e) => {
                      const next = e.target.value as '' | OpportunityCategory;
                      setCategoryFilter(next);
                      void loadOpportunitiesPage(
                        appliedQuery,
                        stageFilter,
                        next,
                        priorityFilter,
                        null,
                        false,
                      );
                    }}
                  >
                    <option value="">Todas</option>
                    {(Object.keys(CATEGORY_LABELS) as OpportunityCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Prioridade</span>
                  <select
                    value={priorityFilter}
                    onChange={(e) => {
                      const next = e.target.value as '' | RecordPriority;
                      setPriorityFilter(next);
                      void loadOpportunitiesPage(
                        appliedQuery,
                        stageFilter,
                        categoryFilter,
                        next,
                        null,
                        false,
                      );
                    }}
                  >
                    <option value="">Todas</option>
                    <option value="HIGH">Alta</option>
                    <option value="NORMAL">Média</option>
                    <option value="LOW">Baixa</option>
                  </select>
                </label>
              </div>
              <div className="action-row adtis-p360-mt-sm">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={loadingOpps}
                  onClick={() => {
                    setAppliedQuery(searchInput);
                    void loadOpportunitiesPage(
                      searchInput,
                      stageFilter,
                      categoryFilter,
                      priorityFilter,
                      null,
                      false,
                    );
                  }}
                >
                  {loadingOpps ? 'Consultando...' : 'Aplicar filtro'}
                </button>
                {canManageOpportunities ? (
                  <button type="button" className="btn primary sm" onClick={openNewOpp}>
                    + Nova oportunidade
                  </button>
                ) : null}
              </div>
            </div>

            {oppsError ? <div className="empty error">{oppsError}</div> : null}

            {opportunities.length === 0 ? (
              <div className="empty">Nenhuma oportunidade encontrada neste filtro.</div>
            ) : (
              <div className="activity-list">
                {opportunities.map((opp) => {
                  const due = opp.dueOn ?? opp.due_on;
                  const histOpen = Boolean(expandedHistory[opp.id]);
                  return (
                    <article key={opp.id} className="activity-item">
                      <div className="activity-head">
                        <div>
                          <div className="tag-row">
                            <span className={stageBadgeClass(opp.stage)}>{STAGE_LABELS[opp.stage]}</span>
                            <span className="badge b-muted">
                              {CATEGORY_LABELS[(opp.category as OpportunityCategory) ?? 'UNCLASSIFIED'] ??
                                opp.category ??
                                'Geral'}
                            </span>
                            {opp.priority ? (
                              <span className={`badge ${opp.priority === 'HIGH' ? 'b-rose' : 'b-muted'}`}>
                                Prioridade {PRIORITY_LABELS[opp.priority]}
                              </span>
                            ) : null}
                          </div>
                          <h4 className="adtis-p360-mt-xs">{opp.title}</h4>
                          <div className="sub">
                            {opp.partner ? `Parceiro: ${opp.partner} · ` : ''}
                            Responsável: {opp.ownerName ?? 'Não definido'} · Revisão v{opp.revision}
                          </div>
                        </div>
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => openReferences(opp)}
                          >
                            Referências
                          </button>
                          {opp.history && opp.history.length > 0 ? (
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() =>
                                setExpandedHistory((prev) => ({ ...prev, [opp.id]: !prev[opp.id] }))
                              }
                            >
                              Histórico ({opp.history.length})
                            </button>
                          ) : null}
                          {canManageOpportunities ? (
                            <>
                              <button
                                type="button"
                                className="btn ghost sm"
                                onClick={() => openEditOpp(opp)}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                className="btn primary sm"
                                onClick={() => openStageModal(opp)}
                              >
                                Alterar estágio
                              </button>
                            </>
                          ) : null}
                        </div>
                      </div>

                      {opp.description ? <p className="adtis-p360-mt-xs">{opp.description}</p> : null}

                      <div className="meta-row adtis-p360-mt-xs">
                        <span>Prazo: {due ? formatBrDate(due) : 'Sem prazo'}</span>
                        {opp.objective ? <span>Objetivo: {opp.objective}</span> : null}
                        {opp.nextAction ? <span>Próxima ação: {opp.nextAction}</span> : null}
                        {opp.result ? <span>Resultado: {opp.result}</span> : null}
                      </div>

                      {histOpen && opp.history ? (
                        <div className="adtis-p360-history-box">
                          <strong>Histórico de estágios</strong>
                          <ul>
                            {opp.history.map((h, i) => (
                              <li key={`${opp.id}-h-${i}`}>
                                {h.at ? `${formatBrDate(h.at)} · ` : ''}
                                {STAGE_LABELS[h.before] ?? h.before} →{' '}
                                <strong>{STAGE_LABELS[h.after] ?? h.after}</strong> ({h.reason})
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

            {oppNextCursor ? (
              <div className="action-row">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={loadingOpps}
                  onClick={() =>
                    void loadOpportunitiesPage(
                      appliedQuery,
                      stageFilter,
                      categoryFilter,
                      priorityFilter,
                      oppNextCursor,
                      true,
                    )
                  }
                >
                  {loadingOpps ? 'Carregando...' : 'Carregar mais oportunidades'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* SUB-TAB 2: PARCERIAS DA EMPRESA */}
        {subTab === 'parcerias' ? (
          <div className="adtis-p360-stack">
            <div className="action-row">
              {canManagePartners ? (
                <button type="button" className="btn primary sm" onClick={openNewPartnerRecord}>
                  + Registrar parceria estratégica
                </button>
              ) : null}
            </div>

            {partnerRecords.length === 0 ? (
              <div className="empty">Nenhuma parceria estratégica vinculada a esta empresa ainda.</div>
            ) : (
              <div className="activity-list">
                {partnerRecords.map((rec) => (
                  <article key={rec.id} className="activity-item">
                    <div className="activity-head">
                      <div>
                        <div className="tag-row">
                          <span className="badge b-teal">Parceria</span>
                          <span className="badge b-info">
                            {STRATEGIC_STATE_LABELS[rec.state] ?? rec.state}
                          </span>
                          <span className="badge b-muted">{rec.category}</span>
                        </div>
                        <h4 className="adtis-p360-mt-xs">{rec.title}</h4>
                        <div className="sub">
                          Contato: {rec.partner_contact ?? 'Não informado'} · Interesse:{' '}
                          {rec.partner_interest ?? 'Em levantamento'}
                        </div>
                      </div>
                      {canManagePartners ? (
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => void openLinkModal(rec)}
                          >
                            Vincular ao diretório
                          </button>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => openEditPartnerRecord(rec)}
                          >
                            Editar
                          </button>
                        </div>
                      ) : null}
                    </div>
                    {rec.partner_competencies ? (
                      <div className="meta-row adtis-p360-mt-xs">
                        <span>Competências: {rec.partner_competencies}</span>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* SUB-TAB 3: DIRETORIO INSTITUCIONAL */}
        {subTab === 'diretorio' ? (
          <div className="adtis-p360-stack">
            <div className="filters-shell">
              <div className="filters-grid">
                <label className="field">
                  <span>Buscar no catálogo institucional</span>
                  <input
                    type="search"
                    value={dirQuery}
                    onChange={(e) => setDirQuery(e.target.value)}
                    placeholder="Nome, CNPJ, categoria ou competência..."
                  />
                </label>
              </div>
              <div className="action-row adtis-p360-mt-sm">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={dirLoading}
                  onClick={() => void loadDirectory(dirQuery, null, false)}
                >
                  {dirLoading ? 'Buscando...' : 'Buscar parceiro'}
                </button>
                {canManagePartners && (dirData?.canManage ?? true) ? (
                  <button type="button" className="btn primary sm" onClick={openNewDirPartner}>
                    + Cadastrar parceiro institucional
                  </button>
                ) : null}
              </div>
            </div>

            {dirError ? <div className="empty error">{dirError}</div> : null}

            {!dirData || dirData.items.length === 0 ? (
              <div className="empty">Nenhum parceiro encontrado no diretório institucional.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Instituição / Parceiro</th>
                      <th>Categoria</th>
                      <th>Identificação</th>
                      <th>Tags</th>
                      <th>Status</th>
                      {canManagePartners ? <th>Ação</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {dirData.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.name}</strong>
                          {item.possibleDuplicate ? (
                            <span className="badge b-amber adtis-p360-ml-xs">Possível duplicidade</span>
                          ) : null}
                        </td>
                        <td>{item.category}</td>
                        <td>
                          {item.legal_id ?? '—'}
                          {item.legal_id && item.legalIdValid === false ? (
                            <span className="badge b-rose adtis-p360-ml-xs">Documento inválido</span>
                          ) : null}
                        </td>
                        <td>{(item.tags ?? []).join(', ') || '—'}</td>
                        <td>
                          <span className={`badge ${item.active ? 'b-teal' : 'b-muted'}`}>
                            {item.active ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        {canManagePartners ? (
                          <td>
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => openEditDirPartner(item)}
                            >
                              Editar
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {dirData?.nextCursor ? (
              <div className="action-row">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={dirLoading}
                  onClick={() => void loadDirectory(dirQuery, dirData.nextCursor ?? null, true)}
                >
                  {dirLoading ? 'Carregando...' : 'Carregar mais parceiros'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Modal: Create/Edit Opportunity */}
      {showOppModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Oportunidade">
          <div className="modal">
            <div className="modal-head">
              <h3>{editingOpp ? 'Editar detalhes da oportunidade' : 'Nova oportunidade'}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setShowOppModal(false)}>
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleSaveOpp(e)}>
              {oppModalError ? <div className="empty error adtis-p360-mb">{oppModalError}</div> : null}
              <div className="form-grid">
                <label className="field form-span-2">
                  <span>Título *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={oppTitle}
                    onChange={(e) => setOppTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Parceiro / demandante</span>
                  <input
                    type="text"
                    value={oppPartner}
                    onChange={(e) => setOppPartner(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Categoria</span>
                  <select
                    value={oppCategory}
                    onChange={(e) => setOppCategory(e.target.value as OpportunityCategory)}
                  >
                    {(Object.keys(CATEGORY_LABELS) as OpportunityCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Prioridade</span>
                  <select
                    value={oppPriority}
                    onChange={(e) => setOppPriority(e.target.value as RecordPriority)}
                  >
                    <option value="HIGH">Alta</option>
                    <option value="NORMAL">Média</option>
                    <option value="LOW">Baixa</option>
                  </select>
                </label>
                <label className="field">
                  <span>Prazo alvo</span>
                  <input
                    type="date"
                    value={oppDueOn}
                    onChange={(e) => setOppDueOn(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Responsável</span>
                  <select value={oppOwnerId} onChange={(e) => setOppOwnerId(e.target.value)}>
                    <option value="">Sem responsável</option>
                    {detail.owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Objetivo esperado</span>
                  <input
                    type="text"
                    value={oppObjective}
                    onChange={(e) => setOppObjective(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Próxima ação</span>
                  <input
                    type="text"
                    value={oppNextAction}
                    onChange={(e) => setOppNextAction(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Descrição</span>
                  <textarea
                    rows={2}
                    value={oppDescription}
                    onChange={(e) => setOppDescription(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Resultado registrado</span>
                  <input
                    type="text"
                    value={oppResult}
                    onChange={(e) => setOppResult(e.target.value)}
                  />
                </label>
                {editingOpp ? (
                  <label className="field form-span-2">
                    <span>Justificativa da alteração (mín. 8 caracteres) *</span>
                    <textarea
                      required
                      minLength={8}
                      rows={2}
                      value={oppReason}
                      onChange={(e) => setOppReason(e.target.value)}
                    />
                  </label>
                ) : null}
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowOppModal(false)}
                  disabled={oppSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={oppSubmitting}>
                  {oppSubmitting ? 'Salvando...' : editingOpp ? 'Salvar detalhes' : 'Criar oportunidade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Stage Transition */}
      {stageTargetOpp ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Alterar estágio">
          <div className="modal">
            <div className="modal-head">
              <h3>Avançar / alterar estágio: {stageTargetOpp.title}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setStageTargetOpp(null)}>
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleStageSubmit(e)}>
              {stageError ? <div className="empty error adtis-p360-mb">{stageError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Novo estágio no funil *</span>
                <select
                  value={nextStage}
                  onChange={(e) => setNextStage(e.target.value as OpportunityStage)}
                >
                  {STAGE_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {STAGE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Justificativa auditada (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={stageReason}
                  onChange={(e) => setStageReason(e.target.value)}
                  placeholder="Explique o motivo da mudança de estágio..."
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setStageTargetOpp(null)}
                  disabled={stageSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={stageSubmitting}>
                  {stageSubmitting ? 'Registrando...' : 'Confirmar mudança'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Opportunity References */}
      {refTargetOpp ? (
        <div
          className="modal-backdrop open"
          role="dialog"
          aria-modal="true"
          aria-label="Referências da oportunidade"
        >
          <div className="modal">
            <div className="modal-head">
              <h3>Referências e vínculos: {refTargetOpp.title}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setRefTargetOpp(null)}>
                Fechar
              </button>
            </div>
            <div className="modal-body adtis-p360-stack">
              {refError ? <div className="empty error">{refError}</div> : null}

              <div>
                <h4>Vínculos ativos</h4>
                {!refData || refData.links.filter((l) => l.active).length === 0 ? (
                  <div className="empty">Nenhuma referência ativa vinculada ainda.</div>
                ) : (
                  <div className="activity-list">
                    {refData.links
                      .filter((l) => l.active)
                      .map((link) => (
                        <div key={`${link.kind}-${link.referenceId}`} className="activity-item">
                          <div className="activity-head">
                            <div>
                              <span className="badge b-info">{link.kind}</span>{' '}
                              <strong>{link.title}</strong>
                              <div className="sub">Motivo: {link.link_reason}</div>
                            </div>
                            {canManageOpportunities ? (
                              <button
                                type="button"
                                className="btn ghost sm"
                                disabled={refLoading}
                                onClick={() =>
                                  void handleMutateRef('UNLINK', link.kind, link.referenceId)
                                }
                              >
                                Desvincular
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {canManageOpportunities ? (
                <div className="filters-shell">
                  <h4>Vincular nova referência</h4>
                  <div className="form-grid">
                    <label className="field">
                      <span>Tipo de referência</span>
                      <select
                        value={refKind}
                        onChange={(e) => {
                          const next = e.target.value as ReferenceKind;
                          setRefKind(next);
                          void loadReferencesModal(refTargetOpp, next, refChoiceQuery);
                        }}
                      >
                        <option value="INSTITUTION">Instituição / Parceiro</option>
                        <option value="DOCUMENT">Documento aprovado</option>
                        <option value="REFERRAL">Indicação / Encaminhamento</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>Filtrar opções</span>
                      <input
                        type="text"
                        value={refChoiceQuery}
                        onChange={(e) => setRefChoiceQuery(e.target.value)}
                        onBlur={() => void loadReferencesModal(refTargetOpp, refKind, refChoiceQuery)}
                        placeholder="Buscar referência..."
                      />
                    </label>
                    <label className="field form-span-2">
                      <span>Referência disponível</span>
                      <select
                        value={refSelectedId}
                        onChange={(e) => setRefSelectedId(e.target.value)}
                      >
                        <option value="">Selecione uma opção...</option>
                        {(refData?.choices ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field form-span-2">
                      <span>Justificativa do vínculo / desvínculo (mín. 8 caracteres) *</span>
                      <input
                        type="text"
                        value={refReason}
                        onChange={(e) => setRefReason(e.target.value)}
                        placeholder="Necessário para vincular ou desvincular..."
                      />
                    </label>
                  </div>
                  <div className="action-row adtis-p360-mt-sm">
                    <button
                      type="button"
                      className="btn primary sm"
                      disabled={refLoading || !refSelectedId}
                      onClick={() => void handleMutateRef('LINK', refKind, refSelectedId)}
                    >
                      {refLoading ? 'Processando...' : 'Vincular referência'}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Strategic Partner Record */}
      {showPartnerRecordModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Parceria estratégica">
          <div className="modal">
            <div className="modal-head">
              <h3>{editingPartnerRecord ? 'Editar parceria estratégica' : 'Nova parceria estratégica'}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowPartnerRecordModal(false)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleSavePartnerRecord(e)}>
              {prError ? <div className="empty error adtis-p360-mb">{prError}</div> : null}
              <div className="form-grid">
                <label className="field form-span-2">
                  <span>Parceiro / título da articulação *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={prTitle}
                    onChange={(e) => setPrTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Categoria *</span>
                  <input
                    type="text"
                    required
                    value={prCategory}
                    onChange={(e) => setPrCategory(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Fonte / origem *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={prSource}
                    onChange={(e) => setPrSource(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Estado</span>
                  <select
                    value={prState}
                    onChange={(e) => setPrState(e.target.value as StrategicState)}
                  >
                    {(['OPEN', 'CONTACT', 'NEGOTIATION', 'FORMALIZED', 'RESOLVED', 'CLOSED'] as StrategicState[]).map(
                      (s) => (
                        <option key={s} value={s}>
                          {STRATEGIC_STATE_LABELS[s]}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label className="field">
                  <span>Prazo alvo</span>
                  <input type="date" value={prDueOn} onChange={(e) => setPrDueOn(e.target.value)} />
                </label>
                <label className="field">
                  <span>Contato</span>
                  <input type="text" value={prContact} onChange={(e) => setPrContact(e.target.value)} />
                </label>
                <label className="field">
                  <span>Interesse / escopo</span>
                  <input type="text" value={prInterest} onChange={(e) => setPrInterest(e.target.value)} />
                </label>
                <label className="field form-span-2">
                  <span>Competências complementares</span>
                  <input
                    type="text"
                    value={prCompetencies}
                    onChange={(e) => setPrCompetencies(e.target.value)}
                  />
                </label>
                {editingPartnerRecord ? (
                  <label className="field form-span-2">
                    <span>Justificativa da alteração (mín. 8 caracteres) *</span>
                    <textarea
                      required
                      minLength={8}
                      rows={2}
                      value={prReason}
                      onChange={(e) => setPrReason(e.target.value)}
                    />
                  </label>
                ) : null}
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowPartnerRecordModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={prSubmitting}>
                  {prSubmitting ? 'Salvando...' : 'Salvar parceria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Link Strategic Partner -> Institutional Directory */}
      {linkRecordTarget ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Vincular parceiro">
          <div className="modal">
            <div className="modal-head">
              <h3>Vincular ao diretório institucional: {linkRecordTarget.title}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setLinkRecordTarget(null)}>
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleLinkPartnerSubmit(e)}>
              {linkError ? <div className="empty error adtis-p360-mb">{linkError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Parceiro no diretório</span>
                <select
                  value={linkDirectoryId}
                  onChange={(e) => setLinkDirectoryId(e.target.value)}
                >
                  <option value="">Sem vínculo (desvincular)</option>
                  {(dirData?.items ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.category})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Justificativa de vínculo (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={2}
                  value={linkReason}
                  onChange={(e) => setLinkReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button type="button" className="btn ghost" onClick={() => setLinkRecordTarget(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={linkSubmitting}>
                  {linkSubmitting ? 'Vinculando...' : 'Confirmar vínculo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Partner Directory Item */}
      {showDirModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Parceiro institucional">
          <div className="modal">
            <div className="modal-head">
              <h3>{editingDirPartner ? 'Editar parceiro institucional' : 'Cadastrar parceiro institucional'}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setShowDirModal(false)}>
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleSaveDirPartner(e)}>
              {dirFormError ? <div className="empty error adtis-p360-mb">{dirFormError}</div> : null}
              <div className="form-grid">
                <label className="field form-span-2">
                  <span>Nome da instituição / parceiro *</span>
                  <input
                    type="text"
                    required
                    value={dirName}
                    onChange={(e) => setDirName(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>CNPJ / CPF</span>
                  <input
                    type="text"
                    value={dirLegalId}
                    onChange={(e) => setDirLegalId(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Categoria *</span>
                  <input
                    type="text"
                    required
                    value={dirCategory}
                    onChange={(e) => setDirCategory(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Tags de atuação (separadas por vírgula)</span>
                  <input
                    type="text"
                    value={dirTags}
                    onChange={(e) => setDirTags(e.target.value)}
                    placeholder="Ex: IA, Bioeconomia, Ensaios laboratoriais"
                  />
                </label>
                <label className="field">
                  <span>Contato restrito interno</span>
                  <input
                    type="text"
                    value={dirContact}
                    onChange={(e) => setDirContact(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Status</span>
                  <select
                    value={dirActive ? 'true' : 'false'}
                    onChange={(e) => setDirActive(e.target.value === 'true')}
                  >
                    <option value="true">Ativo</option>
                    <option value="false">Inativo</option>
                  </select>
                </label>
                {editingDirPartner ? (
                  <label className="field form-span-2">
                    <span>Justificativa da revisão (mín. 8 caracteres) *</span>
                    <textarea
                      required
                      minLength={8}
                      rows={2}
                      value={dirReason}
                      onChange={(e) => setDirReason(e.target.value)}
                    />
                  </label>
                ) : null}
              </div>
              <div className="modal-foot">
                <button type="button" className="btn ghost" onClick={() => setShowDirModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={dirSubmitting}>
                  {dirSubmitting ? 'Salvando...' : 'Salvar no diretório'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
