/**
 * Converte as respostas reais da API para o formato de exibição (ver ../types.js).
 * O servidor decide posição, nota e publicação; aqui só traduzimos e cruzamos as fontes.
 */
import { etapaDoFluxo } from './etapas';
import { fone, n1Empresa, pendenciasEmpresa, statusEmpresa, triagemConcluida } from '../../empresas/empresa';

/** @type {import('../types').Trilha[]} */
export const TRILHAS = ['Converter', 'Desenvolver', 'Conectar', 'Nutrir'];
export const COR_TRILHA = { Converter: '#2F9B83', Desenvolver: '#0B73A8', Conectar: '#7C3AED', Nutrir: '#D97706' };
export const corTrilha = (t) => (t && COR_TRILHA[t]) || '#8AA097';

/** @type {import('../types').Situacao[]} */
export const SITUACOES = ['Sem avaliação', 'Em avaliação', 'Avaliada', 'Confirmada', 'No ranking'];
export const COR_SITUACAO = {
  'Sem avaliação': '#8AA097', 'Em avaliação': '#0B73A8', Avaliada: '#C2570C', Confirmada: '#2D6B57', 'No ranking': '#14574B',
};

/** resultStatus do servidor (shared/ranking.mjs) → situação exibida. */
const POR_STATUS = {
  OFFICIAL: 'Confirmada', PRELIMINARY: 'Avaliada',
  PENDING: 'Em avaliação', IN_REVIEW: 'Em avaliação', INCOMPLETE: 'Em avaliação',
  NOT_EVALUATED: 'Sem avaliação',
};

export const numero = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function situacaoDe(l) {
  if (l.resultStatus === 'PUBLISHED') return l.position != null && numero(l.score) != null ? 'No ranking' : 'Confirmada';
  return POR_STATUS[l.resultStatus] ?? 'Em avaliação';
}

/**
 * @param {any[]} itens               items de GET /api/v2/ranking
 * @param {Map<string, any>} startups  empresas de GET /api/startups por id (vazio sem startup.read)
 * @param {Map<string, number|null>} variacoes  variação de posição já consultada no histórico
 * @param {Map<string, number>} etapas  etapa do fluxo da Central (1–8) por empresa, de GET /api/analysis-flow
 * @returns {import('../types').Empresa[]}
 */
export function montarEmpresas(itens, startups = new Map(), variacoes = new Map(), etapas = new Map()) {
  const lista = itens.map((l) => {
    const e = startups.get(l.startupId);
    const situacao = situacaoDe(l);
    // Sem a listagem de empresas: a N1 só é dada como concluída quando já há avaliação DISEC calculada.
    let n1Concluida = situacao === 'Avaliada' || situacao === 'Confirmada' || situacao === 'No ranking';
    let pendencias = l.hasPending ? null : 0;
    if (e) {
      n1Concluida = triagemConcluida(statusEmpresa(e));
      const n = pendenciasEmpresa(e, n1Empresa(e)).length;
      pendencias = n || (l.hasPending ? null : 0);
    }
    return {
      id: l.startupId,
      nome: l.name || 'Empresa sem nome',
      setor: l.sector || null,
      cidade: l.city || null,
      responsavel: l.responsible || e?.responsible || e?.assignedName || null,
      telefone: e?.contactPhone ? fone(e.contactPhone) : null,
      email: e?.contactEmail || null,
      trilha: l.route || null,
      nota: numero(l.score),
      maturidade: numero(l.pillars?.maturity),
      alinhamento: numero(l.pillars?.alignment),
      prontidao: numero(l.pillars?.readiness),
      situacao,
      pendencias,
      atualizadoEm: l.publicationAt || l.approvalAt || l.createdAt || null,
      variacaoPosicao: variacoes.has(l.startupId) ? variacoes.get(l.startupId) : null,
      posicao: null,
      publicadoEm: l.publicationAt || null,
      // 2.5 · Validade da trilha publicada (shared/disec-validade.mjs): VIGENTE, REAVALIACAO_SUGERIDA ou A_REAVALIAR.
      validade: l.validity?.estado ?? null,
      validadeMotivo: l.validity?.motivo ?? null,
      validadeAte: l.validity?.venceEm ?? null,
      n1Concluida,
      etapa: etapaDoFluxo(etapas.get(l.startupId), situacao, n1Concluida),
      _versao: numero(l.methodVersion),
      _pos: numero(l.position),
    };
  });
  // Posição: a do servidor. Com mais de uma versão da metodologia, a versão mais recente vem primeiro.
  lista.filter((d) => d.situacao === 'No ranking')
    .sort((a, b) => (b._versao ?? 0) - (a._versao ?? 0) || (a._pos ?? 1e9) - (b._pos ?? 1e9) || (b.nota ?? -1) - (a.nota ?? -1))
    .forEach((d, i) => { d.posicao = i + 1; });
  return lista;
}

/** Empresas publicadas, em ordem de posição. */
export const publicadas = (lista) => lista.filter((d) => d.situacao === 'No ranking').sort((a, b) => a.posicao - b.posicao);

/**
 * Variação de posição a partir de GET /api/v2/ranking/history (mais recente primeiro; um ponto a cada mudança).
 * Positivo = subiu. Só compara pontos da mesma versão da metodologia.
 */
export function variacaoDoHistorico(itens) {
  if (!Array.isArray(itens) || !itens.length) return null;
  const ord = [...itens].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  const mesma = ord.filter((p) => p.methodVersion === ord[0].methodVersion);
  return mesma.length < 2 ? 0 : mesma[1].position - mesma[0].position;
}

export { ETAPAS_FLUXO, etapaDoFluxo, passosDoCaminho } from './etapas';
