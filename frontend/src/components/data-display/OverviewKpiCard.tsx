import type { KpiTone, OverviewKpiCardModel } from '../../types/indicators';
import { OverviewKpiSparkline } from './OverviewKpiSparkline';

const PILL_STYLES: Readonly<Record<KpiTone, { readonly background: string; readonly color: string }>> = {
  positive: { background: '#dff1ea', color: '#0f4a3f' },
  neutral: { background: '#eef3f1', color: '#3d5853' },
  warning: { background: '#fbead5', color: '#7a4a0c' },
};

export interface OverviewKpiCardProps {
  readonly card: OverviewKpiCardModel;
}

/**
 * Visual-parity TSX implementation of a Visão Geral KPI card.
 * Preserves the exact DOM classes, inline spacing, typography, and colors of `frontend/index.html`.
 */
export function OverviewKpiCard({ card }: OverviewKpiCardProps) {
  const pillStyle = PILL_STYLES[card.tone];

  return (
    <article className="card" style={{ gap: '12px' }}>
      <div className="hd" style={{ flexWrap: 'nowrap' }}>
        <p className="lbl">{card.label}</p>
        <span className="pill" style={pillStyle}>
          {card.badgeText}
        </span>
      </div>
      <p className="kpi">
        {card.value}
        {card.suffix ? (
          <>
            {' '}
            <span style={{ fontSize: '15px', fontWeight: 600, color: '#4a625d' }}>
              {card.suffix}
            </span>
          </>
        ) : null}
      </p>
      {card.mode === 'demo' ? (
        <OverviewKpiSparkline variant={card.sparkline} />
      ) : (
        <div className="adtis-kpi-spark-empty" role="note">
          Histórico ainda indisponível
        </div>
      )}
    </article>
  );
}

export interface OverviewKpiGridProps {
  readonly cards: readonly OverviewKpiCardModel[];
}

/**
 * Responsive 4-card KPI grid matching `<section aria-label="Indicadores">` in Visão Geral.
 */
export function OverviewKpiGrid({ cards }: OverviewKpiGridProps) {
  return (
    <section
      aria-label="Indicadores"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))',
        gap: '16px',
      }}
    >
      {cards.map((card) => (
        <OverviewKpiCard key={card.id} card={card} />
      ))}
    </section>
  );
}
