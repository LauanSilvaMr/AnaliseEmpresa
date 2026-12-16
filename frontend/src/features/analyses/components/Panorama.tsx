/** Panorama analítico: ritmo de entradas e publicações, distribuição por setor e funil por etapa. */
import { useMemo, useState, type MouseEvent, type ReactElement } from 'react';
import { ETAPAS } from '../config';
import { fmtPct1, formatarNota, pct, type Resumo } from '../lib';
import {
  MESES,
  SEMANA_CURTA,
  SEMANA_LONGA,
  diaDaSemana,
  diasNoMes,
  partes,
  periodoAnterior,
  serieDiaria,
  serieMensal,
  setores,
  soma,
  variacao,
} from '../panorama';
import type { EmpresaPanorama, LinhaFila } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');
const ROXO = '#5b3cc4';
const VERDE = '#15803d';

interface Visao {
  modo: 'mes' | 'dia';
  ano: number;
  mes: number;
  dia: number;
}

function Ritmo({ datas, agora }: { datas: EmpresaPanorama[]; agora: Date }): ReactElement {
  const hoje = partes(agora)!;
  const [v, setV] = useState<Visao>({ modo: 'mes', ano: hoje.ano, mes: hoje.mes, dia: hoje.dia });
  const [foco, setFoco] = useState<number | null>(null);
  const porDia = v.modo === 'dia';
  const serie = porDia ? serieDiaria(datas, v.ano, v.mes, v.dia, agora) : serieMensal(datas, v.ano, v.mes, agora);
  const E = serie.entradas;
  const P = serie.publicadas;
  const totalE = soma(E);
  const totalP = soma(P);
  const decorridos = E.filter((x) => x !== null).length || 1;

  const anterior = porDia
    ? (() => {
        const d = new Date(Date.UTC(v.ano, v.mes, v.dia - 1));
        const s = serieDiaria(datas, d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), agora);
        return { entradas: soma(s.entradas), publicadas: soma(s.publicadas) };
      })()
    : periodoAnterior(datas, v.ano, v.mes, decorridos, agora);
  const delta = variacao(totalE, anterior.entradas);

  const maxE = Math.max(0, ...E.map((x) => x ?? 0), ...(porDia ? P.map((x) => x ?? 0) : []));
  const pico = maxE ? (porDia ? E.findIndex((x, i) => Math.max(x ?? 0, P[i] ?? 0) === maxE) : E.indexOf(maxE)) : -1;
  const rotuloPico = maxE ? (porDia ? `${pad(pico)}h` : `${pad(pico + 1)}/${pad(v.mes + 1)}`) : null;

  const indiceVisao = v.ano * 12 + v.mes;
  const indiceHoje = hoje.ano * 12 + hoje.mes;
  const podeVoltar = porDia ? v.dia > 1 : indiceVisao > indiceHoje - 24;
  const podeAvancar = porDia ? !(v.ano === hoje.ano && v.mes === hoje.mes && v.dia >= hoje.dia) && v.dia < diasNoMes(v.ano, v.mes) : indiceVisao < indiceHoje;
  const navegar = (passo: number) => {
    setFoco(null);
    if (porDia) return setV({ ...v, dia: v.dia + passo });
    const d = new Date(Date.UTC(v.ano, v.mes + passo, 1));
    setV({ ...v, ano: d.getUTCFullYear(), mes: d.getUTCMonth() });
  };
  const titulo = porDia ? `${SEMANA_LONGA[diaDaSemana(v.ano, v.mes, v.dia)]}, ${pad(v.dia)}/${pad(v.mes + 1)}/${v.ano}` : `${MESES[v.mes]} ${v.ano}`;

  // Geometria do gráfico (unidades do viewBox).
  const n = E.length;
  const W = 760, H = 176, L = 28, R = 10, T = 10, B = 22;
  const topo = Math.max(4, maxE, ...P.map((x) => x ?? 0));
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1);
  const y = (val: number) => T + (H - T - B) * (1 - val / topo);
  const passo = (W - L - R) / (n - 1);
  const definidos = (a: Array<number | null>) => a.map((val, i) => (val === null ? null : ([i, val] as const))).filter((p): p is readonly [number, number] => p !== null);
  const pontos = (a: Array<number | null>) => definidos(a).map(([i, val]) => `${x(i)},${y(val)}`).join(' ');
  const dE = definidos(E);
  const marcasY = Array.from({ length: topo + 1 }, (_, i) => i).filter((val) => topo <= 8 || val % Math.ceil(topo / 8) === 0);
  const dica = (i: number) => {
    if (porDia) return E[i] === null ? `${pad(i)}h · ainda não ocorreu` : `${pad(v.dia)}/${pad(v.mes + 1)} às ${pad(i)}h–${pad(i)}:59 · Entradas ${E[i]} · Publicadas ${P[i]}`;
    const sem = SEMANA_CURTA[diaDaSemana(v.ano, v.mes, i + 1)];
    return E[i] === null ? `${pad(i + 1)}/${pad(v.mes + 1)} · sem dados (futuro)` : `${sem}, ${pad(i + 1)}/${pad(v.mes + 1)} · Entradas ${E[i]} · Publicadas ${P[i]}`;
  };
  const indiceDoMouse = (ev: MouseEvent<SVGRectElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round(((ev.clientX - r.left) / r.width) * (n - 1))));
  };

  return (
    <div className="card rt" data-testid="analysis-rhythm">
      <div className="hr">
        <div>
          <h2>Ritmo de entradas e publicações</h2>
          <p className="sub">
            {porDia ? 'Entradas e publicações por hora · passe o cursor sobre qualquer hora' : 'Entradas e publicações por dia · passe o cursor sobre qualquer dia · clique para abrir as horas'}
          </p>
        </div>
        <div className="rctl">
          <div className="sg" role="group" aria-label="Período">
            <button type="button" className={porDia ? '' : 'on'} aria-pressed={!porDia} onClick={() => (setFoco(null), setV({ ...v, modo: 'mes' }))}>
              Mês
            </button>
            <button
              type="button"
              className={porDia ? 'on' : ''}
              aria-pressed={porDia}
              onClick={() => {
                setFoco(null);
                const mesAtual = v.ano === hoje.ano && v.mes === hoje.mes;
                setV({ ...v, modo: 'dia', dia: mesAtual ? Math.min(v.dia, hoje.dia) : Math.min(v.dia, diasNoMes(v.ano, v.mes)) });
              }}
            >
              Dia
            </button>
          </div>
          <div className="nv">
            <button type="button" aria-label="Período anterior" disabled={!podeVoltar} onClick={() => navegar(-1)}>
              ‹
            </button>
            <b>{titulo}</b>
            <button type="button" aria-label="Próximo período" disabled={!podeAvancar} onClick={() => navegar(1)}>
              ›
            </button>
          </div>
        </div>
      </div>
      <div className="cs">
        <div style={{ ['--c' as string]: ROXO }}>
          <small>Entradas {porDia ? 'no dia' : 'no mês'}</small>
          <b>{totalE}</b>
        </div>
        <div style={{ ['--c' as string]: VERDE }}>
          <small>Publicadas {porDia ? 'no dia' : 'no mês'}</small>
          <b>{totalP}</b>
        </div>
        <div style={{ ['--c' as string]: '#0b7ea8' }}>
          <small>{porDia ? 'Pico por hora' : 'Média por dia'}</small>
          {porDia ? (
            <span className="pk">{rotuloPico ? <>Pico: <b>{rotuloPico}</b> ({maxE})</> : 'Sem movimento'}</span>
          ) : (
            <b>{(totalE / decorridos).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>
          )}
        </div>
        {!porDia && (
          <div style={{ ['--c' as string]: '#c2650a' }}>
            <small>Destaque</small>
            <span className="pk">{rotuloPico ? <>Melhor dia: <b>{rotuloPico}</b> ({maxE})</> : 'Sem entradas'}</span>
          </div>
        )}
        <div className="cmp">
          {delta === null ? (
            totalE > 0 && anterior.entradas === 0 ? (
              <em className="tg" style={{ ['--c' as string]: VERDE }}>
                novo
              </em>
            ) : null
          ) : (
            <em className="tg" style={{ ['--c' as string]: delta >= 0 ? VERDE : '#b42318' }}>
              {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}% {porDia ? 'vs dia ant.' : 'vs mesmo período do mês ant.'}
            </em>
          )}
          <span className="lgd">
            <span>
              <i style={{ background: ROXO }} />
              Entradas
            </span>
            <span>
              <i style={{ background: VERDE }} />
              Publicadas
            </span>
          </span>
        </div>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${titulo}: ${totalE} entradas e ${totalP} publicações`}>
        {!porDia &&
          E.map((_, i) => {
            const d = diaDaSemana(v.ano, v.mes, i + 1);
            return d === 0 || d === 6 ? <rect key={`f${i}`} x={x(i) - passo / 2} y={T} width={passo} height={H - T - B} fill="#0e3a340c" /> : null;
          })}
        {marcasY.map((val) => (
          <g key={`y${val}`}>
            <line x1={L} x2={W - R} y1={y(val)} y2={y(val)} stroke="#e4ece8" strokeDasharray={val ? '3 4' : undefined} />
            <text x={L - 6} y={y(val) + 4} textAnchor="end">
              {val}
            </text>
          </g>
        ))}
        {E.map((_, i) => {
          const fds = !porDia && [0, 6].includes(diaDaSemana(v.ano, v.mes, i + 1));
          return porDia && i % 2 ? null : (
            <text key={`x${i}`} x={x(i)} y={H - 6} textAnchor="middle" style={fds ? { fill: '#a2b4ae' } : undefined}>
              {porDia ? pad(i) : i + 1}
            </text>
          );
        })}
        {!porDia && v.ano === hoje.ano && v.mes === hoje.mes && (
          <g>
            <line x1={x(hoje.dia - 1)} x2={x(hoje.dia - 1)} y1={T} y2={H - B} stroke="#14574b" strokeDasharray="2 3" opacity=".6" />
            <text x={x(hoje.dia - 1)} y={T + 2} textAnchor="middle" style={{ fontWeight: 800, fill: '#14574b' }}>
              hoje
            </text>
          </g>
        )}
        {dE.length > 0 && <polygon points={`${x(dE[0][0])},${y(0)} ${pontos(E)} ${x(dE[dE.length - 1][0])},${y(0)}`} fill="#5b3cc41c" />}
        <polyline points={pontos(E)} fill="none" stroke={ROXO} strokeWidth="2" />
        <polyline points={pontos(P)} fill="none" stroke={VERDE} strokeWidth="2" />
        {definidos(E).map(([i, val]) => (
          <circle key={`e${i}`} cx={x(i)} cy={y(val)} r={n > 24 ? 2.6 : 3.6} fill="#fff" stroke={ROXO} strokeWidth="2" />
        ))}
        {definidos(P).map(([i, val]) => (
          <circle key={`p${i}`} cx={x(i)} cy={y(val)} r={n > 24 ? 2.6 : 3.6} fill="#fff" stroke={VERDE} strokeWidth="2" />
        ))}
        {foco !== null && (
          <g pointerEvents="none">
            <line x1={x(foco)} x2={x(foco)} y1={T} y2={H - B} stroke="#0e3a34" strokeWidth="1.5" opacity=".55" />
            {E[foco] !== null && <circle cx={x(foco)} cy={y(E[foco] as number)} r="5.5" fill={ROXO} stroke="#fff" strokeWidth="2" />}
            {P[foco] !== null && <circle cx={x(foco)} cy={y(P[foco] as number)} r="5.5" fill={VERDE} stroke="#fff" strokeWidth="2" />}
          </g>
        )}
        <rect
          className="ov"
          x={L}
          y={T}
          width={W - L - R}
          height={H - T - B}
          fill="transparent"
          data-tip={foco === null ? '' : dica(foco)}
          style={{ cursor: porDia ? 'crosshair' : 'pointer' }}
          onMouseMove={(ev) => {
            const i = indiceDoMouse(ev);
            // Texto gravado já neste movimento, para a dica flutuante não ficar um passo atrás.
            ev.currentTarget.setAttribute('data-tip', dica(i));
            setFoco(i);
          }}
          onMouseLeave={() => setFoco(null)}
          onClick={(ev) => {
            if (porDia) return;
            const i = indiceDoMouse(ev);
            if (E[i] === null) return;
            setFoco(null);
            setV({ ...v, modo: 'dia', dia: i + 1 });
          }}
        />
      </svg>
      <details className="tabela-dados">
        <summary>Ver os números em tabela</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{porDia ? 'Hora' : 'Dia'}</th>
              <th scope="col">Entradas</th>
              <th scope="col">Publicadas</th>
            </tr>
          </thead>
          <tbody>
            {E.map((val, i) =>
              val === null ? null : (
                <tr key={i}>
                  <td>{porDia ? `${pad(i)}h` : `${pad(i + 1)}/${pad(v.mes + 1)}`}</td>
                  <td>{val}</td>
                  <td>{P[i]}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Setores({ todas }: { todas: LinhaFila[] }): ReactElement {
  const total = todas.length;
  const { lista, distintos } = useMemo(() => setores(todas.map((l) => l.e)), [todas]);
  const R = 78;
  const C = 2 * Math.PI * R;
  // Início de cada fatia do anel: soma das fatias anteriores.
  const inicios = lista.map((_, i) => lista.slice(0, i).reduce((s, x) => s + (x.total / Math.max(total, 1)) * C, 0));
  const dicaSetor = (s: (typeof lista)[number]) => {
    const p = Math.round(pct(s.total, total));
    return s.agrupados ? `Outros (${s.agrupados.length} setores): ${s.agrupados.join(', ')} · ${s.total} startups · ${p}%` : `${s.nome}: ${s.total} startup${s.total === 1 ? '' : 's'} · ${p}%`;
  };
  return (
    <div className="card dcard">
      <h2>Distribuição por setor</h2>
      <p className="sub">Startups e participação no total</p>
      {!total ? (
        <div className="empty">Nenhuma startup no fluxo.</div>
      ) : (
        <div className="don">
          <div className="dnw">
            <svg viewBox="0 0 200 200" className="dsv" role="img" aria-label={`${total} startups em ${distintos} setores`}>
              {lista.map((s, i) => {
                const comprimento = (s.total / total) * C;
                const traco = Math.max(1, comprimento - (lista.length > 1 ? 3 : 0));
                return (
                  <circle
                    key={s.nome}
                    className="sg"
                    data-i={i}
                    cx="100"
                    cy="100"
                    r={R}
                    fill="none"
                    stroke={s.cor}
                    strokeWidth="30"
                    strokeDasharray={`${traco} ${C - traco}`}
                    strokeDashoffset={-inicios[i]}
                    transform="rotate(-90 100 100)"
                    data-tip={dicaSetor(s)}
                  />
                );
              })}
              <text x="100" y="104" textAnchor="middle" className="dtn">
                {total}
              </text>
              <text x="100" y="124" textAnchor="middle" className="dts">
                startups
              </text>
            </svg>
            <div className="sl" data-testid="analysis-sectors">
              {lista.map((s) => (
                <div className="sli" key={s.nome} data-i={lista.indexOf(s)} style={{ ['--c' as string]: s.cor, ['--p' as string]: `${(s.total / lista[0].total) * 100}%` }} data-tip={dicaSetor(s)}>
                  <i />
                  <span>{s.nome}</span>
                  <em>{s.total}</em>
                  <b>{Math.round(pct(s.total, total))}%</b>
                  <u>
                    <s />
                  </u>
                </div>
              ))}
            </div>
          </div>
          <div className="dft">
            <div>
              <small>Maior setor</small>
              <b>{lista[0].nome}</b>
              <em>
                {lista[0].total} de {total} startups
              </em>
            </div>
            <div>
              <small>Setores distintos</small>
              <b>{distintos}</b>
              <em>{lista.some((s) => s.agrupados) ? '5 principais + outros' : 'todos listados'}</em>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Funil({ r }: { r: Resumo }): ReactElement {
  const total = r.total;
  const contagens = ETAPAS.map((s) => r.porEtapa[s.id]);
  const topo = Math.max(4, ...contagens);
  const marcas = Array.from({ length: topo + 1 }, (_, i) => i).filter((v) => topo <= 8 || v % Math.ceil(topo / 8) === 0);
  const publicadas = r.porEtapa[8];
  const taxa = total ? pct(publicadas, total) : null;
  return (
    <div className="card">
      <h2>Funil por etapa</h2>
      <p className="sub">Etapa atual de cada startup · % do total</p>
      <div className="fu">
        <div data-testid="analysis-stages">
          <div className="vf">
            <div className="vy">
              {marcas.map((v) => (
                <em key={v} style={{ bottom: `${(v / topo) * 100}%` }}>
                  {v}
                </em>
              ))}
            </div>
            <div className="vp" style={{ ['--st' as string]: `${100 / topo}%` }}>
              {ETAPAS.map((s, i) => (
                <div className="vc" key={s.id} style={{ ['--c' as string]: s.cor }}>
                  <div className="vbar" style={{ height: `${(contagens[i] / topo) * 100}%` }} data-tip={`${s.nome}: ${contagens[i]} startup(s) · ${fmtPct1(pct(contagens[i], total))}% do total`}>
                    <b>{contagens[i]}</b>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="vl">
            {ETAPAS.map((s, i) => (
              <div className="vn" key={s.id} style={{ ['--c' as string]: s.cor }}>
                <i />
                <span>{s.nome}</span>
                <b>{fmtPct1(pct(contagens[i], total))}%</b>
                <small>
                  {contagens[i]} startup{contagens[i] === 1 ? '' : 's'}
                </small>
              </div>
            ))}
          </div>
        </div>
        <div className="tx">
          <small>Taxa de publicação</small>
          <p>Startups com publicação DISEC válida ÷ total</p>
          <div className="big" data-testid="analysis-rate">
            {taxa === null ? '—' : `${fmtPct1(taxa)}%`}
          </div>
          <div className="bx">
            <div>
              Aguardando confirmação<b>{r.porEtapa[7]}</b>
            </div>
            <div style={{ textAlign: 'right' }}>
              Publicadas
              <b>
                <span data-testid="analysis-published">{publicadas}</span> de {total}
              </b>
            </div>
          </div>
          <div className="pb">
            <i style={{ width: `${taxa ?? 0}%` }} />
          </div>
          <p>
            Nota DISEC média das publicações válidas · <strong data-testid="analysis-average">{r.media === null ? '—' : formatarNota(r.media)}</strong>
          </p>
        </div>
      </div>
    </div>
  );
}

export function Panorama({ todas, r, datas, agora }: { todas: LinhaFila[]; r: Resumo; datas: EmpresaPanorama[] | null; agora: Date }): ReactElement {
  return (
    <>
      <h3 className="sec">
        Panorama analítico · <span data-testid="analysis-total">{r.total}</span> startups
      </h3>
      <div className="g2">
        {datas ? (
          <Ritmo datas={datas} agora={agora} />
        ) : (
          <div className="card rt">
            <h2>Ritmo de entradas e publicações</h2>
            <div className="empty">Carregando as datas do servidor…</div>
          </div>
        )}
        <Setores todas={todas} />
      </div>
      <Funil r={r} />
    </>
  );
}
