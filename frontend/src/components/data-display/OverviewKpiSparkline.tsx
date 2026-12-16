import { useId } from 'react';
import type { KpiSparklineVariant } from '../../types/indicators';

interface SparklineSpec {
  readonly stroke: string;
  readonly areaPath: string;
  readonly linePath: string;
}

const SPARKLINE_SPECS: Readonly<Record<KpiSparklineVariant, SparklineSpec>> = {
  startups: {
    stroke: '#14574b',
    areaPath:
      'M0 26C10 26 10 22 20 22C30 22 30 24 40 24C50 24 50 16 60 16C70 16 70 14 80 14C90 14 90 8 100 8C110 8 110 4 120 4L120 32L0 32Z',
    linePath:
      'M0 26C10 26 10 22 20 22C30 22 30 24 40 24C50 24 50 16 60 16C70 16 70 14 80 14C90 14 90 8 100 8C110 8 110 4 120 4',
  },
  analyses: {
    stroke: '#2f9b83',
    areaPath:
      'M0 20C10 20 10 12 20 12C30 12 30 18 40 18C50 18 50 10 60 10C70 10 70 16 80 16C90 16 90 12 100 12C110 12 110 14 120 14L120 32L0 32Z',
    linePath:
      'M0 20C10 20 10 12 20 12C30 12 30 18 40 18C50 18 50 10 60 10C70 10 70 16 80 16C90 16 90 12 100 12C110 12 110 14 120 14',
  },
  maturity: {
    stroke: '#14574b',
    areaPath:
      'M0 28C12 28 12 22 24 22C36 22 36 18 48 18C60 18 60 14 72 14C84 14 84 9 96 9C108 9 108 6 120 6L120 32L0 32Z',
    linePath:
      'M0 28C12 28 12 22 24 22C36 22 36 18 48 18C60 18 60 14 72 14C84 14 84 9 96 9C108 9 108 6 120 6',
  },
  approvals: {
    stroke: '#c98a2b',
    areaPath:
      'M0 18C10 18 10 22 20 22C30 22 30 14 40 14C50 14 50 20 60 20C70 20 70 10 80 10C90 10 90 16 100 16C110 16 110 12 120 12L120 32L0 32Z',
    linePath:
      'M0 18C10 18 10 22 20 22C30 22 30 14 40 14C50 14 50 20 60 20C70 20 70 10 80 10C90 10 90 16 100 16C110 16 110 12 120 12',
  },
};

export interface OverviewKpiSparklineProps {
  readonly variant: KpiSparklineVariant;
}

/**
 * Decorative demo-only sparkline SVG matching the approved Visão Geral KPI cards.
 */
export function OverviewKpiSparkline({ variant }: OverviewKpiSparklineProps) {
  const rawId = useId();
  const gradientId = `adtis-kpi-grad-${variant}-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const spec = SPARKLINE_SPECS[variant];

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 32"
      width="100%"
      height="40"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={spec.stroke} stopOpacity=".3" />
          <stop offset="1" stopColor={spec.stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={spec.areaPath} fill={`url(#${gradientId})`} />
      <path
        d={spec.linePath}
        fill="none"
        stroke={spec.stroke}
        strokeWidth="2.5"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
