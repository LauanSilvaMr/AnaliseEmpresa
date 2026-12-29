import { useState } from 'react';
import { OverviewKpiGrid } from '../components/data-display/OverviewKpiCard';
import {
  buildOverviewKpiCards,
  DEMO_OVERVIEW_INDICATORS,
  DEMO_PENDING_APPROVALS_COUNT,
} from '../features/overview/overviewKpiPresets';
import type { OverviewDataMode, OverviewIndicators } from '../types/indicators';

const REAL_NEUTRAL_INDICATORS: OverviewIndicators = {
  startups: { valor: 24, variacao: null },
  emAnalise: 6,
  publicadas: 18,
  metaPublicadas: null,
  indiceMedio: { valor: 68, variacao: null },
};

/**
 * Isolated homologation surface for Phase 1 TSX components.
 * Does not replace or mutate the legacy Visão Geral shell (`frontend/index.html`).
 */
export function HomologationApp() {
  const [mode, setMode] = useState<OverviewDataMode>('demo');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const cards =
    mode === 'demo'
      ? buildOverviewKpiCards(
          DEMO_OVERVIEW_INDICATORS,
          DEMO_PENDING_APPROVALS_COUNT,
          'demo',
        )
      : buildOverviewKpiCards(REAL_NEUTRAL_INDICATORS, 2, 'real');

  return (
    <div
      id="adtis-workspace"
      className={`adtis-workspace${sidebarCollapsed ? ' adtis-is-collapsed' : ''}`}
      style={{ display: 'flex', minHeight: 0 }}
    >
      <aside className="adtis-sidebar" aria-label="Referência de largura da barra lateral">
        <div className="adtis-v3-homolog-aside-note">
          <strong>ADTIS V3 · Homologação TSX</strong>
          <span>Área isolada da Fase 1. O painel legado permanece intacto.</span>
        </div>
      </aside>

      <main
        id="visao-geral"
        className="main"
        style={{
          flex: 1,
          minWidth: 0,
          width: '100%',
          padding: '16px 32px 24px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <header className="adtis-v3-homolog-bar">
          <div>
            <h1 className="adtis-v3-homolog-title">
              Homologação TSX · Cartões KPI da Visão Geral
            </h1>
            <p className="adtis-v3-homolog-sub">
              Equivalência estrutural e visual de{' '}
              <code>OverviewKpiCard</code> com os cartões originais.
            </p>
          </div>
          <div className="adtis-v3-homolog-controls" role="group" aria-label="Controles de homologação">
            <button
              type="button"
              className="adtis-v3-homolog-btn"
              aria-pressed={mode === 'demo'}
              onClick={() => setMode('demo')}
            >
              Demonstração
            </button>
            <button
              type="button"
              className="adtis-v3-homolog-btn"
              aria-pressed={mode === 'real'}
              onClick={() => setMode('real')}
            >
              Sessão real (sem histórico)
            </button>
            <button
              type="button"
              className="adtis-v3-homolog-btn"
              aria-pressed={sidebarCollapsed}
              onClick={() => setSidebarCollapsed((current) => !current)}
            >
              {sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            </button>
          </div>
        </header>

        <div><OverviewKpiGrid cards={cards} /></div>
      </main>
    </div>
  );
}
