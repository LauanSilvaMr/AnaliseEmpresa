export declare const PRAZOS_VERSAO: string;
export interface ConfigPrazos { versao: number; dias: { DADOS: number; N1: number; N2: number; PUBLICACAO: number }; anterior?: { versao: number; dias: ConfigPrazos['dias'] } | null }
export declare const PRAZOS_PADRAO: Readonly<ConfigPrazos>;
export declare const GRUPO_DA_ETAPA: Readonly<Record<number, keyof ConfigPrazos['dias']>>;
export declare const PRIMEIRA_ETAPA_DO_GRUPO: Readonly<Record<keyof ConfigPrazos['dias'], number>>;
export declare const FERIADOS_FIXOS: readonly string[];
export declare const AVISO_DIAS: number;
export type StatusPrazo = 'atrasada' | 'vence-hoje' | 'vence-em-breve' | 'no-prazo';
export interface Prazo { grupo: keyof ConfigPrazos['dias']; prazoDias: number; vence: string; diasRestantes: number; status: StatusPrazo; versao: string; acrescimo?: number; motivo?: string }
export declare const PRAZOS_ANTERIORES: Readonly<ConfigPrazos>;
export declare const ACRESCIMO_N2B: number;
export declare const MOTIVO_ACRESCIMO_N2B: string;
export declare function prazosDoFluxo(prazosGravados: unknown, config?: ConfigPrazos): ConfigPrazos;
type Data = string | Date | number;
export declare function isoDia(d: Data): string;
export declare function diaUtil(d: Data): boolean;
export declare function somarDiasUteis(inicio: Data, n: number): string;
export declare function diasUteisEntre(de: Data, ate: Data): number;
export declare function statusPrazo(item: { etapa: number; entrada: Data | null | undefined; n2b?: boolean }, hoje: Data, prazos?: ConfigPrazos): Prazo | null;
export declare function ordenarFila<T extends { id: string; etapa: number; entrada: Data | null | undefined; trilhaProvavel?: string | null; prioridade?: string | null; evidenciasAConferir?: number; config?: ConfigPrazos; n2b?: boolean }>(itens: T[], hoje: Data, prazos?: ConfigPrazos): Array<T & { prazo: Prazo | null }>;
export declare function resumoFila<T extends { prazo: Prazo | null; evidenciasAConferir?: number }>(fila: T[]): { venceHoje: T[]; atrasadas: T[]; venceEmBreve: T[]; evidenciasAConferir: T[] };
export declare function validarPrazos(cfg: unknown): ConfigPrazos;
export declare function entradaNaEtapa(etapa: number, stageLog: Record<string, string> | null | undefined, criadoEm: Data | null | undefined): Data | null;
export declare function contarPrazos(linhas: Array<{ stage: number | string; stage_log?: Record<string, string> | null; created_at?: Data | null; prazos?: unknown; n2b?: boolean }>, hoje: Data, prazos?: ConfigPrazos): Record<StatusPrazo, number>;
