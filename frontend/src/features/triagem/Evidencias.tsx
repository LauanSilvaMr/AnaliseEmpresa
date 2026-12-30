import { useState } from 'react';
import { perguntas } from '../../../../shared/triagem-catalogo.mjs';
import { CCOR, CONF, CRIT, EV_TIPOS } from '../../../../shared/triagem-config.mjs';
import type { Pesquisa } from '../../../../shared/triagem-pontos.mjs';

const campos = {
  titulo: 'Título',
  inst: 'Instituição responsável',
  url: 'URL',
  ref: 'Referência documental',
  pag: 'Página ou seção',
  pub: 'Data de publicação',
  consulta: 'Data da consulta',
};
const situacoes = ['Pendente', 'Validada', 'Rejeitada'];
export function Evidencias({ d, on }: { d: Pesquisa; on: (v: Pesquisa) => void }) {
  const [edicao, editar] = useState<{ i: number; f: Record<string, string>; qs: string[] } | null>(null);
  const rel = (i: number) => Object.keys(d.ans).filter((id) => d.ans[id].ev?.includes(i));
  const fontes = d.evs.map(
    (v, i) => ({ tipo: EV_TIPOS[0], valid: 'Pendente', titulo: v, ...d.fontes?.[i] }) as Record<string, string>,
  );
  function abrir(i: number) {
    editar({ i, f: fontes[i] ?? { tipo: EV_TIPOS[0], valid: 'Pendente' }, qs: rel(i) });
  }
  function salvar(remover = false) {
    if (!edicao) return;
    const { i, f, qs } = edicao;
    const evs = [...d.evs],
      ans = { ...d.ans };
    evs[i] = remover
      ? ''
      : [f.titulo, f.inst, f.url, f.ref, f.pag, f.pub, f.consulta, f.res, f.doc].filter(Boolean).join(' · ');
    if (evs[i].length > 2500) {
      window.alert('Reduza a referência para 2500 caracteres.');
      return;
    }
    const atualizadas = [...fontes];
    atualizadas[i] = remover ? {} : f;
    for (const { id } of perguntas) {
      const ev = ans[id]?.ev ?? [],
        vincular = !remover && qs.includes(id);
      if (vincular !== ev.includes(i)) ans[id] = { ...ans[id], ev: vincular ? [...ev, i] : ev.filter((k) => k !== i) };
    }
    on({ ...d, evs, ans, fontes: atualizadas });
    editar(null);
  }
  const ativos = fontes.filter((_, i) => d.evs[i]);
  const comp = perguntas.filter((q) => ['comprovado', 'verificado'].includes(d.ans[q.id]?.st ?? ''));
  const prova = ({ id }: { id: string }) => {
    const a = d.ans[id];
    return a.links?.trim() || a.doc?.trim() || a.ev?.some((i) => d.evs[i]);
  };
  const f = edicao?.f;
  const mudar = (k: string, v: string) => edicao && editar({ ...edicao, f: { ...edicao.f, [k]: v } });
  function barras(k: string) {
    const valores = ativos.map((a) => a[k] || 'Não informado');
    return [...new Set(valores)].map((v) => {
      const n = valores.filter((x) => x === v).length;
      return (
        <div className="hb2" key={v}>
          <span>{k === 'conf' ? (CONF.find((x) => x[0] === v)?.[1] ?? v) : v}</span>
          <div>
            <i style={{ width: (n / ativos.length) * 100 + '%' }} />
          </div>
          <b>{n}</b>
        </div>
      );
    });
  }
  return (
    <div className="resw">
      <section className="id">
        <div className="row">
          <h2>Central de evidências</h2>
          <button
            className="fb pri"
            disabled={ativos.length >= 40}
            onClick={() => abrir(d.evs.includes('') ? d.evs.indexOf('') : d.evs.length)}
          >
            + Nova evidência
          </button>
        </div>
        <p className="mut">Uma evidência pode servir a várias perguntas sem duplicar o arquivo.</p>
        <div className="evk">
          {['Evidências', 'Validadas', 'Pendentes', 'Rejeitadas', 'Documentos anexados', 'Respostas com prova'].map(
            (t, i) => (
              <div key={t}>
                <span>{t}</span>
                <b>
                  {
                    [
                      ativos.length,
                      ...['Validada', 'Pendente', 'Rejeitada'].map((s) => ativos.filter((x) => x.valid === s).length),
                      ativos.filter((x) => x.doc).length + Object.values(d.ans).filter((a) => a.doc).length,
                      Math.round((100 * comp.filter(prova).length) / (comp.length || 1)) + '%',
                    ][i]
                  }
                </b>
              </div>
            ),
          )}
        </div>
      </section>
      <section className="id">
        <h3>Análise das evidências</h3>
        <div className="g2">
          <div className="cc">
            <h4>Cobertura de prova por critério</h4>
            <p className="mut">Respostas comprovadas ou verificadas que têm evidência, link ou documento.</p>
            {Object.entries(CRIT).map(([c, v]) => {
              const qs = comp.filter((q) => q.criterio === c),
                n = qs.filter(prova).length;
              return (
                <div className="cov" key={c}>
                  <span style={{ color: CCOR[c] }}>
                    <b>{c}</b> {v.n}
                  </span>
                  <div>
                    {[n, qs.length - n].map((x, i) => (
                      <i
                        key={i}
                        style={{ width: (100 * x) / (qs.length || 1) + '%', background: i ? '#F0C75E' : '#1B8A6B' }}
                      />
                    ))}
                  </div>
                  <b>
                    {n}/{qs.length}
                  </b>
                </div>
              );
            })}
            <div className="lg">
              <span className="lgi">
                <i style={{ background: '#1B8A6B' }} />
                com prova
              </span>
              <span className="lgi">
                <i style={{ background: '#F0C75E' }} />
                sem prova
              </span>
            </div>
          </div>
          <div className="cc">
            <h4>Por tipo de evidência</h4>
            {ativos.length ? barras('tipo') : <p className="mut">Nenhuma evidência cadastrada.</p>}
            <h4 className="ch4">Por grau de confiança</h4>
            {ativos.length ? barras('conf') : <p className="mut">Nenhuma evidência cadastrada.</p>}
          </div>
        </div>
      </section>
      <section className="id">
        <h3>Registro de evidências</h3>
        {!ativos.length ? (
          <p className="mut">Nenhuma evidência cadastrada.</p>
        ) : (
          <table className="tb">
            <thead>
              <tr>
                {['Tipo / título', 'Instituição', 'Consulta', 'Confiança', 'Validação', 'Perguntas', ''].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fontes.map(
                (e, i) =>
                  d.evs[i] && (
                    <tr key={i}>
                      <td>
                        <b>{e.titulo}</b>
                        <br />
                        {e.tipo}
                      </td>
                      <td>{e.inst}</td>
                      <td>{e.consulta}</td>
                      <td>{CONF.find((c) => c[0] === e.conf)?.[1]}</td>
                      <td>{e.valid}</td>
                      <td>{rel(i).join(', ')}</td>
                      <td>
                        <button className="fb" onClick={() => abrir(i)}>
                          Editar
                        </button>
                      </td>
                    </tr>
                  ),
              )}
            </tbody>
          </table>
        )}
      </section>
      {edicao && f && (
        <div className="mask">
          <form
            className="modal"
            role="dialog"
            aria-label="Evidência"
            onSubmit={(ev) => {
              ev.preventDefault();
              salvar();
            }}
          >
            <h2>{d.evs[edicao.i] ? 'Editar evidência' : 'Nova evidência'}</h2>
            <div className="mg">
              <label>
                Tipo de evidência
                <select value={f.tipo} onChange={(e) => mudar('tipo', e.target.value)}>
                  {EV_TIPOS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              {Object.entries(campos).map(([k, t]) => (
                <label key={k}>
                  {t}
                  <input
                    type={['pub', 'consulta'].includes(k) ? 'date' : 'text'}
                    required={k === 'titulo'}
                    maxLength={2500}
                    value={f[k] ?? ''}
                    onChange={(e) => mudar(k, e.target.value)}
                  />
                </label>
              ))}
              <label>
                Grau de confiança
                <select value={f.conf ?? ''} onChange={(e) => mudar('conf', e.target.value)}>
                  {CONF.map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Situação da validação
                <select value={f.valid} onChange={(e) => mudar('valid', e.target.value)}>
                  {situacoes.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label className="wide">
                Resumo do fato comprovado
                <textarea rows={2} maxLength={2500} value={f.res ?? ''} onChange={(e) => mudar('res', e.target.value)} />
              </label>
              <label className="wide">
                Documento anexado (nome do arquivo)
                <input type="file" onChange={(e) => mudar('doc', e.target.files?.[0]?.name ?? '')} />
                <small>{f.doc}</small>
              </label>
              <div className="wide">
                <b>Perguntas relacionadas</b>
                <div className="qpick">
                  {perguntas.map(({ id }) => (
                    <label key={id}>
                      <input
                        type="checkbox"
                        checked={edicao.qs.includes(id)}
                        onChange={(e) =>
                          editar({
                            ...edicao,
                            qs: e.target.checked ? [...edicao.qs, id] : edicao.qs.filter((v) => v !== id),
                          })
                        }
                      />
                      {id}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mb">
              {d.evs[edicao.i] && (
                <button
                  type="button"
                  className="fb"
                  onClick={() => {
                    if (window.confirm('Excluir a evidência e remover os vínculos?')) salvar(true);
                  }}
                >
                  Excluir
                </button>
              )}
              <button type="button" className="fb" onClick={() => editar(null)}>
                Cancelar
              </button>
              <button className="fb pri">Salvar evidência</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
