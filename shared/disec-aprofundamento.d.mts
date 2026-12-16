export type RespostasAprofundamento = Record<string, string[]>;
/** Pesquisa N1 orientativa; aprofundamento N2 exige respostas, sem alterar pesos. */
export declare function perguntasAprofundamento(criterio: string, fase: string): readonly string[];
export declare function respostasAprofundamentoValidas(respostas: unknown, fase: string): boolean;
export declare function progressoAprofundamento(respostas: RespostasAprofundamento | undefined, fase: string, criterios?: string[]): {
  total: number; respondidas: number; completo: boolean;
  pendentes: Array<{ criterio: string; indice: number; pergunta: string }>;
};
