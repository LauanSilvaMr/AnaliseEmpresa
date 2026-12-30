import type { MetodoDisec, NotaCriterio, PayloadDisec } from "./disec-method.mjs";
import type { DecisionRequirement } from './disec-decision-policy.mjs';

export type Finalidade = "desenvolvimento" | "piloto" | "parceria";
export interface AcaoPlano { acao: string; entrega: string; evidencia: string; responsavel: string; prazo: string }
export interface Parecer {
  versao: string;
  finalidade: string;
  trilha: string | null;
  notas: Record<string, number | null> | null;
  final: number | null;
  cobertura: { incompletos: string[]; zonaRevisao: string[] };
  naoAplica: Array<{ criterio: string; justificativa: string }>;
  requisitos: DecisionRequirement[];
  incertezas: Array<{ criterio: string; texto: string }>;
  plano: AcaoPlano[];
}
export declare const PARECER_VERSAO: string;
export declare const FINALIDADES: Readonly<Record<Finalidade, string>>;
export declare const MAX_INCERTEZA: number;
export declare const MIN_JUSTIFICATIVA: number;
export declare const MAX_ACOES: number;
export declare const MAX_INCERTEZAS_PARECER: number;
export declare function finalidadeValida(f: unknown): boolean;
export declare function camposCriterioValidos(s: Partial<NotaCriterio> | null | undefined, method?: MetodoDisec | null): string | null;
export declare function planoValido(plano: unknown): boolean;
export declare function incertezasFaltando(payload: Partial<PayloadDisec> | null | undefined, method: MetodoDisec, opcoes?: { notas?: Partial<Record<string, number | null>>; fase?: "desk" | "interview" }): Array<{ id: string; code: string; motivo: string }>;
export declare function montarParecer(e: { payload: Partial<PayloadDisec> | null | undefined; result: unknown; method: MetodoDisec; requisitos?: DecisionRequirement[] }): Parecer;
