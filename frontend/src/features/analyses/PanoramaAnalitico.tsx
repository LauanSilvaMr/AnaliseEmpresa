/**
 * Panorama analítico da Central de Análises (layout ADTIS2_Central_de_Analise.html).
 * Mesmos ids de teste do panorama anterior: analysis-total, analysis-published, analysis-rate,
 * analysis-weekly, analysis-sectors, analysis-stages e analysis-average.
 */
import type { ReactElement } from 'react';
import { DistribuicaoSetor } from './components/DistribuicaoSetor';
import { FunilEtapas } from './components/FunilEtapas';
import { RitmoSemanal } from './components/RitmoSemanal';
import { usePanorama, type EstadoPanorama } from './host';
import { fmtInt } from './panorama';

export function PanoramaConteudo({ estado }: { estado: EstadoPanorama }): ReactElement {
  if (estado.status === 'carregando') return <p style={{ margin: 0, fontSize: 13, color: 'var(--cor-texto-suave)' }}>Carregando panorama autorizado…</p>;
  const { panorama } = estado;
  const total = <span data-testid="analysis-total">{fmtInt(panorama.total)}</span>;
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
          Panorama analítico · {total} {panorama.total === 1 ? 'startup' : 'startups'}
        </h2>
      </div>
      <div className="gr">
        <RitmoSemanal panorama={panorama} />
        <DistribuicaoSetor panorama={panorama} />
        <FunilEtapas panorama={panorama} />
      </div>
    </>
  );
}

export function PanoramaAnalitico(): ReactElement {
  return <PanoramaConteudo estado={usePanorama()} />;
}
