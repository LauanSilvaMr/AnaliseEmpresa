/**
 * Último passo da N1 (depois de F1, F2 e F3): mostra o resultado preliminar da triagem de mesa —
 * Alinhamento, Maturidade, trilha e o que ela significa, as notas de cada critério e o enquadramento —
 * e o que ainda falta, com atalho para a fase certa. Só exibição; o cálculo é o da metodologia.
 */
import { Fragment, type ReactElement } from 'react';
import { verticalChoices, verticalFits, type CriterioDisec, type MetodoDisec, type NotaCriterio, type ResultadoPreliminar } from '../../../../../shared/disec-method.mjs';
import { ROTULOS_ESCALA } from '../config';
import { fm1 } from '../lib';
import type { Enquadramento } from './CriteriosDisec';
import { TRILHAS } from './GuiaN1';

const nomeVertical = (id: string) => verticalChoices.find(([v]) => v === id)?.[1] ?? id;

export function ResultadoN1({ metodo, criterios, notas, enq, pre, erro, ir }: {
  metodo: MetodoDisec; criterios: readonly CriterioDisec[]; notas: readonly NotaCriterio[]; enq: Enquadramento;
  pre: ResultadoPreliminar | undefined; erro?: string; ir: (n: 2 | 3) => void;
}): ReactElement {
  const { alignment: ali = null, maturity: mat = null } = pre?.notes ?? {};
  const corteA = metodo.thresholds.alignment, corteM = metodo.thresholds.maturity;
  const trilha = TRILHAS.find((t) => t.nome === pre?.route);
  const faseDe = (c: CriterioDisec): 2 | 3 => (c.id === 'vertical' ? 3 : 2);
  const faltaCrit = criterios.filter((c) => pre?.pending.includes(c.id));
  const faltaCtx = pre?.missingContext ?? [];
  const completo = !!pre?.complete && !erro;
  const pilar = (rotulo: string, v: number | null, corte: number, cls: string) => (
    <div className={`r1-k ${cls}`}>
      <small>{rotulo}</small>
      <b>{v == null ? '—' : fm1(v)}<span>/100</span></b>
      <div className="r1-bar" role="img" aria-label={`${rotulo}: ${v == null ? 'sem nota' : fm1(v)} de 100, corte ${corte}`}>
        <i style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%` }} />
        <u style={{ left: `${corte}%` }} title={`corte ${corte}`} />
      </div>
      <em className={v == null ? '' : v >= corte ? 'up' : 'down'}>{v == null ? 'sem notas suficientes' : v >= corte ? `▲ acima do corte ${corte}` : `▼ abaixo do corte ${corte}`}</em>
    </div>
  );
  const quadrantes = [
    { t: 'Desenvolver', x: 0, y: 0 }, { t: 'Converter', x: 1, y: 0 },
    { t: 'Nutrir', x: 0, y: 1 }, { t: 'Conectar', x: 1, y: 1 },
  ];
  return (
    <section className="r1" aria-label="Resultado da triagem de mesa">
      <div className="r1-h">
        <span className="dsc-badge">PRELIMINAR</span>
        <div>
          <b>Resultado da triagem de mesa</b>
          <span>Não é a nota final: B2, B4 e a Prontidão são avaliados na entrevista (N2), que fecha a nota e a trilha.</span>
        </div>
      </div>
      <div className="r1-kg">
        {pilar('Alinhamento ao DISEC', ali, corteA, 'k-ali')}
        {pilar('Maturidade', mat, corteM, 'k-mat')}
        <div className="r1-k r1-t" style={trilha ? { ['--tc' as string]: trilha.cor } : undefined}>
          <small>Trilha preliminar</small>
          <b>{trilha?.nome ?? '—'}</b>
          <span>{trilha ? trilha.sentido : 'Aparece quando Alinhamento e Maturidade tiverem nota.'}</span>
          {trilha && <em>{trilha.regra(corteA, corteM)}</em>}
        </div>
      </div>

      {!completo && (
        <div className="r1-falta" role="alert">
          <b>Falta para concluir</b>
          <ul>
            {faltaCrit.map((c) => (
              <li key={c.id}><span>{c.code} · {c.name}</span><button type="button" className="btn" onClick={() => ir(faseDe(c))}>Ir até o critério</button></li>
            ))}
            {faltaCtx.map((t) => (
              <li key={t}><span>{t}</span><button type="button" className="btn" onClick={() => ir(3)}>Ir até Verticais</button></li>
            ))}
            {erro && <li><span>{erro}</span></li>}
          </ul>
        </div>
      )}
      {completo && <div className="r1-ok">Pesquisa pronta para concluir. As informações não localizadas seguem para a N2 sem nota inventada. A startup segue para a Agenda da entrevista.</div>}

      <div className="r1-g">
        <div className="r1-box">
          <b className="r1-bt">Notas por critério</b>
          <table className="r1-tb">
            <thead><tr><th>Critério</th><th>Nota</th><th>Quem</th><th>Fase</th></tr></thead>
            <tbody>
              {criterios.map((c, i) => {
                const titulo = i === 0 || criterios[i - 1].pillar !== c.pillar;
                const s = notas.find((x) => x.id === c.id);
                const v = s?.value ?? null;
                return (
                  <Fragment key={c.id}>
                  {titulo && <tr className="r1-gr"><td colSpan={4}>{c.pillar === 'alignment' ? 'Alinhamento ao DISEC' : 'Maturidade'}</td></tr>}
                  <tr className={c.pillar === 'alignment' ? 'r-ali' : 'r-mat'}>
                    <td><i>{c.code}</i>{c.name}</td>
                    <td>
                      {v == null ? <span className="r1-vz">{s?.deskResearch?'Confirmar na N2':'sem informação'}</span> : (
                        <span className="r1-nt" title={`${v} · ${ROTULOS_ESCALA[v]}`}>
                          <span className="r1-dots" aria-hidden="true">{[1, 2, 3, 4, 5].map((d) => <i key={d} className={d <= v ? 'on' : ''} />)}</span>
                          <b>{v}</b> {ROTULOS_ESCALA[v]}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={`r1-q ${s?.filledBy ?? ''}`}>{s?.suggested && s.filledBy === 'startup' ? 'Sugerida · confirmar' : s?.filledBy === 'startup' ? 'Startup' : s?.filledBy === 'analyst' ? 'Analista' : '—'}</span>
                      {s?.suggested && s.filledBy !== 'startup' && <small className="r1-sg" style={{ display: 'block', marginTop: 4, color: '#5f6f6a' }} data-sugerida={s.suggested.value}>Sugerida {s.suggested.value} → confirmada {v ?? 'em branco'}</small>}
                    </td>
                    <td><span className="r1-f">F{faseDe(c)}</span></td>
                  </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="r1-box">
          <b className="r1-bt">Enquadramento nas verticais</b>
          <dl className="r1-dl">
            <dt>Vertical principal</dt><dd>{enq.primaryVertical ? `${enq.primaryVertical} · ${nomeVertical(enq.primaryVertical)}` : '—'}</dd>
            <dt>Tipo de encaixe</dt><dd>{verticalFits.find(([id]) => id === enq.verticalFit)?.[1] ?? '—'}</dd>
            <dt>Secundárias</dt><dd>{enq.secondaryVerticals.length ? enq.secondaryVerticals.join(', ') : '—'}</dd>
            <dt>Motivo</dt><dd>{enq.verticalReason.trim() || '—'}</dd>
          </dl>
          {pre?.b1Suggestion && <p className="r1-sug">Régua do B1 sugeriu nota {pre.b1Suggestion.score} · {pre.b1Suggestion.label}</p>}
        </div>
        <div className="r1-box">
          <b className="r1-bt">Onde a startup está</b>
          <div className="r1-mx" role="img" aria-label={ali != null && mat != null ? `Maturidade ${fm1(mat)} e Alinhamento ${fm1(ali)}: trilha ${trilha?.nome ?? ''}` : 'Sem posição: faltam notas'}>
            <span className="r1-mx-y">Alinhamento ↑</span>
            <div className="r1-mx-g" style={{ ['--cx' as string]: `${corteM}%`, ['--cy' as string]: `${100 - corteA}%` }}>
              {quadrantes.map((q) => {
                const t = TRILHAS.find((x) => x.nome === q.t);
                return <span key={q.t} className={`r1-mx-q q${q.x}${q.y}${trilha?.nome === q.t ? ' on' : ''}`} style={{ ['--tc' as string]: t?.cor }}>{q.t}</span>;
              })}
              {ali != null && mat != null && <i className="r1-mx-p" style={{ left: `${mat}%`, top: `${100 - ali}%` }} title={`Maturidade ${fm1(mat)} · Alinhamento ${fm1(ali)}`} />}
            </div>
            <span className="r1-mx-x">Maturidade →</span>
          </div>
          <p className="r1-mx-l">Linhas no corte {corteM} (Maturidade) e {corteA} (Alinhamento). O ponto é a nota preliminar.</p>
        </div>
        <div className="r1-box r1-next">
          <b className="r1-bt">Próximo passo</b>
          <ol>
            <li><b>Concluir a N1</b> leva a startup para a Agenda.</li>
            <li><b>Entrevista (N2)</b> avalia B2, B4 e a Prontidão (C1 a C3) e revê o enquadramento.</li>
            <li><b>Nota final</b> e trilha definitiva saem depois da entrevista.</li>
          </ol>
        </div>
      </div>
    </section>
  );
}
