export declare const FORM_VERSOES_PONTUADAS: readonly string[];
export declare const FORM_VERSAO_PLANO: string;
export declare function versaoComPlano(versao: unknown): boolean;
export declare const DIMENSOES_DIAGNOSTICO: readonly string[];
export declare const QUANDO: readonly string[];
export type PrioridadeArea = 'Alta' | 'Média' | 'Baixa';
export type EntradaAcao = { d: number; tipo: 'sn'; acao: string } | { d: number; tipo: 'ck'; opcoes: string[] };
export declare const ACOES_DIAGNOSTICO: readonly EntradaAcao[];
export interface RespostaDiagnostico { indice: number; valores: readonly (string | number)[] }
export interface AcaoPlano { indice: number; dimensao: string; texto: string; prioridade: PrioridadeArea }
export interface PlanoDeAcao {
  acoes: AcaoPlano[];
  primeiras: Array<AcaoPlano & { quando: string }>;
  praticas: { feitas: number; total: number };
  dimensoes: Array<{ nome: string; percentual: number; prioridade: PrioridadeArea; praticasFeitas: number; praticasTotal: number }>;
}
export declare function planoDeAcao(respostas: readonly RespostaDiagnostico[] | null | undefined): PlanoDeAcao;
export declare function trilhaProvavel(percentual: number | string | null | undefined, corte?: number): ['Converter', 'Conectar'] | ['Desenvolver', 'Nutrir'] | null;
export declare const CRITERIOS_SUGERIDOS: readonly string[];
export declare function sugestaoN1(
  respostas: readonly RespostaDiagnostico[] | null | undefined,
  ligacoes: Readonly<Record<string, readonly number[]>>,
): Array<{ id: string; value: number; justification: string }>;

export type NivelMaturidade = 'Inicial' | 'Em desenvolvimento' | 'Estruturada' | 'Avançada';
export declare const NIVEIS_MATURIDADE: readonly NivelMaturidade[];
export declare function nivelMaturidade(percentual: number | null | undefined): NivelMaturidade | null;
