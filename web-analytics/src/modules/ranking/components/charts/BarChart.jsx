/**
 * Barras com eixos (port de barChart() da referência): escala vertical à esquerda, nomes quebrados em até
 * 3 linhas embaixo, título do eixo vertical no canto superior esquerdo e do horizontal no inferior direito.
 */
import { useElementWidth } from '../../hooks/useElementWidth';
import { ChartTooltip, useTooltip } from './ChartTooltip';

/** Quebra o rótulo em linhas de até `max` caracteres (no máximo 3 linhas). */
function quebrar(texto, max) {
  const linhas = [''];
  String(texto).split(' ').forEach((p) => {
    const c = linhas[linhas.length - 1];
    if ((c + ' ' + p).trim().length <= max || !c) linhas[linhas.length - 1] = (c + ' ' + p).trim();
    else linhas.push(p);
  });
  return linhas.slice(0, 3);
}

export default function BarChart({ labels, values, colors, height = 300, max, ytitle, xtitle, label, inteiro = false, minWidth = 300 }) {
  const [ref, largura] = useElementWidth();
  const { dica, mostrar, esconder } = useTooltip();
  const w = Math.max(minWidth, largura), h = height;
  const L = 44, R = 14, T = 30, iw = w - L - R, slot = iw / Math.max(1, values.length), bw = Math.min(54, slot * 0.58);
  const mcl = Math.max(7, Math.floor(slot / 6.4));
  const quebras = labels.map((t) => quebrar(t, mcl));
  const nl = Math.max(1, ...quebras.map((q) => q.length));
  const B = 26 + 13 * nl, ih = h - T - B;
  const Y = (v) => T + ih - (ih * v) / max;
  const fmt = (v) => (inteiro ? String(v) : v.toFixed(1).replace('.', ','));

  return (
    <div ref={ref}>
      {largura > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}: ${labels.map((l, i) => `${l} ${fmt(values[i])}`).join(', ')}`}>
          {[0, 1, 2, 3, 4].map((k) => {
            const y = T + (ih * k) / 4;
            return <g key={k}><line x1={L} x2={w - R} y1={y} y2={y} stroke={k === 4 ? '#9db3aa' : '#e7eeea'} /><text x={L - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#60756e">{+((max * (4 - k)) / 4).toFixed(1)}</text></g>;
          })}
          <line x1={L} x2={L} y1={T} y2={T + ih} stroke="#9db3aa" />
          <text x="4" y="14" fontSize="11" fontWeight="800" fill="#3f5b50">{ytitle} ↑</text>
          <text x={w - R} y={h - 4} textAnchor="end" fontSize="11" fontWeight="800" fill="#3f5b50">{xtitle} →</text>
          {values.map((v, i) => {
            const cx = L + slot * (i + 0.5), bh = Math.max(2, T + ih - Y(v));
            return (
              <g key={labels[i]}>
                <rect x={cx - bw / 2} y={T + ih - bh} width={bw} height={bh} rx="7" fill={colors[i]} style={{ cursor: 'pointer' }}
                  onMouseMove={(e) => mostrar(e, labels[i], [[label, fmt(v)]])} onMouseLeave={esconder} />
                <text x={cx} y={T + ih - bh - 6} textAnchor="middle" fontSize="12" fontWeight="800" fill="#0f2b26" pointerEvents="none">{inteiro ? v : Math.round(v)}</text>
                {quebras[i].map((t, j) => <text key={j} x={cx} y={T + ih + 17 + j * 13} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#33524a" pointerEvents="none">{t}</text>)}
              </g>
            );
          })}
        </svg>
      )}
      <ChartTooltip dica={dica} />
    </div>
  );
}
