/** Painel analítico total (Validação e Confirmação) e leitura da avaliação DISEC da análise. */
import { useEffect, useState, type ReactElement } from 'react';
import { CAMPOS, COLETA, duracaoMin, formatarDuracao, mediaParticipantes, notaN1, notaParticipante, pontosItemColeta, totalColeta, totalParticipantes } from '../../../../../shared/analysis-flow.mjs';
import type { MetodoDisec, NotaCriterio } from '../../../../../shared/disec-method.mjs';
import { lerDisec } from '../api';
import { BLOCOS_REVISAO_NOMES, CORES_ESCALA, CORTE, DIMENSOES, ORIGENS } from '../config';
import { composicao, criteriosDe, diaCurto, fm1, mediaDimensao, n2Padrao, nomeAnalista, notaPerguntas, origemDe, pontosDeAtencao, tempoPorEtapa, tempoTotal } from '../lib';
import { useCentral } from '../store';
import type { LinhaFila } from '../types';
import { Grp, Insights, LinhaDoTempo } from './Comum';

export interface LeituraDisec {
  metodo: MetodoDisec | null;
  notas: NotaCriterio[];
  erro: string;
}

/** Lê (sem alterar) a avaliação DISEC mais recente da análise. */
export function useDisecLeitura(id: string): LeituraDisec {
  const [r, setR] = useState<LeituraDisec>({ metodo: null, notas: [], erro: '' });
  useEffect(() => {
    let vivo = true;
    lerDisec(id)
      .then((h) => {
        const av = h.items[0];
        const metodo = av?.method ?? h.methods.find((m) => m.version === av?.method_version)?.config ?? h.methods[0]?.config ?? null;
        if (vivo) setR({ metodo, notas: av?.payload.scores ?? [], erro: av ? '' : 'Sem avaliação DISEC registrada.' });
      })
      .catch((e: Error) => vivo && setR({ metodo: null, notas: [], erro: e.message }));
    return () => {
      vivo = false;
    };
  }, [id]);
  return r;
}

const obrigatorios = CAMPOS.filter((x) => x.r && x.t !== 'vert');

function Gauge({ v, c }: { v: number | null; c: string }): ReactElement {
  const R0 = 54;
  const C = 2 * Math.PI * R0;
  const o = C * (1 - (v ?? 0) / 100);
  return (
    <svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label={`Nota final ${v == null ? 'sem nota' : fm1(v)} de 100`}>
      <circle cx="70" cy="70" r={R0} fill="none" stroke="#e3ece8" strokeWidth="14" />
      <circle cx="70" cy="70" r={R0} fill="none" stroke={c} strokeWidth="14" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={o} transform="rotate(-90 70 70)" />
      <text x="70" y="68" textAnchor="middle" fontSize="34" fontWeight="800" fill="#14574b">
        {v == null ? '—' : fm1(v)}
      </text>
      <text x="70" y="88" textAnchor="middle" fontSize="11" fontWeight="700" fill="#6b7f78">
        de 100
      </text>
    </svg>
  );
}

function Bar({ rotulo, largura, valor, corBarra }: { rotulo: string; largura: number; valor: string; corBarra?: string }): ReactElement {
  return (
    <div className="vdb">
      <span title={rotulo}>{rotulo}</span>
      <div>
        <i style={{ width: `${largura}%`, ...(corBarra ? { background: corBarra } : {}) }} />
      </div>
      <b>{valor}</b>
    </div>
  );
}

export function Painel({ l, leitura }: { l: LinhaFila; leitura: LeituraDisec }): ReactElement {
  const { pessoas } = useCentral();
  const f = l.fluxo;
  const campos = f.data.dados?.campos ?? {};
  const n2 = f.data.n2 ?? null;
  const nn = n2 ?? n2Padrao();
  const { metodo, notas } = leitura;
  const sc = notaN1(campos);
  const colv = n2 ? totalColeta(n2.coleta) : null;
  const per = metodo ? notaPerguntas(metodo, notas) : null;
  const jt = n2 ? totalParticipantes(n2) : null;
  const fin = n2?.nota ?? l.e.nota ?? null;
  const okn = fin != null && fin >= CORTE;
  const fill = obrigatorios.filter((x) => String(campos[x.k] ?? '').trim()).length;
  const rb = f.data.revisao?.blocos ?? {};
  const idx = [0, 1, 2, 3, 4, 5, 6];
  const nAj = idx.filter((i) => rb[i]?.st === 'aj').length;
  const nOk = idx.filter((i) => rb[i]?.st === 'ok').length;
  const comps = composicao(campos, nn, metodo, notas).map((c) => (n2 ? c : { ...c, valor: c.titulo === 'Nota da N1' ? c.valor : null }));
  const media = comps.every((c) => c.valor != null) ? Math.round(comps.reduce((s, c) => s + (c.valor ?? 0), 0) / 4) : null;
  const fracas = metodo ? metodo.criteria.filter((c) => (notas.find((s) => s.id === c.id)?.value ?? 9) <= 2).length : 0;
  const ins = pontosDeAtencao({ nota: fin, comp: comps, n2, nomes: (id) => nomeAnalista(pessoas, id), agendada: f.data.reuniao?.hora ?? null, fracas, ajustesRevisao: nAj, revisaoOk: nOk, camposVazios: obrigatorios.length - fill });
  const stg = tempoPorEtapa(f);
  const mx = Math.max(1, ...stg.map((x) => x ?? 0));
  const revisores = f.data.revisao?.analistas ?? [];
  const reu = f.data.reuniao;
  const ts = (i: number) => {
    const v = f.stageLog[String(i)];
    if (!v) return '—';
    const t = new Date(v);
    return `${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')} às ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  };
  const ficha: Array<[string, string, string]> = [
    ['Dados', `${campos.cnpj || '—'} · origem ${ORIGENS[origemDe(l.e)].nome}`, ts(1)],
    ['N1', `Nota ${sc} · ${campos.situacao || '—'} · ${fill}/${obrigatorios.length} campos`, ts(2)],
    ['Agenda', reu ? `${diaCurto(reu.data)} às ${reu.hora}` : n2?.inicio ? `Reunião às ${n2.inicio}` : '—', ts(3)],
    ['N2 · DISEC', n2 ? `${n2.convidados.length} participantes · ${n2.inicio || '—'}→${n2.termino || '—'} (${formatarDuracao(duracaoMin(n2.inicio, n2.termino))}) · nota ${fm1(n2.nota ?? null)}` : '—', ts(4)],
    ['Revisão', `${nOk} conferidos · ${nAj} ajuste${nAj === 1 ? '' : 's'} · ${revisores.map((id) => nomeAnalista(pessoas, id)).join(', ') || '—'}`, ts(5)],
  ];
  const kpis: Array<[string, string, string]> = [
    ['Nota da N1', String(sc), '/ 100'],
    ['Coleta', colv == null ? '—' : fm1(colv), '/ 100 pts'],
    ['Perguntas', per == null ? '—' : String(per), '/ 100'],
    ['Participantes', jt == null ? '—' : String(jt), '/ 100'],
    ['Cadastro N1', `${fill}/${obrigatorios.length}`, 'campos obrigatórios'],
    ['Revisão', `${nOk}/7`, 'blocos conferidos'],
  ];
  const mp = n2 ? mediaParticipantes(n2) : null;

  return (
    <div data-testid="analysis-flow-dashboard">
      <div className="vhero">
        <div className="vgauge">
          <Gauge v={fin} c={okn ? '#14574b' : '#b42318'} />
          <div>
            <small>Nota final DISEC</small>
            <b className={fin == null ? '' : okn ? '' : 'r'}>{fin == null ? '—' : okn ? 'Acima do corte' : 'Abaixo do corte'}</b>
            <em>
              corte de {CORTE} · média geral {media ?? '—'}
              {n2?.rota ? ` · trilha ${n2.rota}` : ''}
            </em>
          </div>
        </div>
        <div className="vcomp">
          <div className="vch">
            <b>Composição da nota</b>
            <span>quanto cada parte contribuiu (pesos ilustrativos)</span>
          </div>
          <div className="vstack">
            {comps.map((c) => (c.valor == null ? null : <i key={c.titulo} title={c.titulo} style={{ width: `${(c.valor * c.peso) / 100}%`, background: c.cor }} />))}
          </div>
          <div className="vleg">
            {comps.map((c) => (
              <span key={c.titulo}>
                <i style={{ background: c.cor }} />
                {c.titulo} <b>{c.valor == null ? '—' : fm1((c.valor * c.peso) / 100)}</b>
                <small>/{c.peso}</small>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="vdk">
        {kpis.map(([t, v, u]) => (
          <div key={t}>
            <small>{t}</small>
            <b>{v}</b>
            <em>{u}</em>
          </div>
        ))}
      </div>
      <Grp titulo="Resumo por etapa" sub="o que foi registrado em cada fase, do início ao fim">
        <div className="vfi">
          {ficha.map(([t, x, w], k) => (
            <div key={t}>
              <span className="rvn">{k + 1}</span>
              <div>
                <b>{t}</b>
                <p>{x}</p>
              </div>
              <em>{w}</em>
            </div>
          ))}
        </div>
      </Grp>
      <div className="vdg">
        <Grp titulo="Perguntas por dimensão" sub="mapa de notas 0 a 5">
          {metodo && notas.length ? (
            DIMENSOES.map(([k, rot]) => {
              const av = mediaDimensao(metodo, notas, k);
              return (
                <div key={k} className="vdh" style={{ gridTemplateColumns: `130px repeat(${Math.max(...DIMENSOES.map(([d]) => criteriosDe(metodo, d).length))}, minmax(0, 1fr)) 64px` }}>
                  <span>
                    {rot}
                    <small>peso {metodo.weights[k]}%</small>
                  </span>
                  {criteriosDe(metodo, k).map((c) => {
                    const v = notas.find((s) => s.id === c.id)?.value ?? null;
                    return (
                      <i key={c.id} title={c.name} style={{ background: v == null ? '#dfe8e4' : CORES_ESCALA[v] }}>
                        {v == null ? '–' : v}
                      </i>
                    );
                  })}
                  <b style={{ gridColumn: -2 }}>
                    {av == null ? '—' : fm1(av)}
                    <small>/5</small>
                  </b>
                </div>
              );
            })
          ) : (
            <em className="rvx">sem registro da N2</em>
          )}
        </Grp>
        <Grp titulo="Coleta" sub={`${colv == null ? '—' : fm1(colv)} de 100 pts`}>
          {n2 ? (
            COLETA.map(([k, rot, w]) => {
              const st = n2.coleta[k]?.st;
              const g = pontosItemColeta(n2.coleta, k, w);
              return <Bar key={k} rotulo={rot} largura={(g / w) * 100} valor={st ? `${fm1(g)}/${w}` : '—'} corBarra={st === 'ok' ? '#14574b' : st === 'pa' ? '#b7791f' : st === 'no' ? '#b42318' : '#9aa9a4'} />;
            })
          ) : (
            <em className="rvx">sem registro da N2</em>
          )}
        </Grp>
        <Grp titulo="Participantes" sub={mp != null ? `média ${fm1(mp)} / 10` : ''}>
          {n2 && n2.convidados.length ? (
            n2.convidados.map((c) => {
              const v = notaParticipante(n2, c);
              return <Bar key={c} rotulo={nomeAnalista(pessoas, c)} largura={v == null ? 0 : v * 10} valor={v == null ? '—' : `${fm1(v)}/10`} />;
            })
          ) : (
            <em className="rvx">sem notas</em>
          )}
        </Grp>
        <Grp titulo="Tempo em cada etapa" sub={tempoTotal(f)}>
          {['Dados', 'N1', 'Agenda', 'N2 · DISEC', 'Revisão'].map((t, k) => (
            <Bar key={t} rotulo={t} largura={stg[k] ? ((stg[k] ?? 0) / mx) * 100 : 0} valor={stg[k] ? formatarDuracao(stg[k]) : '—'} corBarra="#0f766e" />
          ))}
        </Grp>
        <Grp titulo="Linha do tempo" sub="data e hora de cada etapa">
          <LinhaDoTempo f={f} />
        </Grp>
        <Grp titulo="Revisão feita" sub={revisores.length ? `por ${revisores.map((id) => nomeAnalista(pessoas, id)).join(', ')}` : 'sem registro'}>
          <div className="vdrs">
            {idx.map((i) => (
              <div key={i} className={`vdr ${rb[i]?.st ?? ''}`}>
                <b>{BLOCOS_REVISAO_NOMES[i]}</b>
                <span>{rb[i]?.st === 'ok' ? 'Conferido' : rb[i]?.st === 'aj' ? 'Ajuste' : '—'}</span>
              </div>
            ))}
          </div>
          {f.data.revisao?.parecer && (
            <p className="rvob" style={{ marginTop: 12 }}>
              {f.data.revisao.parecer}
            </p>
          )}
        </Grp>
      </div>
      <Grp titulo="Pontos de atenção" sub="geradas pelo sistema">
        <Insights itens={ins} />
      </Grp>
    </div>
  );
}
