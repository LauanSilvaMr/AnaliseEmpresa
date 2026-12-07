/** Filtros, ordenação, paginação e contagens do Ranking Geral: funções puras. */
import { SITUACOES, TRILHAS } from './dados';

/** @type {import('../types').Filtros} */
export const FILTROS_INICIAIS = { trilha: 'Todas', situacao: 'Todas', setor: 'Todos', busca: '', pendentes: false };

/** Pendência conhecida (contagem > 0) ou sinalizada sem contagem (null). */
export const temPendencia = (d) => d.pendencias == null || d.pendencias > 0;

export function filtrar(lista, f) {
  const q = (f.busca || '').trim().toLowerCase();
  return lista.filter((d) => (f.trilha === 'Todas' || d.trilha === f.trilha)
    && (f.situacao === 'Todas' || d.situacao === f.situacao)
    && (f.setor === 'Todos' || d.setor === f.setor)
    && (!f.pendentes || temPendencia(d))
    && (!q || [d.nome, d.setor, d.cidade, d.responsavel].filter(Boolean).join(' ').toLowerCase().includes(q)));
}

/** @type {Array<[import('../types').Ordem, string]>} */
export const ORDENS = [['pos', 'Posição no ranking'], ['nota', 'Maior nota'], ['nome', 'Nome (A–Z)'], ['upd', 'Atualização recente']];

const tempo = (v) => Date.parse(v || '') || 0;
const COMPARA = {
  nome: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
  nota: (a, b) => (b.nota ?? -1) - (a.nota ?? -1),
  upd: (a, b) => tempo(b.atualizadoEm) - tempo(a.atualizadoEm),
  // Publicadas pela posição; as demais pela nota e, empatando, quem está mais perto de entrar.
  pos: (a, b) => (a.posicao ?? 1e9) - (b.posicao ?? 1e9) || (b.nota ?? -1) - (a.nota ?? -1)
    || SITUACOES.indexOf(b.situacao) - SITUACOES.indexOf(a.situacao),
};
export function ordenar(lista, ordem) {
  const c = COMPARA[ordem] || COMPARA.pos;
  return [...lista].sort((a, b) => c(a, b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Página começa em 0. Devolve a página já limitada ao total. */
export function paginar(lista, pagina, porPagina) {
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const p = Math.min(Math.max(0, pagina), paginas - 1);
  const inicio = p * porPagina;
  return { itens: lista.slice(inicio, inicio + porPagina), total: lista.length, paginas, pagina: p, de: lista.length ? inicio + 1 : 0, ate: Math.min(lista.length, inicio + porPagina) };
}

/** Contagens dos chips (sobre todas as empresas, como na referência). */
export function contar(lista) {
  const trilha = Object.fromEntries(TRILHAS.map((t) => [t, lista.filter((d) => d.trilha === t).length]));
  const situacao = Object.fromEntries(SITUACOES.map((s) => [s, lista.filter((d) => d.situacao === s).length]));
  return { total: lista.length, trilha, situacao, pendentes: lista.filter(temPendencia).length };
}

export const setoresDe = (lista) => [...new Set(lista.map((d) => d.setor).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
