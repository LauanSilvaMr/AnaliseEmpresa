import type { CriterioDisec, MetodoDisec, PayloadDisec } from "./disec-method.mjs";

export type TipoPonto = "branco" | "declarada" | "incerteza" | "coerencia" | "revisao";
export type EstadoPonto = "confirmado" | "ajustado";
export interface PontoConfirmar { id: string; tipo: TipoPonto; criterio: string | null; texto: string }
export interface ParteRoteiro { id: string; titulo: string; minutos: number; conteudo?: string; criterios: ReadonlyArray<string>; pontos?: boolean }

export declare const ROTEIRO_VERSAO: string;
export declare const ESTADOS_PONTO: ReadonlyArray<EstadoPonto>;
export declare const ROTEIRO_PADRAO: ReadonlyArray<ParteRoteiro>;
export declare function pontosAConfirmar(e: {
  payload: PayloadDisec | Record<string, unknown>;
  method: MetodoDisec;
  alertas?: ReadonlyArray<{ code: string; criterion: string; level: string; message: string }>;
  notas?: Partial<Record<string, number | null>>;
}): PontoConfirmar[];
export declare function roteiroValido(script: unknown, method: MetodoDisec): boolean;
export declare function roteiroDaReuniao(method: MetodoDisec): {
  partes: Array<Omit<ParteRoteiro, "criterios"> & { pontos: boolean; criterios: CriterioDisec[] }>;
  minutos: number;
};
export declare function pontosPendentes(pontos?: ReadonlyArray<PontoConfirmar>, marcas?: Partial<Record<string, EstadoPonto>>): PontoConfirmar[];
export declare function marcasValidas(marcas: unknown, pontos?: ReadonlyArray<PontoConfirmar>): boolean;
