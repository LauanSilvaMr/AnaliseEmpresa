export declare const MOTIVOS_SAIDA_VERSAO: 1;
export declare const MOTIVOS_SAIDA: Readonly<{
  DESISTIU: string;
  NAO_ELEGIVEL: string;
  SEM_RETORNO: string;
  OUTRO_PROGRAMA: string;
}>;
export type MotivoSaidaCodigo = keyof typeof MOTIVOS_SAIDA;
export declare const TEXTO_MAXIMO: number;
export declare const GRUPO_MINIMO: number;
export declare const MENOS_DE_5: string;
export declare function validarMotivoSaida(entrada: { motivo?: string; texto?: string | null }): { motivo: MotivoSaidaCodigo; texto: string; versao: number };
export declare function agregadoMotivos(saidas: ReadonlyArray<{ motivo: string; vertical?: string | null }>): {
  versao: number;
  porMotivo: Array<{ motivo: string; nome: string; total: number | null; rotulo: string }>;
  porMotivoEVertical: Array<{ motivo: string; vertical: string; total: number | null; rotulo: string }>;
};
