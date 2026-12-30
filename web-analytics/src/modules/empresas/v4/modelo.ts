/**
 * Modelo da página Empresas (layout V4): tipos e regras de apresentação sobre os dados reais de
 * GET /api/startups. Nada aqui muda a empresa de etapa: cada ação chama a operação real do servidor
 * (protocolo de passagem, aprovação DISEC) ou leva à Central de Análise, onde a etapa acontece.
 */
import {
  n1Empresa, ordenarEmpresas, origemEmpresa, pendenciasEmpresa, protocoloDe, proximaPassagem, statusEmpresa,
  type N1, type Origem, type Passagem, type Pendencia, type Status,
} from '../empresa';
import type { Empresa } from '../jornada';

/** Linha da lista: a empresa com origem, N1, etapa, pendências e a passagem por protocolo possível. */
export interface LinhaEmpresa { e: Empresa; origem: Origem; n1: N1; status: Status; pend: Pendencia[]; passagem: Passagem | null }

export const montarLinhas = (lista: Empresa[], leCadastro = true): LinhaEmpresa[] => ordenarEmpresas(lista).map((e) => {
  const n1 = n1Empresa(e), status = statusEmpresa(e);
  return { e, origem: origemEmpresa(e), n1, status, pend: pendenciasEmpresa(e, n1, leCadastro), passagem: proximaPassagem(e, status) };
});

/** As 7 etapas do stepper do card (rótulos curtos) e do detalhe (rótulos completos). */
export const ETAPAS_CARD = ['Cadastrada', 'Triagem', 'Triagem concluída', 'Avaliação DISEC', 'Confirmação', 'Publicação', 'Acompanhar'] as const;
export const ETAPAS_DETALHE = ['Cadastrada', 'Triagem', 'Triagem concluída', 'Avaliação DISEC', 'Confirmação DISEC', 'Publicação', 'Acompanhamento'] as const;

/** Etapa da jornada (1 a 7) em que a empresa está; ACOMPANHAMENTO conclui a sétima. */
export interface Etapa { numero: number; status: Status; concluidas: number }
export function etapaDe(status: Status): Etapa {
  const mapa: Record<Status, number> = { CADASTRADA: 1, EM_TRIAGEM: 2, EM_AVALIACAO: 4, AVALIADA: 5, CONFIRMADA: 6, PUBLICADA: 7, ACOMPANHAMENTO: 7, REPROVADA: 2 };
  const numero = mapa[status];
  return { numero, status, concluidas: status === 'ACOMPANHAMENTO' ? 7 : numero - 1 };
}

/**
 * Ação da etapa (botão ao lado de "Ver empresa"). Cada uma faz a operação real:
 *  - protocolo: POST /api/startups/{id}/stage-entries (triagem ou acompanhamento);
 *  - triagem: mostra as conferências reais da N1 e leva à Central para resolvê-las;
 *  - avaliacao: a avaliação DISEC é preenchida e concluída na Central de Análise;
 *  - confirmacao: POST /api/disec/evaluations/{id}/approve (aprovação independente, outra pessoa);
 *  - contato: empresa do formulário ainda sem CNPJ: falar com o responsável, consultar o CNPJ e registrá-lo
 *    (POST /api/startups/{id}/identity). Só depois ela é liberada para a triagem.
 */
export type AcaoEtapa =
  | { tipo: 'protocolo'; rotulo: string; titulo: string; permissao: string; passagem: Passagem }
  | { tipo: 'triagem'; rotulo: string; titulo: string; permissao: string }
  | { tipo: 'avaliacao'; rotulo: string; titulo: string; permissao: string }
  | { tipo: 'confirmacao'; rotulo: string; titulo: string; permissao: string }
  | { tipo: 'contato'; rotulo: string; titulo: string; permissao: string };

export function acaoDaEtapa(l: LinhaEmpresa): AcaoEtapa | null {
  // Formulário sem documento: antes da triagem, o CNPJ precisa ser obtido com a empresa.
  if (l.status === 'CADASTRADA' && !l.e.documentType) return { tipo: 'contato', rotulo: 'Entrar em contato', titulo: 'Entrar em contato e confirmar o CNPJ', permissao: 'evaluation.triage' };
  if (l.passagem) {
    const p = l.passagem;
    const rotulo = p.etapa === 'ACOMPANHAMENTO' ? 'Enviar para acompanhamento' : l.status === 'CADASTRADA' ? 'Liberar para a triagem' : p.rotulo;
    return { tipo: 'protocolo', rotulo, titulo: rotulo, permissao: p.permissao, passagem: p };
  }
  if (!l.e.analysisId) return null;
  if (l.status === 'EM_TRIAGEM') return { tipo: 'triagem', rotulo: 'Preencher dados', titulo: 'Preencher dados da triagem', permissao: 'evaluation.read' };
  if (l.status === 'EM_AVALIACAO') return { tipo: 'avaliacao', rotulo: 'Liberar avaliação', titulo: 'Liberar avaliação DISEC', permissao: 'evaluation.read' };
  if (l.status === 'AVALIADA') return { tipo: 'confirmacao', rotulo: 'Liberar confirmação', titulo: 'Liberar confirmação DISEC', permissao: 'evaluation.approve' };
  return null;
}

/** Requisitos mostrados no modal (ok/pendente), todos derivados de dados reais. */
export function requisitos(l: LinhaEmpresa, acao: AcaoEtapa): Array<[string, boolean]> {
  const { e, n1, pend } = l;
  if (acao.tipo === 'protocolo' && acao.passagem.etapa === 'TRIAGEM') return [
    ['CNPJ cadastrado (obrigatório para a triagem)', e.documentType === 'CNPJ'],
    ['E-mail e telefone de contato informados', !!(e.contactEmail && e.contactPhone)],
    ['Responsável pelo contato definido', !!e.contactName],
  ];
  if (acao.tipo === 'protocolo') return [
    ['Resultado DISEC publicado', !!(e.currentPublishedAt || e.currentAnalysisState === 'PUBLICADA')],
    ['Sem pendências em aberto', pend.length === 0],
  ];
  if (acao.tipo === 'triagem') return [
    ['Triagem N1 concluída', n1.status === 'OK' || n1.status === 'CONCLUIDA'],
    ['Sem impedimento cadastral', n1.status !== 'IMPEDIMENTO'],
  ];
  if (acao.tipo === 'avaliacao') return [
    ['Triagem concluída na Central', true],
    ['Avaliação DISEC iniciada', !!e.currentEvaluationId],
  ];
  return [
    ['Avaliação DISEC concluída', !!e.currentEvaluationCompletedAt],
    ['Aprovação por pessoa diferente do avaliador', true],
  ];
}

/** Registro do histórico (protocolos, aprovação e publicação DISEC), em ordem cronológica. */
export interface LogLiberacao { tipo: 'Liberada' | 'Confirmada' | 'Publicada'; de: string; para: string; justificativa: string; quando: string; responsavel: string; protocolo?: string; excecao: boolean }

export function historico(e: Empresa): LogLiberacao[] {
  const out: LogLiberacao[] = [];
  for (const p of e.stageEntries || []) {
    out.push(p.stage === 'TRIAGEM'
      ? { tipo: 'Liberada', de: 'Cadastrada', para: 'Em triagem', justificativa: p.reason, quando: p.createdAt, responsavel: p.createdByName || '—', protocolo: p.protocol, excecao: false }
      : { tipo: 'Liberada', de: 'Publicada', para: 'Acompanhamento', justificativa: p.reason, quando: p.createdAt, responsavel: p.createdByName || '—', protocolo: p.protocol, excecao: false });
  }
  if (e.currentEvaluationApprovedAt) out.push({ tipo: 'Confirmada', de: 'Avaliação DISEC', para: 'Confirmação DISEC', justificativa: 'Aprovação independente da avaliação DISEC.', quando: e.currentEvaluationApprovedAt, responsavel: '—', excecao: false });
  if (e.currentPublishedAt) out.push({ tipo: 'Publicada', de: 'Confirmação DISEC', para: 'Publicação', justificativa: 'Resultado DISEC publicado.', quando: e.currentPublishedAt, responsavel: '—', excecao: false });
  return out.sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando));
}

/** Percentual do anel N1: 100% quando a triagem terminou ou não há pendências; senão, passed/total do servidor. */
export function pctN1(l: LinhaEmpresa): number {
  const { n1 } = l;
  if (n1.status === 'OK' || n1.status === 'CONCLUIDA') return 100;
  if (n1.passed != null && n1.total) return Math.round((n1.passed / n1.total) * 100);
  return Math.max(0, Math.min(100, Math.round(n1.completion)));
}

/** Anel DISEC (a partir da etapa 4): marcos reais atingidos entre iniciada, concluída, confirmada e publicada. */
export function anelDisec(status: Status): { pct: number; titulo: string; sub: string } | null {
  switch (status) {
    case 'EM_AVALIACAO': return { pct: 25, titulo: 'DISEC em avaliação', sub: 'Avaliação em andamento' };
    case 'AVALIADA': return { pct: 50, titulo: 'DISEC avaliada ✓', sub: 'Falta a confirmação independente' };
    case 'CONFIRMADA': return { pct: 75, titulo: 'DISEC confirmada ✓', sub: 'Falta a publicação' };
    case 'PUBLICADA': case 'ACOMPANHAMENTO': return { pct: 100, titulo: 'DISEC aprovada ✓', sub: 'Publicada · resultado no ranking' };
    default: return null;
  }
}

export const temProtocolo = (e: Empresa) => !!(protocoloDe(e, 'ACOMPANHAMENTO') || protocoloDe(e, 'TRIAGEM'));

/** Grupos da N1 (triage-3) como no checklist do detalhe; os códigos vêm de shared/triage.mjs. */
export const GRUPOS_N1: Array<{ titulo: string; cor: string; codigos: string[] }> = [
  { titulo: 'Consulta cadastral', cor: '#14574B', codigos: ['REGISTRY', 'FRESHNESS', 'ACTIVE', 'CNAE', 'LEGAL_NAME', 'STATE', 'FOUNDATION'] },
  { titulo: 'Cadastro informado', cor: '#2F9B83', codigos: ['CONTACT', 'DESCRIPTION', 'STAGE'] },
  { titulo: 'Referências', cor: '#0E3A34', codigos: ['DOCUMENTS', 'DOCUMENT_VALIDITY'] },
];
