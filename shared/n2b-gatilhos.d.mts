export interface GatilhoN2b { code: string; motivo: string }
export interface RegistroN2b {
  necessaria: boolean;
  gatilhos: GatilhoN2b[];
  pendentes: GatilhoN2b[];
  dispensas: Array<{ code: string; justificativa: string; por: string; em: string }>;
  pedido: { justificativa: string; por: string; em: string } | null;
  registro: string;
  calculadoEm: string;
  versao: string;
  roteiro?: { minutos: number; pontos: Array<{ code: string; motivo: string; ponto: string }> };
  realizada?: { resumo: string; por: string; em: string };
  n2a?: { final: number | null; status: string | null };
}
export declare const N2B_VERSAO: string;
export declare const N2B_MINUTOS_PADRAO: number;
export declare const BANDA_PADRAO: readonly number[];
export declare const JUSTIFICATIVA_MINIMA: number;
export declare const GATILHOS: Readonly<Record<string, string>>;
export declare function gatilhosN2b(e: {
  resultado: { notes?: Partial<Record<string, number | null>>; incompletePillars?: string[]; status?: string };
  method?: { reviewBand?: number[] } | null;
  alertas?: ReadonlyArray<{ code: string; level: string; criterion?: string }>;
  decisor?: boolean | null;
}): GatilhoN2b[];
export declare function roteiroN2b(gatilhos: ReadonlyArray<GatilhoN2b>, method?: { n2bMinutes?: number } | null): NonNullable<RegistroN2b["roteiro"]>;
export declare function decidirN2b(gatilhos: ReadonlyArray<GatilhoN2b>, anterior?: Partial<RegistroN2b>, opcoes?: { method?: unknown; agora?: string }): RegistroN2b;
export declare function dispensarGatilho(n2b: RegistroN2b, code: string, justificativa: string, por: string, agora?: string): RegistroN2b;
export declare function pedirN2b(n2b: Partial<RegistroN2b> | null | undefined, justificativa: string, por: string, agora?: string): RegistroN2b;
export declare function n2bResolvida(n2b: Partial<RegistroN2b> | null | undefined): boolean;
