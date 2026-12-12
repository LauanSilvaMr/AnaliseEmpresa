/**
 * 2.6 · Concordância entre analistas. O Superadmin sorteia por trimestre uma amostra de avaliações concluídas
 * para uma segunda avaliação ÀS CEGAS; o segundo analista dá as notas sem ver as do primeiro. O relatório
 * mostra, por critério, a diferença média e a concordância exata. Serve para âncoras e treinamento: nenhuma
 * nota publicada muda.
 */
import { useEffect, useState, type ReactElement } from 'react';
import { lerConcordancia, lerMinhasCegas, salvarCega, sortearConcordancia, type AvaliacaoCega, type RelatorioConcordancia } from '../api';
import type { Analista } from '../types';
import { avisar } from '../store';

const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);

function FormularioCego({ a, salvo }: { a: AvaliacaoCega; salvo: () => void }): ReactElement {
  const [notas, setNotas] = useState<Record<string, number | null>>(a.scores ?? {});
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (submit: boolean) => {
    setOcupado(true);
    try {
      await salvarCega(a.id, notas, submit);
      avisar(submit ? 'Segunda avaliação enviada' : 'Notas salvas');
      salvo();
    } catch (e) {
      avisar((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  const escala = Array.from({ length: a.scaleMax - a.scaleMin + 1 }, (_, i) => a.scaleMin + i);
  return (
    <div className="cnc-form" data-cega={a.id}>
      <p className="cnc-aviso" style={{ color: '#4b5f58', fontSize: 13, margin: '4px 0 8px' }}>Avaliação às cegas: dê as notas pelo que você conhece da empresa, sem consultar a avaliação original.</p>
      {a.criteria.map((c) => (
        <div key={c.id} className="cnc-crit" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', padding: '4px 0' }}>
          <span>
            <b>{c.code}</b> {c.name}
          </span>
          <div role="group" aria-label={`Nota cega · ${c.code}`}>
            {escala.map((n) => (
              <button key={n} type="button" disabled={!!a.submittedAt} className={notas[c.id] === n ? 'on' : ''} title={c.anchors[String(n)] ?? undefined} onClick={() => setNotas((x) => ({ ...x, [c.id]: n }))}>
                {n}
              </button>
            ))}
            <button type="button" disabled={!!a.submittedAt} className={notas[c.id] == null ? 'on' : ''} onClick={() => setNotas((x) => ({ ...x, [c.id]: null }))}>
              —
            </button>
          </div>
        </div>
      ))}
      {!a.submittedAt && (
        <div className="cnc-acoes">
          <button type="button" className="btn" disabled={ocupado} onClick={() => void enviar(false)}>
            Salvar
          </button>
          <button type="button" className="btn dk" disabled={ocupado} onClick={() => void enviar(true)}>
            Enviar segunda avaliação
          </button>
        </div>
      )}
    </div>
  );
}

export function ConcordanciaPainel({ superadmin, pessoas }: { superadmin: boolean; pessoas: Analista[] }): ReactElement | null {
  const [minhas, setMinhas] = useState<AvaliacaoCega[]>([]);
  const [rel, setRel] = useState<RelatorioConcordancia | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [tamanho, setTamanho] = useState('5');
  const [revisores, setRevisores] = useState<string[]>([]);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    lerMinhasCegas().then((r) => vivo && setMinhas(r.items)).catch(() => vivo && setMinhas([]));
    if (superadmin) lerConcordancia().then((r) => vivo && setRel(r)).catch(() => vivo && setRel(null));
    return () => {
      vivo = false;
    };
  }, [superadmin, versao]);
  if (!superadmin && minhas.length === 0) return null;
  const sortear = async () => {
    try {
      const r = await sortearConcordancia(Number(tamanho), revisores);
      avisar(`Amostra ${r.quarter}: ${r.sampled} de ${r.eligible} avaliações elegíveis`);
      setVersao((x) => x + 1);
    } catch (e) {
      avisar((e as Error).message);
    }
  };
  return (
    <section className="cnc" aria-label="Concordância entre analistas" style={{ border: '1px solid #e1eae6', borderRadius: 12, padding: 14, margin: '14px 0', background: '#fff' }}>
      <h3 style={{ margin: '0 0 8px' }}>Concordância entre analistas</h3>
      {minhas.length > 0 && (
        <div className="cnc-minhas">
          <h4>Minhas segundas avaliações às cegas</h4>
          {minhas.map((a) => (
            <div key={a.id}>
              <button type="button" className="btn" onClick={() => setAberta(aberta === a.id ? null : a.id)}>
                {a.startupName} · {a.quarter} · {a.submittedAt ? 'enviada' : 'pendente'}
              </button>
              {aberta === a.id && <FormularioCego a={a} salvo={() => setVersao((x) => x + 1)} />}
            </div>
          ))}
        </div>
      )}
      {superadmin && (
        <div className="cnc-sa">
          <p className="cnc-aviso" style={{ color: '#4b5f58', fontSize: 13, margin: '4px 0 8px' }}>Amostra trimestral só para melhorar âncoras e treinamento: nenhuma nota publicada muda.</p>
          <div className="cnc-sorteio" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <label>
              Tamanho da amostra
              <input type="number" min={1} max={50} value={tamanho} onChange={(e) => setTamanho(e.target.value)} />
            </label>
            <fieldset>
              <legend>Segundos analistas</legend>
              {pessoas.map((p) => (
                <label key={p.id}>
                  <input type="checkbox" checked={revisores.includes(p.id)} onChange={() => setRevisores((x) => (x.includes(p.id) ? x.filter((y) => y !== p.id) : [...x, p.id]))} />
                  {p.nome}
                </label>
              ))}
            </fieldset>
            <button type="button" className="btn dk" data-sortear disabled={!revisores.length || !/^\d+$/.test(tamanho)} onClick={() => void sortear()}>
              Sortear amostra do trimestre
            </button>
          </div>
          {rel && (
            <div className="cnc-rel" data-concordancia={rel.quarter}>
              <p>
                {rel.quarter}: {rel.enviadas} de {rel.total} segundas avaliações enviadas · diferença média geral {rel.relatorio.diferencaMediaGeral ?? '—'}
                {rel.relatorio.maisDivergentes.length > 0 && <> · mais divergentes: <b>{rel.relatorio.maisDivergentes.join(', ')}</b></>}
              </p>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: 13 }}>
                <thead>
                  <tr>
                    <th>Critério</th>
                    <th>Pares</th>
                    <th>Diferença média</th>
                    <th>Concordância exata</th>
                  </tr>
                </thead>
                <tbody>
                  {rel.relatorio.criterios.map((c) => (
                    <tr key={c.id} data-criterio={c.code} className={rel.relatorio.maisDivergentes.includes(c.code) ? 'div' : ''} style={rel.relatorio.maisDivergentes.includes(c.code) ? { background: '#fff3d6' } : undefined}>
                      <td>
                        {c.code} {c.name}
                      </td>
                      <td>{c.n}</td>
                      <td>{c.diferencaMedia ?? '—'}</td>
                      <td>{pct(c.concordanciaExata)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
