import type { ReactElement, ReactNode } from 'react';
import type { resumo } from '../regras';
import { LEGENDA_PRAZO } from '../config';

type Resumo = ReturnType<typeof resumo>;

function Cartao({ rotulo, valor, sufixo, pill, sub, children }: { rotulo: string; valor: number; sufixo?: string; pill?: ReactNode; sub: string; children?: ReactNode }) {
  return (
    <div className="kc">
      <span className="l">{rotulo}</span>
      <span className="v">
        {valor}
        {sufixo && <small>{sufixo}</small>}
        {pill}
      </span>
      <span className="s">{sub}</span>
      {children}
    </div>
  );
}

const FAIXAS = [
  ['Alta', '#b5db48', '70+'],
  ['Média', '#f0a43a', '50–69'],
  ['Baixa', '#f08a84', '<50'],
] as const;

/** Cartões do topo. Sem tendências nem curvas: o sistema ainda não guarda histórico destes números. */
export function Indicadores({ r }: { r: Resumo }): ReactElement {
  const bloqueadas = r.liberacao + r.semAnalista;
  const pctAtencao = r.total ? Math.round((r.atencao / r.total) * 100) : 0;
  const media = r.media;
  return (
    <section className="kp" aria-label="Indicadores">
      <div className="kpg" id="mets">
        <Cartao rotulo="Startups no fluxo" valor={r.total} sub="Distribuídas em 4 etapas" />
        <Cartao rotulo="Precisam de atenção" valor={r.atencao} sufixo={`de ${r.total}`} pill={<span className="dl dn">{pctAtencao}% da fila</span>} sub={`Paradas ${LEGENDA_PRAZO}`} />
        <Cartao rotulo="Bloqueadas" valor={bloqueadas} pill={<span className="dl wn">aguardando</span>} sub="Impedidas de avançar agora">
          <div className="kb">
            <div
              role="img"
              aria-label={`${r.liberacao} aguardando liberação, ${r.semAnalista} sem analista`}
              style={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', background: 'var(--cor-borda)' }}
            >
              <div style={{ width: `${bloqueadas ? (r.liberacao / bloqueadas) * 100 : 0}%`, background: 'var(--cor-alerta)' }} />
              <div style={{ width: `${bloqueadas ? (r.semAnalista / bloqueadas) * 100 : 0}%`, background: 'var(--cor-trilha-converter)' }} />
            </div>
            <div className="kl">
              <span><i style={{ background: 'var(--cor-alerta)' }} />Liberação <b>{r.liberacao}</b></span>
              <span><i style={{ background: 'var(--cor-trilha-converter)' }} />Sem analista <b>{r.semAnalista}</b></span>
            </div>
          </div>
        </Cartao>
      </div>
      <div className="card mat" id="mat">
        <div className="mh">
          <div>
            <span className="l">Maturidade DISEC média</span>
            <span className="gs2">Nota consolidada das últimas publicações válidas</span>
          </div>
        </div>
        <div className="mb2">
          <div className="mr">
            <div
              className="adtis-vivid-gauge"
              style={{ ['--gauge-fill' as string]: `${Math.max(0, Math.min(100, media ?? 0))}%` }}
              role="img"
              aria-label={media === null ? 'Maturidade DISEC média sem dados' : `Maturidade DISEC média ${media}%`}
            >
              <span style={media === null ? { fontSize: 15 } : undefined}>{media === null ? 'Sem dados' : `${media}%`}</span>
            </div>
          </div>
          <div className="pubw">
            <span className="pubn adtis-vivid-number">{r.avaliadas}</span>
            <span className="publ">avaliadas</span>
            <span className="pubs">de {r.total} startups no fluxo</span>
            <div className="mbd" role="img" aria-label="Legenda: alta 70 ou mais, média 50 a 69, baixa abaixo de 50">
              {FAIXAS.map(([nome, cor, faixa]) => (
                <span key={nome} style={{ ['--c' as string]: cor }}>
                  <i />
                  {nome} <small>{faixa}</small>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
