/** Estado da tela: aba, filtros, ordenação, página, seleção para comparar e empresa aberta no painel. */
import { useCallback, useState } from 'react';
import { FILTROS_INICIAIS } from '../utils/filtros';

export const MAX_COMPARAR = 3;

export function useRankingState() {
  const [aba, setAba] = useState(/** @type {import('../types').Aba} */ ('ranking'));
  const [filtros, setFiltros] = useState(FILTROS_INICIAIS);
  const [ordem, setOrdemBruta] = useState(/** @type {import('../types').Ordem} */ ('pos'));
  const [pagina, setPagina] = useState(0);
  const [porPagina, setPorPaginaBruto] = useState(5);
  const [comparar, setComparar] = useState(/** @type {string[]} */ ([]));
  const [modoComparar, setModoComparar] = useState(/** @type {'bar'|'line'} */ ('bar'));
  const [aberta, setAberta] = useState(/** @type {string|null} */ (null));

  // Qualquer mudança de filtro, ordem ou tamanho de página volta para a página 1.
  const setFiltro = useCallback((chave, valor) => { setFiltros((f) => ({ ...f, [chave]: valor })); setPagina(0); }, []);
  const setOrdem = useCallback((v) => { setOrdemBruta(v); setPagina(0); }, []);
  const setPorPagina = useCallback((v) => { setPorPaginaBruto(v); setPagina(0); }, []);
  // No máximo 3: ao marcar a quarta, a mais antiga sai.
  const alternarComparar = useCallback((id) => setComparar((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...(c.length >= MAX_COMPARAR ? c.slice(1) : c), id])), []);
  const limparComparar = useCallback(() => setComparar([]), []);

  return {
    aba, setAba, filtros, setFiltro, ordem, setOrdem, pagina, setPagina, porPagina, setPorPagina,
    comparar, alternarComparar, limparComparar, modoComparar, setModoComparar, aberta, setAberta,
  };
}
