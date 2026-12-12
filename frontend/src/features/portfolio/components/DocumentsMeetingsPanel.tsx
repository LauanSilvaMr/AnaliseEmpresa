import { useEffect, useMemo, useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate } from '../portfolioMetrics';
import {
  fetchMentors,
  fileDownloadUrl,
  renewCompanyDocument,
  requestCompanyDocument,
  schedulePlanMeeting,
  transitionDocumentState,
  updateMeetingRecord,
  uploadEvidenceFile,
} from '../portfolioService';
import type {
  CompanyDetailData,
  DocumentState,
  MeetingState,
  MentorRecord,
  PortfolioCompanyRow,
  WorkflowDocumentRecord,
  WorkflowMeetingRecord,
} from '../types';

export interface DocumentsMeetingsPanelProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly mode: 'documentos' | 'evidencias' | 'relacionamento';
  readonly canManageDocuments: boolean;
  readonly canRequestDocuments?: boolean;
  readonly canReviewDocuments?: boolean;
  readonly canUploadEvidence: boolean;
  readonly canUploadDocumentEvidence?: boolean;
  readonly canManageMeetings: boolean;
  readonly onRefreshDetail: () => Promise<void>;
  readonly onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const DOC_STATE_LABELS: Readonly<Record<DocumentState, string>> = {
  REQUESTED: 'Solicitado',
  SENT: 'Enviado pela empresa',
  REVIEWING: 'Em conferência',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  CORRECTION: 'Em correção',
  UNLINKED: 'Desvinculado',
};

const VALIDITY_LABELS: Readonly<Record<string, string>> = {
  VALID: 'Válido',
  EXPIRING: 'A vencer',
  EXPIRED: 'Vencido',
  UNKNOWN: 'Sem validade definida',
};

const MEETING_STATE_LABELS: Readonly<Record<MeetingState, string>> = {
  SCHEDULED: 'Agendada',
  COMPLETED: 'Concluída',
  CANCELLED: 'Cancelada',
};

function docBadgeClass(state: DocumentState): string {
  if (state === 'APPROVED') return 'badge b-teal';
  if (state === 'REVIEWING' || state === 'SENT') return 'badge b-info';
  if (state === 'REJECTED') return 'badge b-rose';
  if (state === 'UNLINKED') return 'badge b-muted';
  return 'badge b-amber';
}

function validityBadgeClass(status: string | undefined): string {
  if (status === 'EXPIRED') return 'badge b-rose';
  if (status === 'EXPIRING') return 'badge b-amber';
  if (status === 'VALID') return 'badge b-teal';
  return 'badge b-muted';
}

function formatFileSize(size?: number): string {
  if (!size || !Number.isFinite(size)) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Documents Lifecycle, Consolidated Evidence Vault, and Meetings/Mentoring Panel (Subphase 360.8).
 */
export function DocumentsMeetingsPanel({
  company,
  detail,
  mode,
  canManageDocuments,
  canRequestDocuments = canManageDocuments,
  canReviewDocuments = canManageDocuments,
  canUploadEvidence,
  canUploadDocumentEvidence = canUploadEvidence,
  canManageMeetings,
  onRefreshDetail,
  onNotify,
}: DocumentsMeetingsPanelProps) {
  const docs = detail.documents;
  const plans = detail.plans;

  // --- Document request modal ---
  const [showRequestDocModal, setShowRequestDocModal] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docReason, setDocReason] = useState('');
  const [docDueAt, setDocDueAt] = useState('');
  const [docFormError, setDocFormError] = useState<string | null>(null);
  const [docSubmitting, setDocSubmitting] = useState(false);

  // --- Document transition modal ---
  const [reviewTargetDoc, setReviewTargetDoc] = useState<WorkflowDocumentRecord | null>(null);
  const [reviewNextState, setReviewNextState] = useState<DocumentState>('APPROVED');
  const [reviewReason, setReviewReason] = useState('');
  const [reviewValidUntil, setReviewValidUntil] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  // --- Document renewal modal ---
  const [renewTargetDoc, setRenewTargetDoc] = useState<WorkflowDocumentRecord | null>(null);
  const [renewDueAt, setRenewDueAt] = useState('');
  const [renewReason, setRenewReason] = useState('');
  const [renewError, setRenewError] = useState<string | null>(null);

  // --- Document upload state ---
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);

  // --- Mentors & meetings ---
  const [mentors, setMentors] = useState<readonly MentorRecord[]>([]);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [meetingPlanId, setMeetingPlanId] = useState('');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingStartsAt, setMeetingStartsAt] = useState('');
  const [meetingEndsAt, setMeetingEndsAt] = useState('');
  const [meetingObjectives, setMeetingObjectives] = useState('');
  const [meetingParticipants, setMeetingParticipants] = useState('');
  const [meetingMentorId, setMeetingMentorId] = useState('');
  const [meetingFormError, setMeetingFormError] = useState<string | null>(null);
  const [meetingSubmitting, setMeetingSubmitting] = useState(false);

  // --- Update / finish meeting modal ---
  const [editingMeeting, setEditingMeeting] = useState<WorkflowMeetingRecord | null>(null);
  const [meetingNextState, setMeetingNextState] = useState<MeetingState>('COMPLETED');
  const [meetingMinutes, setMeetingMinutes] = useState('');
  const [meetingRecommendations, setMeetingRecommendations] = useState('');
  const [meetingDeliverables, setMeetingDeliverables] = useState('');
  const [meetingEditError, setMeetingEditError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'relacionamento') return undefined;
    const ac = new AbortController();
    void fetchMentors(ac.signal)
      .then((list) => setMentors(list))
      .catch(() => {
        // Optional mentors list; scheduling still works without specific mentorId
      });
    return () => ac.abort();
  }, [mode]);

  const docStats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let expiringOrExpired = 0;
    for (const doc of docs) {
      if (doc.state === 'APPROVED') approved += 1;
      else if (doc.state === 'REQUESTED' || doc.state === 'SENT' || doc.state === 'REVIEWING' || doc.state === 'CORRECTION') {
        pending += 1;
      }
      if (doc.validity_status === 'EXPIRING' || doc.validity_status === 'EXPIRED') {
        expiringOrExpired += 1;
      }
    }
    return { total: docs.length, pending, approved, expiringOrExpired };
  }, [docs]);

  const consolidatedEvidences = useMemo(() => {
    const items: Array<{
      readonly id: string;
      readonly name: string;
      readonly mime?: string;
      readonly size?: number;
      readonly created_at?: string;
      readonly sourceLabel: string;
      readonly sourceType: 'Documento' | 'Atividade';
    }> = [];

    for (const doc of docs) {
      for (const file of doc.evidence ?? []) {
        items.push({
          ...file,
          sourceLabel: doc.title,
          sourceType: 'Documento',
        });
      }
    }
    for (const plan of plans) {
      for (const task of plan.tasks ?? []) {
        for (const file of task.evidence ?? []) {
          items.push({
            ...file,
            sourceLabel: `${plan.title} · ${task.title}`,
            sourceType: 'Atividade',
          });
        }
      }
    }
    return items.sort((a, b) =>
      String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
    );
  }, [docs, plans]);

  const allMeetings = useMemo(() => {
    const list: Array<WorkflowMeetingRecord & { readonly planTitle: string }> = [];
    for (const plan of plans) {
      for (const meeting of plan.meetings ?? []) {
        list.push({ ...meeting, planTitle: plan.title });
      }
    }
    return list.sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)));
  }, [plans]);

  async function handleRequestDocument(e: React.FormEvent) {
    e.preventDefault();
    setDocFormError(null);
    if (docTitle.trim().length < 3) {
      setDocFormError('Informe o título do documento (mínimo 3 caracteres).');
      return;
    }
    if (docReason.trim().length < 8) {
      setDocFormError('Informe a justificativa da solicitação (mínimo 8 caracteres).');
      return;
    }
    setDocSubmitting(true);
    try {
      await requestCompanyDocument(company.id, {
        title: docTitle.trim(),
        reason: docReason.trim(),
        dueAt: docDueAt ? `${docDueAt}T23:59:59.000Z` : null,
        analysisId: company.evaluationId,
      });
      setShowRequestDocModal(false);
      setDocTitle('');
      setDocReason('');
      setDocDueAt('');
      await onRefreshDetail();
      onNotify?.('Solicitação documental registrada.', 'success');
    } catch (err) {
      setDocFormError(err instanceof ApiClientError ? err.message : 'Erro ao solicitar documento.');
    } finally {
      setDocSubmitting(false);
    }
  }

  async function handleUploadDocumentFile(docId: string, file: File | null) {
    if (!file) return;
    setUploadingDocId(docId);
    try {
      await uploadEvidenceFile(file, { documentId: docId });
      await onRefreshDetail();
      onNotify?.(`Arquivo "${file.name}" enviado para conferência documental.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof ApiClientError ? err.message : 'Falha ao enviar arquivo.', 'error');
    } finally {
      setUploadingDocId(null);
    }
  }

  async function handleReviewDocument(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTargetDoc) return;
    setReviewError(null);
    if (reviewReason.trim().length < 8) {
      setReviewError('Justificativa obrigatória com pelo menos 8 caracteres.');
      return;
    }
    setDocSubmitting(true);
    try {
      await transitionDocumentState(reviewTargetDoc.id, {
        state: reviewNextState,
        revision: reviewTargetDoc.revision,
        reason: reviewReason.trim(),
        validUntil: reviewNextState === 'APPROVED' ? reviewValidUntil || null : undefined,
      });
      setReviewTargetDoc(null);
      await onRefreshDetail();
      onNotify?.(`Documento atualizado para ${DOC_STATE_LABELS[reviewNextState]}.`, 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setReviewError('Conflito de revisão (409). Os documentos foram atualizados.');
        await onRefreshDetail();
      } else {
        setReviewError(err instanceof ApiClientError ? err.message : 'Erro ao transicionar documento.');
      }
    } finally {
      setDocSubmitting(false);
    }
  }

  async function handleRenewDocument(e: React.FormEvent) {
    e.preventDefault();
    if (!renewTargetDoc) return;
    setRenewError(null);
    if (renewReason.trim().length < 8) {
      setRenewError('Justificativa da renovação deve ter pelo menos 8 caracteres.');
      return;
    }
    setDocSubmitting(true);
    try {
      await renewCompanyDocument(renewTargetDoc.id, {
        revision: renewTargetDoc.revision,
        reason: renewReason.trim(),
        dueAt: renewDueAt ? `${renewDueAt}T23:59:59.000Z` : null,
      });
      setRenewTargetDoc(null);
      await onRefreshDetail();
      onNotify?.('Nova solicitação de renovação emitida com sucesso.', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setRenewError('Conflito de revisão (409). Atualize e tente novamente.');
        await onRefreshDetail();
      } else {
        setRenewError(err instanceof ApiClientError ? err.message : 'Erro ao renovar documento.');
      }
    } finally {
      setDocSubmitting(false);
    }
  }

  function openNewMeetingModal() {
    const defaultPlan = plans.find((p) => p.state === 'ACTIVE') ?? plans[0];
    setMeetingPlanId(defaultPlan?.id ?? '');
    setMeetingTitle('');
    setMeetingStartsAt('');
    setMeetingEndsAt('');
    setMeetingObjectives('');
    setMeetingParticipants('');
    setMeetingMentorId('');
    setMeetingFormError(null);
    setShowScheduleModal(true);
  }

  async function handleScheduleMeeting(e: React.FormEvent) {
    e.preventDefault();
    setMeetingFormError(null);
    if (!meetingPlanId) {
      setMeetingFormError('Selecione o plano de desenvolvimento vinculado.');
      return;
    }
    if (meetingTitle.trim().length < 3) {
      setMeetingFormError('Título da reunião deve ter pelo menos 3 caracteres.');
      return;
    }
    if (!meetingStartsAt || !meetingEndsAt) {
      setMeetingFormError('Informe data/hora de início e término.');
      return;
    }
    const startIso = new Date(meetingStartsAt).toISOString();
    const endIso = new Date(meetingEndsAt).toISOString();
    if (endIso <= startIso) {
      setMeetingFormError('Horário de término deve ser posterior ao início.');
      return;
    }
    if (meetingObjectives.trim().length < 8) {
      setMeetingFormError('Objetivos da pauta devem ter pelo menos 8 caracteres.');
      return;
    }
    if (meetingParticipants.trim().length < 3) {
      setMeetingFormError('Informe os participantes previstos (mín. 3 caracteres).');
      return;
    }

    setMeetingSubmitting(true);
    try {
      await schedulePlanMeeting(meetingPlanId, {
        title: meetingTitle.trim(),
        startsAt: startIso,
        endsAt: endIso,
        objectives: meetingObjectives.trim(),
        participants: meetingParticipants.trim(),
        mentorId: meetingMentorId || undefined,
      });
      setShowScheduleModal(false);
      await onRefreshDetail();
      onNotify?.('Reunião / mentoria agendada no plano.', 'success');
    } catch (err) {
      setMeetingFormError(
        err instanceof ApiClientError ? err.message : 'Erro ao agendar reunião.',
      );
    } finally {
      setMeetingSubmitting(false);
    }
  }

  async function handleUpdateMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMeeting) return;
    setMeetingEditError(null);
    setMeetingSubmitting(true);
    try {
      await updateMeetingRecord(editingMeeting.id, {
        state: meetingNextState,
        revision: editingMeeting.revision,
        minutes: meetingMinutes.trim(),
        recommendations: meetingRecommendations.trim(),
        deliverables: meetingDeliverables.trim(),
      });
      setEditingMeeting(null);
      await onRefreshDetail();
      onNotify?.('Ata e situação da reunião registradas.', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setMeetingEditError('Conflito de revisão (409). Recarregue os dados.');
        await onRefreshDetail();
      } else {
        setMeetingEditError(
          err instanceof ApiClientError ? err.message : 'Erro ao atualizar reunião.',
        );
      }
    } finally {
      setMeetingSubmitting(false);
    }
  }

  return (
    <div className="adtis-p360-stack">
      {/* MODE: DOCUMENTOS */}
      {mode === 'documentos' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Solicitações e validações documentais</h3>
              <div className="sub">
                Solicitação à empresa, recebimento de evidências, conferência técnica, validade e renovação
              </div>
            </div>
            {canRequestDocuments ? (
              <button
                type="button"
                className="btn primary sm"
                onClick={() => {
                  setDocFormError(null);
                  setShowRequestDocModal(true);
                }}
              >
                + Solicitar documento
              </button>
            ) : null}
          </div>

          <div className="kpi-grid kpi-grid--4 adtis-p360-mb">
            <div className="kpi">
              <span className="kpi-label">Total de solicitações</span>
              <strong className="kpi-value">{docStats.total}</strong>
              <span className="kpi-note">Ciclo documental</span>
            </div>
            <div className="kpi">
              <span className="kpi-label">Em andamento</span>
              <strong className="kpi-value">{docStats.pending}</strong>
              <span className="kpi-note">Aguardando envio ou análise</span>
            </div>
            <div className="kpi">
              <span className="kpi-label">Aprovados</span>
              <strong className="kpi-value">{docStats.approved}</strong>
              <span className="kpi-note">Aptos para evidência</span>
            </div>
            <div className="kpi">
              <span className="kpi-label">A vencer / vencidos</span>
              <strong className="kpi-value">{docStats.expiringOrExpired}</strong>
              <span className="kpi-note">Atenção de vigência</span>
            </div>
          </div>

          {docs.length === 0 ? (
            <div className="empty">Nenhuma solicitação documental registrada para esta empresa.</div>
          ) : (
            <div className="activity-list">
              {docs.map((doc) => (
                <article key={doc.id} className="activity-item">
                  <div className="activity-head">
                    <div>
                      <div className="tag-row">
                        <span className={docBadgeClass(doc.state)}>
                          {DOC_STATE_LABELS[doc.state] ?? doc.state}
                        </span>
                        {doc.validity_status && doc.validity_status !== 'UNKNOWN' ? (
                          <span className={validityBadgeClass(doc.validity_status)}>
                            {VALIDITY_LABELS[doc.validity_status] ?? doc.validity_status}
                          </span>
                        ) : null}
                        {doc.superseded || doc.has_successor ? (
                          <span className="badge b-muted">Substituído por renovação</span>
                        ) : null}
                      </div>
                      <h4 className="adtis-p360-mt-xs">{doc.title}</h4>
                      {doc.reason ? <div className="sub">{doc.reason}</div> : null}
                    </div>
                    <div className="action-row">
                      {canUploadDocumentEvidence &&
                      (doc.state === 'REQUESTED' ||
                        doc.state === 'REJECTED' ||
                        doc.state === 'CORRECTION') ? (
                        <label className="btn ghost sm adtis-p360-upload-label">
                          {uploadingDocId === doc.id ? 'Enviando...' : 'Enviar PDF / imagem'}
                          <input
                            type="file"
                            accept="application/pdf,image/png,image/jpeg"
                            className="sr-only"
                            disabled={uploadingDocId === doc.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0] ?? null;
                              e.target.value = '';
                              void handleUploadDocumentFile(doc.id, file);
                            }}
                          />
                        </label>
                      ) : null}
                      {canReviewDocuments && !doc.has_successor ? (
                        <button
                          type="button"
                          className="btn primary sm"
                          onClick={() => {
                            setReviewTargetDoc(doc);
                            setReviewNextState(doc.state === 'SENT' ? 'REVIEWING' : 'APPROVED');
                            setReviewReason('');
                            setReviewValidUntil(
                              doc.validity_date ? doc.validity_date.slice(0, 10) : '',
                            );
                            setReviewError(null);
                          }}
                        >
                          Analisar / transicionar
                        </button>
                      ) : null}
                      {canRequestDocuments &&
                      !doc.has_successor &&
                      (doc.state === 'APPROVED' ||
                        doc.validity_status === 'EXPIRING' ||
                        doc.validity_status === 'EXPIRED') ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setRenewTargetDoc(doc);
                            setRenewDueAt('');
                            setRenewReason('');
                            setRenewError(null);
                          }}
                        >
                          Renovar
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="meta-row adtis-p360-mt-xs">
                    <span>Prazo de envio: {doc.due_at ? formatBrDate(doc.due_at) : 'Sem prazo'}</span>
                    <span>
                      Validade: {doc.validity_date ? formatBrDate(doc.validity_date) : 'Não definida'}
                    </span>
                    <span>Revisão v{doc.revision}</span>
                  </div>

                  {doc.evidence && doc.evidence.length > 0 ? (
                    <div className="meta-row adtis-p360-mt-xs">
                      <span>Anexos:</span>
                      {doc.evidence.map((file) => (
                        <a
                          key={file.id}
                          href={fileDownloadUrl(file.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="link-inline"
                        >
                          {file.name} ({formatFileSize(file.size)})
                        </a>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: EVIDENCIAS */}
      {mode === 'evidencias' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Acervo consolidado de evidências e comprovantes</h3>
              <div className="sub">
                Arquivos anexados às solicitações documentais e às atividades dos planos de desenvolvimento
              </div>
            </div>
            <span className="badge b-teal">{consolidatedEvidences.length} arquivos</span>
          </div>

          {consolidatedEvidences.length === 0 ? (
            <div className="empty">Nenhuma evidência anexada ainda a documentos ou tarefas.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Arquivo</th>
                    <th>Origem</th>
                    <th>Vínculo</th>
                    <th>Formato / Tamanho</th>
                    <th>Enviado em</th>
                    <th>Download</th>
                  </tr>
                </thead>
                <tbody>
                  {consolidatedEvidences.map((item) => (
                    <tr key={`${item.sourceType}-${item.id}`}>
                      <td>
                        <strong>{item.name}</strong>
                      </td>
                      <td>
                        <span className={`badge ${item.sourceType === 'Documento' ? 'b-teal' : 'b-info'}`}>
                          {item.sourceType}
                        </span>
                      </td>
                      <td>{item.sourceLabel}</td>
                      <td>
                        {item.mime ?? 'application/octet-stream'} · {formatFileSize(item.size)}
                      </td>
                      <td>{formatBrDate(item.created_at)}</td>
                      <td>
                        <a
                          href={fileDownloadUrl(item.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn ghost sm"
                        >
                          Baixar
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: RELACIONAMENTO (REUNIÕES & MENTORIAS) */}
      {mode === 'relacionamento' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Agenda de reuniões, mentorias e atas executivas</h3>
              <div className="sub">
                Agendamento com mentores/especialistas, registro de ata, recomendações e entregáveis
              </div>
            </div>
            {canManageMeetings && plans.length > 0 ? (
              <button type="button" className="btn primary sm" onClick={openNewMeetingModal}>
                + Agendar reunião / mentoria
              </button>
            ) : null}
          </div>

          {allMeetings.length === 0 ? (
            <div className="empty">Nenhuma reunião ou mentoria registrada para esta empresa.</div>
          ) : (
            <div className="activity-list">
              {allMeetings.map((meeting) => (
                <article key={meeting.id} className="activity-item">
                  <div className="activity-head">
                    <div>
                      <div className="tag-row">
                        <span
                          className={`badge ${
                            meeting.state === 'COMPLETED'
                              ? 'b-teal'
                              : meeting.state === 'CANCELLED'
                                ? 'b-muted'
                                : 'b-info'
                          }`}
                        >
                          {MEETING_STATE_LABELS[meeting.state] ?? meeting.state}
                        </span>
                        <span className="badge b-muted">{meeting.planTitle}</span>
                        {meeting.mentor_name ? (
                          <span className="badge b-amber">Mentor: {meeting.mentor_name}</span>
                        ) : null}
                      </div>
                      <h4 className="adtis-p360-mt-xs">{meeting.title}</h4>
                      <div className="sub">
                        Início: {formatBrDate(meeting.starts_at)} · Término: {formatBrDate(meeting.ends_at)} ·
                        Participantes: {meeting.participants ?? 'Não especificados'}
                      </div>
                    </div>
                    {canManageMeetings ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => {
                          setEditingMeeting(meeting);
                          setMeetingNextState(
                            meeting.state === 'SCHEDULED' ? 'COMPLETED' : meeting.state,
                          );
                          setMeetingMinutes(meeting.minutes ?? '');
                          setMeetingRecommendations(meeting.recommendations ?? '');
                          setMeetingDeliverables(meeting.deliverables ?? '');
                          setMeetingEditError(null);
                        }}
                      >
                        Registrar ata / atualizar
                      </button>
                    ) : null}
                  </div>

                  {meeting.objectives ? (
                    <div className="meta-row adtis-p360-mt-xs">
                      <span>
                        <strong>Objetivos:</strong> {meeting.objectives}
                      </span>
                    </div>
                  ) : null}
                  {meeting.minutes || meeting.recommendations || meeting.deliverables ? (
                    <div className="adtis-p360-history-box">
                      {meeting.minutes ? (
                        <div>
                          <strong>Ata:</strong> {meeting.minutes}
                        </div>
                      ) : null}
                      {meeting.recommendations ? (
                        <div>
                          <strong>Recomendações:</strong> {meeting.recommendations}
                        </div>
                      ) : null}
                      {meeting.deliverables ? (
                        <div>
                          <strong>Entregáveis:</strong> {meeting.deliverables}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Modal: Request Document */}
      {showRequestDocModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Solicitar documento">
          <div className="modal">
            <div className="modal-head">
              <h3>Solicitar documento comprobatório</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowRequestDocModal(false)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleRequestDocument(e)}>
              {docFormError ? <div className="empty error adtis-p360-mb">{docFormError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Documento solicitado *</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Ex: Balancete trimestral ou comprovante de propriedade intelectual"
                />
              </label>
              <label className="field adtis-p360-mb">
                <span>Finalidade / justificativa (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={docReason}
                  onChange={(e) => setDocReason(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Prazo para envio pela empresa</span>
                <input
                  type="date"
                  value={docDueAt}
                  onChange={(e) => setDocDueAt(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowRequestDocModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={docSubmitting}>
                  {docSubmitting ? 'Solicitando...' : 'Emitir solicitação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Review / Transition Document */}
      {reviewTargetDoc ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Analisar documento">
          <div className="modal">
            <div className="modal-head">
              <h3>Conferência documental: {reviewTargetDoc.title}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setReviewTargetDoc(null)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleReviewDocument(e)}>
              {reviewError ? <div className="empty error adtis-p360-mb">{reviewError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Novo status documental</span>
                <select
                  value={reviewNextState}
                  onChange={(e) => setReviewNextState(e.target.value as DocumentState)}
                >
                  <option value="REVIEWING">Em conferência</option>
                  <option value="APPROVED">Aprovado</option>
                  <option value="CORRECTION">Devolver para correção</option>
                  <option value="REJECTED">Rejeitado</option>
                  <option value="UNLINKED">Desvinculado</option>
                </select>
              </label>
              {reviewNextState === 'APPROVED' ? (
                <label className="field adtis-p360-mb">
                  <span>Data de validade do documento (opcional)</span>
                  <input
                    type="date"
                    value={reviewValidUntil}
                    onChange={(e) => setReviewValidUntil(e.target.value)}
                  />
                </label>
              ) : null}
              <label className="field">
                <span>Parecer técnico / justificativa (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setReviewTargetDoc(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={docSubmitting}>
                  Confirmar decisão
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Renew Document */}
      {renewTargetDoc ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Renovar documento">
          <div className="modal">
            <div className="modal-head">
              <h3>Renovar documento: {renewTargetDoc.title}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setRenewTargetDoc(null)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleRenewDocument(e)}>
              {renewError ? <div className="empty error adtis-p360-mb">{renewError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Novo prazo de entrega</span>
                <input
                  type="date"
                  value={renewDueAt}
                  onChange={(e) => setRenewDueAt(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Justificativa da renovação (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={renewReason}
                  onChange={(e) => setRenewReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setRenewTargetDoc(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={docSubmitting}>
                  Gerar renovação
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Schedule Meeting */}
      {showScheduleModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Agendar reunião">
          <div className="modal">
            <div className="modal-head">
              <h3>Agendar reunião ou mentoria</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowScheduleModal(false)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleScheduleMeeting(e)}>
              {meetingFormError ? (
                <div className="empty error adtis-p360-mb">{meetingFormError}</div>
              ) : null}
              <div className="form-grid">
                <label className="field form-span-2">
                  <span>Plano vinculado *</span>
                  <select value={meetingPlanId} onChange={(e) => setMeetingPlanId(e.target.value)}>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field form-span-2">
                  <span>Título da sessão *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={meetingTitle}
                    onChange={(e) => setMeetingTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Início *</span>
                  <input
                    type="datetime-local"
                    required
                    value={meetingStartsAt}
                    onChange={(e) => setMeetingStartsAt(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Término *</span>
                  <input
                    type="datetime-local"
                    required
                    value={meetingEndsAt}
                    onChange={(e) => setMeetingEndsAt(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Mentor / especialista designado (opcional)</span>
                  <select value={meetingMentorId} onChange={(e) => setMeetingMentorId(e.target.value)}>
                    <option value="">Sem mentor específico</option>
                    {mentors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field form-span-2">
                  <span>Participantes previstos *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={meetingParticipants}
                    onChange={(e) => setMeetingParticipants(e.target.value)}
                    placeholder="Ex: Sócio-fundador, Analista ADTIS, Mentor convidado"
                  />
                </label>
                <label className="field form-span-2">
                  <span>Objetivos e pauta (mín. 8 caracteres) *</span>
                  <textarea
                    required
                    minLength={8}
                    rows={3}
                    value={meetingObjectives}
                    onChange={(e) => setMeetingObjectives(e.target.value)}
                  />
                </label>
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowScheduleModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={meetingSubmitting}>
                  {meetingSubmitting ? 'Agendando...' : 'Agendar sessão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Update Meeting / Minutes */}
      {editingMeeting ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Ata de reunião">
          <div className="modal">
            <div className="modal-head">
              <h3>Atualizar reunião: {editingMeeting.title}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setEditingMeeting(null)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleUpdateMeeting(e)}>
              {meetingEditError ? (
                <div className="empty error adtis-p360-mb">{meetingEditError}</div>
              ) : null}
              <label className="field adtis-p360-mb">
                <span>Situação final</span>
                <select
                  value={meetingNextState}
                  onChange={(e) => setMeetingNextState(e.target.value as MeetingState)}
                >
                  <option value="COMPLETED">Concluída (com ata)</option>
                  <option value="CANCELLED">Cancelada</option>
                </select>
              </label>
              <label className="field adtis-p360-mb">
                <span>Ata resumida</span>
                <textarea
                  rows={3}
                  value={meetingMinutes}
                  onChange={(e) => setMeetingMinutes(e.target.value)}
                />
              </label>
              <label className="field adtis-p360-mb">
                <span>Recomendações técnicas</span>
                <textarea
                  rows={2}
                  value={meetingRecommendations}
                  onChange={(e) => setMeetingRecommendations(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Entregáveis combinados</span>
                <textarea
                  rows={2}
                  value={meetingDeliverables}
                  onChange={(e) => setMeetingDeliverables(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setEditingMeeting(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={meetingSubmitting}>
                  {meetingSubmitting ? 'Registrando...' : 'Salvar ata'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
