import type { MetodoDisec } from "./disec-method.mjs";

export interface DocumentoColeta { id: string; titulo: string; motivo: string; criterios: ReadonlyArray<string> }
export declare const FLUXO_VERSAO: string;
export declare const DOCUMENTOS_PADRAO: ReadonlyArray<DocumentoColeta>;
export declare const PREFIXO_DOCUMENTO: string;
export declare function documentosDoMetodo(method: MetodoDisec | null | undefined): ReadonlyArray<DocumentoColeta>;
export declare function documentosValidos(lista: unknown, method?: MetodoDisec): boolean;
export declare function pedidosACriar(lista: ReadonlyArray<DocumentoColeta>, existentes?: ReadonlyArray<{ title?: string }>): Array<{ title: string; reason: string }>;
export declare function situacaoDocumentos(pedidos?: ReadonlyArray<{ title?: string; state?: string }>): { recebidos: string[]; aReceber: string[] };
export declare const DIAS_ATE_N2_PADRAO: number;
export declare const ALERTA_N1_DIAS: number;
export declare function sugestaoDataN2(hoje: string | Date | number, method?: (MetodoDisec & { meetingLeadDays?: number }) | { meetingLeadDays?: number } | null): string;
export declare function diasAteReuniao(reuniao: { data?: string } | null | undefined, hoje: string | Date | number): number | null;
export declare function alertaReuniaoN1(e: { etapa: number; reuniao?: { data?: string; hora?: string } | null }, hoje: string | Date | number): { code: string; dias: number; texto: string } | null;
export declare function prazoN1ComReuniao<P extends { grupo: string; vence: string } | null>(prazo: P, reuniao: { data?: string } | null | undefined, hoje: string | Date | number): P;
export declare function segundoOlharObrigatorio(e?: { result?: { status?: string; reviewBandPillars?: string[] } | null; n2b?: { dispensas?: ReadonlyArray<{ code: string }> } | null }): { obrigatorio: boolean; motivos: string[] };
