import type {
  CompanyPendingItem,
  DisecPillarNotes,
  DisecPublishedResult,
  DisecRouteName,
  VerticalCode,
} from '../../types/company';

export type PortfolioVerticalCode = VerticalCode | 'V0';

export type PortfolioDisplayMode = 'table' | 'cards';

export type PortfolioTabId =
  | 'resumo'
  | 'inteligencia'
  | 'comparativo'
  | 'evidencias'
  | 'mensagens'
  | 'gestao'
  | 'plano'
  | 'historico'
  | 'avaliacoes'
  | 'jornada'
  | 'documentos'
  | 'relacionamento'
  | 'engajamento'
  | 'projetos'
  | 'pendencias'
  | 'anotacoes'
  | 'relatorios';

export type PortfolioTabGroupName =
  | 'Visão 360°'
  | 'Diagnóstico'
  | 'Execução'
  | 'Relacionamento'
  | 'Governança';

export type OpportunityStage =
  | 'IDENTIFIED'
  | 'CONTACT'
  | 'NEGOTIATION'
  | 'WON'
  | 'LOST';

export type OpportunityCategory =
  | 'UNCLASSIFIED'
  | 'PILOT'
  | 'PARTNERSHIP'
  | 'FUNDING'
  | 'MARKET'
  | 'TECHNICAL_SUPPORT'
  | 'OTHER';

export type RecordPriority = 'LOW' | 'NORMAL' | 'HIGH';

export type StrategicKind = 'NEED' | 'POTENTIAL' | 'PARTNER' | 'TRL';

export type StrategicState =
  | 'OPEN'
  | 'CONTACT'
  | 'NEGOTIATION'
  | 'FORMALIZED'
  | 'RESOLVED'
  | 'CLOSED';

export type StrategicAssessment = 'DECLARED' | 'ANALYZED' | 'VALIDATED';

export type PlanState = 'ACTIVE' | 'COMPLETED' | 'UNLINKED';

export type TaskState =
  | 'OPEN'
  | 'DOING'
  | 'WAITING_EVIDENCE'
  | 'REVIEW'
  | 'DONE'
  | 'CANCELLED';

export type DocumentState =
  | 'REQUESTED'
  | 'SENT'
  | 'REVIEWING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CORRECTION'
  | 'UNLINKED';

export type GoalState = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export type MeetingState = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

export type InteractionKind = 'NOTE' | 'RECOMMENDATION' | 'REFERRAL' | 'MEETING';

export type ReferenceKind = 'INSTITUTION' | 'DOCUMENT' | 'REFERRAL';

export interface StartupApiRecord {
  readonly id: string;
  readonly name: string;
  readonly sector?: string | null;
  readonly city?: string | null;
  readonly vertical?: string | null;
  readonly verticalCode?: string | null;
  readonly profile?: { readonly vertical?: string | null } | null;
  readonly state?: string | null;
  readonly currentAnalysisState?: string | null;
  readonly analysisId?: string | null;
  readonly responsible?: string | null;
  readonly createdAt?: string | null;
  readonly created_at?: string | null;
  readonly campaignOrigin?: string | null;
  readonly activePlans?: number | null;
  readonly pendingItems?: readonly (CompanyPendingItem & {
    readonly label?: string;
    readonly responsible?: string | null;
    readonly dueAt?: string | null;
    readonly blocking?: boolean;
  })[];
  readonly disecPublished?: DisecPublishedResult & {
    readonly methodVersion?: number | null;
    readonly result?: DisecPublishedResult['result'] & {
      readonly explanation?: string | null;
    };
  } | null;
  readonly disecApproved?: DisecPublishedResult & {
    readonly methodVersion?: number | null;
    readonly result?: {
      readonly final?: number | null;
      readonly route?: string | null;
      readonly status?: string | null;
      readonly notes?: DisecPillarNotes | null;
    } | null;
  } | null;
}

export interface PortfolioCompanyRow {
  readonly id: string;
  readonly name: string;
  readonly sector: string;
  readonly city: string;
  readonly vertical: PortfolioVerticalCode;
  readonly state: string | null;
  readonly evalStatusLabel: string;
  readonly operationalStatusLabel: string;
  readonly analysisId: string | null;
  readonly responsible: string;
  readonly createdAt: string;
  readonly origin: string;
  readonly activePlans: number;
  readonly pendingCount: number;
  readonly criticalPendingCount: number;
  readonly publishedScore: number | null;
  readonly publishedRoute: DisecRouteName | 'Sem classificação';
  readonly publishedAt: string | null;
  readonly methodVersion: number | null;
  readonly evaluationId: string | null;
  readonly pillars: DisecPillarNotes | null;
  readonly explanation: string | null;
  readonly pendingItems: readonly {
    readonly id: string;
    readonly title: string;
    readonly type: string;
    readonly priority: 'Alta' | 'Média';
    readonly owner: string;
    readonly due: string;
    readonly blocking: boolean;
  }[];
}

export interface PortfolioFilters {
  readonly q: string;
  readonly vertical: 'all' | PortfolioVerticalCode;
  readonly classification: 'all' | DisecRouteName | 'Sem classificação';
  readonly operationalStatus: string;
  readonly analyst: string;
  readonly attention: 'all' | 'pending' | 'critical' | 'noeval' | 'activePlans';
  readonly sort: 'name' | 'score' | 'pending' | 'newest';
}

export interface PortfolioSummaryStats {
  readonly total: number;
  readonly published: number;
  readonly unpublished: number;
  readonly withActivePlans: number;
  readonly withPending: number;
  readonly criticalPending: number;
  readonly unassigned: number;
  readonly byClassification: Readonly<Record<DisecRouteName | 'Sem classificação', number>>;
  readonly byVertical: Readonly<Record<PortfolioVerticalCode, number>>;
}

export interface CompanyProfileFieldAccess {
  readonly read?: boolean;
  readonly write?: boolean;
}

export interface CompanyProfileHistoryEntry {
  readonly id: string;
  readonly created_at: string;
  readonly actor_id?: string | null;
  readonly fields?: readonly string[];
}

export interface CompanyProfileResponse {
  readonly startupId?: string;
  readonly revision: number;
  readonly identity?: {
    readonly type?: string | null;
    readonly document?: string | null;
  } | null;
  readonly data?: Readonly<Record<string, unknown>> | null;
  readonly fields?: Readonly<Record<string, CompanyProfileFieldAccess>> | null;
  readonly history?: readonly CompanyProfileHistoryEntry[];
}

export interface CompanyPerson {
  readonly id: string;
  readonly name: string;
  readonly role?: string | null;
  readonly active?: boolean;
}

export interface PublishedEvaluationRow {
  readonly id: string;
  readonly published_at: string | null;
  readonly approved_at?: string | null;
  readonly method_version: number;
  readonly evaluator_name?: string | null;
  readonly approver_name?: string | null;
  readonly method?: {
    readonly weights?: DisecPillarNotes;
    readonly criteria?: readonly {
      readonly id: string;
      readonly name: string;
      readonly pillar: 'maturity' | 'alignment' | 'readiness' | string;
      readonly weight: number;
    }[];
  } | null;
  readonly payload?: {
    readonly scores?: readonly {
      readonly id: string;
      readonly value: number | null;
      readonly justification?: string | null;
      readonly evidence?: string | null;
    }[];
  } | null;
  readonly result?: {
    readonly complete?: boolean;
    readonly final?: number | null;
    readonly status?: string | null;
    readonly explanation?: string | null;
    readonly notes?: DisecPillarNotes | null;
  } | null;
}

export interface RankingPositionHistoryItem {
  readonly evaluationId?: string;
  readonly date: string;
  readonly methodVersion: number;
  readonly position: number;
  readonly score: number;
}

export interface StrategicHistoryItem {
  readonly at: string;
  readonly actor: string;
  readonly reason: string;
  readonly before?: Readonly<Record<string, unknown>> | null;
  readonly after?: Readonly<Record<string, unknown>> | null;
}

export interface StrategicRecord {
  readonly id: string;
  readonly kind: StrategicKind;
  readonly category: string;
  readonly title: string;
  readonly description?: string | null;
  readonly source: string;
  readonly priority: RecordPriority;
  readonly state: StrategicState;
  readonly assessment: StrategicAssessment;
  readonly due_on?: string | null;
  readonly owner_id?: string | null;
  readonly owner_name?: string | null;
  readonly opportunity_id?: string | null;
  readonly evidence_id?: string | null;
  readonly trl_level?: number | null;
  readonly method_version?: string | null;
  readonly result?: string | null;
  readonly partner_contact?: string | null;
  readonly partner_interest?: string | null;
  readonly partner_competencies?: string | null;
  readonly revision: number;
  readonly created_at?: string | null;
  readonly updated_at?: string | null;
  readonly history?: readonly StrategicHistoryItem[];
}

export interface StrategicIntelligenceResponse {
  readonly items: readonly StrategicRecord[];
  readonly nextCursor?: string | null;
  readonly filteredCount?: number;
  readonly declaredNeed?: string | null;
  readonly metrics?: {
    readonly openNeeds?: number;
    readonly resolvedNeeds?: number;
    readonly formalizedPartners?: number;
  } | null;
  readonly trl?: {
    readonly level: number;
    readonly source: string;
    readonly version: string;
  } | null;
  readonly timeline?: readonly {
    readonly title: string;
    readonly reason: string;
    readonly actor_id: string;
    readonly created_at: string;
  }[];
}

export interface InsightsResponse {
  readonly asOf: string;
  readonly matchCount: number;
  readonly matches: readonly {
    readonly id?: string;
    readonly name: string;
    readonly criteria: readonly string[];
    readonly linked: boolean;
    readonly needs?: readonly { readonly title: string }[];
    readonly potentials?: readonly { readonly title: string }[];
    readonly dimensions?: Readonly<Record<string, string>>;
  }[];
  readonly trlHistory: readonly {
    readonly trl_level: number;
    readonly effective_assessment: string;
    readonly method_version: string;
    readonly updated_at: string;
    readonly source: string;
  }[];
  readonly trlEvents: readonly {
    readonly at: string;
    readonly level: number;
    readonly assessment: string;
    readonly method_version: string;
    readonly delta?: number | null;
    readonly reason: string;
  }[];
  readonly publication?: { readonly route?: string | null } | null;
  readonly recommendations: readonly {
    readonly reason: string;
    readonly nextAction: string;
  }[];
  readonly linkedPartners?: readonly {
    readonly recordId: string;
    readonly partnerId: string;
    readonly name: string;
    readonly active: boolean;
  }[];
  readonly context?: Readonly<Record<string, number | null>>;
}

export interface PartnerDirectoryItem {
  readonly id: string;
  readonly name: string;
  readonly legal_id?: string | null;
  readonly category: string;
  readonly tags?: readonly string[];
  readonly profile?: Readonly<Record<string, string>>;
  readonly private_contact?: string | null;
  readonly active: boolean;
  readonly revision: number;
  readonly legalIdValid?: boolean;
  readonly possibleDuplicate?: boolean;
  readonly history?: readonly {
    readonly at: string;
    readonly actor_id: string;
    readonly reason: string;
  }[];
}

export interface PartnerDirectoryResponse {
  readonly items: readonly PartnerDirectoryItem[];
  readonly count: number;
  readonly nextCursor?: string | null;
  readonly canManage?: boolean;
}

export interface OpportunityTransitionEvent {
  readonly before: OpportunityStage;
  readonly after: OpportunityStage;
  readonly reason: string;
  readonly at?: string | null;
  readonly actor_name?: string | null;
}

export interface OpportunityRecord {
  readonly id: string;
  readonly title: string;
  readonly partner?: string | null;
  readonly description?: string | null;
  readonly stage: OpportunityStage;
  readonly category?: OpportunityCategory | string;
  readonly priority?: RecordPriority;
  readonly dueOn?: string | null;
  readonly due_on?: string | null;
  readonly ownerId?: string | null;
  readonly ownerName?: string | null;
  readonly objective?: string | null;
  readonly nextAction?: string | null;
  readonly result?: string | null;
  readonly revision: number;
  readonly created_at?: string | null;
  readonly history?: readonly OpportunityTransitionEvent[];
}

export interface OpportunityMetrics {
  readonly total: number;
  readonly identified: number;
  readonly contact: number;
  readonly negotiation: number;
  readonly won: number;
  readonly lost: number;
  readonly overdue?: number;
  readonly highPriority?: number;
  readonly withoutDeadline?: number;
}

export interface OpportunitiesPageResponse {
  readonly items: readonly OpportunityRecord[];
  readonly nextCursor?: string | null;
  readonly filteredCount?: number;
  readonly metrics?: OpportunityMetrics | null;
}

export interface OpportunityReferencesResponse {
  readonly revision: number;
  readonly canReadDocuments?: boolean;
  readonly links: readonly {
    readonly kind: ReferenceKind;
    readonly referenceId: string;
    readonly title: string;
    readonly active: boolean;
    readonly valid: boolean;
    readonly link_reason: string;
    readonly unlink_reason?: string | null;
  }[];
  readonly strategicRecords: readonly {
    readonly id?: string;
    readonly title: string;
    readonly kind: string;
    readonly state: string;
  }[];
  readonly choices?: readonly {
    readonly id: string;
    readonly title: string;
  }[];
  readonly moreChoices?: boolean;
}

export interface EvidenceFileSummary {
  readonly id: string;
  readonly name: string;
  readonly mime?: string;
  readonly size?: number;
  readonly created_at?: string;
}

export interface WorkflowTaskRecord {
  readonly id: string;
  readonly plan_id?: string;
  readonly title: string;
  readonly description?: string | null;
  readonly assigned_to?: string | null;
  readonly due_at?: string | null;
  readonly state: TaskState;
  readonly revision: number;
  readonly visibility?: 'INTERNAL' | 'ENTERPRISE';
  readonly requires_evidence?: boolean;
  readonly overdue?: boolean;
  readonly created_at?: string | null;
  readonly evidence?: readonly EvidenceFileSummary[];
}

export interface WorkflowGoalRecord {
  readonly id: string;
  readonly plan_id?: string;
  readonly title: string;
  readonly indicator: string;
  readonly unit: string;
  readonly baseline: number;
  readonly target: number;
  readonly current_value: number;
  readonly due_at?: string | null;
  readonly state: GoalState;
  readonly revision: number;
  readonly created_by?: string | null;
}

export interface WorkflowMeetingRecord {
  readonly id: string;
  readonly plan_id?: string;
  readonly kind?: 'MEETING' | 'MENTORING' | string;
  readonly title: string;
  readonly starts_at: string;
  readonly ends_at: string;
  readonly objectives?: string | null;
  readonly participants?: string | null;
  readonly minutes?: string | null;
  readonly recommendations?: string | null;
  readonly deliverables?: string | null;
  readonly state: MeetingState;
  readonly revision: number;
  readonly mentor_id?: string | null;
  readonly mentor_name?: string | null;
}

export interface WorkflowInteractionRecord {
  readonly id: string;
  readonly kind: InteractionKind | string;
  readonly body: string;
  readonly actor_id?: string | null;
  readonly visibility?: 'INTERNAL' | 'ENTERPRISE';
  readonly created_at: string;
}

export interface WorkflowPlanRecord {
  readonly id: string;
  readonly title: string;
  readonly route: DisecRouteName | string;
  readonly state: PlanState;
  readonly revision: number;
  readonly owner_id?: string | null;
  readonly objectives?: string | null;
  readonly reason?: string | null;
  readonly risks?: string | null;
  readonly next_evaluation_at?: string | null;
  readonly created_at?: string | null;
  readonly tasks?: readonly WorkflowTaskRecord[];
  readonly goals?: readonly WorkflowGoalRecord[];
  readonly meetings?: readonly WorkflowMeetingRecord[];
  readonly interactions?: readonly WorkflowInteractionRecord[];
}

export interface WorkflowDocumentRecord {
  readonly id: string;
  readonly title: string;
  readonly reason?: string | null;
  readonly state: DocumentState;
  readonly revision: number;
  readonly due_at?: string | null;
  readonly created_at?: string | null;
  readonly validity_date?: string | null;
  readonly validity_status?: 'UNKNOWN' | 'EXPIRED' | 'EXPIRING' | 'VALID' | string;
  readonly has_successor?: boolean;
  readonly superseded?: boolean;
  readonly evidence?: readonly EvidenceFileSummary[];
}

export interface MentorRecord {
  readonly id: string;
  readonly name: string;
  readonly active?: boolean;
}

export interface WorkflowTimelineEvent {
  readonly id: string | number;
  readonly kind: string;
  readonly next_state?: string | null;
  readonly reason?: string | null;
  readonly actor_id?: string | null;
  readonly created_at: string;
}

export interface CompanyMessageRecord {
  readonly id: string;
  readonly body: string;
  readonly author_name?: string | null;
  readonly author_id?: string | null;
  readonly created_at: string;
}

export interface CompanyEngagementMetrics {
  readonly openTasks: number | null;
  readonly completedTasks: number | null;
  readonly overdueTasks: number | null;
  readonly messages30: number | null;
  readonly interactions30: number | null;
  readonly meetings30: number | null;
  readonly activeOpportunities: number | null;
}

export interface NotificationItem {
  readonly id: string;
  readonly kind: string;
  readonly event_type?: string | null;
  readonly communication_title?: string | null;
  readonly priority?: string | null;
  readonly read_at?: string | null;
  readonly resolved_at?: string | null;
  readonly created_at: string;
  readonly strategic_due?: string | null;
  readonly startup_reference?: string | null;
}

export interface PortfolioTabDescriptor {
  readonly id: PortfolioTabId;
  readonly label: string;
  readonly group: PortfolioTabGroupName;
  readonly enabled: boolean;
  readonly permission: string;
}

export interface CompanyDetailData {
  readonly profile: CompanyProfileResponse | null;
  readonly people: readonly CompanyPerson[];
  readonly owners: readonly CompanyPerson[];
  readonly plans: readonly WorkflowPlanRecord[];
  readonly documents: readonly WorkflowDocumentRecord[];
  readonly timeline: readonly WorkflowTimelineEvent[];
  readonly messages: readonly CompanyMessageRecord[];
  readonly engagement: CompanyEngagementMetrics | null;
  readonly evaluations: readonly PublishedEvaluationRow[];
  readonly rankingHistory: readonly RankingPositionHistoryItem[] | null;
  readonly opportunities: OpportunitiesPageResponse | null;
  readonly intelligence: StrategicIntelligenceResponse | null;
  readonly insights: InsightsResponse | null;
  readonly access: {
    readonly profile: boolean;
    readonly plans: boolean;
    readonly documents: boolean;
    readonly timeline: boolean;
    readonly messages: boolean;
    readonly engagement: boolean;
    readonly evaluations: boolean;
    readonly opportunities: boolean;
    readonly intelligence: boolean;
    readonly insights: boolean;
  };
}
