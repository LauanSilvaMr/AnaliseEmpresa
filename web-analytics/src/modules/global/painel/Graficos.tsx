/**
 * Gráficos SVG do layout V5 (sem biblioteca externa): linhas com cursor de precisão, colunas,
 * minigráficos com pico, barras, rosca e mapa de calor. Redesenham na largura real do cartão.
 * O cursor mostra o ponto medido mais próximo — não interpola contagens entre buckets.
 */
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { num, dec } from './formato';

export interface Serie {
  n: string;
  c: string;
  v: number[];
}

/** Largura real do contêiner (ResizeObserver). */
function useLargura<T extends HTMLElement>(inicial = 600) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(inicial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setW(Math.max(220, Math.round(el.clientWidth || inicial)));
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [inicial]);
  return [ref, w] as const;
}

interface Dica {
  x: number;
  y: number;
  titulo: string;
  linhas: Array<{ c?: string; n: string; v: string }>;
  rodape?: string;
}

/** Dica flutuante (position:fixed), reposicionada para não sair da tela. */
export function DicaFlutuante({ dica }: { dica: Dica | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useEffect(() => {
    if (!dica || !ref.current) return;
    const tw = ref.current.offsetWidth;
    const th = ref.current.offsetHeight;
    let left = dica.x + 16;
    let top = dica.y - th - 10;
    if (left + tw > window.innerWidth - 8) left = dica.x - tw - 16;
    if (top < 8) top = dica.y + 16;
    setPos({ left, top });
  }, [dica]);
  if (!dica) return null;
  return (
    <div ref={ref} className="chtip" style={pos} role="presentation">
      <b>{dica.titulo}</b>
      {dica.linhas.map((l, i) => (
        <div key={i}>
          {l.c && <i style={{ background: l.c }} />}
          <span>{l.n}</span>
          <strong>{l.v}</strong>
        </div>
      ))}
      {dica.rodape && <div className="tpk">{dica.rodape}</div>}
    </div>
  );
}

const tetoBonito = (v: number) => {
  if (!(v > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};
const fmtValor = (v: number, unidade = '') => (Math.abs(v) < 10 && v % 1 ? dec(v, 1) : num(Math.round(v))) + unidade;

export function GraficoLinhas({
  rotulos,
  series,
  altura = 200,
  area = 'primeira',
  pontos = false,
  valores = false,
  unidade = '',
  aria,
}: {
  rotulos: string[];
  series: Serie[];
  altura?: number;
  area?: 'primeira' | 'todas' | 'nenhuma';
  pontos?: boolean;
  valores?: boolean;
  unidade?: string;
  aria: string;
}) {
  const [ref, W] = useLargura<HTMLDivElement>();
  const [ativo, setAtivo] = useState<number | null>(null);
  const [dica, setDica] = useState<Dica | null>(null);
  const n = rotulos.length;
  if (n === 0 || series.every((s) => s.v.every((x) => !x))) return <div ref={ref} className="placeholder">Sem dados medidos neste período.</div>;
  const H = altura, L = 44, R = 16, T = valores ? 22 : 14, B = 26, iw = W - L - R, ih = H - T - B;
  const mx = tetoBonito(Math.max(...series.flatMap((s) => s.v)));
  const X = (i: number) => (n === 1 ? L + iw / 2 : L + 14 + ((iw - 28) * i) / (n - 1));
  const Y = (v: number) => T + ih - (ih * v) / mx;
  const passo = Math.ceil(n / Math.max(2, Math.floor(iw / 70)));
  const mover = (e: ReactMouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) * W) / r.width;
    const i = n === 1 ? 0 : Math.min(n - 1, Math.max(0, Math.round(((px - L - 14) / (iw - 28)) * (n - 1))));
    setAtivo(i);
    setDica({ x: e.clientX, y: e.clientY, titulo: rotulos[i], linhas: series.map((s) => ({ c: s.c, n: s.n, v: fmtValor(s.v[i] ?? 0, unidade) })) });
  };
  const sair = () => {
    setAtivo(null);
    setDica(null);
  };
  return (
    <div ref={ref}>
      <svg className="lcsvg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria} onMouseMove={mover} onMouseLeave={sair}>
        {[0, 1, 2, 3, 4].map((k) => {
          const y = T + (ih * k) / 4;
          return (
            <g key={k}>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke="#e7eeea" />
              <text x={L - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="#60756e">{num(Math.round(mx * (1 - k / 4)))}</text>
            </g>
          );
        })}
        {rotulos.map((l, i) => (i % passo === 0 || i === n - 1 ? <text key={i} x={X(i)} y={H - 7} textAnchor="middle" fontSize="10.5" fill="#60756e">{l}</text> : null))}
        {series.map((s, si) => {
          const pts = s.v.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
          return (
            <g key={s.n}>
              {(area === 'todas' || (area === 'primeira' && si === 0)) && n > 1 && <polygon points={`${X(0)},${T + ih} ${pts} ${X(n - 1)},${T + ih}`} fill={s.c} opacity=".12" />}
              <polyline points={pts} fill="none" stroke={s.c} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
              {(pontos || n === 1) &&
                s.v.map((v, i) => (
                  <g key={i}>
                    <circle cx={X(i)} cy={Y(v)} r="3.6" fill="#fff" stroke={s.c} strokeWidth="2" />
                    {valores && <text x={X(i)} y={Y(v) - 9} textAnchor="middle" fontSize="11" fontWeight="800" fill="#12352d">{num(v)}</text>}
                  </g>
                ))}
            </g>
          );
        })}
        {ativo !== null && (
          <g>
            <line x1={X(ativo)} x2={X(ativo)} y1={T} y2={T + ih} stroke="#14574b" strokeWidth="1" strokeDasharray="3 3" />
            {series.map((s) => <circle key={s.n} cx={X(ativo)} cy={Y(s.v[ativo] ?? 0)} r="5" fill={s.c} stroke="#fff" strokeWidth="2" />)}
          </g>
        )}
      </svg>
      <DicaFlutuante dica={dica} />
    </div>
  );
}

export function GraficoColunas({ rotulos, valores, cores, unidade = '', aria, altura = 200 }: { rotulos: string[]; valores: number[]; cores: string[]; unidade?: string; aria: string; altura?: number }) {
  const [ref, W] = useLargura<HTMLDivElement>();
  const n = rotulos.length;
  if (!n) return <div ref={ref} className="placeholder">Sem dados medidos neste período.</div>;
  const H = altura, L = 44, R = 16, T = 22, B = 26, iw = W - L - R, ih = H - T - B;
  const mx = tetoBonito(Math.max(...valores));
  const bw = Math.min(64, (iw / n) * 0.5);
  return (
    <div ref={ref}>
      <svg className="lcsvg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
        {[0, 1, 2, 3, 4].map((k) => {
          const y = T + (ih * k) / 4;
          return (
            <g key={k}>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke="#e7eeea" />
              <text x={L - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="#60756e">{num(Math.round(mx * (1 - k / 4)))}</text>
            </g>
          );
        })}
        {valores.map((v, i) => {
          const cx = L + (iw * (i + 0.5)) / n;
          const h = (ih * v) / mx;
          return (
            <g key={rotulos[i] + i} className="colb">
              <rect x={cx - bw / 2} y={T + ih - h} width={bw} height={h} rx="6" fill={cores[i % cores.length]}>
                <title>{`${rotulos[i]}: ${num(v)}${unidade}`}</title>
              </rect>
              <text x={cx} y={T + ih - h - 6} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#12352d">{num(v)}</text>
              <text x={cx} y={H - 7} textAnchor="middle" fontSize="10.5" fill="#60756e">{rotulos[i].length > 14 ? rotulos[i].slice(0, 13) + '…' : rotulos[i]}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Minigráfico de um indicador: série real do período, com o pico identificado. */
export function Sparkline({ valores, rotulos, cor, nome, unidade = '' }: { valores: number[]; rotulos: string[]; cor: string; nome: string; unidade?: string }) {
  const [ref, W] = useLargura<HTMLDivElement>(160);
  const [ativo, setAtivo] = useState<number | null>(null);
  const [dica, setDica] = useState<Dica | null>(null);
  const n = valores.length;
  if (n < 2 || valores.every((v) => !v)) return <div ref={ref} className="mini-vazio">Sem série no período</div>;
  const H = 58, T = 20, B = 6, ih = H - T - B, pd = 8;
  const mxv = Math.max(...valores), mnv = Math.min(...valores), folga = (mxv - mnv || 1) * 0.12;
  const mx = mxv + folga, mn = Math.max(0, mnv - folga);
  const X = (i: number) => pd + ((W - 2 * pd) * i) / (n - 1);
  const Y = (v: number) => T + ih - (ih * (v - mn)) / (mx - mn);
  const pts = valores.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
  const pk = valores.indexOf(mxv);
  const mover = (e: ReactMouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.min(n - 1, Math.max(0, Math.round((((e.clientX - r.left) * W) / r.width - pd) / ((W - 2 * pd) / (n - 1)))));
    setAtivo(i);
    setDica({ x: e.clientX, y: e.clientY, titulo: rotulos[i] ?? '', linhas: [{ c: cor, n: nome, v: fmtValor(valores[i], unidade) }], rodape: i === pk ? '★ Pico do período' : undefined });
  };
  return (
    <div ref={ref} className="mini mini-line">
      <svg className="lcsvg spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${nome}: pico em ${rotulos[pk] ?? ''}`} onMouseMove={mover} onMouseLeave={() => { setAtivo(null); setDica(null); }}>
        <line x1={pd} x2={W - pd} y1={T + ih} y2={T + ih} stroke="#e7eeea" />
        <polygon points={`${X(0)},${T + ih} ${pts} ${X(n - 1)},${T + ih}`} fill={cor} opacity=".12" />
        <polyline points={pts} fill="none" stroke={cor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(pk)} cy={Y(mxv)} r="3.4" fill="#fff" stroke={cor} strokeWidth="2" />
        <text x={W - pd} y="10" textAnchor="end" fontSize="10" fontWeight="700" fill="#3b574e">{`pico ${rotulos[pk] ?? ''} · ${fmtValor(mxv, unidade)}`}</text>
        {ativo !== null && <line x1={X(ativo)} x2={X(ativo)} y1={T} y2={T + ih} stroke="#14574b" strokeWidth="1" strokeDasharray="3 3" />}
      </svg>
      <DicaFlutuante dica={dica} />
    </div>
  );
}

/** Barras horizontais proporcionais ao maior valor. */
export function Barras({ itens, vazio = 'Sem dados medidos neste período.' }: { itens: Array<{ rotulo: string; valor: number; exibir?: string }>; vazio?: string }) {
  if (!itens.length || itens.every((i) => !i.valor)) return <div className="placeholder">{vazio}</div>;
  const mx = Math.max(...itens.map((i) => i.valor));
  return (
    <>
      {itens.map((it, i) => (
        <div className="barrow" key={it.rotulo + i}>
          <span title={it.rotulo}>{it.rotulo}</span>
          <div className="track"><i style={{ width: `${mx ? (it.valor / mx) * 100 : 0}%`, background: ['#14574b', '#2f9b83', '#387fbe', '#8170ba', '#d99a3d', '#d35d60'][i % 6] }} /></div>
          <b>{it.exibir ?? num(it.valor)}</b>
        </div>
      ))}
    </>
  );
}

export function Rosca({ fatias, centro, children }: { fatias: Array<{ rotulo: string; valor: number; cor: string }>; centro: ReactNode; children?: ReactNode }) {
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  let acc = 0;
  const grad = total
    ? fatias.map((f) => { const a = acc; acc += (f.valor / total) * 100; return `${f.cor} ${a}% ${acc}%`; }).join(',')
    : '#e8efeb 0% 100%';
  return (
    <div className="donutwrap">
      <div className="donut" style={{ background: `conic-gradient(${grad})` }}><span>{centro}</span></div>
      <div>
        {fatias.map((f) => (
          <div className="labelrow" key={f.rotulo}>
            <span><i className="dot" style={{ background: f.cor }} />{f.rotulo}</span>
            <b>{total ? Math.round((f.valor / total) * 100) + '%' : '—'}</b>
          </div>
        ))}
        {children}
      </div>
    </div>
  );
}

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const NIVEIS = ['#eaf2ee', '#d1e8df', '#a5d4c5', '#69a4a0', '#2f9b83', '#14574b'];
const NOMES_NIVEL = ['Sem eventos', 'Baixa', 'Moderada', 'Alta', 'Muito alta', 'Pico'];

/** Mapa de calor dia × hora a partir de peak_hours_heatmap (eventos reais por célula). */
export function MapaCalor({ celulas }: { celulas: Array<{ day: string; hour: number; events: number }> }) {
  const [dica, setDica] = useState<Dica | null>(null);
  const grade = DIAS.map((d) => Array.from({ length: 24 }, (_, h) => celulas.filter((c) => c.day === d && c.hour === h).reduce((s, c) => s + c.events, 0)));
  const max = Math.max(0, ...grade.flat());
  if (!max) return <div className="placeholder">Sem eventos com horário neste período.</div>;
  const nivel = (v: number) => (v <= 0 ? 0 : Math.min(5, Math.ceil((v / max) * 5)));
  let pico = { d: 0, h: 0 };
  grade.forEach((r, d) => r.forEach((v, h) => { if (v === max && !grade[pico.d][pico.h]) pico = { d, h }; if (v > grade[pico.d][pico.h]) pico = { d, h }; }));
  const picoDia = grade.map((r) => r.indexOf(Math.max(...r)));
  const hr = (h: number) => String(h).padStart(2, '0') + ':00';
  const faixa = (h: number) => hr(h) + '–' + hr((h + 1) % 24);
  return (
    <>
      <div className="heat-axis"><span /><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>23h</span></div>
      <div className="heat" onMouseLeave={() => setDica(null)}>
        {grade.map((linha, d) => (
          <div key={DIAS[d]} style={{ display: 'contents' }}>
            <small>{DIAS[d]}</small>
            {linha.map((v, h) => (
              <i
                key={h}
                className={`${d === pico.d && h === pico.h ? 'is-peak' : ''} ${picoDia[d] === h && v > 0 ? 'is-daypeak' : ''}`}
                style={{ background: NIVEIS[nivel(v)] }}
                aria-label={`${DIAS[d]} ${faixa(h)}: ${v} eventos`}
                onMouseMove={(e) =>
                  setDica({
                    x: e.clientX,
                    y: e.clientY,
                    titulo: `${DIAS[d]} · ${faixa(h)}`,
                    linhas: [
                      { c: NIVEIS[nivel(v)], n: 'Intensidade', v: NOMES_NIVEL[nivel(v)] },
                      { c: '#2f9b83', n: 'Eventos', v: num(v) },
                      { c: '#14574b', n: '% do pico', v: Math.round((v / max) * 100) + '%' },
                      { n: `Pico de ${DIAS[d]}`, v: linha[picoDia[d]] ? `${faixa(picoDia[d])} · ${num(linha[picoDia[d]])}` : '—' },
                    ],
                    rodape: v === max ? '★ Maior intensidade da semana' : v > 0 && picoDia[d] === h ? `★ Pico de ${DIAS[d]}` : undefined,
                  })
                }
              />
            ))}
          </div>
        ))}
      </div>
      <div className="legend">
        Menor intensidade <i className="dot" style={{ background: NIVEIS[1] }} /><i className="dot" style={{ background: NIVEIS[3] }} /><i className="dot" style={{ background: NIVEIS[5] }} /> Maior intensidade
        <span className="heat-peak">Pico da semana: <b>{DIAS[pico.d]} {faixa(pico.h)} · {num(max)}</b></span>
      </div>
      <DicaFlutuante dica={dica} />
    </>
  );
}

export function Legenda({ itens, children }: { itens: Array<[string, string, string?]>; children?: ReactNode }) {
  return (
    <div className="legend">
      {itens.map(([c, t, v]) => (
        <span key={t}><i className="dot" style={{ background: c }} />{t}{v != null && <> <b>{v}</b></>}</span>
      ))}
      {children}
    </div>
  );
}
