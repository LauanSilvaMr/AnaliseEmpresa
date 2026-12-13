export type RespostasAprofundamento = Record<string, string[]>;
/** Perguntas obrigatórias para concluir a etapa, sem alterar os pesos da metodologia. */
export declare function perguntasAprofundamento(criterio: string, fase: string): readonly string[];
export declare function respostasAprofundamentoValidas(respostas: unknown, fase: string): boolean;
export declare function progressoAprofundamento(respostas: RespostasAprofundamento | undefined, fase: string, criterios?: string[]): {
  total: number; respondidas: number; completo: boolean;
  pendentes: Array<{ criterio: string; indice: number; pergunta: string }>;
};
