export type PilarN1 = "maturidade" | "alinhamento" | "prontidao";
export type TipoN1 = "sn" | "escolha" | "marcar" | "nivel3" | "texto";
export interface PerguntaN1 { id: string; pilar: PilarN1; tipo: TipoN1; texto: string; info: string; opcoes?: ReadonlyArray<readonly [string, string]> }
export type RespostasN1 = Record<string, string | string[]>;
export declare const N1_VERSAO: string;
export declare const PESOS_N1: Readonly<Record<PilarN1, number>>;
export declare const PESO_N1_NA_GERAL: number;
export declare const PESO_N2_NA_GERAL: number;
export declare const NAO_ENCONTREI: string;
export declare const PERGUNTAS_N1: ReadonlyArray<PerguntaN1>;
export declare const PILARES_N1: ReadonlyArray<readonly [PilarN1, string]>;
export declare function problemaNoTexto(t: string | undefined): string | null;
export declare function validarRespostasN1(respostas: unknown): { ok: true; respostas: RespostasN1 } | { ok: false; erro: string };
export declare function pendentesN1(respostas?: RespostasN1): PerguntaN1[];
export declare function calcularN1(respostas?: RespostasN1): { versao: string; pilares: Record<PilarN1, number | null>; nota: number | null; trl: number | null };
export declare function pontosDaN1(respostas?: RespostasN1): Array<{ id: string; tipo: "incerteza"; criterio: null; texto: string }>;
export declare function notaGeral(notaN1: number | null | undefined, notaN2: number | null | undefined): number | null;
