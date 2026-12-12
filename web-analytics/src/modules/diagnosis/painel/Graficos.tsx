/** Gráficos do modelo: linhas com consulta por mouse, toque e teclado, barras horizontais e pilha. */
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { num, pct } from './formato';

export interface Serie {
  chave: string;
  rotulo: string;
  cor: string;
  valores: number[];
  tracejada?: boolean;
}

function amostra(rotulos: string[], k: number) {
  const quantidade = Math.min(rotulos.length, Math.max(2, k));
  return Array.from({ length: quantidade }, (_, i) => quantidade === 1 ? 0 : Math.round((i / (quantidade - 1)) * (rotulos.length - 1)));
}

export function GraficoLinhas({
  rotulos,
  series,
  altura = 240,
  aria,
  totais = true,
  preenchimento = 0.1,
  referencia,
  corReferencia = '#D97706',
  marcaAtual = false,
  ticksX = 7,
  tituloDica,
  extraDica,
  legenda = true,
}: {
  rotulos: string[];
  series: Serie[];
  altura?: number;
  aria: string;
  totais?: boolean;
  preenchimento?: number;
  referencia?: number;
  corReferencia?: string;
  marcaAtual?: boolean;
  ticksX?: number;
  tituloDica?: (i: number) => string;
  extraDica?: (i: number) => ReactNode;
  legenda?: boolean;
}) {
  const [ocultas, setOcultas] = useState<Record<string, boolean>>({});
  const [ativo, setAtivo] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const ajudaId = useId();
  const dicaId = useId();
  const H = Math.round(altura * 1.25), W = 600;
  const vis = series.filter((s) => !ocultas[s.chave]);
  const N = rotulos.length;
  const selecionado = ativo == null || N === 0 ? null : Math.min(ativo, N - 1);
  const maxV = Math.max(4, ...vis.flatMap((s) => s.valores), referencia ?? 0);
  const passo = Math.ceil(maxV / 4), MAX = passo * 4;
  const x = (i: number) => (N <= 1 ? W / 2 : (i / (N - 1)) * W);
  const y = (v: number) => H - (v / MAX) * H;
  const alternar = (chave: string) => {
    if (!ocultas[chave] && vis.length === 1) return;
    setOcultas((o) => ({ ...o, [chave]: !o[chave] }));
  };
  const mover = (e: React.PointerEvent) => {
    const r = plot.current?.getBoundingClientRect();
    if (!r || N === 0) return;
    setAtivo(N === 1 ? 0 : Math.max(0, Math.min(N - 1, Math.round(((e.clientX - r.left) / r.width) * (N - 1)))));
  };
  const teclado = (e: React.KeyboardEvent) => {
    if (N === 0) return;
    const atual = selecionado ?? 0;
    switch (e.key) {
      case 'ArrowLeft': setAtivo(Math.max(0, atual - 1)); break;
      case 'ArrowRight': setAtivo(Math.min(N - 1, atual + 1)); break;
      case 'Home': setAtivo(0); break;
      case 'End': setAtivo(N - 1); break;
      case 'Escape': setAtivo(null); break;
      default: return;
    }
    e.preventDefault();
  };
  const esquerda = selecionado == null ? 0 : (x(selecionado) / W) * 100;
  return (
    <>
      {legenda && (
        <div className="legend" role="group" aria-label="Séries do gráfico">
          {series.map((s) => (
            <button key={s.chave} type="button" className="lg" style={{ '--c': s.cor } as React.CSSProperties} aria-pressed={!ocultas[s.chave]} onClick={() => alternar(s.chave)}>
              <i />{s.rotulo} {totais && <strong>{num(s.valores.reduce((a, b) => a + b, 0))}</strong>}
            </button>
          ))}
        </div>
      )}
      <div className="lc">
        <div className="lc-y" style={{ height: H }}>
          {[0, 1, 2, 3, 4].map((k) => <span key={k} style={{ top: `${100 - k * 25}%` }}>{num(passo * k)}</span>)}
        </div>
        <div
          className="lc-plot" ref={plot} style={{ height: H }}
          tabIndex={N > 0 ? 0 : undefined} role="group" aria-label={aria}
          aria-describedby={selecionado == null ? ajudaId : `${ajudaId} ${dicaId}`}
          onPointerMove={mover} onPointerDown={mover}
          onPointerLeave={() => { if (document.activeElement !== plot.current) setAtivo(null); }}
          onFocus={() => setAtivo((i) => i ?? 0)} onBlur={() => setAtivo(null)} onKeyDown={teclado}
        >
          <span className="sr" id={ajudaId}>Use as setas para consultar os pontos, Home e End para ir ao início e ao fim, e Escape para fechar os valores.</span>
          <span className="sr" aria-live="polite" aria-atomic="true">{selecionado != null ? `${tituloDica ? tituloDica(selecionado) : rotulos[selecionado]}. ${vis.map((s) => `${s.rotulo}: ${num(s.valores[selecionado])}`).join('. ')}` : ''}</span>
          <div className="lc-grid"><span /><span /><span /><span /><span /></div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} role="img" aria-label={aria}>
            {selecionado != null && <line x1={x(selecionado)} x2={x(selecionado)} y1={0} y2={H} stroke="#0D2925" strokeOpacity={0.35} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
            {referencia != null && <line x1={0} x2={W} y1={y(referencia)} y2={y(referencia)} stroke={corReferencia} strokeWidth={2} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
            {vis.map((s) => {
              const pts = s.valores.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
              return (
                <g key={s.chave}>
                  {N > 1 && <path d={`M0,${H} L${pts.split(' ').join(' L')} L${W},${H} Z`} fill={s.cor} fillOpacity={preenchimento} />}
                  {N > 1 && <polyline points={pts} fill="none" stroke={s.cor} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.tracejada ? '6 5' : undefined} vectorEffect="non-scaling-stroke" />}
                </g>
              );
            })}
          </svg>
          {N === 1 && selecionado == null && vis.map((s) => (
            <span key={s.chave} className="lc-dot" style={{ left: '50%', top: `${(y(s.valores[0]) / H) * 100}%`, background: s.cor }} />
          ))}
          {marcaAtual && vis[0] && N > 1 && selecionado == null && (
            <span className="lc-dot" style={{ left: '100%', top: `${(y(vis[0].valores[N - 1]) / H) * 100}%`, background: vis[0].cor, boxShadow: `0 0 0 4px ${vis[0].cor}40` }} />
          )}
          {selecionado != null && (
            <div>
              {vis.map((s) => <span key={s.chave} className="lc-dot" style={{ left: `${esquerda}%`, top: `${(y(s.valores[selecionado]) / H) * 100}%`, background: s.cor }} />)}
              <div className="lc-tip" role="tooltip" id={dicaId} style={{ left: `clamp(0px, calc(${esquerda}% - 105px), max(0px, calc(100% - 210px)))` }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>{tituloDica ? tituloDica(selecionado) : rotulos[selecionado]}</div>
                {vis.map((s) => (
                  <div className="tr" key={s.chave}><span><span className="sw" style={{ background: s.cor }} />{s.rotulo}</span><strong>{num(s.valores[selecionado])}</strong></div>
                ))}
                {extraDica?.(selecionado)}
              </div>
            </div>
          )}
        </div>
        <span />
        <div className="lc-x">{amostra(rotulos, ticksX).map((i) => <span key={i} style={{ left: `${(x(i) / W) * 100}%`, transform: N === 1 ? 'translateX(-50%)' : i === 0 ? undefined : i === N - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{rotulos[i]}</span>)}</div>
      </div>
    </>
  );
}

export function BarraH({ rotulo, valor, total, cor, direita, larguraRotulo }: { rotulo: ReactNode; valor: number; total: number; cor: string; direita?: ReactNode; larguraRotulo?: string }) {
  const w = pct(valor, total);
  return (
    <div className="hbar" style={{ '--lw': larguraRotulo ?? '120px' } as React.CSSProperties}>
      <span>{rotulo}</span>
      <div className="track"><div className="fill" style={{ width: `${w}%`, background: cor }} /></div>
      <span className="r">{direita ?? <><strong>{w}%</strong> <span style={{ color: 'var(--muted)' }}>· {num(valor)}</span></>}</span>
    </div>
  );
}

export function Pilha({ partes }: { partes: Array<{ rotulo: string; valor: number; cor: string; tinta?: string }> }) {
  const tot = partes.reduce((a, p) => a + p.valor, 0) || 1;
  const visiveis = useMemo(() => partes.filter((p) => p.valor > 0), [partes]);
  if (!visiveis.length) return <div className="stack" style={{ background: 'rgba(255,255,255,.12)' }} />;
  return (
    <div className="stack">
      {visiveis.map((p) => (
        <span key={p.rotulo} title={p.rotulo} style={{ flex: p.valor, background: p.cor, color: p.tinta ?? '#fff' }}>{pct(p.valor, tot)}%</span>
      ))}
    </div>
  );
}

export function Segmentos({ etapa, total = 5 }: { etapa: number; total?: number }) {
  return (
    <div className="segs" aria-label={`Etapa ${etapa} de ${total}`}>
      {Array.from({ length: total }, (_, i) => i + 1).map((k) => (
        <span key={k} style={{ background: k <= etapa ? (etapa >= total ? '#059669' : '#D97706') : '#E1EAE6' }} />
      ))}
    </div>
  );
}

export function Kpi({ rotulo, valor, sub, cor }: { rotulo: string; valor: ReactNode; sub: ReactNode; cor: string }) {
  return <div className="kpi" style={{ '--k': cor } as React.CSSProperties}><span className="l">{rotulo}</span><span className="v">{valor}</span><span className="s">{sub}</span></div>;
}

export function Ck({ rotulo, valor, sub, cor }: { rotulo: string; valor: ReactNode; sub: ReactNode; cor: string }) {
  return <div className="ck" style={{ '--k': cor } as React.CSSProperties}><span className="l">{rotulo}</span><strong>{valor}</strong><span className="s">{sub}</span></div>;
}

export function Banner({ titulo, sub, pilulas }: { titulo: string; sub: string; pilulas?: Array<[ReactNode, string]> }) {
  return (
    <div className="sbanner">
      <div><h2>{titulo}</h2><p>{sub}</p></div>
      {pilulas && <div className="sb-p">{pilulas.map(([v, l]) => <span key={l}><b>{v}</b>{l}</span>)}</div>}
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
