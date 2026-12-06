/** Peças estruturais do layout V5: seção com banner, cartão, indicador, tabela e selos. */
import type { CSSProperties, ReactNode } from 'react';
import { Sparkline } from './Graficos';

export type Area = 'overview' | 'audience' | 'product' | 'reliability' | 'governance';
export const AREAS: Array<[Area | 'all', string, string]> = [
  ['all', 'Todas as áreas', '#14574b'],
  ['overview', 'Executiva', '#14574b'],
  ['audience', 'Audiência', '#387fbe'],
  ['product', 'Produto e UX', '#8170ba'],
  ['reliability', 'Observabilidade', '#257b78'],
  ['governance', 'Governança', '#a36c22'],
];
export const corArea = (a: Area) => AREAS.find(([id]) => id === a)?.[2] ?? '#14574b';
const nomeArea = (a: Area) => AREAS.find(([id]) => id === a)?.[1] ?? '';

/** Natureza do dado exibido: medido no servidor, estimado, aproximado, dependente de configuração… */
export interface Natureza {
  texto: string;
  alerta?: boolean;
}

export interface BannerStat {
  rotulo: string;
  valor: string;
  nota?: string;
}

export function Secao({
  id,
  numero,
  area,
  titulo,
  descricao,
  natureza,
  paineis,
  stats,
  meia,
  children,
}: {
  id: string;
  numero: string;
  area: Area;
  titulo: string;
  descricao: string;
  natureza: Natureza;
  paineis: number;
  stats?: BannerStat[];
  meia?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`block${meia ? ' half' : ''}`} data-area={area} id={id} style={{ '--section-accent': corArea(area) } as CSSProperties} aria-labelledby={`${id}-titulo`}>
      <header className="head">
        <div>
          <div className="eyebrow"><span className="pulse" />{numero === 'A' ? 'APÊNDICE' : `SEÇÃO ${numero}`} · {nomeArea(area).toUpperCase()}</div>
          <h2 id={`${id}-titulo`}>{titulo}</h2>
          <p>{descricao}</p>
          <div className="chips">
            <span className={natureza.alerta ? 'warn' : undefined}>{natureza.texto}</span>
            <span>{paineis} {paineis === 1 ? 'painel' : 'painéis'}</span>
          </div>
        </div>
        {stats && stats.length > 0 && (
          <div className="bstats">
            {stats.slice(0, 3).map((s) => (
              <div className="bstat" key={s.rotulo}>
                <p>{s.rotulo}</p>
                <strong>{s.valor}</strong>
                {s.nota && <em>{s.nota}</em>}
              </div>
            ))}
          </div>
        )}
      </header>
      {children}
    </section>
  );
}

export function Cartao({ titulo, sub, col = 6, tipo, acoes, children }: { titulo: ReactNode; sub?: string; col?: 3 | 4 | 5 | 6 | 7 | 8 | 12; tipo?: 'chart' | 'table' | 'dist'; acoes?: ReactNode; children: ReactNode }) {
  const cls = `card c${col}${tipo === 'chart' ? ' chart-card' : tipo === 'table' ? ' table-card' : tipo === 'dist' ? ' distribution-card' : ''}`;
  return (
    <article className={cls}>
      {acoes ? (
        <div className="panel-title">
          <h3>{titulo}{sub && <small> · {sub}</small>}</h3>
          {acoes}
        </div>
      ) : (
        <h3>{titulo}{sub && <small> · {sub}</small>}</h3>
      )}
      {children}
    </article>
  );
}

export function Kpi({ rotulo, valor, nota, cor, serie, rotulosSerie, unidade }: { rotulo: string; valor: string; nota: string; cor: string; serie?: number[]; rotulosSerie?: string[]; unidade?: string }) {
  return (
    <div className="kpi" style={{ '--accent': cor } as CSSProperties}>
      <label>{rotulo}</label>
      <strong>{valor}</strong>
      {serie && rotulosSerie ? <Sparkline valores={serie} rotulos={rotulosSerie} cor={cor} nome={rotulo} unidade={unidade} /> : <div className="mini-vazio" aria-hidden="true" />}
      <small>{nota}</small>
    </div>
  );
}

export function Estat({ rotulo, valor, nota, cor = '#14574b' }: { rotulo: string; valor: string; nota: string; cor?: string }) {
  return (
    <div className="local-stat" style={{ '--stat-color': cor } as CSSProperties}>
      <span>{rotulo}</span>
      <strong>{valor}</strong>
      <small>{nota}</small>
    </div>
  );
}

export interface Coluna<T> {
  titulo: string;
  num?: boolean;
  valor: (x: T) => ReactNode;
}

export function Tabela<T>({ colunas, linhas, chave, vazio = 'Sem registros neste período.', classe = '', selecionada }: { colunas: Coluna<T>[]; linhas: T[]; chave: (x: T, i: number) => string; vazio?: string; classe?: string; selecionada?: (x: T) => boolean }) {
  return (
    <div className={`tablewrap ${classe}`}>
      <table>
        <thead>
          <tr>{colunas.map((c) => <th key={c.titulo} data-numeric={c.num ? 'true' : undefined}>{c.titulo}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.length ? (
            linhas.map((l, i) => (
              <tr key={chave(l, i)} className={selecionada?.(l) ? 'selected' : undefined}>
                {colunas.map((c) => <td key={c.titulo} data-numeric={c.num ? 'true' : undefined}>{c.valor(l)}</td>)}
              </tr>
            ))
          ) : (
            <tr><td colSpan={colunas.length} className="vazio-tabela">{vazio}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Selo({ tom = 'ok', children }: { tom?: 'ok' | 'warn' | 'err'; children: ReactNode }) {
  return <span className={`status${tom === 'ok' ? '' : ' ' + tom}`}>{children}</span>;
}

export function Aviso({ children }: { children: ReactNode }) {
  return <div className="placeholder">{children}</div>;
}

export function Retorno({ msg }: { msg: string | null }) {
  return msg ? <p className="retorno" role="status">{msg}</p> : null;
}
