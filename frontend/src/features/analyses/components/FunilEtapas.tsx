import type { ReactElement } from 'react';
import { ETAPAS, fmtInt, fmtPct, pct, taxaPublicacao } from '../panorama';
import type { Panorama } from '../types';

const fmtNota = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function TaxaPublicacao({ panorama }: { panorama: Panorama }): ReactElement {
  const taxa = taxaPublicacao(panorama);
  const taxaTxt = taxa === null ? '—' : `${fmtPct(taxa)}%`;

  return (
    <div
      className="adtis-publication-card"
      style={{ flex: '0 0 290px', maxWidth: '100%', borderRadius: 14, padding: '20px 19px', display: 'flex', flexDirection: 'column', gap: 12, color: '#fff', background: 'radial-gradient(420px 220px at 100% 0%,#1f7a67 0%,rgba(31,122,103,0) 62%),#0e3a34' }}
    >
      <div className="adtis-pub-heading">
        <strong>Taxa de publicação</strong>
        <span>Startups com publicação DISEC válida ÷ total</span>
      </div>
      <div className="adtis-pub-main">
        <strong className="adtis-vivid-number" data-testid="analysis-rate">{taxaTxt}</strong>
        {/* A base guarda só a última publicação de cada startup: a taxa de um mês passado não é reconstruível. */}
        <span className="adtis-pub-change">Sem comparação mensal <small>histórico não registrado</small></span>
      </div>
      <div className="adtis-pub-compare">
        <div><small>Mês anterior</small><strong>—</strong></div>
        <span className="adtis-pub-arrow" aria-hidden="true">→</span>
        <div><small>Taxa atual</small><strong>{taxaTxt}</strong></div>
      </div>
      <div
        className="adtis-pub-progress"
        role="group"
        aria-label={`Participação publicada: ${fmtInt(panorama.publicadas)} de ${fmtInt(panorama.total)} startups${taxa === null ? '' : `, correspondente a ${fmtPct(taxa)}%`}`}
      >
        <div className="adtis-pub-progress-caption">
          <span>Publicadas no total</span>
          <b style={{ whiteSpace: 'nowrap' }}><b data-testid="analysis-published">{fmtInt(panorama.publicadas)}</b> de {fmtInt(panorama.total)}</b>
        </div>
        <div className="adtis-pub-track"><i className="adtis-vivid-publish-bar" style={{ width: `${taxa ?? 0}%` }} /></div>
      </div>
      <div className="adtis-pub-summary adtis-pub-insight" role="note" aria-label="Nota DISEC média das publicações válidas">
        <div>
          <strong data-testid="analysis-average">{panorama.notaMedia === null ? '—' : fmtNota(panorama.notaMedia)}</strong>
          <small>nota DISEC consolidada média das publicações válidas</small>
        </div>
      </div>
    </div>
  );
}

export function FunilEtapas({ panorama }: { panorama: Panorama }): ReactElement {
  const { total } = panorama;
  return (
    <div className="card gp adtis-funnel-panel" style={{ gridArea: 'c' }}>
      <div className="gh">
        <div>
          <b>Funil por etapa</b>
          <span className="gs">Etapa atual de cada startup · % do total</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap', alignItems: 'stretch' }}>
        <div className="adtis-funnel-list" data-testid="analysis-stages">
          <div className="adtis-funnel-column-head"><span>Etapa do fluxo</span><span>Startups</span><span>Participação</span></div>
          {panorama.etapas.map((e, i) => {
            const p = pct(e.total, total);
            const rotulo = ETAPAS[i].rotulo;
            return (
              <div key={e.id} className="adtis-funnel-row" style={{ ['--step-color' as string]: e.cor }}>
                <div className="adtis-funnel-rowtop">
                  <div className="adtis-funnel-stage"><span className="adtis-funnel-dot" aria-hidden="true" /><strong>{rotulo}</strong></div>
                  <div className="adtis-funnel-count"><strong>{fmtInt(e.total)}</strong><small>{e.total === 1 ? 'startup' : 'startups'}</small></div>
                  <div className="adtis-funnel-rate"><strong>{total ? `${fmtPct(p)}%` : '—'}</strong><small>do total</small></div>
                </div>
                <div
                  className="adtis-funnel-track"
                  role="meter"
                  aria-label={`${rotulo}: ${fmtPct(p)}% de ${fmtInt(total)} startups`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(p * 10) / 10}
                >
                  <span style={{ width: `${p}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <TaxaPublicacao panorama={panorama} />
      </div>
    </div>
  );
}
