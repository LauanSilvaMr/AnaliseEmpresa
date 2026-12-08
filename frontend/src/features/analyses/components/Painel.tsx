/** Painel analítico total (Validação e Confirmação) e leitura da avaliação DISEC da análise. */
import { useEffect, useState, type ReactElement } from 'react';
import { CAMPOS, COLETA, duracaoMin, formatarDuracao, mediaParticipantes, notaParticipante, pontosItemColeta, totalColeta } from '../../../../../shared/analysis-flow.mjs';
import type { MetodoDisec, NotaCriterio, PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { lerDisec } from '../api';
import { BLOCOS_REVISAO_NOMES, CORES_ESCALA, CORTE, DIMENSOES, ORIGENS } from '../config';
import { composicao, criteriosDe, diaCurto, fm1, nomeAnalista, notaPilar, origemDe, pontosDeAtencao, tempoPorEtapa, tempoTotal, trilhaDe } from '../lib';
import { useCentral } from '../store';
import type { LinhaFila } from '../types';
import { Grp, Insights, LinhaDoTempo } from './Comum';

export interface LeituraDisec {
  metodo: MetodoDisec | null;
  notas: NotaCriterio[];
  payload: PayloadDisec | null;
  erro: string;
}

/** Lê (sem alterar) a avaliação DISEC mais recente da análise. */
export function useDisecLeitura(id: string): LeituraDisec {
  const [r, setR] = useState<LeituraDisec>({ metodo: null, notas: [], payload: null, erro: '' });
  useEffect(() => {
    let vivo = true;
    lerDisec(id)
      .then((h) => {
        const av = h.items[0];
        const metodo = av?.method ?? h.methods.find((m) => m.version === av?.method_version)?.config ?? h.methods[0]?.config ?? null;
        if (vivo) setR({ metodo, notas: av?.payload.scores ?? [], payload: av?.payload ?? null, erro: av ? '' : 'Sem avaliação DISEC registrada.' });
      })
      .catch((e: Error) => vivo && setR({ metodo: null, notas: [], payload: null, erro: e.message }));
    return () => {
      vivo = false;
    };
  }, [id]);
  return r;
}

const obrigatorios = CAMPOS.filter((x) => x.r);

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
  const pre = f.data.n1?.preliminar ?? null;
  const { metodo, notas } = leitura;
  const colv = n2 ? totalColeta(n2.coleta) : null;
  const fin = n2?.nota ?? l.e.nota ?? null;
  const fill = obrigatorios.filter((x) => String(campos[x.k] ?? '').trim()).length;
  const rb = f.data.revisao?.blocos ?? {};
  const idx = [0, 1, 2, 3, 4, 5, 6];
  const nAj = idx.filter((i) => rb[i]?.st === 'aj').length;
  const nOk = idx.filter((i) => rb[i]?.st === 'ok').length;
  const comps = composicao(metodo, notas);
  const trilha = n2?.rota ?? trilhaDe(metodo, comps[0].valor, comps[1].valor);
  const okn = trilha === 'Converter';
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
    ['N1', pre ? `Triagem de mesa · preliminar: Alinhamento ${fm1(pre.alinhamento)} · Maturidade ${fm1(pre.maturidade)} · trilha ${pre.trilha ?? '—'}` : 'Triagem de mesa sem registro', ts(2)],
    ['Agenda', reu ? `${diaCurto(reu.data)} às ${reu.hora}` : n2?.inicio ? `Reunião às ${n2.inicio}` : '—', ts(3)],
    ['N2 · DISEC', n2 ? `${n2.convidados.length} participantes · ${n2.inicio || '—'}→${n2.termino || '—'} (${formatarDuracao(duracaoMin(n2.inicio, n2.termino))}) · nota ${fm1(n2.nota ?? null)}` : '—', ts(4)],
    ['Revisão', `${nOk} conferidos · ${nAj} ajuste${nAj === 1 ? '' : 's'} · ${revisores.map((id) => nomeAnalista(pessoas, id)).join(', ') || '—'}`, ts(5)],
  ];
  const kpis: Array<[string, string, string]> = [
    ['Maturidade', fm1(comps[0].valor), `/ 100 · corte ${CORTE}`],
    ['Alinhamento', fm1(comps[1].valor), `/ 100 · corte ${CORTE}`],
    ['Prontidão', fm1(comps[2].valor), '/ 100 · só ordena'],
    ['Preliminar N1', pre ? `${fm1(pre.alinhamento)} / ${fm1(pre.maturidade)}` : '—', 'alinhamento / maturidade'],
    ['Dados', `${fill}/${obrigatorios.length}`, 'campos obrigatórios'],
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
            <b className={trilha == null ? '' : okn ? '' : 'r'}>{trilha ? `Trilha ${trilha}` : '—'}</b>
            <em>quadrante: corte {CORTE} em Maturidade e Alinhamento · a Prontidão só ordena</em>
          </div>
        </div>
        <div className="vcomp">
          <div className="vch">
            <b>Composição da nota DISEC</b>
            <span>pilar × peso (Maturidade 40, Alinhamento 40, Prontidão 20)</span>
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
        <Grp titulo="Critérios por pilar" sub="notas de 1 a 5 · em branco fica fora da conta">
          {metodo && notas.length ? (
            DIMENSOES.map(([k, rot]) => {
              const av = notaPilar(metodo, notas, k);
              return (
                <div key={k} className="vdh" style={{ gridTemplateColumns: `130px repeat(${Math.max(...DIMENSOES.map(([d]) => criteriosDe(metodo, d).length))}, minmax(0, 1fr)) 64px` }}>
                  <span>
                    {rot}
                    <small>peso {metodo.weights[k]}%</small>
                  </span>
                  {criteriosDe(metodo, k).map((c) => {
                    const v = notas.find((s) => s.id === c.id)?.value ?? null;
                    return (
                      <i key={c.id} title={`${c.code} · ${c.name}`} style={{ background: v == null ? '#dfe8e4' : CORES_ESCALA[v] }}>
                        {v == null ? '–' : v}
                      </i>
                    );
                  })}
                  <b style={{ gridColumn: -2 }}>
                    {av == null ? '—' : fm1(av)}
                    <small>/100</small>
                  </b>
                </div>
              );
            })
          ) : (
            <em className="rvx">sem registro da N2</em>
          )}
        </Grp>
        <Grp titulo="Coleta" sub={`${colv == null ? '—' : fm1(colv)} de 100 pts · não entra na nota DISEC`}>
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
        <Grp titulo="Participantes" sub={mp != null ? `média ${fm1(mp)} / 10 · não entra na nota DISEC` : 'não entra na nota DISEC'}>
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
