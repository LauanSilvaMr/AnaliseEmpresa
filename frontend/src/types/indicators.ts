export type OverviewDataMode = 'demo' | 'real';

export type KpiTone = 'positive' | 'neutral' | 'warning';

export type KpiSparklineVariant = 'startups' | 'analyses' | 'maturity' | 'approvals';

export interface IndicatorMetric {
  readonly valor: number | null;
  readonly variacao: number | null;
}

export interface OverviewIndicators {
  readonly startups: IndicatorMetric;
  readonly emAnalise: number | null;
  readonly publicadas: number | null;
  readonly metaPublicadas: number | null;
  readonly indiceMedio: IndicatorMetric;
  readonly triagem?: number | null;
  readonly emAvaliacao?: number | null;
  readonly comPendencias?: number | null;
  readonly criticas?: number | null;
  readonly emAcompanhamento?: number | null;
  readonly indiceGeral?: number | null;
}

export interface OverviewHeroSummary {
  readonly queueTitle: string;
  readonly publicadas: number | null;
  readonly total: number | null;
  readonly pct: number;
  readonly meta: number | string;
}

export interface OverviewKpiCardModel {
  readonly id: KpiSparklineVariant;
  readonly label: string;
  readonly badgeText: string;
  readonly tone: KpiTone;
  readonly value: string | number;
  readonly suffix?: string;
  readonly sparkline: KpiSparklineVariant;
  readonly mode: OverviewDataMode;
}
