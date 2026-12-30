import type {
  OverviewDataMode,
  OverviewIndicators,
  OverviewKpiCardModel,
} from '../../types/indicators';

/**
 * Exact demonstration figures from `AMOSTRA` in `frontend/src/shell/overview-controller.js`.
 */
export const DEMO_OVERVIEW_INDICATORS: OverviewIndicators = {
  startups: { valor: 24, variacao: 3 },
  emAnalise: 6,
  publicadas: 18,
  metaPublicadas: 20,
  indiceMedio: { valor: 68, variacao: 4 },
};

export const DEMO_PENDING_APPROVALS_COUNT = 2;

function formatTrendArrow(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return `${value >= 0 ? '↑ ' : '↓ '}${Math.abs(value)}`;
}

/**
 * Maps `OverviewIndicators` into the 4 KPI cards rendered by `OverviewKpiGrid`.
 * Missing values in real sessions render `'—'` without synthesizing metrics.
 */
export function buildOverviewKpiCards(
  indicators: OverviewIndicators,
  pendingApprovalsCount: number,
  mode: OverviewDataMode,
): readonly OverviewKpiCardModel[] {
  const startupsValue =
    typeof indicators.startups.valor === 'number' ? indicators.startups.valor : '—';
  const startupsPill = formatTrendArrow(indicators.startups.variacao);

  const inProgressCount =
    typeof indicators.emAnalise === 'number' ? indicators.emAnalise : 0;
  const inProgressValue =
    typeof indicators.emAnalise === 'number' ? indicators.emAnalise : '—';

  const maturityValue =
    typeof indicators.indiceMedio.valor === 'number'
      ? indicators.indiceMedio.valor
      : '—';
  const maturityTrend = formatTrendArrow(indicators.indiceMedio.variacao);
  const maturityPill = maturityTrend === '—' ? '—' : `${maturityTrend} pts`;

  return [
    {
      id: 'startups',
      label: 'Startups no ecossistema',
      badgeText: startupsPill,
      tone: 'positive',
      value: startupsValue,
      sparkline: 'startups',
      mode,
    },
    {
      id: 'analyses',
      label: 'Análises em andamento',
      badgeText: `${inProgressCount} na fila`,
      tone: 'neutral',
      value: inProgressValue,
      sparkline: 'analyses',
      mode,
    },
    {
      id: 'maturity',
      label: 'Índice médio de maturidade',
      badgeText: maturityPill,
      tone: 'positive',
      value: maturityValue,
      suffix: '/ 100',
      sparkline: 'maturity',
      mode,
    },
    {
      id: 'approvals',
      label: 'Aguardando aprovação',
      badgeText: 'Admin',
      tone: 'warning',
      value: pendingApprovalsCount,
      sparkline: 'approvals',
      mode,
    },
  ];
}
