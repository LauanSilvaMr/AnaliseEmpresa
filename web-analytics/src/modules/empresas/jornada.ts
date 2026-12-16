/**
 * Regras do Dash Geral de Empresas: junta, sem inventar dados, as três fontes reais do sistema
 *  - cadastros (identity.registrations): fase de cadastro e liberações;
 *  - oportunidades do Diagnóstico (captacao.child_opportunity_rollup): captação e encaminhamento;
 *  - empresas (/api/startups): triagem, análise, revisão e publicação.
 * Quando a sessão não pode ler uma fonte, o valor fica null ("sem acesso"), nunca zero.
 */

export interface Cadastro {
  id: string;
  login: string;
  full_name?: string | null;
  source?: string | null;
  state: string;
  revision?: number | string | null;
  requested_at?: string | null;
  verified_at?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  reason?: string | null;
  protocol?: string | null;
  declaredProfile?: { phone?: string | null; organization?: string | null; purpose?: string | null } | null;
  emailVerification?: { state?: string | null; verifiedAt?: string | null; deliveryState?: string | null } | null;
  complements?: Array<{ id: string; message: string; requestedAt?: string; response?: string | null; respondedAt?: string | null; cancelledAt?: string | null }>;
  canRequestComplement?: boolean;
}

/** Empresa como GET /api/startups devolve (linha já mapeada pelo servidor em server/repository.mjs). */
export interface Empresa {
  id: string;
  name: string;
  sector?: string | null;
  city?: string | null;
  createdAt?: string | null;
  analysisId?: string | null;
  /** Estado da análise atual (EM_TRIAGEM, EM_AUDITORIA, …); null quando não há análise. */
  currentAnalysisState?: string | null;
  assignedName?: string | null;
  responsible?: string | null;
  campaignOrigin?: string | null;
  nextAction?: string | null;
  pendingItems?: Array<{ type: string; label: string; blocking?: boolean; dueAt?: string | null }>;
  disecPublished?: { result?: any; publishedAt?: string | null } | null;
  /** Resumo da triagem cadastral (N1) calculado pelo servidor enquanto a análise está em triagem. */
  triageSummary?: { status: string; priority?: string; pendingCount?: number; completion?: number } | null;
  documentType?: 'CNPJ' | 'CPF' | string | null;
  /** CNPJ formatado; CPF mascarado (server/repository.mjs displayDocument). */
  document?: string | null;
  intakeOrigin?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  /** Quando e por quem a identidade legal (cadastro) foi gravada. */
  registeredAt?: string | null;
  registeredByName?: string | null;
  /** Resultado DISEC aprovado (nota, maturidade e trilha) — a triagem completa. */
  disecApproved?: { evaluationId?: string; result?: any; approvedAt?: string | null } | null;
  /** Datas reais da análise atual: entrada em cada estado e etapas DISEC. */
  stageHistory?: Array<{ state: string; at: string }> | null;
  /** Avaliação DISEC mais recente da análise atual (pode ainda não estar concluída). */
  currentEvaluationId?: string | null;
  currentEvaluationCompletedAt?: string | null;
  currentEvaluationApprovedAt?: string | null;
  currentPublishedAt?: string | null;
  /** Protocolos de passagem de etapa emitidos no Dash Geral (db/091_startup_stage_protocol.sql). */
  stageEntries?: ProtocoloEtapa[] | null;
  /** Protocolos por fase vinculados à empresa (db/113_startup_phase_protocols.sql). */
  phaseProtocols?: ProtocoloFase[] | null;
  /** Revisão de retenção: exigida para arquivar, mandar à Lixeira ou apagar. */
  archiveRevision?: number;
}

export interface ProtocoloEtapa {
  stage: 'TRIAGEM' | 'ACOMPANHAMENTO' | string;
  protocol: string;
  reason: string;
  createdAt: string;
  createdBy?: string | null;
  createdByName?: string | null;
  snapshot?: Record<string, any> | null;
}

export interface ProtocoloFase {
  id?: string;
  phase: string;
  protocol: string;
  origin: 'AUTOMATIC' | 'MANUAL' | 'STAGE_GATE' | string;
  summary: string;
  metadata?: Record<string, any> | null;
  analysisId?: string | null;
  createdAt: string;
  createdBy?: string | null;
  createdByName?: string | null;
  source?: 'STAGE_ENTRY' | 'PHASE_PROTOCOL';
}

export const CADASTRO: Record<string, string> = {
  EMAIL_PENDING: 'Aguardando confirmação de e-mail',
  PENDING_REVIEW: 'Aguardando liberação',
  COMPLEMENT_REQUIRED: 'Complemento solicitado',
  APPROVED: 'Liberado',
  REJECTED: 'Recusado',
};
export const COR_CADASTRO: Record<string, string> = {
  EMAIL_PENDING: '#94A3B8', PENDING_REVIEW: '#D97706', COMPLEMENT_REQUIRED: '#7C3AED', APPROVED: '#059669', REJECTED: '#E5484D',
};
export const ORDEM_CADASTRO = ['EMAIL_PENDING', 'PENDING_REVIEW', 'COMPLEMENT_REQUIRED', 'APPROVED', 'REJECTED'];
/** Pedidos que dependem de uma decisão da equipe. */
export const AGUARDA_LIBERACAO = new Set(['PENDING_REVIEW', 'COMPLEMENT_REQUIRED']);
/** Só se decide (liberar, recusar ou pedir complemento) um pedido em PENDING_REVIEW; com complemento aberto o servidor recusa (422). */
export const decidivel = (c: Pick<Cadastro, 'state'>) => c.state === 'PENDING_REVIEW';

export const ANALISE: Record<string, string> = {
  SEM_ANALISE: 'Sem análise aberta',
  EM_TRIAGEM: 'Triagem',
  EM_AUDITORIA: 'Em análise',
  EM_REVISAO: 'Em revisão',
  CONCLUIDA: 'Aguardando publicação',
  PUBLICADA: 'Publicada',
  REPROVADA_TRIAGEM: 'Reprovada na triagem',
  SUBSTITUIDA: 'Substituída',
};
export const COR_ANALISE: Record<string, string> = {
  SEM_ANALISE: '#94A3B8', EM_TRIAGEM: '#0284C7', EM_AUDITORIA: '#7C3AED', EM_REVISAO: '#D97706',
  CONCLUIDA: '#14574B', PUBLICADA: '#059669', REPROVADA_TRIAGEM: '#E5484D', SUBSTITUIDA: '#60756F',
};
export const ORDEM_ANALISE = ['SEM_ANALISE', 'EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO', 'CONCLUIDA', 'PUBLICADA', 'REPROVADA_TRIAGEM', 'SUBSTITUIDA'];

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

/** Etapa da empresa na Central de Análise; estados desconhecidos ficam visíveis com o código original. */
export function etapaEmpresa(e: Pick<Empresa, 'currentAnalysisState' | 'analysisId'>): string {
  const s = String(e.currentAnalysisState || '').toUpperCase();
  return s && e.analysisId ? s : 'SEM_ANALISE';
}
export const rotuloEtapa = (k: string) => ANALISE[k] ?? k;

/** Pendências operacionais a partir de pendingItems (o rótulo do servidor começa pela quantidade). */
export function pendencias(e: Empresa) {
  const qtd = (tipo: string) => (e.pendingItems || []).filter((p) => p.type === tipo).reduce((t, p) => t + (num(String(p.label).match(/^\d+/)?.[0]) || 1), 0);
  const docs = qtd('DOCUMENT'), revisoes = qtd('REEVALUATION'), tarefas = qtd('TASK');
  return { docs, revisoes, tarefas, total: docs + revisoes + tarefas };
}
/** Resultado DISEC publicado, em texto curto. */
export function resultadoPublicado(e: Empresa): string {
  const r = e.disecPublished?.result;
  if (!r) return '';
  if (typeof r === 'string') return r;
  return [r.classification || r.label || r.level, r.index != null ? `índice ${r.index}` : ''].filter(Boolean).join(' · ');
}

export function contar<T>(itens: T[] | null, chave: (x: T) => string): Record<string, number> | null {
  if (!itens) return null;
  const r: Record<string, number> = {};
  for (const x of itens) { const k = chave(x); r[k] = (r[k] || 0) + 1; }
  return r;
}

export interface EtapaJornada { id: string; rotulo: string; fonte: string; valor: number | null; cor: string; ajuda: string }

/** Jornada única: do pedido de cadastro até a nota publicada. */
export function montarJornada(cadastros: Cadastro[] | null, oportunidades: Record<string, number> | null, empresas: Empresa[] | null): EtapaJornada[] {
  const cad = contar(cadastros, (c) => c.state);
  const etp = contar(empresas, (e) => etapaEmpresa(e));
  const c = (k: string[]) => (cad ? k.reduce((s, x) => s + (cad[x] || 0), 0) : null);
  const o = (k: string[]) => (oportunidades ? k.reduce((s, x) => s + num(oportunidades[x]), 0) : null);
  const e = (k: string[]) => (etp ? k.reduce((s, x) => s + (etp[x] || 0), 0) : null);
  return [
    { id: 'cadastro', rotulo: 'Cadastro iniciado', fonte: 'Fase de cadastro', valor: c(['EMAIL_PENDING']), cor: '#94A3B8', ajuda: 'Pedidos que ainda não confirmaram o e-mail.' },
    { id: 'liberacao', rotulo: 'Aguardando liberação', fonte: 'Liberações', valor: c(['PENDING_REVIEW', 'COMPLEMENT_REQUIRED']), cor: '#D97706', ajuda: 'E-mail confirmado; falta a decisão da equipe.' },
    { id: 'liberado', rotulo: 'Cadastro liberado', fonte: 'Liberações', valor: c(['APPROVED']), cor: '#059669', ajuda: 'Acesso aprovado pela equipe.' },
    { id: 'captacao', rotulo: 'Em captação (Diagnóstico)', fonte: 'Diagnóstico Empresarial', valor: o(['IDENTIFIED', 'TRIAGE', 'CONTACT', 'ANALYSIS']), cor: '#0E3A34', ajuda: 'Oportunidades do formulário público em triagem, contato ou análise (últimos 30 dias).' },
    { id: 'encaminhada', rotulo: 'Encaminhadas ao sistema', fonte: 'Diagnóstico Empresarial', valor: o(['CONVERTED']), cor: '#0284C7', ajuda: 'Diagnósticos convertidos em empresa na Central de Análise (últimos 30 dias).' },
    { id: 'triagem', rotulo: 'Triagem', fonte: 'Central de Análise', valor: e(['EM_TRIAGEM', 'SEM_ANALISE']), cor: '#0284C7', ajuda: 'Empresas cadastradas sem análise aberta ou em triagem.' },
    { id: 'analise', rotulo: 'Em análise', fonte: 'Central de Análise', valor: e(['EM_AUDITORIA']), cor: '#7C3AED', ajuda: 'Análise DISEC em andamento.' },
    { id: 'revisao', rotulo: 'Em revisão', fonte: 'Central de Análise', valor: e(['EM_REVISAO']), cor: '#D97706', ajuda: 'Análise devolvida para revisão.' },
    { id: 'aguardando', rotulo: 'Aguardando publicação', fonte: 'Central de Análise', valor: e(['CONCLUIDA']), cor: '#14574B', ajuda: 'Análise concluída, à espera da aprovação e publicação.' },
    { id: 'publicada', rotulo: 'Nota publicada', fonte: 'Central de Análise', valor: e(['PUBLICADA']), cor: '#059669', ajuda: 'Resultado DISEC publicado.' },
  ];
}

const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** CSV com ponto e vírgula (Excel pt-BR). Campos iniciados por =,+,-,@ são neutralizados. */
export function csvEmpresas(empresas: Empresa[]): string {
  const seguro = (v: unknown) => { const s = v == null ? '' : String(v); return /^[=+\-@]/.test(s) ? `'${s}` : s; };
  const linhas = [['Empresa', 'Setor', 'Cidade', 'Etapa', 'Responsável', 'Campanha', 'Documento', 'Documentos pendentes', 'Reavaliações pendentes', 'Tarefas abertas', 'Resultado publicado', 'Cadastrada em']];
  for (const e of empresas) {
    const p = pendencias(e);
    linhas.push([e.name, e.sector, e.city, rotuloEtapa(etapaEmpresa(e)), e.assignedName, e.campaignOrigin, e.documentType, p.docs, p.revisoes, p.tarefas, resultadoPublicado(e), e.createdAt].map((v) => seguro(v)) as string[]);
  }
  return '﻿' + linhas.map((l) => l.map(esc).join(';')).join('\n');
}

export function dataCurta(v?: string | null) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}
