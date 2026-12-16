import { useLayoutEffect, useState } from 'react';

/** Largura do elemento, atualizada com ResizeObserver (os gráficos redesenham ao redimensionar). Use o 1º item como ref. */
export function useElementWidth() {
  const [el, setEl] = useState(/** @type {HTMLElement|null} */ (null));
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    if (!el) return undefined;
    const medir = () => setLargura(el.clientWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, largura];
}
