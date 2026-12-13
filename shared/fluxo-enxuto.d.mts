import type { MetodoDisec } from "./disec-method.mjs";

export interface DocumentoColeta { id: string; titulo: string; motivo: string; criterios: ReadonlyArray<string> }
export declare const FLUXO_VERSAO: string;
export declare const DOCUMENTOS_PADRAO: ReadonlyArray<DocumentoColeta>;
export declare const PREFIXO_DOCUMENTO: string;
export declare function documentosDoMetodo(method: MetodoDisec | null | undefined): ReadonlyArray<DocumentoColeta>;
export declare function documentosValidos(lista: unknown, method?: MetodoDisec): boolean;
export declare function pedidosACriar(lista: ReadonlyArray<DocumentoColeta>, existentes?: ReadonlyArray<{ title?: string }>): Array<{ title: string; reason: string }>;
export declare function situacaoDocumentos(pedidos?: ReadonlyArray<{ title?: string; state?: string }>): { recebidos: string[]; aReceber: string[] };
