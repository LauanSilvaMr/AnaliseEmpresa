import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate, formatScoreNumber, safeCsvCell, VERTICAL_INFO } from '../portfolioMetrics';
import {
  fetchCompanyMessages,
  fetchNotifications,
  markNotificationRead,
  postCompanyMessage,
  postPlanInteraction,
} from '../portfolioService';
import type {
  CompanyDetailData,
  CompanyMessageRecord,
  InteractionKind,
  NotificationItem,
  PortfolioCompanyRow,
} from '../types';

export interface TimelineAlertsCommunicationPanelProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly mode: 'historico' | 'pendencias' | 'mensagens' | 'anotacoes' | 'engajamento' | 'relatorios';
  readonly canSendMessage: boolean;
  readonly canManageInteractions: boolean;
  readonly onRefreshDetail: () => Promise<void>;
  readonly onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type TimelineCategory = 'WORKFLOW' | 'DISEC' | 'ESTRATEGIA' | 'INTERACAO' | 'CADASTRO';

interface UnifiedTimelineEntry {
  readonly id: string;
  readonly at: string;
  readonly category: TimelineCategory;
  readonly title: string;
  readonly detail: string;
}

const INTERACTION_LABELS: Readonly<Record<InteractionKind, string>> = {
  NOTE: 'Anotação interna',
  RECOMMENDATION: 'Recomendação técnica',
  REFERRAL: 'Encaminhamento',
  MEETING: 'Registro de reunião',
};

function categoryBadgeClass(cat: TimelineCategory): string {
  if (cat === 'DISEC') return 'badge b-teal';
  if (cat === 'ESTRATEGIA') return 'badge b-amber';
  if (cat === 'INTERACAO') return 'badge b-info';
  return 'badge b-muted';
}

/**
 * Unified Timeline, Alerts/Notifications, Communication, Internal Notes, Engagement & Reports Panel (Subphase 360.9).
 */
export function TimelineAlertsCommunicationPanel({
  company,
  detail,
  mode,
  canSendMessage,
  canManageInteractions,
  onRefreshDetail,
  onNotify,
}: TimelineAlertsCommunicationPanelProps) {
  // --- Timeline filters ---
  const [timelineCategory, setTimelineCategory] = useState<'ALL' | TimelineCategory>('ALL');
  const [timelinePeriodDays, setTimelinePeriodDays] = useState<'ALL' | '7' | '30' | '90'>('ALL');
  const [referenceNowMs, setReferenceNowMs] = useState<number>(() => Date.now());
  const [timelineQuery, setTimelineQuery] = useState('');

  // --- Notifications ---
  const [notifications, setNotifications] = useState<readonly NotificationItem[]>([]);
  const [notifNextCursor, setNotifNextCursor] = useState<string | null>(null);
  const [notifScope, setNotifScope] = useState<'company' | 'all'>('company');
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  // --- Company Messages (shared with enterprise) ---
  const [liveMessages, setLiveMessages] = useState<readonly CompanyMessageRecord[] | null>(null);
  const [messageBody, setMessageBody] = useState('');
  const [messageSubmitting, setMessageSubmitting] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);

  // --- Internal Notes (ADTIS internal only) ---
  const [notePlanId, setNotePlanId] = useState<string>('');
  const [noteKind, setNoteKind] = useState<InteractionKind>('NOTE');
  const [noteBody, setNoteBody] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Build unified chronological timeline
  const unifiedTimeline = useMemo(() => {
    const entries: UnifiedTimelineEntry[] = [];

    for (const ev of detail.timeline) {
      entries.push({
        id: `tl-${ev.id}`,
        at: ev.created_at,
        category: 'WORKFLOW',
        title: `${ev.kind}${ev.next_state ? ` → ${ev.next_state}` : ''}`,
        detail: ev.reason ?? 'Transição registrada no sistema',
      });
    }

    for (const ev of detail.evaluations) {
      if (!ev.published_at) continue;
      entries.push({
        id: `eval-${ev.id}`,
        at: ev.published_at,
        category: 'DISEC',
        title: `Avaliação DISEC v${ev.method_version} publicada (${ev.result?.status ?? '—'})`,
        detail: `Nota final: ${formatScoreNumber(ev.result?.final)}`,
      });
    }

    for (const plan of detail.plans) {
      if (plan.created_at) {
        entries.push({
          id: `plan-${plan.id}`,
          at: plan.created_at,
          category: 'INTERACAO',
          title: `Plano criado: ${plan.title}`,
          detail: `Rota ${plan.route} · Estado ${plan.state}`,
        });
      }
      for (const inter of plan.interactions ?? []) {
        entries.push({
          id: `inter-${inter.id}`,
          at: inter.created_at,
          category: 'INTERACAO',
          title: `${INTERACTION_LABELS[inter.kind as InteractionKind] ?? inter.kind} (${inter.visibility === 'INTERNAL' ? 'Interna' : 'Geral'})`,
          detail: inter.body,
        });
      }
    }

    for (const st of detail.intelligence?.timeline ?? []) {
      entries.push({
        id: `st-${st.created_at}-${st.title}`,
        at: st.created_at,
        category: 'ESTRATEGIA',
        title: `Registro estratégico: ${st.title}`,
        detail: st.reason,
      });
    }

    for (const ph of detail.profile?.history ?? []) {
      entries.push({
        id: `prof-${ph.id}`,
        at: ph.created_at,
        category: 'CADASTRO',
        title: 'Atualização cadastral da empresa',
        detail: ph.fields?.length ? `Campos alterados: ${ph.fields.join(', ')}` : 'Perfil revisado',
      });
    }

    return entries.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [detail.evaluations, detail.intelligence, detail.plans, detail.profile, detail.timeline]);

  const filteredTimeline = useMemo(() => {
    const maxAgeMs =
      timelinePeriodDays === 'ALL' ? null : Number(timelinePeriodDays) * 24 * 60 * 60 * 1000;
    const q = timelineQuery.trim().toLowerCase();

    return unifiedTimeline.filter((entry) => {
      if (timelineCategory !== 'ALL' && entry.category !== timelineCategory) return false;
      if (maxAgeMs !== null) {
        const ts = Date.parse(entry.at);
        if (Number.isFinite(ts) && referenceNowMs - ts > maxAgeMs) return false;
      }
      if (q && !`${entry.title} ${entry.detail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [referenceNowMs, timelineCategory, timelinePeriodDays, timelineQuery, unifiedTimeline]);

  // Export Timeline CSV safely
  function handleExportTimelineCsv() {
    const header = ['Data', 'Categoria', 'Evento', 'Detalhamento'].map(safeCsvCell).join(';');
    const lines = filteredTimeline.map((row) =>
      [formatBrDate(row.at), row.category, row.title, row.detail].map(safeCsvCell).join(';'),
    );
    const blob = new Blob(['\ufeff' + [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `linha-do-tempo-${company.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Notifications loader
  const loadNotificationsPage = useCallback(async (cursorVal: string | null, append: boolean) => {
    setNotifLoading(true);
    setNotifError(null);
    try {
      const res = await fetchNotifications(cursorVal);
      setNotifications((prev) => (append ? [...prev, ...res.items] : res.items));
      setNotifNextCursor(res.nextCursor ?? null);
    } catch (err) {
      setNotifError(err instanceof ApiClientError ? err.message : 'Erro ao carregar notificações.');
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== 'pendencias') return undefined;
    const ac = new AbortController();
    void fetchNotifications(null, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) {
          setNotifications(res.items);
          setNotifNextCursor(res.nextCursor ?? null);
          setNotifError(null);
        }
      })
      .catch((err) => {
        if (!ac.signal.aborted) {
          setNotifError(
            err instanceof ApiClientError ? err.message : 'Erro ao carregar notificações.',
          );
        }
      });
    return () => ac.abort();
  }, [mode]);

  async function handleMarkNotificationRead(id: string) {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)),
      );
      onNotify?.('Notificação marcada como lida.', 'info');
    } catch (err) {
      onNotify?.(
        err instanceof ApiClientError ? err.message : 'Erro ao atualizar notificação.',
        'error',
      );
    }
  }

  // 8s polling for direct messages while viewing mensagens tab (paused when tab hidden)
  useEffect(() => {
    if (mode !== 'mensagens' || !detail.access.messages) return undefined;
    const ac = new AbortController();
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchCompanyMessages(company.id, ac.signal)
        .then((items) => {
          if (items && !ac.signal.aborted) {
            setLiveMessages(items);
          }
        })
        .catch(() => {
          // Silent background polling failure; user retains latest displayed thread
        });
    }, 8000);
    return () => {
      ac.abort();
      window.clearInterval(timer);
    };
  }, [company.id, detail.access.messages, mode]);

  const displayedMessages = liveMessages ?? detail.messages;

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    setMessageError(null);
    const text = messageBody.trim();
    if (!text) {
      setMessageError('Digite uma mensagem antes de enviar.');
      return;
    }
    setMessageSubmitting(true);
    try {
      await postCompanyMessage(company.id, text);
      setMessageBody('');
      setLiveMessages(null);
      await onRefreshDetail();
      onNotify?.('Mensagem enviada à empresa.', 'success');
    } catch (err) {
      setMessageError(err instanceof ApiClientError ? err.message : 'Erro ao enviar mensagem.');
    } finally {
      setMessageSubmitting(false);
    }
  }

  const effectiveNotePlanId =
    notePlanId ||
    detail.plans.find((p) => p.state === 'ACTIVE')?.id ||
    detail.plans[0]?.id ||
    '';

  const internalInteractions = useMemo(() => {
    const items: Array<{
      readonly id: string;
      readonly planTitle: string;
      readonly kind: string;
      readonly body: string;
      readonly created_at: string;
    }> = [];
    for (const plan of detail.plans) {
      for (const inter of plan.interactions ?? []) {
        items.push({
          id: inter.id,
          planTitle: plan.title,
          kind: inter.kind,
          body: inter.body,
          created_at: inter.created_at,
        });
      }
    }
    return items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }, [detail.plans]);

  async function handleSaveInternalNote(e: React.FormEvent) {
    e.preventDefault();
    setNoteError(null);
    if (!effectiveNotePlanId) {
      setNoteError('Crie um plano de desenvolvimento antes de registrar anotações internas.');
      return;
    }
    if (noteBody.trim().length < 3) {
      setNoteError('Escreva pelo menos 3 caracteres na anotação interna.');
      return;
    }
    setNoteSubmitting(true);
    try {
      await postPlanInteraction(effectiveNotePlanId, {
        kind: noteKind,
        body: noteBody.trim(),
        visibility: 'INTERNAL',
      });
      setNoteBody('');
      await onRefreshDetail();
      onNotify?.('Anotação interna registrada no histórico sigiloso.', 'success');
    } catch (err) {
      setNoteError(err instanceof ApiClientError ? err.message : 'Erro ao registrar anotação.');
    } finally {
      setNoteSubmitting(false);
    }
  }

  const visibleNotifications = useMemo(() => {
    if (notifScope === 'all') return notifications;
    return notifications.filter((n) => !n.startup_reference || n.startup_reference === company.id);
  }, [company.id, notifScope, notifications]);

  const totalTasksCount = useMemo(
    () => detail.plans.reduce((acc, p) => acc + (p.tasks?.length ?? 0), 0),
    [detail.plans],
  );
  const completedTasksCount = useMemo(
    () =>
      detail.plans.reduce(
        (acc, p) => acc + (p.tasks?.filter((t) => t.state === 'DONE').length ?? 0),
        0,
      ),
    [detail.plans],
  );
  const identityDoc = detail.profile?.identity?.document ?? null;
  const verticalLabel = VERTICAL_INFO[company.vertical]?.label ?? company.vertical;

  function handleExportJsonReport() {
    const payload = {
      exportedAt: new Date().toISOString(),
      company: {
        id: company.id,
        name: company.name,
        document: identityDoc,
        sector: company.sector,
        vertical: verticalLabel,
        publishedScore: company.publishedScore,
        publishedRoute: company.publishedRoute,
        publishedAt: company.publishedAt,
        methodVersion: company.methodVersion,
      },
      engagement: detail.engagement,
      plansCount: detail.plans.length,
      totalTasks: totalTasksCount,
      completedTasks: completedTasksCount,
      documentsCount: detail.documents.length,
      opportunitiesCount: detail.opportunities?.items.length ?? 0,
      strategicItemsCount: detail.intelligence?.items.length ?? 0,
      trl: detail.intelligence?.trl ?? null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-360-${company.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="adtis-p360-stack">
      {/* MODE: HISTORICO */}
      {mode === 'historico' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Linha do tempo unificada e auditável</h3>
              <div className="sub">
                Consolidação cronológica de eventos de workflow, publicações DISEC, plano, estratégia e perfil
              </div>
            </div>
            <button type="button" className="btn ghost sm" onClick={handleExportTimelineCsv}>
              Exportar CSV
            </button>
          </div>

          <div className="filters-shell adtis-p360-mb">
            <div className="filters-grid">
              <label className="field">
                <span>Buscar evento</span>
                <input
                  type="search"
                  value={timelineQuery}
                  onChange={(e) => setTimelineQuery(e.target.value)}
                  placeholder="Palavra-chave..."
                />
              </label>
              <label className="field">
                <span>Origem</span>
                <select
                  value={timelineCategory}
                  onChange={(e) => setTimelineCategory(e.target.value as 'ALL' | TimelineCategory)}
                >
                  <option value="ALL">Todas as origens</option>
                  <option value="WORKFLOW">Workflow operacional</option>
                  <option value="DISEC">Avaliações DISEC</option>
                  <option value="ESTRATEGIA">Necessidades, TRL e parcerias</option>
                  <option value="INTERACAO">Planos e anotações</option>
                  <option value="CADASTRO">Cadastro empresarial</option>
                </select>
              </label>
              <label className="field">
                <span>Período</span>
                <select
                  value={timelinePeriodDays}
                  onChange={(e) => {
                    setReferenceNowMs(Date.now());
                    setTimelinePeriodDays(e.target.value as 'ALL' | '7' | '30' | '90');
                  }}
                >
                  <option value="ALL">Todo o histórico</option>
                  <option value="7">Últimos 7 dias</option>
                  <option value="30">Últimos 30 dias</option>
                  <option value="90">Últimos 90 dias</option>
                </select>
              </label>
            </div>
          </div>

          {filteredTimeline.length === 0 ? (
            <div className="empty">Nenhum evento encontrado na linha do tempo para este filtro.</div>
          ) : (
            <div className="timeline">
              {filteredTimeline.map((entry) => (
                <div key={entry.id} className="timeline-item">
                  <div className="timeline-meta">
                    <span className={categoryBadgeClass(entry.category)}>{entry.category}</span>
                    <span>{formatBrDate(entry.at)}</span>
                  </div>
                  <strong>{entry.title}</strong>
                  <div className="sub">{entry.detail}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: PENDENCIAS & NOTIFICAÇÕES */}
      {mode === 'pendencias' ? (
        <div className="adtis-p360-stack">
          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>Pendências operacionais e prazos críticos</h3>
                <div className="sub">Itens bloqueantes, atividades vencidas e vigência documental</div>
              </div>
              <span className="badge b-amber">{company.pendingItems.length} itens sinalizados</span>
            </div>

            {company.pendingItems.length === 0 ? (
              <div className="empty">Nenhuma pendência crítica calculada para esta empresa.</div>
            ) : (
              <div className="issue-list">
                {company.pendingItems.map((item) => (
                  <div key={item.id} className="issue-item">
                    <div>
                      <div className="tag-row">
                        <span className={`badge ${item.priority === 'Alta' ? 'b-rose' : 'b-amber'}`}>
                          Prioridade {item.priority}
                        </span>
                        <span className="badge b-muted">{item.type}</span>
                        {item.blocking ? <span className="badge b-rose">Bloqueante</span> : null}
                      </div>
                      <strong className="adtis-p360-mt-xs adtis-p360-block">{item.title}</strong>
                      <div className="sub">
                        Responsável: {item.owner} · Prazo: {item.due}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-head">
              <div>
                <h3>Notificações do sistema</h3>
                <div className="sub">Alertas persistentes gerados por prazos, documentos e eventos</div>
              </div>
              <div className="action-row">
                <button
                  type="button"
                  className={`tab${notifScope === 'company' ? ' active' : ''}`}
                  onClick={() => setNotifScope('company')}
                >
                  Desta empresa
                </button>
                <button
                  type="button"
                  className={`tab${notifScope === 'all' ? ' active' : ''}`}
                  onClick={() => setNotifScope('all')}
                >
                  Todas
                </button>
              </div>
            </div>

            {notifError ? <div className="empty error">{notifError}</div> : null}

            {visibleNotifications.length === 0 ? (
              <div className="empty">Nenhuma notificação pendente para o escopo selecionado.</div>
            ) : (
              <div className="activity-list">
                {visibleNotifications.map((n) => (
                  <div key={n.id} className="activity-item">
                    <div className="activity-head">
                      <div>
                        <div className="tag-row">
                          <span className={`badge ${n.read_at ? 'b-muted' : 'b-teal'}`}>
                            {n.read_at ? 'Lida' : 'Não lida'}
                          </span>
                          <span className="badge b-info">{n.event_type ?? n.kind}</span>
                          {n.priority ? <span className="badge b-amber">{n.priority}</span> : null}
                        </div>
                        <strong className="adtis-p360-mt-xs adtis-p360-block">
                          {n.communication_title ?? 'Alerta operacional ADTIS'}
                        </strong>
                        <div className="sub">
                          Gerada em {formatBrDate(n.created_at)}
                          {n.strategic_due ? ` · Prazo: ${formatBrDate(n.strategic_due)}` : ''}
                        </div>
                      </div>
                      {!n.read_at ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => void handleMarkNotificationRead(n.id)}
                        >
                          Marcar como lida
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {notifNextCursor ? (
              <div className="action-row adtis-p360-mt">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={notifLoading}
                  onClick={() => void loadNotificationsPage(notifNextCursor, true)}
                >
                  {notifLoading ? 'Carregando...' : 'Carregar mais notificações'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* MODE: MENSAGENS (COMUNICAÇÃO COM A EMPRESA) */}
      {mode === 'mensagens' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Canal de comunicação direta com a empresa</h3>
              <div className="sub">
                Mensagens trocadas aqui são visíveis para os usuários autorizados no Portal Empresa (sincronização a cada 8s)
              </div>
            </div>
            <span className="badge b-teal">Canal compartilhado</span>
          </div>

          <div className="ops-thread">
            {displayedMessages.length === 0 ? (
              <div className="empty">Nenhuma mensagem trocada neste canal ainda.</div>
            ) : (
              displayedMessages.map((msg) => (
                <div key={msg.id} className="ops-msg">
                  <div className="activity-head">
                    <strong>{msg.author_name ?? 'Usuário autenticado'}</strong>
                    <span className="sub">{formatBrDate(msg.created_at)}</span>
                  </div>
                  <p className="adtis-p360-mt-xs">{msg.body}</p>
                </div>
              ))
            )}
          </div>

          {canSendMessage ? (
            <form className="adtis-p360-mt" onSubmit={(e) => void handleSendMessage(e)}>
              {messageError ? <div className="empty error adtis-p360-mb">{messageError}</div> : null}
              <label className="field">
                <span>Nova mensagem para a empresa</span>
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  placeholder="Escreva uma orientação ou solicitação visível no Portal Empresa..."
                />
              </label>
              <div className="action-row adtis-p360-mt-sm">
                <button type="submit" className="btn primary sm" disabled={messageSubmitting}>
                  {messageSubmitting ? 'Enviando...' : 'Enviar mensagem à empresa'}
                </button>
              </div>
            </form>
          ) : (
            <div className="inline-note adtis-p360-mt">
              Seu perfil possui acesso somente leitura ao canal de mensagens desta empresa.
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: ANOTAÇÕES INTERNAS */}
      {mode === 'anotacoes' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Anotações e registros internos da equipe ADTIS</h3>
              <div className="sub">
                Visibilidade estrita INTERNAL — registros de parecer, encaminhamento e acompanhamento não visíveis no Portal Empresa
              </div>
            </div>
            <span className="badge b-rose">Uso interno</span>
          </div>

          {canManageInteractions ? (
            <form className="filters-shell adtis-p360-mb" onSubmit={(e) => void handleSaveInternalNote(e)}>
              {noteError ? <div className="empty error adtis-p360-mb">{noteError}</div> : null}
              <div className="form-grid">
                <label className="field">
                  <span>Plano vinculado</span>
                  <select
                    value={effectiveNotePlanId}
                    onChange={(e) => setNotePlanId(e.target.value)}
                  >
                    {detail.plans.length === 0 ? (
                      <option value="">Nenhum plano criado</option>
                    ) : null}
                    {detail.plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Tipo de registro interno</span>
                  <select
                    value={noteKind}
                    onChange={(e) => setNoteKind(e.target.value as InteractionKind)}
                  >
                    <option value="NOTE">Anotação interna</option>
                    <option value="RECOMMENDATION">Recomendação técnica</option>
                    <option value="REFERRAL">Encaminhamento institucional</option>
                    <option value="MEETING">Síntese de reunião</option>
                  </select>
                </label>
                <label className="field form-span-2">
                  <span>Conteúdo da anotação *</span>
                  <textarea
                    rows={3}
                    required
                    minLength={3}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Registre observações técnicas internas..."
                  />
                </label>
              </div>
              <div className="action-row adtis-p360-mt-sm">
                <button
                  type="submit"
                  className="btn primary sm"
                  disabled={noteSubmitting || !effectiveNotePlanId}
                >
                  {noteSubmitting ? 'Registrando...' : 'Salvar anotação interna'}
                </button>
              </div>
            </form>
          ) : null}

          {internalInteractions.length === 0 ? (
            <div className="empty">Nenhuma anotação interna registrada nos planos desta empresa.</div>
          ) : (
            <div className="activity-list">
              {internalInteractions.map((inter) => (
                <div key={inter.id} className="activity-item">
                  <div className="activity-head">
                    <div>
                      <span className="badge b-info">
                        {INTERACTION_LABELS[inter.kind as InteractionKind] ?? inter.kind}
                      </span>{' '}
                      <span className="badge b-muted">{inter.planTitle}</span>
                    </div>
                    <span className="sub">{formatBrDate(inter.created_at)}</span>
                  </div>
                  <p className="adtis-p360-mt-xs">{inter.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: ENGAJAMENTO */}
      {mode === 'engajamento' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Indicadores de engajamento e execução (janela 30 dias)</h3>
              <div className="sub">Métricas reais calculadas pelo backend a partir das tabelas operacionais</div>
            </div>
          </div>

          {!detail.engagement ? (
            <div className="empty">Indicadores de engajamento indisponíveis para este contexto.</div>
          ) : (
            <div className="kpi-grid kpi-grid--4">
              <div className="kpi">
                <span className="kpi-label">Atividades abertas</span>
                <strong className="kpi-value">{detail.engagement.openTasks ?? '—'}</strong>
                <span className="kpi-note">Em andamento</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Atividades concluídas</span>
                <strong className="kpi-value">{detail.engagement.completedTasks ?? '—'}</strong>
                <span className="kpi-note">Entregas validadas</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Atividades em atraso</span>
                <strong className="kpi-value">{detail.engagement.overdueTasks ?? '—'}</strong>
                <span className="kpi-note">Requer atenção</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Oportunidades ativas</span>
                <strong className="kpi-value">{detail.engagement.activeOpportunities ?? '—'}</strong>
                <span className="kpi-note">Em negociação / contato</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Mensagens (30d)</span>
                <strong className="kpi-value">{detail.engagement.messages30 ?? '—'}</strong>
                <span className="kpi-note">Portal Empresa</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Interações internas (30d)</span>
                <strong className="kpi-value">{detail.engagement.interactions30 ?? '—'}</strong>
                <span className="kpi-note">Anotações técnicas</span>
              </div>
              <div className="kpi">
                <span className="kpi-label">Reuniões / mentorias (30d)</span>
                <strong className="kpi-value">{detail.engagement.meetings30 ?? '—'}</strong>
                <span className="kpi-note">Sessões registradas</span>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: RELATORIOS */}
      {mode === 'relatorios' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Relatório executivo do Acompanhamento 360°</h3>
              <div className="sub">Síntese estruturada pronta para impressão ou exportação JSON</div>
            </div>
            <div className="action-row">
              <button type="button" className="btn ghost sm" onClick={handleExportJsonReport}>
                Exportar JSON
              </button>
              <button type="button" className="btn primary sm" onClick={() => window.print()}>
                Imprimir relatório
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                <tr>
                  <th>Empresa</th>
                  <td>
                    {company.name} ({identityDoc || 'Documento não informado'})
                  </td>
                </tr>
                <tr>
                  <th>Vertical / Setor</th>
                  <td>
                    {verticalLabel} · {company.sector}
                  </td>
                </tr>
                <tr>
                  <th>Nota e Rota DISEC publicada</th>
                  <td>
                    {formatScoreNumber(company.publishedScore)} ({company.publishedRoute}) — v
                    {company.methodVersion ?? '—'}
                  </td>
                </tr>
                <tr>
                  <th>Nível TRL registrado</th>
                  <td>
                    {detail.intelligence?.trl
                      ? `TRL ${detail.intelligence.trl.level} (${detail.intelligence.trl.version})`
                      : 'Sem TRL aferido'}
                  </td>
                </tr>
                <tr>
                  <th>Planos e entregas</th>
                  <td>
                    {detail.plans.length} planos · {totalTasksCount} atividades ({completedTasksCount}{' '}
                    concluídas)
                  </td>
                </tr>
                <tr>
                  <th>Documentos e oportunidades</th>
                  <td>
                    {detail.documents.length} solicitações documentais ·{' '}
                    {detail.opportunities?.items.length ?? 0} oportunidades no funil
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
