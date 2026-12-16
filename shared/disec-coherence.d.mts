import type { MetodoDisec, PayloadDisec } from './disec-method.mjs';
export interface AlertaCoerencia { code: string; criterion: string; level: 'aviso' | 'bloqueio'; message: string }
export declare const COERENCIA_VERSAO: string;
export declare function alertasCoerencia(payload: PayloadDisec, method: MetodoDisec, ctx?: { uf?: string; concluindoN1?: boolean; formulario?: ReadonlyArray<{ id: string; valores: string[] }>; cnae?: string; anvisaRegistro?: boolean }): AlertaCoerencia[];
export declare function bloqueiosCoerencia(alertas: readonly AlertaCoerencia[]): AlertaCoerencia[];
export declare function mensagemBloqueio(alertas: readonly AlertaCoerencia[]): string | null;
