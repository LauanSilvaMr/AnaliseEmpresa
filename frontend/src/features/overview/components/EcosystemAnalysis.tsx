import { useState, type ReactElement } from 'react';
import type { modeloDimensoes, modeloEvolucao, modeloTrilhas } from '../model';
import { fmtPts, mesNome, num } from '../model';
import type { Periodo } from '../types';

type Evolucao = ReturnType<typeof modeloEvolucao>;
type Trilhas = ReturnType<typeof modeloTrilhas>;
type Dimensoes = ReturnType<typeof modeloDimensoes>;
type Aba = 'evolucao' | 'trilha' | 'dimensoes';

const ABAS: Array<{ id: Aba; rotulo: string; radio: string }> = [
  { id: 'evolucao', rotulo: 'Evolução', radio: 't1' },
  { id: 'trilha', rotulo: 'Por trilha', radio: 't2' },
  { id: 'dimensoes', rotulo: 'Dimensões', radio: 't3' },
];

function Resumo({ itens }: { itens: Array<{ rotulo: string; valor: string | number; cor?: string }> }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
      {itens.map((i) => (
        <div key={i.rotulo} style={{ padding: '12px 14px', borderRadius: 14, background: '#f5f9f7', border: '1px solid #e1eae6', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="sub" style={{ fontSize: 12 }}>
            {i.rotulo}
          </span>
          <b style={{ fontSize: 17, color: i.cor }}>{i.valor}</b>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Evolução */

function Legenda({ icone, titulo, texto, opacidade = 1 }: { icone: ReactElement; titulo: string; texto: string; opacidade?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,.06)', opacity: opacidade }}>
      <span aria-hidden="true" style={{ flex: '0 0 34px', display: 'flex', justifyContent: 'center' }}>
        {icone}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <b style={{ fontSize: 13, color: '#fff' }}>{titulo}</b>
        <span style={{ fontSize: 12, lineHeight: 1.4, color: '#cfe4de' }}>{texto}</span>
      </span>
    </div>
  );
}

function EvolutionChart({ ev, comparar }: { ev: Evolucao; comparar: boolean }) {
  const [hover, setHover] = useState(-1);
  const N = ev.serie.length;
  const mostrarAnterior = comparar && ev.temAnterior;
  const destaque = hover >= 0 ? hover : N - 1;
  const ponto = hover >= 0 ? ev.serie[hover] : null;
  const fx = hover >= 0 ? (hover + 0.5) / N : 0;
  return (
    <div style={{ background: '#0e3a34', borderRadius: 18, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="hd">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="h2" style={{ color: '#fff' }}>
            Evolução do índice de maturidade
          </h2>
          <p className="sub" style={{ color: '#a9c9bf' }}>
            Quanto mais alta a linha, mais madura é a média das startups · últimos {ev.nLabel}
          </p>
        </div>
      </div>
      <div role="group" aria-label="Como ler o gráfico" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(210px,100%),1fr))', gap: 10 }}>
        <Legenda
          icone={<svg width="34" height="10"><path d="M2 5H32" stroke="#7fd4bd" strokeWidth="4" strokeLinecap="round" /></svg>}
          titulo="Linha verde: média"
          texto="Nota média das startups em cada mês."
        />
        <Legenda
          icone={<span style={{ display: 'block', width: 34, height: 16, borderRadius: 6, background: 'rgba(106,168,255,.45)' }} />}
          titulo="Faixa azul: a maioria"
          texto="Metade das startups fica dentro desta faixa (P25–P75)."
          opacidade={ev.faixa ? 1 : 0.4}
        />
        <Legenda
          icone={<svg width="34" height="10"><path d="M2 5H32" stroke="#ff8fab" strokeWidth="2.8" strokeDasharray="2 5" strokeLinecap="round" /></svg>}
          titulo="Pontilhado rosa: antes"
          texto="Como estava no período anterior, para comparar."
          opacidade={mostrarAnterior ? 1 : 0.4}
        />
        <Legenda
          icone={<svg width="34" height="10"><path d="M1 5H33" stroke="#f2c071" strokeWidth="2.5" strokeDasharray="7 5" /></svg>}
          titulo="Tracejado âmbar: meta"
          texto={`Meta de ${ev.meta}. Linha acima dela = meta atingida.`}
        />
      </div>
      {N === 0 ? (
        <p role="note" style={{ margin: 0, padding: '40px 16px', textAlign: 'center', color: '#cfe4de', border: '1px dashed rgba(255,255,255,.2)', borderRadius: 14 }}>
          Nenhuma publicação no período selecionado.
        </p>
      ) : (
        <div style={{ position: 'relative', height: 340, margin: '8px 6px 30px 40px' }}>
          {ev.grade.map((g) => (
            <div key={g.v} aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: `${g.top}%`, borderTop: '1px dashed rgba(255,255,255,.12)' }}>
              <span style={{ position: 'absolute', left: -36, top: -8, width: 28, textAlign: 'right', fontSize: 11, color: '#a9c9bf' }}>{g.v}</span>
            </div>
          ))}
          <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible' }}>
            <defs>
              <linearGradient id="gEv" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#7fd4bd" stopOpacity=".24" />
                <stop offset="1" stopColor="#7fd4bd" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ev.faixa && <path d={ev.faixa} fill="rgba(106,168,255,.24)" />}
            <path d={ev.area} fill="url(#gEv)" />
            {mostrarAnterior && (
              <path d={ev.anterior} fill="none" stroke="#ff8fab" strokeWidth="2.6" strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            )}
            <path d={ev.linha} fill="none" stroke="#7fd4bd" strokeWidth="3.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: `${ev.metaTop}%`, borderTop: '2px dashed #f2c071' }}>
            <span style={{ position: 'absolute', right: 0, top: -20, fontSize: 11, fontWeight: 700, color: '#f2c071' }}>Meta {ev.meta}</span>
          </div>
          {ev.pontos.map((p, i) => {
            const grande = i === destaque;
            const t = grande ? 15 : 10;
            return (
              <span key={`p${i}`} aria-hidden="true">
                <span
                  style={{
                    position: 'absolute',
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    width: t,
                    height: t,
                    margin: `${-t / 2}px 0 0 ${-t / 2}px`,
                    borderRadius: '50%',
                    background: grande ? '#7fd4bd' : '#0e3a34',
                    border: '2.5px solid #7fd4bd',
                    boxSizing: 'border-box',
                    boxShadow: grande ? '0 0 0 6px rgba(127,212,189,.25)' : 'none',
                    pointerEvents: 'none',
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    transform: 'translate(-50%,-190%)',
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#fff',
                    opacity: grande ? 1 : 0,
                    pointerEvents: 'none',
                  }}
                >
                  {p.v}
                </span>
              </span>
            );
          })}
          {ev.serie.map((p, i) => (
            <div
              key={p.mes}
              tabIndex={0}
              role="img"
              aria-label={`${mesNome(p.mes)} ${p.mes.slice(0, 4)}, média ${Math.round(p.media * 10) / 10}${num(p.anterior) ? `, período anterior ${p.anterior}` : ''}`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(-1)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(-1)}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${(i / N) * 100}%`,
                width: `${100 / N}%`,
                background: hover === i ? 'rgba(255,255,255,.07)' : 'transparent',
                borderRadius: 8,
                outline: 'none',
              }}
            />
          ))}
          {ponto && (
            <div
              style={{
                position: 'absolute',
                top: -6,
                left: `${fx * 100}%`,
                transform: `translateX(${fx > 0.7 ? '-105%' : fx < 0.3 ? '5%' : '-50%'})`,
                background: '#fff',
                color: '#0d2925',
                borderRadius: 12,
                padding: '10px 14px',
                boxShadow: '0 12px 28px -8px rgba(0,0,0,.45)',
                fontSize: 12,
                lineHeight: 1.55,
                pointerEvents: 'none',
                whiteSpace: 'nowrap',
                zIndex: 3,
              }}
            >
              <b style={{ fontSize: 13 }}>{mesNome(ponto.mes)}</b>
              <br />
              Média <b>{Math.round(ponto.media * 10) / 10}</b> · {fmtPts(ponto.media - ev.meta)} da meta
              <br />
              P25–P75: {num(ponto.p25) && num(ponto.p75) ? `${ponto.p25} a ${ponto.p75}` : '—'}
              <br />
              Anterior: {num(ponto.anterior) ? ponto.anterior : '—'}
            </div>
          )}
          <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', display: 'flex', marginTop: 8 }}>
            {ev.rotulos.map((r, i) => (
              <span key={`${r}-${i}`} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: '#a9c9bf' }}>
                {r}
              </span>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 16, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,.12)' }}>
        <div>
          <p className="kpi" style={{ fontSize: 26, color: '#8fe3cc' }}>
            {ev.crescimento}
          </p>
          <p className="sub" style={{ color: '#a9c9bf' }}>
            crescimento em {ev.nLabel}
          </p>
        </div>
        <div>
          <p className="kpi" style={{ fontSize: 26, color: ev.abaixoDaMeta ? '#f2c071' : '#8fe3cc' }}>
            {ev.distanciaMeta}
          </p>
          <p className="sub" style={{ color: '#a9c9bf' }}>
            distância até a meta de {ev.meta}
          </p>
        </div>
        <div>
          <p className="kpi" style={{ fontSize: 26, color: '#ff9db6', opacity: mostrarAnterior ? 1 : 0.4 }}>
            {ev.contraAnterior}
          </p>
          <p className="sub" style={{ color: '#a9c9bf' }}>
            contra o período anterior
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Por trilha */

function TrailsChart({ tr, nLabel }: { tr: Trilhas; nLabel: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 id="comp" className="h2">
          Startups avaliadas por trilha
        </h2>
        <p className="sub">Acumulado de avaliações aprovadas · últimos {nLabel}</p>
      </div>
      <Resumo
        itens={[
          { rotulo: 'Total avaliadas', valor: tr.total },
          { rotulo: 'Maior trilha', valor: tr.maior },
          { rotulo: 'Menor trilha', valor: tr.menor },
          { rotulo: 'Novas no período', valor: tr.novas },
        ]}
      />
      <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 520px', maxWidth: 680, minWidth: 0 }}>
          <div style={{ position: 'relative', height: 300, margin: '28px 0 32px 34px' }}>
            {tr.grade.map((g) => (
              <div key={g.top} aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: `${g.top}%`, borderTop: '1px dashed #dbe7e2' }}>
                <span style={{ position: 'absolute', left: -34, top: -8, width: 26, textAlign: 'right', fontSize: 11, color: '#4a625d' }}>{g.v}</span>
              </div>
            ))}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-end', gap: 14, padding: '0 6px' }}>
              {tr.colunas.map((c, i) => (
                <div key={`${c.mes}-${i}`} title={c.dica} aria-label={c.dica} role="img" style={{ flex: 1, height: `${c.altura}%`, display: 'flex', flexDirection: 'column', position: 'relative' }}>
                  <span style={{ position: 'absolute', bottom: '100%', left: 0, right: 0, textAlign: 'center', fontSize: 13, fontWeight: 800, marginBottom: 4 }}>{c.total}</span>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', gap: 3, minHeight: 0 }}>
                    {c.segmentos.map((s) => (
                      <div key={s.id} style={{ flex: `${s.n} 1 0%`, background: s.cor, borderRadius: 8 }} />
                    ))}
                  </div>
                  <span style={{ position: 'absolute', top: '100%', left: 0, right: 0, textAlign: 'center', fontSize: 11, color: '#4a625d', marginTop: 8 }}>{c.mes}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div style={{ flex: '1 1 230px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {tr.legenda.map((r) => (
              <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                <i aria-hidden="true" style={{ width: 12, height: 12, borderRadius: '50%', background: r.cor }} />
                <span style={{ flex: 1, fontWeight: 600 }}>{r.nome}</span>
                <b>{r.v}</b>
                <span className="sub" style={{ width: 40, textAlign: 'right' }}>
                  {r.pct}
                </span>
              </li>
            ))}
          </ul>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: '#4a625d', paddingTop: 10, borderTop: '1px solid #e8efec' }}>
            <b style={{ color: '#0d2925' }}>Leitura:</b> {tr.leitura}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Dimensões */

function DimensionsRadar({ dm }: { dm: Dimensoes }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 id="dim" className="h2">
          Maturidade por dimensão
        </h2>
        <p className="sub">Onde o ecossistema está forte e onde precisa melhorar · meta {dm.meta}</p>
      </div>
      <Resumo
        itens={[
          { rotulo: 'Mais forte', valor: dm.forte, cor: '#14574b' },
          { rotulo: 'Mais fraca', valor: dm.fraca, cor: '#94560f' },
          { rotulo: 'Abaixo da meta', valor: dm.abaixo, cor: '#0d2925' },
          { rotulo: 'Média das dimensões', valor: dm.media, cor: '#0d2925' },
        ]}
      />
      <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'center' }}>
        {dm.vazio ? (
          <p role="note" className="sub" style={{ flex: '1 1 440px', padding: 24, textAlign: 'center', border: '1px dashed #d3e0db', borderRadius: 14 }}>
            O radar precisa de pelo menos três dimensões publicadas.
          </p>
        ) : (
          <div style={{ position: 'relative', flex: '1 1 440px', maxWidth: 640, aspectRatio: '4/3' }}>
            <svg viewBox="0 0 400 300" role="img" aria-label={dm.aria} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', fontFamily: 'inherit' }}>
              {dm.aneis.map((pontos, i) => (
                <polygon key={i} points={pontos} fill="none" stroke={i === 3 ? '#dbe7e2' : '#e3ece8'} />
              ))}
              <path d={dm.eixos} stroke="#e8efec" fill="none" />
              {dm.temAnterior && (
                <polygon points={dm.anterior} fill="none" stroke="#5b8def" strokeWidth="2.2" strokeDasharray="3 5" strokeLinejoin="round" />
              )}
              <polygon points={dm.metaPoligono} fill="none" stroke="#c98a2b" strokeWidth="2" strokeDasharray="7 5" />
              <polygon points={dm.atual} fill="rgba(20,87,75,.2)" stroke="#14574b" strokeWidth="3" strokeLinejoin="round" />
            </svg>
            {dm.pontos.map((d) => (
              <span
                key={d.id}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${d.x}%`,
                  top: `${d.y}%`,
                  width: 14,
                  height: 14,
                  margin: '-7px 0 0 -7px',
                  borderRadius: '50%',
                  background: '#fff',
                  border: `3px solid ${d.ok ? '#14574b' : '#d99a38'}`,
                  boxSizing: 'border-box',
                }}
              />
            ))}
            {dm.rotulos.map((l) => (
              <span
                key={l.id}
                style={{
                  position: 'absolute',
                  left: `${l.x}%`,
                  top: `${l.y}%`,
                  transform: `translate(${l.tx},${l.ty})`,
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#4a625d',
                  whiteSpace: 'nowrap',
                }}
              >
                {l.nome} <b style={{ color: l.ok ? '#14574b' : '#94560f' }}>{l.v}</b>
              </span>
            ))}
          </div>
        )}
        <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {dm.linhas.map((r) => (
            <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <span style={{ fontWeight: 600 }}>{r.nome}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <b>{r.v}</b>
                  <span className="pill" style={{ background: r.ok ? '#dff1ea' : '#fbead5', color: r.ok ? '#0f4a3f' : '#7a4a0c' }}>
                    {r.chip}
                  </span>
                </span>
              </div>
              <div className="bar" style={{ position: 'relative', overflow: 'visible' }}>
                <i style={{ width: `${r.v}%`, background: r.ok ? '#14574b' : '#d99a38' }} />
                <span aria-hidden="true" style={{ position: 'absolute', left: `${dm.meta}%`, top: -4, width: 2, height: 16, background: '#0d2925' }} />
              </div>
              {r.variacao && (
                <span className="sub" style={{ fontSize: 12 }}>
                  {r.variacao}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Como ler o gráfico" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12, fontWeight: 600, color: '#4a625d' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <i aria-hidden="true" style={{ width: 16, height: 10, borderRadius: 3, background: 'rgba(20,87,75,.3)', border: '2px solid #14574b', boxSizing: 'border-box' }} />
          Verde: índice atual
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, opacity: dm.temAnterior ? 1 : 0.4 }}>
          <svg width="24" height="8" aria-hidden="true">
            <path d="M0 4H24" stroke="#5b8def" strokeWidth="2.5" strokeDasharray="3 4" />
          </svg>
          Azul pontilhado: período anterior
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <svg width="24" height="8" aria-hidden="true">
            <path d="M0 4H24" stroke="#c98a2b" strokeWidth="2.5" strokeDasharray="7 4" />
          </svg>
          Âmbar tracejado: meta
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <i aria-hidden="true" style={{ width: 11, height: 11, borderRadius: '50%', background: '#fff', border: '3px solid #d99a38', boxSizing: 'border-box' }} />
          Ponto âmbar: abaixo da meta
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Seção */

export interface EcosystemAnalysisProps {
  periodo: Periodo;
  comparar: boolean;
  demo: boolean;
  ev: Evolucao;
  tr: Trilhas;
  dm: Dimensoes;
  setPeriodo: (p: Periodo) => void;
  alternarComparar: () => void;
  redefinir: () => void;
}

export function EcosystemAnalysis(p: EcosystemAnalysisProps) {
  const [aba, setAba] = useState<Aba>('evolucao');
  const periodos: Array<{ k: Periodo; l: string }> = [
    { k: '3m', l: '3 meses' },
    { k: '6m', l: '6 meses' },
    { k: '12m', l: '12 meses' },
  ];
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="h2" style={{ fontSize: 22 }}>
            Análise do ecossistema
          </h2>
          <p className="sub">Período e comparação atuam no gráfico de evolução. Passe o mouse sobre ele para ver cada mês.</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', maxWidth: '100%' }}>
          <div role="group" aria-label="Período" style={{ display: 'flex', flexWrap: 'wrap', maxWidth: '100%', background: '#e6eeea', borderRadius: 12, padding: 4, gap: 4 }}>
            {periodos.map((o) => {
              const on = p.periodo === o.k;
              return (
                <button
                  key={o.k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => p.setPeriodo(o.k)}
                  style={{
                    fontSize: 13,
                    fontWeight: on ? 700 : 600,
                    background: on ? '#fff' : 'transparent',
                    color: on ? '#0d2925' : '#4a625d',
                    border: 0,
                    borderRadius: 9,
                    padding: '11px 16px',
                    boxShadow: on ? '0 1px 3px rgba(13,41,37,.12)' : 'none',
                  }}
                >
                  {o.l}
                </button>
              );
            })}
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, background: '#fff', border: '1px solid #e1eae6', borderRadius: 12, padding: '12px 14px', cursor: 'pointer', maxWidth: '100%', boxSizing: 'border-box' }}>
            <input type="checkbox" checked={p.comparar} onChange={p.alternarComparar} style={{ accentColor: '#14574b', width: 16, height: 16, margin: 0, flexShrink: 0 }} />
            Comparar com período anterior
          </label>
          {p.demo && (
            <button type="button" onClick={p.redefinir} style={{ fontSize: 13, fontWeight: 700, background: '#fff', color: '#0d2925', border: '1px solid #e1eae6', borderRadius: 12, padding: '12px 16px', maxWidth: '100%', boxSizing: 'border-box' }}>
              Redefinir demonstração
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '2.4 1 min(640px, 100%)', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }} aria-label="Gráficos do ecossistema">
          {ABAS.map((a) => (
            <input
              key={a.id}
              className="tr"
              type="radio"
              name="gt"
              id={a.radio}
              aria-label={a.rotulo}
              checked={aba === a.id}
              onChange={() => setAba(a.id)}
            />
          ))}
          <div className="tabs">
            {ABAS.map((a) => (
              <label key={a.id} htmlFor={a.radio}>
                {a.rotulo}
              </label>
            ))}
          </div>
          <div className="pn p1">
            <EvolutionChart ev={p.ev} comparar={p.comparar} />
          </div>
          <div className="pn p2">
            <TrailsChart tr={p.tr} nLabel={p.ev.nLabel} />
          </div>
          <div className="pn p3">
            <DimensionsRadar dm={p.dm} />
          </div>
        </section>
      </div>
    </>
  );
}
