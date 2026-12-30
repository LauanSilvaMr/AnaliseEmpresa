export const config: {
  versao: string;
  corte: number;
  cobertura: number;
  pontosPorCriterio: Record<string, number>;
  pontosN2: Record<string, number>;
  pesosPerguntas: Record<string, number>;
  pesosOpcoes: Record<string, Record<string, number>>;
};
export const CRIT: Record<string, { n: string; obj: string; p: string; w: number }>,
  CCOR: Record<string, string>,
  STATUS: string[][],
  CONF: string[][],
  N2MODS: string[][],
  N2SC: Record<string, [string, string[]]>,
  N2AB: string[][],
  N2ENC: string[],
  N2VERT: Record<string, string[]>,
  N2NAT: Record<number, string[]>,
  N2ESP: Record<string, string[]>,
  N2FIXO: string[][];
export const Q3: Record<string, string[]>;
export const EV_TIPOS: string[];
