/** Peças pequenas compartilhadas: avatar com iniciais, etiqueta de trilha e etiqueta de pendências. */
import { corTrilha } from '../utils/dados';
import { iniciais } from '../utils/formato';

export const Avatar = ({ nome }) => <span className="av" aria-hidden="true">{iniciais(nome)}</span>;

/** Etiqueta sólida na cor da trilha, texto branco, sem ícone. */
export const TrilhaPill = ({ trilha }) => (
  <span className="pill" style={{ '--c': corTrilha(trilha) }}>{trilha || 'Sem trilha'}</span>
);

/**
 * "Em dia" verde, 1–2 laranja, 3+ vermelho (sólidas a 85%). null = há pendência sem contagem disponível.
 * @param {{ n: number|null, longo?: boolean }} p
 */
export function PendTag({ n, longo = false }) {
  const classe = n === 0 ? 'z' : n == null ? 'u' : n >= 3 ? 'h' : '';
  const texto = n === 0 ? (longo ? 'Sem pendências' : 'Em dia')
    : n == null ? (longo ? 'Com pendências' : 'Pendente')
      : longo ? `${n} pendência(s)` : `${n} pend.`;
  return <span className={`pnd ${classe}`}>{texto}</span>;
}
