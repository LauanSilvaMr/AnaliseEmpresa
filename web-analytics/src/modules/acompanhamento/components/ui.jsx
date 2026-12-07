import { COR_TRILHA } from '../utils/dados';
import { iniciais } from '../utils/formato';

export function Avatar({ nome, grande = false }) {
  return <span className={'av' + (grande ? ' g' : '')} aria-hidden="true">{iniciais(nome)}</span>;
}

export function Trilha({ nome }) {
  if (!nome) return <span className="tag neutra">Sem trilha publicada</span>;
  return <span className="tag" style={{ background: COR_TRILHA[nome] }}>{nome}</span>;
}

export function Situacao({ s }) {
  return <span className="sit" style={{ '--c': s.cor }}><i aria-hidden="true" />{s.rotulo}</span>;
}

/** Barra de progresso 0–1; sem valor, mostra a trilha vazia com "—". */
export function Barra({ valor, cor = 'var(--green2)', rotulo }) {
  const largura = valor === null || valor === undefined ? 0 : Math.round(valor * 100);
  return (
    <span className="bar" role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={valor === null || valor === undefined ? undefined : largura}>
      <i style={{ width: largura + '%', background: cor }} />
    </span>
  );
}

export function Vazio({ titulo, children }) {
  return <div className="vazio"><b>{titulo}</b>{children && <span>{children}</span>}</div>;
}
