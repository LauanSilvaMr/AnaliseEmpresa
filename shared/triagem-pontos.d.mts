export interface Resposta {
  st?: string;
  alt?: number[];
  just?: string;
  obs?: string;
  data?: string;
  links?: string;
  doc?: string;
  ev?: number[];
  outro?: string;
  conf?: string;
  n2txt?: string;
  ad2?: number;
}
export interface Pesquisa {
  fontes?: Record<string,string>[];
  versao: string;
  ans: Record<string, Resposta>;
  evs: string[];
}
export interface Revisao {
  pergunta?: string;
  resposta?: string;
  estado?: string;
  alt?: number[];
  ad2?: number;
}
export interface Entrevista {
  versao: string;
  ab: Record<string, boolean>;
  concorda: string;
  sc: Record<string, number>;
  enc: string;
  notas: Record<string, string>;
  revisoes: Record<string, Revisao>;
  corte: number;
}
export interface Registro<T> {
  ficha: T;
  concluida: boolean;
  historico: { em: string; por: string; alterados: string[] }[];
  resultado?: Resultado;
}
export interface Resultado {
  ganho: number;
  aberto: number;
  excluido: number;
  perda: number;
  preliminar: boolean;
  cobertura: number;
  vertical: number | null;
  criterios: Record<string, { ganho: number; possivel: number; aberto: number }>;
  maturidade: number;
  alinhamento: number;
  prontidao: number;
  total: number;
  entrevista: number;
  quadrante: string | null;
}
export interface Triagem {
  n1?: Registro<Pesquisa>;
  n2?: Registro<Entrevista>;
}
export function erro(d: Pesquisa, id: string): string;
export function pendencias(d: Pesquisa): string[];
export function conferir(d: Pesquisa, n: Entrevista): Pesquisa;
export function pronta(n: Entrevista): boolean;
export function pontos(d: Pesquisa, n?: Entrevista): Resultado;
