import type { ReactElement } from 'react';
import { fmtInt, pct } from '../panorama';
import type { Panorama } from '../types';

const R = 48;
const C = 2 * Math.PI * R;
const FOLGA = 2.5;
const LINHA = { display: 'grid', gridTemplateColumns: '10px minmax(110px,1fr) 36px 44px', alignItems: 'center', gap: 10, fontSize: 13 } as const;

export function DistribuicaoSetor({ panorama }: { panorama: Panorama }): ReactElement {
  const { setores, total } = panorama;
  let acumulado = 0;
  const fatias = setores.map((s) => {
    const fracao = total > 0 ? s.total / total : 0;
    const inicio = acumulado;
    acumulado += fracao;
    const traco = setores.length === 1 ? C : Math.max(0, fracao * C - FOLGA);
    return { ...s, fracao, traco, deslocamento: -inicio * C };
  });
  const descricao = `Distribuição por setor de ${fmtInt(total)} startups`;

  return (
    <div className="card gp adtis-sector-panel" style={{ gridArea: 'b' }}>
      <div className="gh">
        <div>
          <b>Distribuição por setor</b>
          <span className="gs">Startups e participação no total</span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', justifyContent: 'center', flex: 1 }}>
        <svg viewBox="0 0 140 140" width="184" height="184" role="img" aria-label={descricao}>
          <circle cx="70" cy="70" r={R} fill="none" stroke="#e3ecea" strokeWidth="16" />
          {fatias.map((f) => (
            <circle
              key={f.nome}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={f.cor}
              strokeWidth="16"
              strokeDasharray={`${f.traco.toFixed(1)} ${(C - f.traco).toFixed(1)}`}
              strokeDashoffset={f.deslocamento.toFixed(1)}
              transform="rotate(-90 70 70)"
            >
              <title>{`${f.nome}: ${Math.round(f.fracao * 100)}%`}</title>
            </circle>
          ))}
          <text x="70" y="68" textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--cor-texto)" fontFamily="Plus Jakarta Sans,sans-serif">
            {fmtInt(total)}
          </text>
          <text x="70" y="86" textAnchor="middle" fontSize="10" fill="var(--cor-texto-suave)" fontFamily="Plus Jakarta Sans,sans-serif">
            {total === 1 ? 'startup' : 'startups'}
          </text>
        </svg>
        <ul data-testid="analysis-sectors" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 11, flex: 1, minWidth: 230 }}>
          {fatias.length ? (
            fatias.map((f) => (
              <li key={f.nome} style={LINHA}>
                <span className="dot" style={{ background: f.cor }} />
                <span style={{ fontWeight: 600 }}>{f.nome}</span>
                <span style={{ textAlign: 'right', color: '#4a625d' }}>{fmtInt(f.total)}</span>
                <b style={{ textAlign: 'right' }}>{Math.round(pct(f.total, total))}%</b>
              </li>
            ))
          ) : (
            <li style={{ fontSize: 13, color: 'var(--cor-texto-suave)' }}>Nenhuma startup cadastrada ainda.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
