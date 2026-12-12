/**
 * Visão unificada de cada lead do Sistema Filho: diagnóstico (analítica) + pontuação do servidor
 * (workbench) + estado real da oportunidade. Nada aqui é estimado no navegador.
 */
import { NIVEIS_MATURIDADE, nivelMaturidade, type NivelMaturidade } from '../../../../../shared/diagnostico-plano.mjs';
import type { DiagnosticoResumo, LeadPontuado } from './formato';
import { chaveDiag } from './formato';
import { avaliar, type Avaliacao, type Perfil } from './regrasElegibilidade';

export type Trilha = 'Converter' | 'Desenvolver' | 'Conectar' | 'Nutrir';
export const TRILHAS: Trilha[] = ['Converter', 'Desenvolver', 'Conectar', 'Nutrir'];
export const TR_C: Record<Trilha, string> = { Converter: '#059669', Desenvolver: '#0284C7', Conectar: '#7C3AED', Nutrir: '#C2410C' };
/**
 * Metodologia DISEC — Meta 4: a trilha sai do quadrante (corte 60 em Maturidade e Alinhamento), definido
 * com a Maturidade do formulário e o Alinhamento da N1. O encaminhamento vem antes da N1.
 */
export const TR_REGRA: Record<Trilha, string> = {
  Converter: 'Alinhamento ≥ 60 e Maturidade ≥ 60',
  Desenvolver: 'Alinhamento ≥ 60 e Maturidade < 60',
  Conectar: 'Alinhamento < 60 e Maturidade ≥ 60',
  Nutrir: 'Os dois abaixo de 60',
};
export const TR_MSG: Record<Trilha, string> = { Converter: 'Negociação direta', Desenvolver: 'Mentoria e pitch', Conectar: 'Parceria ou fornecedor', Nutrir: 'Contato leve no MVP' };

export const VERT_S: Record<string, string> = {
  V1: 'V1 · IFA', V2: 'V2 · Reativos IVD', V3: 'V3 · Médico-hospitalar', V4: 'V4 · Digital em saúde', V5: 'V5 · Inovação social', V6: 'V6 · Ciência de fronteira', adj: 'Adjacente', fora: 'Fora', OUT: 'Fora das verticais', VERIFICAR: 'Verificar vertical',
};
export const VERT_C: Record<string, string> = { V1: '#0E7490', V2: '#047857', V3: '#0369A1', V4: '#6D28D9', V5: '#BE185D', V6: '#B45309', adj: '#475569', fora: '#7B8AA0', OUT: '#7B8AA0', VERIFICAR: '#B45309' };

/** Situação no "sistema": empresa criada (convertida), pronta (em análise) ou ainda fora. */
export type Sistema = 'in' | 'rdy' | 'out';

export interface Linha {
  d: DiagnosticoResumo;
  p: LeadPontuado | undefined;
  estado: string | null;
  /** Trilha oficial: só do resultado DISEC publicado. */
  trilha: Trilha | null;
  /** Trilha provável (preliminar): Maturidade do formulário + Alinhamento N1. */
  provavel: Trilha | null;
  nivel: NivelMaturidade | null;
  concluido: boolean;
  nome: string;
  sistema: Sistema;
  /** Dados do formulário considerados pelos filtros F1/F3/F4. */
  perfil: Perfil;
  /** Resultado dos filtros do modelo sobre os dados reais. */
  av: Avaliacao;
}

const TRILHA_DE: Record<string, Trilha> = { CONVERTER: 'Converter', DESENVOLVER: 'Desenvolver', CONECTAR: 'Conectar', NUTRIR: 'Nutrir' };

export function montarLinhas(diags: DiagnosticoResumo[], pontuados: Map<string, LeadPontuado>, estados: Map<string, string>): Linha[] {
  const base = diags.map((d) => {
    const k = chaveDiag(d), p = pontuados.get(k), estado = estados.get(k) ?? null;
    const nome = d.organizacao || p?.organizacao || `Diagnóstico ${d.id.slice(0, 8)}`;
    const concluido = d.etapa >= 5;
    const perfil: Perfil = {
      chave: k, org: d.organizacao || p?.organizacao || '', resp: p?.responsavel, email: p?.email, telefone: p?.telefone, tipo: p?.tipo, porte: p?.porte || undefined,
      setor: d.setor || p?.setor, concluido, etapa: d.etapa, percentual: concluido ? p?.percentual ?? null : null,
      vertical: p?.suggested_vertical ?? null, convertida: estado === 'CONVERTED',
    };
    const nivel = concluido ? nivelMaturidade(perfil.percentual) ?? (NIVEIS_MATURIDADE.includes(d.nivel as NivelMaturidade) ? d.nivel as NivelMaturidade : null) : null;
    return { d, p, estado, nome, concluido, perfil, nivel, trilha: p?.projected_track ? TRILHA_DE[p.projected_track] ?? null : null, provavel: p?.probable_track ? TRILHA_DE[p.probable_track] ?? null : null };
  });
  const perfis = base.map((b) => b.perfil);
  return base.map((b) => {
    const av = avaliar(b.perfil, perfis);
    return { ...b, av, sistema: b.estado === 'CONVERTED' ? 'in' : av.grupo === 'g1' ? 'rdy' : 'out' } as Linha;
  });
}

/** Percentual de etapas concluídas (barra de progresso do formulário). */
export const percEtapas = (d: DiagnosticoResumo) => (d.etapa >= 5 ? 100 : Math.round((Math.max(0, d.etapa - 1) / 5) * 100));

export const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const buscaLinha = (l: Linha) => normalizar([l.nome, l.d.setor, l.p?.responsavel, l.p?.email, l.p?.telefone, l.d.instancia].filter(Boolean).join(' '));

/** Fatores reais da pontuação do servidor (score_breakdown) e o máximo de cada um. */
export const FATORES = [
  { k: 'completude', n: 'Completude', s: 'C', max: 35, c: '#0284C7' },
  { k: 'maturidade', n: 'Maturidade', s: 'M', max: 35, c: '#059669' },
  { k: 'engajamento', n: 'Engajamento', s: 'E', max: 15, c: '#7C3AED' },
  { k: 'contato', n: 'Contato', s: 'Ct', max: 15, c: '#D97706' },
] as const;
