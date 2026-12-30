/** Os quatro indicadores do topo: startups no fluxo, atenção, bloqueadas e maturidade DISEC média. */
import type { ReactElement, ReactNode } from 'react';
import { ETAPAS, PRAZO_DIAS } from '../config';
import { COR, corDaNota, etapa, formatarNota, pct, type Resumo } from '../lib';
import type { LinhaFila } from '../types';

function Lista({ itens, render }: { itens: LinhaFila[]; render: (l: LinhaFila) => ReactNode }): ReactElement {
  if (!itens.length) return <div className="ml none">Nenhuma no momento</div>;
  return (
    <>
      {itens.slice(0, 3).map((l) => (
        <div className="ml" key={l.e.id}>
          <span>{l.e.n}</span>
          {render(l)}
        </div>
      ))}
      {itens.length > 3 && <div className="ml more">+{itens.length - 3} outras</div>}
    </>
  );
}

export function Indicadores({ r }: { r: Resumo }): ReactElement {
  const { total } = r;
  const contagens = ETAPAS.map((s) => [s, r.porEtapa[s.id]] as const);
  const maior = [...contagens].sort((a, b) => b[1] - a[1])[0];
  const chips = contagens.filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const atencao = r.atencao.length;
  const bloqueadas = r.semAnalista.length;
  const pior = r.atencao[0];
  const media = r.media;
  const anel = (() => {
    const n = r.notas.length;
    if (!n) return '#ffffff33';
    let acc = 0;
    const partes: string[] = [];
    for (const [v, c] of [[r.faixas.alta, '#5cb37c'], [r.faixas.media, '#d99a3a'], [r.faixas.baixa, '#d9726c']] as const) {
      if (!v) continue;
      const de = (acc / n) * 100;
      acc += v;
      partes.push(`${c} ${de}% ${(acc / n) * 100}%`);
    }
    return `conic-gradient(${partes.join(',')})`;
  })();

  return (
    <section className="kpis" aria-label="Indicadores da fila">
      <div className="k" style={{ ['--c' as string]: COR.primaria }}>
        <small>Startups no fluxo</small>
        <div className="v">
          <b data-testid="central-total">{total}</b>
          <span>{total === 1 ? 'startup' : 'startups'}</span>
        </div>
        <p>Distribuídas em {ETAPAS.length} etapas</p>
        <div className="ft">
          <div className="bar tall">
            {contagens.map(([s, n]) => (n ? <i key={s.id} style={{ flex: n, background: s.cor }} data-tip={`${s.nome}: ${n}`} /> : null))}
          </div>
          <div className="hint">
            {total ? (
              <>
                Maior concentração: <b>{maior[0].nome}</b> ({maior[1]})
              </>
            ) : (
              'Nenhuma startup no fluxo'
            )}
          </div>
          <div className="cps">
            {chips.map(([s, n]) => (
              <span className="cp" key={s.id} style={{ ['--c' as string]: s.cor }}>
                <i />
                {s.nome}
                <b>{n}</b>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="k" style={{ ['--c' as string]: COR.atencao }}>
        <small>Precisam de atenção</small>
        <div className="v">
          <b>{atencao}</b>
          <span>de {total}</span>
          {total > 0 && (
            <em className="tg" style={{ ['--c' as string]: COR.atencao }}>
              {Math.round(pct(atencao, total))}% da fila
            </em>
          )}
        </div>
        <p>Paradas há mais de {PRAZO_DIAS} dias na mesma etapa</p>
        <div className="ft">
          <div className="bar tall">
            <i style={{ width: `${pct(atencao, total)}%`, background: COR.atencao }} />
          </div>
          <div className="hint">
            {pior ? (
              <>
                Maior atraso: <b>{pior.e.n}</b> · {Math.floor((pior.horas ?? 0) / 24)} d
              </>
            ) : (
              'Nenhuma atrasada'
            )}
          </div>
          <div className="mls">
            <Lista
              itens={r.atencao}
              render={(l) => (
                <em style={{ color: COR.atencao }}>
                  {Math.floor((l.horas ?? 0) / 24)} d · {etapa(l.etapa).nome}
                </em>
              )}
            />
          </div>
          <div className="bcap">
            <span>
              <i style={{ background: COR.atencao }} />
              Em atraso <b>{atencao}</b>
            </span>
            <span>
              <i style={{ background: '#d6e3dd' }} />
              No prazo <b>{total - atencao}</b>
            </span>
          </div>
        </div>
      </div>

      <div className="k" style={{ ['--c' as string]: '#c2850a' }}>
        <small>Bloqueadas</small>
        <div className="v">
          <b>{bloqueadas}</b>
          <span>de {total}</span>
          <em className="tg" style={{ ['--c' as string]: COR.alerta }}>
            {bloqueadas ? 'ação necessária' : 'tudo livre'}
          </em>
        </div>
        <p>Impedidas de avançar agora</p>
        <div className="ft">
          <div className="bar tall">
            <i style={{ width: `${pct(bloqueadas, total)}%`, background: COR.primaria }} />
          </div>
          <div className="lg">
            <span>
              <i style={{ ['--c' as string]: COR.primaria }} />
              Sem analista <b>{bloqueadas}</b>
            </span>
          </div>
          <div className="mls">
            <Lista itens={r.semAnalista} render={() => <em style={{ color: COR.primaria }}>Sem analista</em>} />
          </div>
          <div className="bcap">
            <span>
              <i style={{ background: COR.primaria }} />
              Bloqueadas <b>{bloqueadas}</b>
            </span>
            <span>
              <i style={{ background: '#d6e3dd' }} />
              Livres <b>{total - bloqueadas}</b>
            </span>
          </div>
        </div>
      </div>

      <div className="k mat">
        <small>Maturidade DISEC média</small>
        <p>Nota consolidada das últimas publicações válidas</p>
        <div className="row">
          <div className="ring" style={{ background: anel }} title={`${r.faixas.alta} alta · ${r.faixas.media} média · ${r.faixas.baixa} baixa`}>
            <b style={{ color: media === null ? '#fff' : corDaNota(media) }}>{media === null ? '—' : formatarNota(media)}</b>
          </div>
          <div>
            <div className="n">
              {r.notas.length}
              <span> avaliadas</span>
            </div>
            <p>de {total} {total === 1 ? 'startup' : 'startups'} no fluxo</p>
          </div>
        </div>
        <div className="mb3">
          {(
            [
              [r.faixas.alta, '#5cb37c', 'Alta · 70+'],
              [r.faixas.media, '#d99a3a', 'Média · 50–69'],
              [r.faixas.baixa, '#d9726c', 'Baixa · <50'],
            ] as const
          ).map(([v, c, t]) => (
            <div key={t} style={{ ['--c' as string]: c }} className={v ? '' : 'z'}>
              <b>{v}</b>
              <span>{t}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
