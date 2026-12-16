import type { SugestaoNota } from './disec-method.mjs';
export declare const CNAE_SAUDE_VERSAO: string;
export declare const CNAE_SAUDE: Readonly<Record<string, string[]>>;
export interface CnaeRegistro { cnae?: string; cnaesSecundarios?: Array<{ codigo?: string; descricao?: string }> }
export declare const CNAE_EXIGE_SAUDE: readonly string[];
export declare function verticaisPorCnae(registry: CnaeRegistro | null | undefined, contexto?: { setor?: string }): {
  candidatas: string[];
  origem: Array<{ codigo: string; principal: boolean; verticais: string[] }>;
  versao: string;
};
export declare const MUNICIPIO_FORTALEZA: string;
export declare const SUGESTAO_B5_MUNICIPIO: Readonly<{ rule: string; version: string; source: string }>;
export declare const PREFIXO_JUSTIFICATIVA_CADASTRO: string;
export declare function sugestaoB5PorMunicipio(municipioIbge: string | null | undefined, at?: string): { value: number; justification: string; suggested: SugestaoNota } | null;
