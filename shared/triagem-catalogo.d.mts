export interface Pergunta {
  id: string;
  criterio: string;
  tipo: 'class' | 'scale' | 'multi';
  texto: string;
  opcoes: { rotulo: string; descricao: string; nota: number | null }[];
  como: string;
  fontes: string;
  n2: string;
}
export const perguntas: Pergunta[];
