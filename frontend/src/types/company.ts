export type CompanyId = string;

export type VerticalCode = 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6';

export type AnalysisWorkflowState =
  | 'EM_TRIAGEM'
  | 'EM_AUDITORIA'
  | 'EM_REVISAO'
  | 'CONCLUIDA'
  | 'PUBLICADA';

export type DisecRouteName = 'Converter' | 'Desenvolver' | 'Conectar' | 'Nutrir';

export interface DisecPillarNotes {
  readonly maturity?: number | null;
  readonly alignment?: number | null;
  readonly readiness?: number | null;
}

export interface DisecPublishedSnapshot {
  readonly complete: boolean;
  readonly final: number;
  readonly status?: DisecRouteName | string | null;
  readonly notes?: DisecPillarNotes | null;
}

export interface DisecPublishedResult {
  readonly evaluationId: string;
  readonly publishedAt: string | null;
  readonly result: DisecPublishedSnapshot;
}

export interface CompanyPendingItem {
  readonly id: string;
  readonly type: string;
  readonly severity?: 'LOW' | 'MEDIUM' | 'HIGH' | string;
  readonly createdAt?: string;
}

export interface CompanySummary {
  readonly id: CompanyId;
  readonly name: string;
  readonly sector?: string | null;
  readonly city?: string | null;
  readonly vertical?: VerticalCode | string | null;
  readonly state?: AnalysisWorkflowState | string;
  readonly currentAnalysisState?: AnalysisWorkflowState | string;
  readonly activePlans?: number;
  readonly pendingItems?: readonly CompanyPendingItem[];
  readonly disecPublished?: DisecPublishedResult | null;
  readonly createdAt?: string;
  readonly date?: string;
  readonly responsible?: string | null;
}
