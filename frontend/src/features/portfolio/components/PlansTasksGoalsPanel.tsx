import { useMemo, useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate } from '../portfolioMetrics';
import {
  createDevelopmentPlan,
  createPlanGoal,
  createPlanTask,
  fileDownloadUrl,
  transitionPlanState,
  transitionTaskState,
  updatePlanDetails,
  updatePlanGoal,
  uploadEvidenceFile,
} from '../portfolioService';
import type {
  CompanyDetailData,
  GoalState,
  PlanState,
  PortfolioCompanyRow,
  TaskState,
  WorkflowGoalRecord,
  WorkflowPlanRecord,
  WorkflowTaskRecord,
} from '../types';

export interface PlansTasksGoalsPanelProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly mode: 'plano' | 'jornada';
  readonly canManagePlans: boolean;
  readonly canManageTasks: boolean;
  readonly canUploadEvidence: boolean;
  readonly onRefreshDetail: () => Promise<void>;
  readonly onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const PLAN_STATE_LABELS: Readonly<Record<PlanState, string>> = {
  ACTIVE: 'Ativo',
  COMPLETED: 'Concluído',
  UNLINKED: 'Desvinculado',
};

const TASK_STATE_LABELS: Readonly<Record<TaskState, string>> = {
  OPEN: 'Aberta',
  DOING: 'Em execução',
  WAITING_EVIDENCE: 'Aguardando evidência',
  REVIEW: 'Em revisão',
  DONE: 'Concluída',
  CANCELLED: 'Cancelada',
};

const TASK_KANBAN_COLUMNS: readonly TaskState[] = [
  'OPEN',
  'DOING',
  'WAITING_EVIDENCE',
  'REVIEW',
  'DONE',
];

const GOAL_STATE_LABELS: Readonly<Record<GoalState, string>> = {
  ACTIVE: 'Em andamento',
  COMPLETED: 'Atingida',
  CANCELLED: 'Cancelada',
};

const DISEC_ROUTES = [
  'Acompanhamento Simples',
  'Desenvolvimento Estruturado',
  'Aceleração / Conexão de Mercado',
] as const;

function taskBadgeClass(state: TaskState): string {
  if (state === 'DONE') return 'badge b-teal';
  if (state === 'REVIEW' || state === 'DOING') return 'badge b-info';
  if (state === 'CANCELLED') return 'badge b-muted';
  return 'badge b-amber';
}

function computeGoalPercent(goal: WorkflowGoalRecord): number {
  const span = goal.target - goal.baseline;
  if (span === 0) return goal.current_value >= goal.target ? 100 : 0;
  const pct = ((goal.current_value - goal.baseline) / span) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/**
 * Development Plans, Measurable Goals, and Activities/Tasks Workspace (Subphase 360.7).
 */
export function PlansTasksGoalsPanel({
  company,
  detail,
  mode,
  canManagePlans,
  canManageTasks,
  canUploadEvidence,
  onRefreshDetail,
  onNotify,
}: PlansTasksGoalsPanelProps) {
  const plans = detail.plans;
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const activePlan: WorkflowPlanRecord | null = useMemo(() => {
    if (selectedPlanId) {
      const found = plans.find((p) => p.id === selectedPlanId);
      if (found) return found;
    }
    return plans.find((p) => p.state === 'ACTIVE') ?? plans[0] ?? null;
  }, [plans, selectedPlanId]);

  // --- Create Plan Modal ---
  const [showNewPlanModal, setShowNewPlanModal] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState('');
  const [newPlanRoute, setNewPlanRoute] = useState<string>(
    company.publishedRoute !== 'Sem classificação' ? company.publishedRoute : DISEC_ROUTES[1],
  );
  const [newPlanReason, setNewPlanReason] = useState('');
  const [planFormError, setPlanFormError] = useState<string | null>(null);
  const [planSubmitting, setPlanSubmitting] = useState(false);

  // --- Edit Plan Details Modal ---
  const [editingPlanDetails, setEditingPlanDetails] = useState<WorkflowPlanRecord | null>(null);
  const [planObjectives, setPlanObjectives] = useState('');
  const [planRisks, setPlanRisks] = useState('');
  const [planNextEval, setPlanNextEval] = useState('');
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsSubmitting, setDetailsSubmitting] = useState(false);

  // --- Plan Transition Modal ---
  const [transitionPlanTarget, setTransitionPlanTarget] = useState<WorkflowPlanRecord | null>(null);
  const [nextPlanState, setNextPlanState] = useState<PlanState>('COMPLETED');
  const [planTransitionReason, setPlanTransitionReason] = useState('');
  const [planTransitionError, setPlanTransitionError] = useState<string | null>(null);

  // --- Goals Modal ---
  const [showNewGoalModal, setShowNewGoalModal] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalIndicator, setGoalIndicator] = useState('');
  const [goalUnit, setGoalUnit] = useState('%');
  const [goalBaseline, setGoalBaseline] = useState('0');
  const [goalTarget, setGoalTarget] = useState('100');
  const [goalDueAt, setGoalDueAt] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [goalSubmitting, setGoalSubmitting] = useState(false);

  const [editingGoal, setEditingGoal] = useState<WorkflowGoalRecord | null>(null);
  const [goalEditValue, setGoalEditValue] = useState('0');
  const [goalEditState, setGoalEditState] = useState<GoalState>('ACTIVE');
  const [goalEditReason, setGoalEditReason] = useState('');
  const [goalEditError, setGoalEditError] = useState<string | null>(null);

  // --- Tasks View (Lista / Kanban / Prazos) ---
  const [taskViewMode, setTaskViewMode] = useState<'lista' | 'kanban' | 'prazos'>('lista');
  const [taskFilterState, setTaskFilterState] = useState<'ALL' | TaskState>('ALL');
  const [taskFilterVisibility, setTaskFilterVisibility] = useState<'ALL' | 'INTERNAL' | 'ENTERPRISE'>('ALL');
  const [showNewTaskModal, setShowNewTaskModal] = useState(false);
  const [taskPlanId, setTaskPlanId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskAssignedTo, setTaskAssignedTo] = useState('');
  const [taskDueAt, setTaskDueAt] = useState('');
  const [taskVisibility, setTaskVisibility] = useState<'INTERNAL' | 'ENTERPRISE'>('ENTERPRISE');
  const [taskRequiresEvidence, setTaskRequiresEvidence] = useState(false);
  const [taskFormError, setTaskFormError] = useState<string | null>(null);
  const [taskSubmitting, setTaskSubmitting] = useState(false);

  const [transitionTaskTarget, setTransitionTaskTarget] = useState<WorkflowTaskRecord | null>(null);
  const [nextTaskState, setNextTaskState] = useState<TaskState>('DOING');
  const [taskTransitionReason, setTaskTransitionReason] = useState('');
  const [taskTransitionError, setTaskTransitionError] = useState<string | null>(null);
  const [uploadingTaskId, setUploadingTaskId] = useState<string | null>(null);

  const allTasks = useMemo(() => {
    const collected: Array<WorkflowTaskRecord & { readonly planTitle: string }> = [];
    for (const p of plans) {
      for (const t of p.tasks ?? []) {
        collected.push({ ...t, planTitle: p.title });
      }
    }
    return collected;
  }, [plans]);

  const filteredTasks = useMemo(() => {
    return allTasks.filter((t) => {
      if (selectedPlanId && t.plan_id && t.plan_id !== selectedPlanId) return false;
      if (taskFilterState !== 'ALL' && t.state !== taskFilterState) return false;
      if (taskFilterVisibility !== 'ALL' && t.visibility !== taskFilterVisibility) return false;
      return true;
    });
  }, [allTasks, selectedPlanId, taskFilterState, taskFilterVisibility]);

  const peopleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of detail.people) map.set(p.id, p.name);
    for (const o of detail.owners) if (!map.has(o.id)) map.set(o.id, o.name);
    return map;
  }, [detail.owners, detail.people]);

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    setPlanFormError(null);
    if (newPlanTitle.trim().length < 3) {
      setPlanFormError('Título do plano deve ter pelo menos 3 caracteres.');
      return;
    }
    if (newPlanReason.trim().length < 8) {
      setPlanFormError('Informe a justificativa do plano (mínimo de 8 caracteres).');
      return;
    }
    setPlanSubmitting(true);
    try {
      await createDevelopmentPlan(company.id, {
        title: newPlanTitle.trim(),
        route: newPlanRoute,
        reason: newPlanReason.trim(),
      });
      setShowNewPlanModal(false);
      setNewPlanTitle('');
      setNewPlanReason('');
      await onRefreshDetail();
      onNotify?.('Plano de desenvolvimento criado com sucesso.', 'success');
    } catch (err) {
      setPlanFormError(err instanceof ApiClientError ? err.message : 'Erro ao criar plano.');
    } finally {
      setPlanSubmitting(false);
    }
  }

  function openPlanDetailsModal(plan: WorkflowPlanRecord) {
    setEditingPlanDetails(plan);
    setPlanObjectives(plan.objectives ?? '');
    setPlanRisks(plan.risks ?? '');
    setPlanNextEval(plan.next_evaluation_at ? plan.next_evaluation_at.slice(0, 10) : '');
    setDetailsError(null);
  }

  async function handleSavePlanDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlanDetails) return;
    setDetailsSubmitting(true);
    setDetailsError(null);
    try {
      await updatePlanDetails(editingPlanDetails.id, {
        revision: editingPlanDetails.revision,
        objectives: planObjectives.trim(),
        risks: planRisks.trim(),
        nextEvaluationAt: planNextEval ? `${planNextEval}T12:00:00.000Z` : null,
      });
      setEditingPlanDetails(null);
      await onRefreshDetail();
      onNotify?.('Objetivos e riscos do plano atualizados.', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setDetailsError('Conflito de revisão (409). Os dados serão atualizados.');
        await onRefreshDetail();
      } else {
        setDetailsError(err instanceof ApiClientError ? err.message : 'Erro ao atualizar plano.');
      }
    } finally {
      setDetailsSubmitting(false);
    }
  }

  async function handlePlanTransition(e: React.FormEvent) {
    e.preventDefault();
    if (!transitionPlanTarget) return;
    if (planTransitionReason.trim().length < 8) {
      setPlanTransitionError('Justificativa obrigatória (mínimo de 8 caracteres).');
      return;
    }
    setPlanSubmitting(true);
    setPlanTransitionError(null);
    try {
      await transitionPlanState(transitionPlanTarget.id, {
        state: nextPlanState,
        revision: transitionPlanTarget.revision,
        reason: planTransitionReason.trim(),
      });
      setTransitionPlanTarget(null);
      await onRefreshDetail();
      onNotify?.('Estado do plano atualizado.', 'success');
    } catch (err) {
      setPlanTransitionError(
        err instanceof ApiClientError ? err.message : 'Erro ao alterar estado do plano.',
      );
    } finally {
      setPlanSubmitting(false);
    }
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!activePlan) return;
    setGoalError(null);
    if (goalTitle.trim().length < 3 || !goalIndicator.trim()) {
      setGoalError('Preencha título e indicador da meta.');
      return;
    }
    const baseline = Number(goalBaseline);
    const target = Number(goalTarget);
    if (!Number.isFinite(baseline) || !Number.isFinite(target)) {
      setGoalError('Linha de base e meta numérica devem ser valores válidos.');
      return;
    }
    setGoalSubmitting(true);
    try {
      await createPlanGoal(activePlan.id, {
        title: goalTitle.trim(),
        indicator: goalIndicator.trim(),
        unit: goalUnit.trim() || '%',
        baseline,
        target,
        dueAt: goalDueAt ? `${goalDueAt}T23:59:59.000Z` : null,
      });
      setShowNewGoalModal(false);
      setGoalTitle('');
      setGoalIndicator('');
      await onRefreshDetail();
      onNotify?.('Meta mensurável adicionada ao plano.', 'success');
    } catch (err) {
      setGoalError(err instanceof ApiClientError ? err.message : 'Erro ao criar meta.');
    } finally {
      setGoalSubmitting(false);
    }
  }

  async function handleUpdateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingGoal) return;
    setGoalEditError(null);
    const value = Number(goalEditValue);
    if (!Number.isFinite(value)) {
      setGoalEditError('Informe um valor numérico válido.');
      return;
    }
    if (goalEditReason.trim().length < 8) {
      setGoalEditError('Informe justificativa de medição com pelo menos 8 caracteres.');
      return;
    }
    setGoalSubmitting(true);
    try {
      await updatePlanGoal(editingGoal.id, {
        value,
        state: goalEditState,
        revision: editingGoal.revision,
        reason: goalEditReason.trim(),
      });
      setEditingGoal(null);
      await onRefreshDetail();
      onNotify?.('Medição da meta registrada.', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setGoalEditError('Conflito de revisão (409). Recarregue os dados.');
        await onRefreshDetail();
      } else {
        setGoalEditError(err instanceof ApiClientError ? err.message : 'Erro ao atualizar meta.');
      }
    } finally {
      setGoalSubmitting(false);
    }
  }

  function openNewTaskModal() {
    setTaskPlanId(activePlan?.id ?? plans[0]?.id ?? '');
    setTaskTitle('');
    setTaskDescription('');
    setTaskAssignedTo(detail.people[0]?.id ?? detail.owners[0]?.id ?? '');
    setTaskDueAt('');
    setTaskVisibility('ENTERPRISE');
    setTaskRequiresEvidence(false);
    setTaskFormError(null);
    setShowNewTaskModal(true);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    setTaskFormError(null);
    if (!taskPlanId) {
      setTaskFormError('Selecione um plano de desenvolvimento.');
      return;
    }
    if (taskTitle.trim().length < 3) {
      setTaskFormError('Informe o título da atividade (mínimo 3 caracteres).');
      return;
    }
    if (!taskAssignedTo) {
      setTaskFormError('Selecione um responsável pela atividade.');
      return;
    }
    setTaskSubmitting(true);
    try {
      await createPlanTask(taskPlanId, {
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        assignedTo: taskAssignedTo,
        dueAt: taskDueAt ? `${taskDueAt}T23:59:59.000Z` : null,
        visibility: taskVisibility,
        requiresEvidence: taskRequiresEvidence,
      });
      setShowNewTaskModal(false);
      await onRefreshDetail();
      onNotify?.('Atividade criada e atribuída com sucesso.', 'success');
    } catch (err) {
      setTaskFormError(err instanceof ApiClientError ? err.message : 'Erro ao criar atividade.');
    } finally {
      setTaskSubmitting(false);
    }
  }

  async function handleTaskTransition(e: React.FormEvent) {
    e.preventDefault();
    if (!transitionTaskTarget) return;
    if (taskTransitionReason.trim().length < 8) {
      setTaskTransitionError('Justificativa obrigatória com pelo menos 8 caracteres.');
      return;
    }
    setTaskSubmitting(true);
    setTaskTransitionError(null);
    try {
      await transitionTaskState(transitionTaskTarget.id, {
        state: nextTaskState,
        revision: transitionTaskTarget.revision,
        reason: taskTransitionReason.trim(),
      });
      setTransitionTaskTarget(null);
      await onRefreshDetail();
      onNotify?.(`Atividade movida para ${TASK_STATE_LABELS[nextTaskState]}.`, 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setTaskTransitionError('Conflito de revisão (409). Recarregue os dados e tente novamente.');
        await onRefreshDetail();
      } else {
        setTaskTransitionError(
          err instanceof ApiClientError ? err.message : 'Erro ao transicionar tarefa.',
        );
      }
    } finally {
      setTaskSubmitting(false);
    }
  }

  async function handleUploadTaskEvidence(taskId: string, file: File | null) {
    if (!file) return;
    setUploadingTaskId(taskId);
    try {
      await uploadEvidenceFile(file, { taskId });
      await onRefreshDetail();
      onNotify?.(`Evidência "${file.name}" anexada à atividade.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof ApiClientError ? err.message : 'Erro ao enviar evidência.', 'error');
    } finally {
      setUploadingTaskId(null);
    }
  }

  return (
    <div className="adtis-p360-stack">
      {/* MODE: PLANO & METAS */}
      {mode === 'plano' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Planos de desenvolvimento e metas mensuráveis</h3>
              <div className="sub">
                Plano vinculado à rota DISEC, objetivos, riscos e acompanhamento quantitativo de metas
              </div>
            </div>
            {canManagePlans ? (
              <button
                type="button"
                className="btn primary sm"
                onClick={() => {
                  setPlanFormError(null);
                  setShowNewPlanModal(true);
                }}
              >
                + Novo plano de desenvolvimento
              </button>
            ) : null}
          </div>

          {plans.length === 0 ? (
            <div className="empty">Nenhum plano de desenvolvimento cadastrado para esta empresa.</div>
          ) : (
            <div className="adtis-p360-stack">
              {plans.length > 1 ? (
                <label className="field">
                  <span>Selecionar plano</span>
                  <select
                    value={activePlan?.id ?? ''}
                    onChange={(e) => setSelectedPlanId(e.target.value)}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({PLAN_STATE_LABELS[p.state] ?? p.state} · v{p.revision})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {activePlan ? (
                <div className="activity-item">
                  <div className="activity-head">
                    <div>
                      <div className="tag-row">
                        <span className={`badge ${activePlan.state === 'ACTIVE' ? 'b-teal' : 'b-muted'}`}>
                          {PLAN_STATE_LABELS[activePlan.state] ?? activePlan.state}
                        </span>
                        <span className="badge b-info">{activePlan.route}</span>
                        <span className="badge b-muted">Revisão v{activePlan.revision}</span>
                      </div>
                      <h4 className="adtis-p360-mt-xs">{activePlan.title}</h4>
                      <div className="sub">
                        Criado em {formatBrDate(activePlan.created_at)}
                        {activePlan.next_evaluation_at
                          ? ` · Próxima avaliação: ${formatBrDate(activePlan.next_evaluation_at)}`
                          : ''}
                      </div>
                    </div>
                    {canManagePlans ? (
                      <div className="action-row">
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => openPlanDetailsModal(activePlan)}
                        >
                          Editar objetivos / riscos
                        </button>
                        {activePlan.state === 'ACTIVE' ? (
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => {
                              setTransitionPlanTarget(activePlan);
                              setNextPlanState('COMPLETED');
                              setPlanTransitionReason('');
                              setPlanTransitionError(null);
                            }}
                          >
                            Concluir / encerrar plano
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="meta-row adtis-p360-mt-sm">
                    <div>
                      <strong>Objetivos:</strong>{' '}
                      {activePlan.objectives || 'Objetivos ainda não detalhados.'}
                    </div>
                    <div>
                      <strong>Riscos mapeados:</strong>{' '}
                      {activePlan.risks || 'Nenhum risco registrado até o momento.'}
                    </div>
                    {activePlan.reason ? (
                      <div>
                        <strong>Justificativa de abertura:</strong> {activePlan.reason}
                      </div>
                    ) : null}
                  </div>

                  {/* Metas mensuráveis do plano */}
                  <div className="adtis-p360-mt">
                    <div className="panel-head">
                      <h4>Metas mensuráveis ({activePlan.goals?.length ?? 0})</h4>
                      {canManagePlans ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setGoalError(null);
                            setShowNewGoalModal(true);
                          }}
                        >
                          + Nova meta
                        </button>
                      ) : null}
                    </div>

                    {!activePlan.goals || activePlan.goals.length === 0 ? (
                      <div className="empty">Nenhuma meta quantitativa registrada neste plano.</div>
                    ) : (
                      <div className="activity-list">
                        {activePlan.goals.map((goal) => {
                          const pct = computeGoalPercent(goal);
                          return (
                            <div key={goal.id} className="plan-goal">
                              <div className="activity-head">
                                <div>
                                  <span className="badge b-info">
                                    {GOAL_STATE_LABELS[goal.state] ?? goal.state}
                                  </span>{' '}
                                  <strong>{goal.title}</strong>
                                  <div className="sub">
                                    Indicador: {goal.indicator} · Base: {goal.baseline} {goal.unit} → Atual:{' '}
                                    <strong>
                                      {goal.current_value} {goal.unit}
                                    </strong>{' '}
                                    → Meta: {goal.target} {goal.unit}
                                  </div>
                                </div>
                                {canManagePlans ? (
                                  <button
                                    type="button"
                                    className="btn ghost sm"
                                    onClick={() => {
                                      setEditingGoal(goal);
                                      setGoalEditValue(String(goal.current_value));
                                      setGoalEditState(goal.state);
                                      setGoalEditReason('');
                                      setGoalEditError(null);
                                    }}
                                  >
                                    Atualizar medição
                                  </button>
                                ) : null}
                              </div>
                              <div className="progress-track adtis-p360-mt-xs" aria-label={`Progresso ${pct}%`}>
                                <div className="progress-fill" style={{ width: `${pct}%` }} />
                              </div>
                              <div className="meta-row adtis-p360-mt-xs">
                                <span>Progresso: {pct}%</span>
                                <span>
                                  Prazo: {goal.due_at ? formatBrDate(goal.due_at) : 'Sem prazo definido'}
                                </span>
                                <span>Revisão v{goal.revision}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* MODE: JORNADA (Atividades & Tarefas com Lista / Kanban / Prazos) */}
      {mode === 'jornada' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Jornada de execução — Atividades e entregas</h3>
              <div className="sub">
                Acompanhamento de tarefas internas e compartilhadas com a empresa em Lista, Kanban ou Prazos
              </div>
            </div>
            <div className="action-row">
              <div className="tabs" role="tablist" aria-label="Visualização das atividades">
                <button
                  type="button"
                  role="tab"
                  aria-selected={taskViewMode === 'lista'}
                  className={`tab${taskViewMode === 'lista' ? ' active' : ''}`}
                  onClick={() => setTaskViewMode('lista')}
                >
                  Lista
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={taskViewMode === 'kanban'}
                  className={`tab${taskViewMode === 'kanban' ? ' active' : ''}`}
                  onClick={() => setTaskViewMode('kanban')}
                >
                  Kanban
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={taskViewMode === 'prazos'}
                  className={`tab${taskViewMode === 'prazos' ? ' active' : ''}`}
                  onClick={() => setTaskViewMode('prazos')}
                >
                  Prazos
                </button>
              </div>
              {canManageTasks && plans.length > 0 ? (
                <button type="button" className="btn primary sm" onClick={openNewTaskModal}>
                  + Nova atividade
                </button>
              ) : null}
            </div>
          </div>

          <div className="filters-shell adtis-p360-mb">
            <div className="filters-grid">
              <label className="field">
                <span>Plano</span>
                <select value={selectedPlanId} onChange={(e) => setSelectedPlanId(e.target.value)}>
                  <option value="">Todos os planos</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Status da atividade</span>
                <select
                  value={taskFilterState}
                  onChange={(e) => setTaskFilterState(e.target.value as 'ALL' | TaskState)}
                >
                  <option value="ALL">Todos</option>
                  {(Object.keys(TASK_STATE_LABELS) as TaskState[]).map((st) => (
                    <option key={st} value={st}>
                      {TASK_STATE_LABELS[st]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Visibilidade</span>
                <select
                  value={taskFilterVisibility}
                  onChange={(e) =>
                    setTaskFilterVisibility(e.target.value as 'ALL' | 'INTERNAL' | 'ENTERPRISE')
                  }
                >
                  <option value="ALL">Todas</option>
                  <option value="ENTERPRISE">Visível à empresa</option>
                  <option value="INTERNAL">Somente equipe ADTIS</option>
                </select>
              </label>
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="empty">Nenhuma atividade encontrada para os filtros selecionados.</div>
          ) : null}

          {filteredTasks.length > 0 && taskViewMode === 'lista' ? (
            <div className="activity-list">
              {filteredTasks.map((task) => {
                const assigneeName = task.assigned_to
                  ? peopleById.get(task.assigned_to) ?? task.assigned_to
                  : 'Não atribuído';
                return (
                  <article key={task.id} className="activity-item">
                    <div className="activity-head">
                      <div>
                        <div className="tag-row">
                          <span className={taskBadgeClass(task.state)}>
                            {TASK_STATE_LABELS[task.state] ?? task.state}
                          </span>
                          <span className="badge b-muted">
                            {task.visibility === 'INTERNAL' ? 'Interna ADTIS' : 'Compartilhada'}
                          </span>
                          {task.requires_evidence ? (
                            <span className="badge b-amber">Exige evidência</span>
                          ) : null}
                          {task.overdue ? <span className="badge b-rose">Em atraso</span> : null}
                        </div>
                        <h4 className="adtis-p360-mt-xs">{task.title}</h4>
                        <div className="sub">
                          Plano: {task.planTitle} · Responsável: {assigneeName} · Prazo:{' '}
                          {task.due_at ? formatBrDate(task.due_at) : 'Sem prazo'}
                        </div>
                      </div>
                      <div className="action-row">
                        {canUploadEvidence ? (
                          <label className="btn ghost sm adtis-p360-upload-label">
                            {uploadingTaskId === task.id ? 'Enviando...' : 'Anexar evidência'}
                            <input
                              type="file"
                              accept="application/pdf,image/png,image/jpeg"
                              className="sr-only"
                              disabled={uploadingTaskId === task.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                e.target.value = '';
                                void handleUploadTaskEvidence(task.id, file);
                              }}
                            />
                          </label>
                        ) : null}
                        {canManageTasks ? (
                          <button
                            type="button"
                            className="btn primary sm"
                            onClick={() => {
                              setTransitionTaskTarget(task);
                              setNextTaskState(task.state === 'OPEN' ? 'DOING' : 'DONE');
                              setTaskTransitionReason('');
                              setTaskTransitionError(null);
                            }}
                          >
                            Alterar status
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {task.description ? <p className="adtis-p360-mt-xs">{task.description}</p> : null}
                    {task.evidence && task.evidence.length > 0 ? (
                      <div className="meta-row adtis-p360-mt-xs">
                        <span>Evidências:</span>
                        {task.evidence.map((ev) => (
                          <a
                            key={ev.id}
                            href={fileDownloadUrl(ev.id)}
                            target="_blank"
                            rel="noreferrer"
                            className="link-inline"
                          >
                            {ev.name}
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : null}

          {filteredTasks.length > 0 && taskViewMode === 'kanban' ? (
            <div className="kanban">
              {TASK_KANBAN_COLUMNS.map((colState) => {
                const colTasks = filteredTasks.filter((t) => t.state === colState);
                return (
                  <div key={colState} className="kanban-col">
                    <div className="kanban-head">
                      <strong>{TASK_STATE_LABELS[colState]}</strong>
                      <span className="badge b-muted">{colTasks.length}</span>
                    </div>
                    <div className="kanban-cards">
                      {colTasks.map((task) => (
                        <div key={task.id} className="kanban-card">
                          <strong>{task.title}</strong>
                          <div className="sub adtis-p360-mt-xs">
                            {task.due_at ? `Prazo: ${formatBrDate(task.due_at)}` : 'Sem prazo'}
                          </div>
                          {canManageTasks ? (
                            <button
                              type="button"
                              className="btn ghost sm adtis-p360-mt-xs"
                              onClick={() => {
                                setTransitionTaskTarget(task);
                                setNextTaskState(colState === 'DONE' ? 'REVIEW' : 'DONE');
                                setTaskTransitionReason('');
                                setTaskTransitionError(null);
                              }}
                            >
                              Mover
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {filteredTasks.length > 0 && taskViewMode === 'prazos' ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Atividade</th>
                    <th>Plano</th>
                    <th>Responsável</th>
                    <th>Prazo</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...filteredTasks]
                    .sort((a, b) =>
                      String(a.due_at ?? '9999').localeCompare(String(b.due_at ?? '9999')),
                    )
                    .map((task) => (
                      <tr key={task.id}>
                        <td>
                          <strong>{task.title}</strong>
                        </td>
                        <td>{task.planTitle}</td>
                        <td>
                          {task.assigned_to
                            ? peopleById.get(task.assigned_to) ?? task.assigned_to
                            : '—'}
                        </td>
                        <td>
                          {task.due_at ? formatBrDate(task.due_at) : 'Sem prazo'}{' '}
                          {task.overdue ? <span className="badge b-rose">Atrasada</span> : null}
                        </td>
                        <td>
                          <span className={taskBadgeClass(task.state)}>
                            {TASK_STATE_LABELS[task.state]}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Modal: New Plan */}
      {showNewPlanModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Novo plano">
          <div className="modal">
            <div className="modal-head">
              <h3>Novo plano de desenvolvimento</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowNewPlanModal(false)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleCreatePlan(e)}>
              {planFormError ? <div className="empty error adtis-p360-mb">{planFormError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Título do plano *</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newPlanTitle}
                  onChange={(e) => setNewPlanTitle(e.target.value)}
                  placeholder="Ex: Plano de estruturação comercial Q1"
                />
              </label>
              <label className="field adtis-p360-mb">
                <span>Rota DISEC de referência</span>
                <select value={newPlanRoute} onChange={(e) => setNewPlanRoute(e.target.value)}>
                  {DISEC_ROUTES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Justificativa / diretriz de abertura (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={newPlanReason}
                  onChange={(e) => setNewPlanReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowNewPlanModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={planSubmitting}>
                  {planSubmitting ? 'Criando...' : 'Criar plano'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Edit Plan Details */}
      {editingPlanDetails ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Editar plano">
          <div className="modal">
            <div className="modal-head">
              <h3>Objetivos e riscos: {editingPlanDetails.title}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setEditingPlanDetails(null)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleSavePlanDetails(e)}>
              {detailsError ? <div className="empty error adtis-p360-mb">{detailsError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Objetivos estratégicos</span>
                <textarea
                  rows={3}
                  value={planObjectives}
                  onChange={(e) => setPlanObjectives(e.target.value)}
                />
              </label>
              <label className="field adtis-p360-mb">
                <span>Riscos e mitigação</span>
                <textarea
                  rows={3}
                  value={planRisks}
                  onChange={(e) => setPlanRisks(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Próxima data prevista de reavaliação</span>
                <input
                  type="date"
                  value={planNextEval}
                  onChange={(e) => setPlanNextEval(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setEditingPlanDetails(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={detailsSubmitting}>
                  {detailsSubmitting ? 'Salvando...' : 'Salvar plano'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Plan Transition */}
      {transitionPlanTarget ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Encerrar plano">
          <div className="modal">
            <div className="modal-head">
              <h3>Atualizar estado do plano: {transitionPlanTarget.title}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setTransitionPlanTarget(null)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handlePlanTransition(e)}>
              {planTransitionError ? (
                <div className="empty error adtis-p360-mb">{planTransitionError}</div>
              ) : null}
              <label className="field adtis-p360-mb">
                <span>Novo estado</span>
                <select
                  value={nextPlanState}
                  onChange={(e) => setNextPlanState(e.target.value as PlanState)}
                >
                  <option value="COMPLETED">Concluído</option>
                  <option value="UNLINKED">Desvinculado</option>
                </select>
              </label>
              <label className="field">
                <span>Justificativa auditada (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={planTransitionReason}
                  onChange={(e) => setPlanTransitionReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setTransitionPlanTarget(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={planSubmitting}>
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: New Goal */}
      {showNewGoalModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Nova meta">
          <div className="modal">
            <div className="modal-head">
              <h3>Nova meta mensurável</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowNewGoalModal(false)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleCreateGoal(e)}>
              {goalError ? <div className="empty error adtis-p360-mb">{goalError}</div> : null}
              <div className="form-grid">
                <label className="field form-span-2">
                  <span>Título da meta *</span>
                  <input
                    type="text"
                    required
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Indicador *</span>
                  <input
                    type="text"
                    required
                    value={goalIndicator}
                    onChange={(e) => setGoalIndicator(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Unidade</span>
                  <input type="text" value={goalUnit} onChange={(e) => setGoalUnit(e.target.value)} />
                </label>
                <label className="field">
                  <span>Linha de base</span>
                  <input
                    type="number"
                    step="any"
                    value={goalBaseline}
                    onChange={(e) => setGoalBaseline(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Alvo (meta)</span>
                  <input
                    type="number"
                    step="any"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Prazo alvo</span>
                  <input type="date" value={goalDueAt} onChange={(e) => setGoalDueAt(e.target.value)} />
                </label>
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowNewGoalModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={goalSubmitting}>
                  {goalSubmitting ? 'Salvando...' : 'Criar meta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Update Goal */}
      {editingGoal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Atualizar meta">
          <div className="modal">
            <div className="modal-head">
              <h3>Atualizar medição: {editingGoal.title}</h3>
              <button type="button" className="btn ghost sm" onClick={() => setEditingGoal(null)}>
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleUpdateGoal(e)}>
              {goalEditError ? <div className="empty error adtis-p360-mb">{goalEditError}</div> : null}
              <label className="field adtis-p360-mb">
                <span>Valor atual ({editingGoal.unit}) *</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={goalEditValue}
                  onChange={(e) => setGoalEditValue(e.target.value)}
                />
              </label>
              <label className="field adtis-p360-mb">
                <span>Status da meta</span>
                <select
                  value={goalEditState}
                  onChange={(e) => setGoalEditState(e.target.value as GoalState)}
                >
                  <option value="ACTIVE">Em andamento</option>
                  <option value="COMPLETED">Atingida</option>
                  <option value="CANCELLED">Cancelada</option>
                </select>
              </label>
              <label className="field">
                <span>Justificativa da medição (mín. 8 caracteres) *</span>
                <textarea
                  required
                  minLength={8}
                  rows={2}
                  value={goalEditReason}
                  onChange={(e) => setGoalEditReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button type="button" className="btn ghost" onClick={() => setEditingGoal(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={goalSubmitting}>
                  Registrar medição
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: New Task */}
      {showNewTaskModal ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Nova atividade">
          <div className="modal">
            <div className="modal-head">
              <h3>Nova atividade no plano</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setShowNewTaskModal(false)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleCreateTask(e)}>
              {taskFormError ? <div className="empty error adtis-p360-mb">{taskFormError}</div> : null}
              <div className="form-grid">
                <label className="field form-span-2">
                  <span>Plano vinculado *</span>
                  <select value={taskPlanId} onChange={(e) => setTaskPlanId(e.target.value)}>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field form-span-2">
                  <span>Título da atividade *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                </label>
                <label className="field form-span-2">
                  <span>Descrição / critério de aceite</span>
                  <textarea
                    rows={2}
                    value={taskDescription}
                    onChange={(e) => setTaskDescription(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Responsável *</span>
                  <select
                    required
                    value={taskAssignedTo}
                    onChange={(e) => setTaskAssignedTo(e.target.value)}
                  >
                    <option value="">Selecione...</option>
                    {detail.people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Prazo</span>
                  <input
                    type="date"
                    value={taskDueAt}
                    onChange={(e) => setTaskDueAt(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Visibilidade</span>
                  <select
                    value={taskVisibility}
                    onChange={(e) => setTaskVisibility(e.target.value as 'INTERNAL' | 'ENTERPRISE')}
                  >
                    <option value="ENTERPRISE">Compartilhada com a empresa</option>
                    <option value="INTERNAL">Interna ADTIS</option>
                  </select>
                </label>
                <label className="field adtis-p360-checkbox-row">
                  <input
                    type="checkbox"
                    checked={taskRequiresEvidence}
                    onChange={(e) => setTaskRequiresEvidence(e.target.checked)}
                  />
                  <span>Exige upload de evidência antes de concluir</span>
                </label>
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setShowNewTaskModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={taskSubmitting}>
                  {taskSubmitting ? 'Criando...' : 'Criar atividade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Task State Transition */}
      {transitionTaskTarget ? (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Alterar atividade">
          <div className="modal">
            <div className="modal-head">
              <h3>Atualizar status: {transitionTaskTarget.title}</h3>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setTransitionTaskTarget(null)}
              >
                Fechar
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleTaskTransition(e)}>
              {taskTransitionError ? (
                <div className="empty error adtis-p360-mb">{taskTransitionError}</div>
              ) : null}
              <label className="field adtis-p360-mb">
                <span>Novo status</span>
                <select
                  value={nextTaskState}
                  onChange={(e) => setNextTaskState(e.target.value as TaskState)}
                >
                  {(Object.keys(TASK_STATE_LABELS) as TaskState[]).map((st) => (
                    <option key={st} value={st}>
                      {TASK_STATE_LABELS[st]}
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
                  value={taskTransitionReason}
                  onChange={(e) => setTaskTransitionReason(e.target.value)}
                />
              </label>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setTransitionTaskTarget(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn primary" disabled={taskSubmitting}>
                  Confirmar status
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
