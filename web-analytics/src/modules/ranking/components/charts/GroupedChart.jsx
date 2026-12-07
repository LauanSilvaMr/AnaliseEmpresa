/**
 * Comparação (port de cmpChart() da referência): barras agrupadas com eixo de 0 a 100, ou
 * linhas com eixo de 40 a 100 e área suave até a base. Valores no tooltip.
 */
import { useElementWidth } from '../../hooks/useElementWidth';
import { ChartTooltip, useTooltip } from './ChartTooltip';

export default function GroupedChart({ mode, names, colors, groups, data, height = 300 }) {
  const [ref, largura] = useElementWidth();
  const { dica, mostrar, esconder } = useTooltip();
  const w = Math.max(320, largura), h = height;
  const L = 44, R = 14, T = 24, B = 34, iw = w - L - R, ih = h - T - B;
  const mn = mode === 'bar' ? 0 : 40;
  const Y = (v) => T + ih - (ih * (Math.max(mn, v) - mn)) / (100 - mn);
  const slot = iw / groups.length, ns = data.length;
  const dicaDe = (si, gi, v) => (e) => mostrar(e, names[si], [[groups[gi], String(v)]]);

  return (
    <div ref={ref}>
      {largura > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Comparação: ${names.map((n, si) => `${n} ${groups.map((g, gi) => `${g} ${data[si][gi]}`).join(', ')}`).join('; ')}`}>
          {[0, 1, 2, 3, 4].map((k) => {
            const y = T + (ih * k) / 4;
            return <g key={k}><line x1={L} x2={w - R} y1={y} y2={y} stroke={k === 4 ? '#9db3aa' : '#e7eeea'} /><text x={L - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#60756e">{mn + ((100 - mn) * (4 - k)) / 4}</text></g>;
          })}
          <line x1={L} x2={L} y1={T} y2={T + ih} stroke="#9db3aa" />
          <text x="4" y="12" fontSize="11" fontWeight="800" fill="#3f5b50">Pontos ↑</text>
          <text x={w - R} y={h - 4} textAnchor="end" fontSize="11" fontWeight="800" fill="#3f5b50">Métrica →</text>
          {groups.map((g, i) => <text key={g} x={L + slot * (i + 0.5)} y={T + ih + 18} textAnchor="middle" fontSize="12" fontWeight="700" fill="#33524a">{g}</text>)}
          {mode === 'bar'
            ? data.map((vals, si) => {
              const bw = Math.min(44, (slot * 0.72) / ns);
              return vals.map((v, gi) => {
                const cx = L + slot * (gi + 0.5) + (si - (ns - 1) / 2) * (bw + 4), y = Y(v);
                return (
                  <g key={`${si}-${gi}`}>
                    <rect x={cx - bw / 2} y={y} width={bw} height={T + ih - y} rx="6" fill={colors[si]} style={{ cursor: 'pointer' }} onMouseMove={dicaDe(si, gi, v)} onMouseLeave={esconder} />
                    <text x={cx} y={y - 5} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#0f2b26" pointerEvents="none">{v}</text>
                  </g>
                );
              });
            })
            : data.map((vals, si) => {
              const pts = vals.map((v, gi) => `${L + slot * (gi + 0.5)},${Y(v)}`).join(' ');
              return (
                <g key={si}>
                  <polygon points={`${L + slot * 0.5},${T + ih} ${pts} ${L + slot * (vals.length - 0.5)},${T + ih}`} fill={colors[si]} opacity=".09" />
                  <polyline points={pts} fill="none" stroke={colors[si]} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                  {vals.map((v, gi) => <circle key={gi} cx={L + slot * (gi + 0.5)} cy={Y(v)} r="6" fill="#fff" stroke={colors[si]} strokeWidth="3" style={{ cursor: 'pointer' }} onMouseMove={dicaDe(si, gi, v)} onMouseLeave={esconder} />)}
                </g>
              );
            })}
        </svg>
      )}
      <ChartTooltip dica={dica} />
    </div>
  );
}
