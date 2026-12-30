/**
 * Linha com área (port de line() da referência): grade de 5 linhas, rótulos nos eixos e
 * leitura contínua do cursor, com valor interpolado entre os pontos (não pula de ponto em ponto).
 */
import { useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import { ChartTooltip, useTooltip } from './ChartTooltip';

const valorTexto = (v, inteiro) => (inteiro ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));

export default function LineChart({ labels, values, color = '#14574b', height = 220, min = 0, max = 100, label = 'Nota média', inteiro = false, minWidth = 300 }) {
  const [ref, largura] = useElementWidth();
  const { dica, mostrar, esconder } = useTooltip();
  const [cursor, setCursor] = useState(/** @type {{x:number,y:number}|null} */ (null));
  const w = Math.max(minWidth, largura), h = height;
  const L = 36, R = 14, T = 14, B = 24, iw = w - L - R, ih = h - T - B, n = values.length;
  const X = (i) => (n > 1 ? L + 10 + ((iw - 20) * i) / (n - 1) : L + iw / 2);
  const Y = (v) => T + ih - (ih * (v - min)) / (max - min);
  const pts = values.map((v, i) => `${X(i)},${Y(v)}`).join(' ');

  const mover = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) * w) / r.width;
    let v, idx;
    if (n > 1) {
      const x0 = X(0), x1 = X(n - 1), cx = Math.min(x1, Math.max(x0, px)), pos = ((cx - x0) / (x1 - x0)) * (n - 1);
      const i = Math.min(n - 2, Math.floor(pos)), f = pos - i;
      v = values[i] + (values[i + 1] - values[i]) * f;
      idx = Math.round(pos);
      setCursor({ x: cx, y: Y(v) });
    } else { v = values[0]; idx = 0; setCursor({ x: X(0), y: Y(v) }); }
    mostrar(e, labels[idx], [[label, valorTexto(v, inteiro)]]);
  };
  const sair = () => { setCursor(null); esconder(); };

  return (
    <div ref={ref}>
      {largura > 0 && n > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ cursor: 'crosshair' }} role="img"
          aria-label={`${label}: ${labels.map((l, i) => `${l} ${valorTexto(values[i], inteiro)}`).join(', ')}`} onMouseMove={mover} onMouseLeave={sair}>
          {[0, 1, 2, 3, 4].map((k) => {
            const y = T + (ih * k) / 4;
            return <g key={k}><line x1={L} x2={w - R} y1={y} y2={y} stroke="#e7eeea" /><text x={L - 7} y={y + 4} textAnchor="end" fontSize="10.5" fill="#60756e">{+(min + ((max - min) * (4 - k)) / 4).toFixed(1)}</text></g>;
          })}
          {labels.map((l, i) => <text key={i} x={X(i)} y={h - 6} textAnchor="middle" fontSize="10.5" fill="#60756e">{l}</text>)}
          {n > 1 && <polygon points={`${X(0)},${T + ih} ${pts} ${X(n - 1)},${T + ih}`} fill={color} opacity=".13" />}
          {n > 1 && <polyline points={pts} fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />}
          {values.map((v, i) => <circle key={i} cx={X(i)} cy={Y(v)} r="3.5" fill="#fff" stroke={color} strokeWidth="2" />)}
          {cursor && <g pointerEvents="none"><line x1={cursor.x} x2={cursor.x} y1={T} y2={T + ih} stroke="#14574b" strokeDasharray="3 3" /><circle cx={cursor.x} cy={cursor.y} r="5" fill={color} stroke="#fff" strokeWidth="2" /></g>}
        </svg>
      )}
      <ChartTooltip dica={dica} />
    </div>
  );
}
