export type Contagem = number | "menos de 5";
export interface Estatistica { n: Contagem; media: number | null }
export interface Proporcao { n: Contagem; de?: number; pct: number | null }
export interface SaudeFluxo {
  versao: string;
  tempos: { entradaAtePublicacao: Estatistica; porGrupo: Record<"DADOS" | "N1" | "N2" | "PUBLICACAO", Estatistica> };
  n2b: Proporcao & { faixa: [number, number]; porGatilho: Record<string, Proporcao> };
  mudaramDepoisDaN2b: Proporcao;
  desistenciasN2: Contagem;
  atrasadasPorGrupo: Record<"DADOS" | "N1" | "N2" | "PUBLICACAO", Contagem>;
  /** Metodologia completa 2026.12.4 (só aparece quando há fluxos dessa versão). */
  completa?: { diferencaAlinhamento: Estatistica; prontidaoAltaComRegistro: Proporcao; opiniaoStartup: { claro: Proporcao; mostrou: Proporcao } };
  dica: { tipo: "acima" | "abaixo"; texto: string } | null;
}
export declare const SAUDE_VERSAO: string;
export declare const MINIMO_EXIBICAO: number;
export declare const FAIXA_N2B_PADRAO: readonly [number, number];
export declare const MUDANCA_MINIMA_NOTA: number;
export declare const POUCAS_MUDANCAS_PCT: number;
export declare const MENOS_DE_5: "menos de 5";
export declare function exibirContagem(n: number): Contagem;
export declare function mudouDepoisDaN2b(n2b: unknown, n2: unknown): boolean | null;
export declare function saudeDoFluxo(linhas: ReadonlyArray<Record<string, unknown>>, opcoes?: { hoje?: Date | string; prazos?: unknown; faixaN2b?: readonly number[] }): SaudeFluxo;
