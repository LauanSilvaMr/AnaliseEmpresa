/**
 * Origem, fluxo, N1 e pendências de cada empresa do Dash Geral — tudo derivado de dados reais:
 *  - origem: perfil do cadastro (startup_legal_identity.profile.intakeOrigin). Só existem dois meios:
 *    o sistema interno (Cadastrar startup ou importação em lote) e o sistema do formulário (Diagnóstico);
 *  - fluxo: protocolos de passagem emitidos no Dash Geral (stageEntries) + resultado DISEC aprovado;
 *  - N1 (triagem inicial): checklist "triage-3" calculado pelo servidor (triageSummary; preTriage no perfil).
 * Nada aqui move a empresa: cada passagem é uma decisão humana justificada, registrada pelo servidor.
 */
import { etapaEmpresa, pendencias, type Empresa, type ProtocoloEtapa } from './jornada';

/** Os dois meios de entrada de uma empresa no sistema. */
export type Origem = 'INTERNO' | 'FORMULARIO';
export const ORIGEM: Record<Origem, { rotulo: string; curto: string; cor: string; como: string }> = {
  INTERNO: { rotulo: 'Sistema interno', curto: 'Interno', cor: '#14574B', como: 'Cadastrada dentro do próprio sistema pela equipe.' },
  FORMULARIO: { rotulo: 'Sistema formulário', curto: 'Formulário', cor: '#0369A1', como: 'Veio do formulário público (Diagnóstico Empresarial) e foi encaminhada pela equipe.' },
};

export function origemEmpresa(e: Empresa): Origem {
  return String(e.intakeOrigin || '') === 'Sistema Filho' ? 'FORMULARIO' : 'INTERNO';
}
/** Como a empresa chegou, em uma frase (o meio exato dentro de cada origem). */
export function meioDeEntrada(e: Empresa): string {
  const o = String(e.intakeOrigin || '');
  if (o === 'Sistema Filho') return 'Encaminhada pelo Diagnóstico Empresarial';
  if (o === 'Importação em Lote') return 'Importação em lote (planilha)';
  if (!e.documentType) return 'Cadastro sem identidade legal';
  return 'Cadastro manual (Cadastrar startup)';
}

export interface N1 { status: 'OK' | 'PENDENTE' | 'IMPEDIMENTO' | 'CONCLUIDA' | 'SEM_DADOS'; passed: number | null; total: number | null; pendingCount: number; completion: number; checks: Array<{ code: string; label: string; ok: boolean; blocking?: boolean; automatic?: boolean }>; nextActions: string[] }

/** N1 = triagem inicial. Depois que a análise sai da triagem, a N1 conta como concluída. */
export function n1Empresa(e: Empresa): N1 {
  const etapa = etapaEmpresa(e);
  if (!['EM_TRIAGEM', 'SEM_ANALISE', 'REPROVADA_TRIAGEM'].includes(etapa)) return { status: 'CONCLUIDA', passed: null, total: null, pendingCount: 0, completion: 100, checks: [], nextActions: [] };
  if (!e.documentType || !e.triageSummary) return { status: 'SEM_DADOS', passed: null, total: null, pendingCount: 0, completion: 0, checks: [], nextActions: ['Completar o cadastro legal (CNPJ ou CPF) da empresa.'] };
  return n1DeTriagem(e.triageSummary);
}
/** Aceita tanto o resumo da lista (triageSummary) quanto a triagem completa do perfil (preTriage). */
export function n1DeTriagem(t: any): N1 {
  const status = t?.status === 'PRONTA_PARA_REVISAO' ? 'OK' : t?.status === 'IMPEDIMENTO_CADASTRAL' ? 'IMPEDIMENTO' : 'PENDENTE';
  const n = (v: unknown) => (Number.isFinite(Number(v)) && v != null ? Number(v) : null);
  return { status, passed: n(t?.passed), total: n(t?.total), pendingCount: Number(t?.pendingCount) || 0, completion: Number(t?.completion) || 0, checks: Array.isArray(t?.checks) ? t.checks : [], nextActions: Array.isArray(t?.nextActions) ? t.nextActions : [] };
}
/** Texto curto do progresso da N1. */
export function progressoN1(n1: N1): string {
  if (n1.status === 'CONCLUIDA') return 'Concluída';
  if (n1.status === 'OK') return 'Conferências completas';
  if (n1.status === 'SEM_DADOS') return 'Sem cadastro legal';
  if (n1.passed != null && n1.total != null) return `${n1.passed} de ${n1.total} conferências`;
  return `${n1.completion}% · ${n1.pendingCount} pendência(s)`;
}

/** Etapas do fluxo do Dash Geral. A empresa chega "zerada" (CADASTRADA) e só anda por decisão justificada. */
export type Status = 'CADASTRADA' | 'EM_TRIAGEM' | 'TRIAGEM_CONCLUIDA' | 'ACOMPANHAMENTO' | 'REPROVADA';
export const STATUS: Record<Status, { rotulo: string; cor: string; ordem: number; ajuda: string }> = {
  CADASTRADA: { rotulo: 'Cadastrada · aguardando decisão', cor: '#60756F', ordem: 0, ajuda: 'Chegou ao sistema e ainda não foi enviada para a triagem.' },
  EM_TRIAGEM: { rotulo: 'Em triagem', cor: '#0284C7', ordem: 1, ajuda: 'Enviada para a triagem com protocolo; conferências e avaliação em andamento.' },
  TRIAGEM_CONCLUIDA: { rotulo: 'Triagem concluída', cor: '#059669', ordem: 2, ajuda: 'Tem nota, maturidade e trilha aprovadas; pode seguir para acompanhamento.' },
  ACOMPANHAMENTO: { rotulo: 'Em acompanhamento', cor: '#7C3AED', ordem: 3, ajuda: 'Enviada para acompanhamento com protocolo.' },
  REPROVADA: { rotulo: 'Reprovada na triagem', cor: '#E5484D', ordem: 4, ajuda: 'A triagem da Central de Análise reprovou a empresa.' },
};

export const protocoloDe = (e: Empresa, etapa: 'TRIAGEM' | 'ACOMPANHAMENTO'): ProtocoloEtapa | null =>
  (e.stageEntries || []).find((p) => p.stage === etapa) ?? null;
/** Triagem completa = resultado DISEC aprovado (nota, maturidade e trilha). */
export const triagemConcluida = (e: Empresa) => !!e.disecApproved;

export function statusEmpresa(e: Empresa): Status {
  if (protocoloDe(e, 'ACOMPANHAMENTO')) return 'ACOMPANHAMENTO';
  if (etapaEmpresa(e) === 'REPROVADA_TRIAGEM') return 'REPROVADA';
  if (triagemConcluida(e)) return 'TRIAGEM_CONCLUIDA';
  if (protocoloDe(e, 'TRIAGEM')) return 'EM_TRIAGEM';
  // Empresas que avançaram na Central de Análise antes dos protocolos do Dash Geral.
  return ['SEM_ANALISE', 'EM_TRIAGEM'].includes(etapaEmpresa(e)) ? 'CADASTRADA' : 'EM_TRIAGEM';
}

/** Nota, maturidade e trilha da triagem concluída (resultado DISEC aprovado). */
export function resultadoTriagem(e: Empresa): { nota: number | null; maturidade: number | null; trilha: string | null; aprovadaEm: string | null } | null {
  const r = e.disecApproved?.result;
  if (!r) return null;
  const num = (v: unknown) => (v != null && Number.isFinite(Number(v)) ? Math.round(Number(v) * 10) / 10 : null);
  return { nota: num(r.final), maturidade: num(r.notes?.maturity), trilha: r.status || null, aprovadaEm: e.disecApproved?.approvedAt ?? null };
}

export type Passagem = { etapa: 'TRIAGEM' | 'ACOMPANHAMENTO'; rotulo: string; ajuda: string; permissao: string };
/** Próxima passagem possível pelo Dash Geral (o servidor confere de novo ao registrar). */
export function proximaPassagem(e: Empresa, status = statusEmpresa(e)): Passagem | null {
  if (!e.analysisId || status === 'REPROVADA' || status === 'ACOMPANHAMENTO') return null;
  if (!protocoloDe(e, 'TRIAGEM')) {
    return status === 'CADASTRADA'
      ? { etapa: 'TRIAGEM', rotulo: 'Ir para a triagem', ajuda: 'Gera o protocolo de entrada na triagem.', permissao: 'evaluation.triage' }
      : { etapa: 'TRIAGEM', rotulo: 'Registrar protocolo de triagem', ajuda: 'A empresa avançou antes dos protocolos: registre a entrada na triagem para seguir.', permissao: 'evaluation.triage' };
  }
  if (status === 'TRIAGEM_CONCLUIDA') return { etapa: 'ACOMPANHAMENTO', rotulo: 'Enviar para acompanhamento', ajuda: 'Gera o protocolo de entrada no acompanhamento.', permissao: 'workflow.manage' };
  return null;
}

export interface Pendencia { rotulo: string; bloqueia?: boolean }
/**
 * Tudo o que falta para a empresa andar: cadastro legal, documento, contatos, conferências da N1 e
 * pendências operacionais (documentos, reavaliações, tarefas). Sem acesso ao cadastro (RLS), os itens
 * do cadastro ficam de fora em vez de aparecerem como faltando.
 */
export function pendenciasEmpresa(e: Empresa, n1 = n1Empresa(e), leCadastro = true): Pendencia[] {
  const out: Pendencia[] = [];
  if (leCadastro) {
    if (!e.documentType) out.push({ rotulo: 'Cadastro legal (CNPJ ou CPF) não informado', bloqueia: true });
    else if (e.documentType !== 'CNPJ') out.push({ rotulo: 'Empresa sem CNPJ: confirmar o documento' });
    if (e.documentType && !e.contactEmail) out.push({ rotulo: 'E-mail de contato não informado' });
    if (e.documentType && !e.contactPhone) out.push({ rotulo: 'Telefone de contato não informado' });
  }
  if (!['CONCLUIDA', 'OK', 'SEM_DADOS'].includes(n1.status) && n1.pendingCount) out.push({ rotulo: `${n1.pendingCount} conferência(s) da N1 pendente(s)`, bloqueia: n1.status === 'IMPEDIMENTO' });
  const p = pendencias(e);
  if (p.docs) out.push({ rotulo: `${p.docs} documento(s) pendente(s)` });
  if (p.revisoes) out.push({ rotulo: `${p.revisoes} reavaliação(ões) pendente(s)` });
  if (p.tarefas) out.push({ rotulo: `${p.tarefas} tarefa(s) aberta(s)` });
  return out;
}

/** Prioridade: quem já tem CNPJ primeiro, depois CPF, depois sem documento; em cada grupo, as mais recentes. */
export function ordenarEmpresas(lista: Empresa[]): Empresa[] {
  const t = (e: Empresa) => Date.parse(e.createdAt || '') || 0;
  const doc = (e: Empresa) => (e.documentType === 'CNPJ' ? 2 : e.documentType ? 1 : 0);
  return [...lista].sort((a, b) => doc(b) - doc(a) || t(b) - t(a));
}

/** Telefone como o servidor grava (+55DDNÚMERO) ou só dígitos → (DD) NNNNN-NNNN. */
export function fone(v: unknown): string {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return v == null ? '' : String(v);
}
/** Datas do cadastro chegam como AAAA-MM-DD; exibe DD/MM/AAAA. Outros valores passam como estão. */
export function dataCivil(v: unknown): string {
  const s = v == null ? '' : String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

/** Campos do cadastro, agrupados como aparecem no perfil. */
export const GRUPOS_CADASTRO: Array<{ titulo: string; campos: Array<[string, string]> }> = [
  { titulo: 'Empresa', campos: [['legalName', 'Razão social'], ['website', 'Site'], ['stage', 'Estágio'], ['foundationDate', 'Data de abertura'], ['foundationYear', 'Ano de fundação'], ['state', 'UF'], ['postalCode', 'CEP'], ['address', 'Endereço']] },
  { titulo: 'Responsável e contato', campos: [['contactName', 'Responsável'], ['contactRole', 'Cargo'], ['email', 'E-mail'], ['phone', 'Telefone'], ['secondaryContact', 'Contato secundário'], ['preferredChannel', 'Canal preferido'], ['contactDecisionAuthority', 'Poder de decisão'], ['contactWindow', 'Melhor período']] },
  { titulo: 'Negócio', campos: [['summary', 'Descrição da solução'], ['problemStatement', 'Problema'], ['market', 'Mercado / público'], ['businessModel', 'Modelo de negócio'], ['technology', 'Tecnologia'], ['verticals', 'Verticais'], ['pilotStatus', 'Piloto'], ['primaryNeed', 'Principal necessidade']] },
  { titulo: 'Entrada', campos: [['intakePriority', 'Prioridade de entrada'], ['intakeGoal', 'Objetivo'], ['followupTiming', 'Prazo de retorno'], ['intakeNotes', 'Observações / justificativa']] },
];
export const CAMPOS_RECEITA: Array<[string, string]> = [
  ['legalName', 'Razão social'], ['tradeName', 'Nome fantasia'], ['status', 'Situação cadastral'], ['cnae', 'CNAE'], ['cnaeDescription', 'Atividade (CNAE)'],
  ['foundationDate', 'Início da atividade'], ['city', 'Município'], ['state', 'UF'], ['postalCode', 'CEP'], ['address', 'Endereço'], ['queriedAt', 'Consultado em'],
];
