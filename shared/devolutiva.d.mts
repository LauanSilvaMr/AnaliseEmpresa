export declare const DEVOLUTIVA_VERSAO: string;
export declare const MODELOS: Readonly<{
  forte: string;
  medio: string;
  fraco: string;
  contestar: string;
}>;
export declare function montarDevolutiva(entrada: {
  empresa: string;
  metodo: unknown;
  versaoMetodo: number;
  payload: unknown;
  resultado: unknown;
  plano?: unknown;
}): {
  versao: string;
  titulo: string;
  secoes: Array<{ id: string; titulo: string; itens: string[] }>;
  texto: string;
};
