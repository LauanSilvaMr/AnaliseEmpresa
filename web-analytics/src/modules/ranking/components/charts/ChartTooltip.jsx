/** Tooltip compartilhado dos gráficos: segue o cursor e muda de lado perto das bordas (mesma regra da referência). */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** @typedef {{ x: number, y: number, titulo: string, linhas: Array<[string, string]> }} Dica */

export function useTooltip() {
  const [dica, setDica] = useState(/** @type {Dica|null} */ (null));
  const mostrar = useCallback((e, titulo, linhas) => setDica({ x: e.clientX, y: e.clientY, titulo, linhas }), []);
  const esconder = useCallback(() => setDica(null), []);
  return { dica, mostrar, esconder };
}

export function ChartTooltip({ dica }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !dica) return;
    let left = dica.x + 14;
    let top = dica.y - el.offsetHeight - 10;
    if (left + el.offsetWidth > window.innerWidth - 8) left = dica.x - el.offsetWidth - 14;
    if (top < 8) top = dica.y + 14;
    setPos({ left, top });
  }, [dica]);
  if (!dica) return null;
  return (
    <div ref={ref} className="chtip" role="tooltip" style={pos}>
      <b>{dica.titulo}</b>
      {dica.linhas.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}
    </div>
  );
}
