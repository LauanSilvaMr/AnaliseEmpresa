/** Tipos, rótulos e formatação do painel do Diagnóstico Empresarial (dados reais do Sistema Filho). */

export type Periodo = '24h' | '7d' | '30d';
export type Aba = 'captacao' | 'visao' | 'leads' | 'empresas' | 'vivo' | 'alertas' | 'perguntas' | 'forms';

export interface Filtros {
  setor: string;
  etapa: string;
  nivel: string;
  oportunidade: string;
}

export interface DiagnosticoResumo {
  instancia: string;
  id: string;
  etapa: number;
  versao: string;
  atualizado_em: string;
  organizacao: string | null;
  setor: string | null;
  nivel: string | null;
}

export interface EtapaFunil {
  etapa: number;
  entradas: number;
  conclusoes: number;
  abandonos: number;
  conversao: number | null;
  media: number | null;
  mediana: number | null;
}

export interface PerguntaAnalitica {
  versao: string;
  indice: number;
  etapa?: number;
  texto: string;
  dimensao?: string;
  respondidas: number;
  concluidas?: number;
  em_branco_pct: number | null;
  sessoes?: number;
  media: number | null;
  mediana: number | null;
  trava: boolean;
}

export interface Analitica {
  metricas: Record<string, number | null>;
  funil: EtapaFunil[];
  origens: Array<{ origem: string; sessoes: number }>;
  picos: Array<{ momento: string; sessoes: number }>;
  perguntas: PerguntaAnalitica[];
  oportunidades: Record<string, number>;
  comparacao: { metricas?: Record<string, number | null>; funil?: EtapaFunil[] } | null;
  periodo?: { inicio: string; fim: string; anterior: string | null };
  janela_presenca?: number;
  janela_abandono?: number;
  diagnosticos: { items: DiagnosticoResumo[]; nextCursor: string | null };
}

export interface SessaoAoVivo {
  instancia: string;
  sessao: string;
  etapa: number;
  ultima_interacao: string;
  segundos_ativos: number;
  identificado: boolean;
}

export interface AlertaFilho {
  alert_id: string;
  alert_type: 'DIAGNOSTICO_CONCLUIDO' | 'SOLICITACAO_CONTATO' | 'ABANDONO_DETECTADO';
  instance_id: string;
  person_id: string | null;
  organization_name: string | null;
  contact_channel: string | null;
  external_level: string | null;
  priority: string;
  status: 'NOVO' | 'LIDO' | 'EM_ATENDIMENTO' | 'RESOLVIDO';
  owner_id: string | null;
  notes: string;
  created_at: string;
  read_at: string | null;
}

export interface PerguntaCatalogo {
  question_id: string;
  sort_order: number;
  stage: 2 | 3 | 4;
  dimension_index: 0 | 1 | 2 | 3 | 4;
  kind: 'sn' | 'ck';
  prompt: string;
  action_no: string;
  options: [string, string][];
  target_types?: string[];
  target_sectors?: string[];
  active: boolean;
}

export interface VersaoCatalogo {
  version_id: string;
  version_number: number;
  actor_email: string;
  change_summary: string;
  created_at: string;
}

/** Lead pontuado pelo servidor (workbench do Laboratório; só para quem pode simular). */
export interface LeadPontuado {
  instance_id: string;
  person_id: string;
  organizacao: string;
  setor: string;
  stage: number;
  percentual: number;
  lead_score: number;
  priority: string;
  suggested_vertical: string;
  /** Candidatas quando mais de uma regra bateu; versão da régua que sugeriu. */
  vertical_candidates?: string[];
  vertical_rule_version?: string;
  /** Trilha oficial: rota do resultado DISEC publicado; nula antes da publicação. */
  projected_track: string | null;
  /** Trilha provável: Maturidade do formulário + Alinhamento da N1 concluída; nula antes da N1. */
  probable_track?: string | null;
  n1_alignment?: number | null;
  n1_completed_at?: string | null;
  recommended_next_step: string;
  cidade?: string;
  responsavel?: string;
  email?: string;
  telefone?: string;
  /** Tipo e porte declarados na etapa 1 do formulário. */
  tipo?: string;
  porte?: string;
  updated_at?: string;
  requested_contact?: boolean;
  score_breakdown?: { completude: number; maturidade: number; engajamento: number; contato: number };
}

export const ETAPAS = ['Sobre a organização', 'Organização e gestão', 'Solução e operação', 'Público e finanças', 'Resultado'];
/**
 * Progresso de um diagnóstico a partir de `etapa` (quantas etapas do formulário já foram concluídas, 0 a 5;
 * é o que o Sistema Filho grava a cada etapa). Ex.: etapa 2 → "2 de 5 etapas · agora na etapa 3 · Solução e operação".
 */
export function progressoDiag(etapa: number): { feitas: number; atual: number; nomeAtual: string; texto: string } {
  const feitas = Math.max(0, Math.min(5, Math.trunc(etapa) || 0));
  if (feitas >= 5) return { feitas: 5, atual: 5, nomeAtual: ETAPAS[4], texto: 'Completo · 5 de 5 etapas' };
  const atual = feitas + 1;
  return { feitas, atual, nomeAtual: ETAPAS[atual - 1], texto: `${feitas} de 5 etapas · agora na etapa ${atual} · ${ETAPAS[atual - 1]}` };
}

export const DIMENSOES = [
  { n: 'Estratégia e gestão', c: '#059669', bg: '#EAF4EF', fg: '#14574B' },
  { n: 'Solução e tecnologia', c: '#0284C7', bg: '#EDF4F7', fg: '#285B70' },
  { n: 'Processos e operação', c: '#7C3AED', bg: '#F3EFF8', fg: '#655184' },
  { n: 'Público e relacionamento', c: '#D97706', bg: '#FBF5E9', fg: '#926321' },
  { n: 'Finanças e captação de recursos', c: '#E5484D', bg: '#FBEEEE', fg: '#A34444' },
];
export const corDimensao = (nome?: string | null) => DIMENSOES.find((d) => d.n === nome)?.c ?? '#94A3B8';

export const OPORTUNIDADE: Record<string, string> = {
  IDENTIFIED: 'Identificada', TRIAGE: 'Em triagem', CONTACT: 'Em contato', ANALYSIS: 'Em análise', CONVERTED: 'Convertida', DISCARDED: 'Descartada',
};
export const ORDEM_OPORTUNIDADE = ['IDENTIFIED', 'TRIAGE', 'CONTACT', 'ANALYSIS', 'CONVERTED'];
export const COR_OPORTUNIDADE: Record<string, string> = {
  IDENTIFIED: '#0E3A34', TRIAGE: '#0284C7', CONTACT: '#D97706', ANALYSIS: '#7C3AED', CONVERTED: '#059669', DISCARDED: '#475569',
};

export const NIVEIS = ['Avançada', 'Estruturada', 'Em desenvolvimento', 'Inicial'];
export const COR_NIVEL: Record<string, string> = {
  'Avançada': '#059669', 'Estruturada': '#0284C7', 'Em desenvolvimento': '#D97706', 'Inicial': '#E5484D', 'Em andamento': '#94A3B8',
};
export const nivelDe = (d: { nivel: string | null; etapa: number }) => d.nivel || (d.etapa >= 5 ? 'Sem nível' : 'Em andamento');

export const TIPO_ALERTA: Record<string, string> = {
  DIAGNOSTICO_CONCLUIDO: 'Diagnóstico concluído', SOLICITACAO_CONTATO: 'Solicitação de contato', ABANDONO_DETECTADO: 'Abandono detectado',
};
export const COR_ALERTA: Record<string, string> = { DIAGNOSTICO_CONCLUIDO: '#7C3AED', SOLICITACAO_CONTATO: '#E5484D', ABANDONO_DETECTADO: '#D97706' };
export const STATUS_ALERTA: Record<string, string> = { NOVO: 'Novo', LIDO: 'Lido', EM_ATENDIMENTO: 'Em atendimento', RESOLVIDO: 'Resolvido' };

export const TRILHA_COR: Record<string, string> = { CONVERTER: '#059669', DESENVOLVER: '#0284C7', CONECTAR: '#7C3AED', NUTRIR: '#C2410C' };

const FUSO = 'America/Fortaleza';
export const num = (n: number | null | undefined, casas = 1) =>
  typeof n === 'number' && Number.isFinite(n) ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas }).format(n) : '—';
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const dataHora = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: FUSO }).format(new Date(iso)) : '—';
export const rotuloMomento = (iso: string, porDia: boolean) =>
  new Intl.DateTimeFormat('pt-BR', porDia ? { day: '2-digit', month: '2-digit', timeZone: FUSO } : { hour: '2-digit', minute: '2-digit', timeZone: FUSO }).format(new Date(iso));
export function ha(iso?: string | null, agora = Date.now()) {
  if (!iso) return '—';
  const s = Math.max(0, Math.round((agora - Date.parse(iso)) / 1000));
  return s < 60 ? `há ${s} s` : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : `há ${Math.floor(s / 86400)} d`;
}
export const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const chaveDiag = (d: { instancia: string; id: string }) => `${d.instancia}:${d.id}`;
export const telefone = (t?: string | null) => {
  const n = String(t || '').replace(/\D/g, '');
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return t || '';
};

/** Variação percentual em relação ao período anterior (null quando não há base). */
export function variacao(atual?: number | null, anterior?: number | null): number | null {
  if (typeof atual !== 'number' || typeof anterior !== 'number' || anterior === 0) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

export async function lerJson<T = any>(res: Response): Promise<T | null> {
  return (await res.json().catch(() => null)) as T | null;
}
