import { ApiClientError, requestJson } from '../../services/apiClient';
import type { ApiListResponse } from '../../types/service';
import type {
  CompanyEngagementMetrics,
  CompanyMessageRecord,
  CompanyPerson,
  CompanyProfileResponse,
  DocumentState,
  GoalState,
  InsightsResponse,
  InteractionKind,
  MeetingState,
  MentorRecord,
  NotificationItem,
  OpportunitiesPageResponse,
  OpportunityCategory,
  OpportunityReferencesResponse,
  OpportunityStage,
  PartnerDirectoryResponse,
  PlanState,
  PublishedEvaluationRow,
  RankingPositionHistoryItem,
  RecordPriority,
  ReferenceKind,
  StartupApiRecord,
  StrategicAssessment,
  StrategicIntelligenceResponse,
  StrategicKind,
  StrategicState,
  TaskState,
  WorkflowDocumentRecord,
  WorkflowPlanRecord,
  WorkflowTimelineEvent,
} from './types';

const ACCOUNT_TAB_KEY = 'adtis-account-tab-v1';
const ACCOUNT_SLOT_PATTERN = /^[a-f0-9]{32}$/;

export function getSelectedAccountSlot(): string {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
    return 'legacy';
  }
  const slot = window.sessionStorage.getItem(ACCOUNT_TAB_KEY);
  if (slot && (slot === 'legacy' || ACCOUNT_SLOT_PATTERN.test(slot))) {
    return slot;
  }
  return 'legacy';
}

export function fileDownloadUrl(fileId: string): string {
  return `/api/files/${encodeURIComponent(fileId)}?account=${encodeURIComponent(getSelectedAccountSlot())}`;
}

export async function optionalRequest<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  try {
    return await requestJson<T>(path, signal ? { signal } : {});
  } catch (error: unknown) {
    if (error instanceof ApiClientError && (error.status === 403 || error.status === 404)) {
      return null;
    }
    throw error;
  }
}

export async function fetchStartups(signal?: AbortSignal): Promise<readonly StartupApiRecord[]> {
  const res = await requestJson<ApiListResponse<StartupApiRecord>>(
    '/api/startups',
    signal ? { signal } : {},
  );
  return Array.isArray(res.items) ? res.items : [];
}

export async function fetchCompanyProfile(
  startupId: string,
  signal?: AbortSignal,
): Promise<CompanyProfileResponse | null> {
  return optionalRequest<CompanyProfileResponse>(
    `/api/enterprise/startups/${encodeURIComponent(startupId)}/profile`,
    signal,
  );
}

export async function patchCompanyProfile(
  startupId: string,
  patch: Readonly<Record<string, unknown>>,
  revision: number,
): Promise<{ readonly id: string; readonly revision: number }> {
  return requestJson(`/api/enterprise/startups/${encodeURIComponent(startupId)}/profile`, {
    method: 'POST',
    body: { patch, revision },
  });
}

export async function fetchCompanyPeople(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly CompanyPerson[]> {
  const res = await optionalRequest<ApiListResponse<CompanyPerson>>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/people`,
    signal,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function fetchIntelligenceOwners(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly CompanyPerson[]> {
  const res = await optionalRequest<ApiListResponse<CompanyPerson>>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/intelligence-owners`,
    signal,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function reauthenticatePassword(password: string): Promise<void> {
  await requestJson('/api/auth/reauthenticate', {
    method: 'POST',
    body: { password },
  });
}

export async function transferCompanyOwner(
  startupId: string,
  userId: string,
  reason: string,
): Promise<{ readonly id: string }> {
  return requestJson(`/api/identity/startups/${encodeURIComponent(startupId)}/portfolio`, {
    method: 'POST',
    body: { userId, reason },
  });
}

export async function fetchPublishedEvaluations(
  analysisId: string,
  signal?: AbortSignal,
): Promise<readonly PublishedEvaluationRow[]> {
  const res = await optionalRequest<ApiListResponse<PublishedEvaluationRow>>(
    `/api/disec/analyses/${encodeURIComponent(analysisId)}`,
    signal,
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function fetchRankingPositionHistory(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly RankingPositionHistoryItem[] | null> {
  const res = await optionalRequest<ApiListResponse<RankingPositionHistoryItem>>(
    `/api/v2/ranking/history?startupId=${encodeURIComponent(startupId)}`,
    signal,
  );
  return res ? (Array.isArray(res.items) ? res.items : []) : null;
}

export async function fetchCompanyIntelligence(
  startupId: string,
  params: { readonly query?: string; readonly kind?: '' | StrategicKind; readonly cursor?: string | null } = {},
  signal?: AbortSignal,
): Promise<StrategicIntelligenceResponse | null> {
  const qs = new URLSearchParams();
  if (params.query) qs.set('query', params.query);
  if (params.kind) qs.set('kind', params.kind);
  if (params.cursor) qs.set('cursor', params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return optionalRequest<StrategicIntelligenceResponse>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/intelligence${suffix}`,
    signal,
  );
}

export async function saveStrategicRecord(
  startupId: string,
  recordId: string | null,
  body: {
    readonly kind: StrategicKind;
    readonly category: string;
    readonly title: string;
    readonly description?: string;
    readonly source: string;
    readonly priority: RecordPriority;
    readonly state: StrategicState;
    readonly assessment: StrategicAssessment;
    readonly dueOn?: string;
    readonly ownerId?: string;
    readonly opportunityId?: string;
    readonly evidenceId?: string;
    readonly trlLevel?: number;
    readonly methodVersion?: string;
    readonly result?: string;
    readonly partnerContact?: string;
    readonly partnerInterest?: string;
    readonly partnerCompetencies?: string;
    readonly revision?: number;
    readonly reason?: string;
  },
): Promise<unknown> {
  const path =
    `/api/workflow/startups/${encodeURIComponent(startupId)}/intelligence` +
    (recordId ? `/${encodeURIComponent(recordId)}` : '');
  return requestJson(path, { method: 'POST', body });
}

export async function fetchCompanyInsights(
  startupId: string,
  signal?: AbortSignal,
): Promise<InsightsResponse | null> {
  return optionalRequest<InsightsResponse>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/insights`,
    signal,
  );
}

export async function fetchPartnerDirectory(
  params: { readonly query?: string; readonly cursor?: string | null } = {},
  signal?: AbortSignal,
): Promise<PartnerDirectoryResponse | null> {
  const qs = new URLSearchParams();
  if (params.query) qs.set('query', params.query);
  if (params.cursor) qs.set('cursor', params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return optionalRequest<PartnerDirectoryResponse>(`/api/workflow/partners${suffix}`, signal);
}

export async function savePartnerDirectoryItem(
  partnerId: string | null,
  body: {
    readonly name: string;
    readonly legalId?: string;
    readonly category: string;
    readonly tags?: readonly string[];
    readonly profile?: Readonly<Record<string, string>>;
    readonly privateContact?: string;
    readonly active?: boolean;
    readonly revision?: number;
    readonly reason?: string;
  },
): Promise<unknown> {
  const path = '/api/workflow/partners' + (partnerId ? `/${encodeURIComponent(partnerId)}` : '');
  return requestJson(path, { method: 'POST', body });
}

export async function linkStrategicPartner(
  startupId: string,
  recordId: string,
  body: { readonly partnerId: string | null; readonly revision: number; readonly reason: string },
): Promise<unknown> {
  return requestJson(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/intelligence/${encodeURIComponent(recordId)}/partner`,
    { method: 'POST', body },
  );
}

export async function fetchCompanyOpportunities(
  startupId: string,
  params: {
    readonly query?: string;
    readonly stage?: '' | OpportunityStage;
    readonly category?: '' | OpportunityCategory;
    readonly priority?: '' | RecordPriority;
    readonly cursor?: string | null;
  } = {},
  signal?: AbortSignal,
): Promise<OpportunitiesPageResponse | null> {
  const qs = new URLSearchParams();
  if (params.query) qs.set('query', params.query);
  if (params.stage) qs.set('stage', params.stage);
  if (params.category) qs.set('category', params.category);
  if (params.priority) qs.set('priority', params.priority);
  if (params.cursor) qs.set('cursor', params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return optionalRequest<OpportunitiesPageResponse>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/opportunities${suffix}`,
    signal,
  );
}

export async function createOpportunity(
  startupId: string,
  body: {
    readonly title: string;
    readonly partner?: string;
    readonly description?: string;
    readonly dueOn?: string;
    readonly category?: OpportunityCategory;
    readonly priority?: RecordPriority;
    readonly ownerId?: string;
    readonly objective?: string;
    readonly nextAction?: string;
    readonly result?: string;
  },
): Promise<unknown> {
  return requestJson(`/api/workflow/startups/${encodeURIComponent(startupId)}/opportunities`, {
    method: 'POST',
    body,
  });
}

export async function updateOpportunityDetails(
  startupId: string,
  opportunityId: string,
  body: {
    readonly title: string;
    readonly partner?: string;
    readonly description?: string;
    readonly category: OpportunityCategory | string;
    readonly priority: RecordPriority;
    readonly dueOn?: string;
    readonly ownerId?: string;
    readonly objective?: string;
    readonly nextAction?: string;
    readonly result?: string;
    readonly revision: number;
    readonly reason: string;
  },
): Promise<unknown> {
  return requestJson(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/opportunities/${encodeURIComponent(opportunityId)}/details`,
    { method: 'POST', body },
  );
}

export async function changeOpportunityStage(
  startupId: string,
  opportunityId: string,
  body: { readonly stage: OpportunityStage; readonly revision: number; readonly reason: string },
): Promise<unknown> {
  return requestJson(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/opportunities/${encodeURIComponent(opportunityId)}/state`,
    { method: 'POST', body },
  );
}

export async function fetchOpportunityReferences(
  startupId: string,
  opportunityId: string,
  params: { readonly kind?: '' | ReferenceKind; readonly query?: string } = {},
  signal?: AbortSignal,
): Promise<OpportunityReferencesResponse> {
  const qs = new URLSearchParams();
  if (params.kind) qs.set('kind', params.kind);
  if (params.query) qs.set('query', params.query);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson<OpportunityReferencesResponse>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/opportunities/${encodeURIComponent(opportunityId)}/references${suffix}`,
    signal ? { signal } : {},
  );
}

export async function mutateOpportunityReference(
  startupId: string,
  opportunityId: string,
  body: {
    readonly kind: ReferenceKind;
    readonly referenceId: string;
    readonly action: 'LINK' | 'UNLINK';
    readonly revision: number;
    readonly reason: string;
  },
): Promise<unknown> {
  return requestJson(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/opportunities/${encodeURIComponent(opportunityId)}/references`,
    { method: 'POST', body },
  );
}

export async function fetchCompanyPlans(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly WorkflowPlanRecord[] | null> {
  const res = await optionalRequest<ApiListResponse<WorkflowPlanRecord>>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/plans`,
    signal,
  );
  return res ? (Array.isArray(res.items) ? res.items : []) : null;
}

export async function createDevelopmentPlan(
  startupId: string,
  body: { readonly title: string; readonly route: string; readonly reason: string },
): Promise<unknown> {
  return requestJson(`/api/workflow/startups/${encodeURIComponent(startupId)}/plans`, {
    method: 'POST',
    body,
  });
}

export async function updatePlanDetails(
  planId: string,
  body: {
    readonly revision: number;
    readonly objectives: string;
    readonly risks: string;
    readonly nextEvaluationAt: string | null;
  },
): Promise<unknown> {
  return requestJson(`/api/development/plans/${encodeURIComponent(planId)}/details`, {
    method: 'POST',
    body,
  });
}

export async function transitionPlanState(
  planId: string,
  body: { readonly state: PlanState; readonly revision: number; readonly reason: string },
): Promise<unknown> {
  return requestJson(`/api/workflow/plans/${encodeURIComponent(planId)}/transition`, {
    method: 'POST',
    body,
  });
}

export async function createPlanGoal(
  planId: string,
  body: {
    readonly title: string;
    readonly indicator: string;
    readonly unit: string;
    readonly baseline: number;
    readonly target: number;
    readonly dueAt: string | null;
  },
): Promise<unknown> {
  return requestJson(`/api/development/plans/${encodeURIComponent(planId)}/goals`, {
    method: 'POST',
    body,
  });
}

export async function updatePlanGoal(
  goalId: string,
  body: {
    readonly value: number;
    readonly state: GoalState;
    readonly revision: number;
    readonly reason: string;
  },
): Promise<unknown> {
  return requestJson(`/api/development/goals/${encodeURIComponent(goalId)}/update`, {
    method: 'POST',
    body,
  });
}

export async function createPlanTask(
  planId: string,
  body: {
    readonly title: string;
    readonly description: string;
    readonly assignedTo: string;
    readonly dueAt: string | null;
    readonly visibility: 'INTERNAL' | 'ENTERPRISE';
    readonly requiresEvidence: boolean;
  },
): Promise<unknown> {
  return requestJson(`/api/workflow/plans/${encodeURIComponent(planId)}/tasks`, {
    method: 'POST',
    body,
  });
}

export async function transitionTaskState(
  taskId: string,
  body: { readonly state: TaskState; readonly revision: number; readonly reason: string },
): Promise<unknown> {
  return requestJson(`/api/workflow/tasks/${encodeURIComponent(taskId)}/transition`, {
    method: 'POST',
    body,
  });
}

export async function fetchCompanyDocuments(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly WorkflowDocumentRecord[] | null> {
  const res = await optionalRequest<ApiListResponse<WorkflowDocumentRecord>>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/documents`,
    signal,
  );
  return res ? (Array.isArray(res.items) ? res.items : []) : null;
}

export async function requestCompanyDocument(
  startupId: string,
  body: {
    readonly title: string;
    readonly reason: string;
    readonly dueAt: string | null;
    readonly analysisId?: string | null;
  },
): Promise<unknown> {
  return requestJson(`/api/workflow/startups/${encodeURIComponent(startupId)}/documents`, {
    method: 'POST',
    body,
  });
}

export async function transitionDocumentState(
  documentId: string,
  body: {
    readonly state: DocumentState;
    readonly revision: number;
    readonly reason: string;
    readonly validUntil?: string | null;
  },
): Promise<unknown> {
  return requestJson(`/api/workflow/documents/${encodeURIComponent(documentId)}/transition`, {
    method: 'POST',
    body,
  });
}

export async function renewCompanyDocument(
  documentId: string,
  body: { readonly revision: number; readonly reason: string; readonly dueAt: string | null },
): Promise<unknown> {
  return requestJson(`/api/workflow/documents/${encodeURIComponent(documentId)}/renew`, {
    method: 'POST',
    body,
  });
}

export async function uploadEvidenceFile(
  file: File,
  link: { readonly taskId?: string; readonly documentId?: string },
): Promise<unknown> {
  const targets = [link.taskId, link.documentId].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0,
  );
  if (targets.length !== 1) {
    throw new ApiClientError('Informe exatamente um destino válido para o anexo.', 422, 'INVALID_FILE');
  }
  if (!file.size || file.size > 10 * 1024 * 1024) {
    throw new ApiClientError('Selecione um arquivo de até 10 MB.', 422, 'INVALID_FILE_SIZE');
  }
  if (!['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)) {
    throw new ApiClientError('Selecione um arquivo PDF, PNG ou JPEG.', 422, 'INVALID_FILE');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return requestJson('/api/files', {
    method: 'POST',
    body: {
      ...(link.taskId ? { taskId: link.taskId } : { documentId: link.documentId }),
      name: file.name,
      mime: file.type,
      data: btoa(binary),
    },
  });
}

export async function fetchMentors(signal?: AbortSignal): Promise<readonly MentorRecord[]> {
  const res = await optionalRequest<ApiListResponse<MentorRecord>>(
    '/api/development/mentors',
    signal,
  );
  return Array.isArray(res?.items) ? res.items.filter((m) => m.active !== false) : [];
}

export async function schedulePlanMeeting(
  planId: string,
  body: {
    readonly title: string;
    readonly startsAt: string;
    readonly endsAt: string;
    readonly objectives: string;
    readonly participants: string;
    readonly mentorId?: string;
  },
): Promise<unknown> {
  return requestJson(`/api/development/plans/${encodeURIComponent(planId)}/meetings`, {
    method: 'POST',
    body,
  });
}

export async function updateMeetingRecord(
  meetingId: string,
  body: {
    readonly state: MeetingState;
    readonly revision: number;
    readonly minutes: string;
    readonly recommendations: string;
    readonly deliverables: string;
  },
): Promise<unknown> {
  return requestJson(`/api/development/meetings/${encodeURIComponent(meetingId)}/update`, {
    method: 'POST',
    body,
  });
}

export async function fetchCompanyTimeline(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly WorkflowTimelineEvent[] | null> {
  const res = await optionalRequest<ApiListResponse<WorkflowTimelineEvent>>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/timeline`,
    signal,
  );
  return res ? (Array.isArray(res.items) ? res.items : []) : null;
}

export async function fetchCompanyMessages(
  startupId: string,
  signal?: AbortSignal,
): Promise<readonly CompanyMessageRecord[] | null> {
  const res = await optionalRequest<ApiListResponse<CompanyMessageRecord>>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/messages`,
    signal,
  );
  return res ? (Array.isArray(res.items) ? res.items : []) : null;
}

export async function postCompanyMessage(startupId: string, body: string): Promise<unknown> {
  return requestJson(`/api/workflow/startups/${encodeURIComponent(startupId)}/messages`, {
    method: 'POST',
    body: { body },
  });
}

export async function postPlanInteraction(
  planId: string,
  body: { readonly kind: InteractionKind; readonly body: string; readonly visibility: 'INTERNAL' },
): Promise<unknown> {
  return requestJson(`/api/workflow/plans/${encodeURIComponent(planId)}/interactions`, {
    method: 'POST',
    body,
  });
}

export async function fetchCompanyEngagement(
  startupId: string,
  signal?: AbortSignal,
): Promise<CompanyEngagementMetrics | null> {
  return optionalRequest<CompanyEngagementMetrics>(
    `/api/workflow/startups/${encodeURIComponent(startupId)}/engagement`,
    signal,
  );
}

export async function fetchNotifications(
  cursor?: string | null,
  signal?: AbortSignal,
): Promise<{ readonly items: readonly NotificationItem[]; readonly nextCursor?: string | null }> {
  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return requestJson(`/api/notifications${suffix}`, signal ? { signal } : {});
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await requestJson(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
    body: {},
  });
}
