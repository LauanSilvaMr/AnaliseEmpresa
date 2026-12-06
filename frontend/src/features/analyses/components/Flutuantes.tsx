import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Analistas, Empresa } from '../types';
import { iniciaisNome } from './Partes';

export interface Posicao {
  top: number;
  left: number;
}

/** Posição abaixo do botão, dentro da janela (mesma conta do layout aprovado). */
export function posicaoMenu(r: DOMRect): Posicao {
  return { top: Math.min(r.bottom + 6, innerHeight - 120), left: Math.max(8, r.right - 210) };
}
export function posicaoPop(r: DOMRect): Posicao {
  return { top: r.bottom + 8, left: Math.max(8, Math.min(r.left, innerWidth - 300)) };
}

export function MenuLinha({ pos, e, podeLiberar, abrir, liberar }: { pos: Posicao; e: Empresa; podeLiberar: boolean; abrir: () => void; liberar: () => void }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.querySelector('button')?.focus(), []);
  return (
    <div ref={ref} className="menu" id="menu" role="menu" style={pos}>
      <button role="menuitem" type="button" onClick={abrir}>Abrir painel da empresa</button>
      {podeLiberar && e.k === 2 && !e.lib && <button role="menuitem" type="button" onClick={liberar}>Liberar DISEC</button>}
    </div>
  );
}

export function PopDirecionar({ pos, e, analistas, escolher }: { pos: Posicao; e: Empresa; analistas: Analistas; escolher: (chave: string) => void }): ReactElement {
  const chaves = Object.keys(analistas);
  return (
    <div className="pop" id="pop" style={pos}>
      <b style={{ fontSize: 14 }}>Direcionar analista</b>
      <small style={{ color: 'var(--cor-texto-suave)', marginTop: -6 }}>{e.n} · o preenchimento é liberado ao direcionar</small>
      {chaves.length === 0 && <small style={{ color: 'var(--cor-texto-suave)' }}>Nenhum analista disponível ainda.</small>}
      {chaves.map((k) => (
        <button key={k} className={`pk${e.o === k ? ' on' : ''}`} type="button" onClick={() => escolher(k)}>
          <span className="an" style={{ background: analistas[k][1] }} aria-hidden="true">{iniciaisNome(analistas[k][0])}</span>
          {analistas[k][0]}
          {e.o === k && <em>atual</em>}
        </button>
      ))}
      {e.o && <button className="pk rm" type="button" onClick={() => escolher('')}>Remover direcionamento</button>}
    </div>
  );
}

export function PopVisualizacao({
  pos,
  compacto,
  mudarCompacto,
  podeVerPanorama,
  mostrarPanorama,
  mudarPanorama,
}: {
  pos: Posicao;
  compacto: boolean;
  mudarCompacto: (v: boolean) => void;
  podeVerPanorama: boolean;
  mostrarPanorama: boolean;
  mudarPanorama: (v: boolean) => void;
}): ReactElement {
  return (
    <div className="pop" id="pop" style={pos}>
      <b style={{ fontSize: 14 }}>Visualização</b>
      <label className="op"><input type="checkbox" id="vc" checked={compacto} onChange={(ev) => mudarCompacto(ev.target.checked)} /> Linhas compactas</label>
      {podeVerPanorama && (
        <label className="op"><input type="checkbox" id="va" checked={mostrarPanorama} onChange={(ev) => mudarPanorama(ev.target.checked)} /> Mostrar panorama analítico</label>
      )}
    </div>
  );
}

export function Aviso({ toast }: { toast: { texto: string; id: number } | null }): ReactElement {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisivel(true);
    const t = setTimeout(() => setVisivel(false), 2800);
    return () => clearTimeout(t);
  }, [toast?.id]);
  return (
    <div className={`toast${visivel ? ' show' : ''}`} id="toast" role="status" aria-live="polite">
      {toast?.texto ?? ''}
    </div>
  );
}
