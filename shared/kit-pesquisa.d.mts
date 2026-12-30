export declare const KIT_VERSAO: string;
export declare const FONTES_PADRAO: ReadonlyArray<string>;
export declare const FONTES_OFICIAIS: RegExp;
export declare function linksDePesquisa(e?: { cnpj?: string | null; nome?: string | null; cidade?: string | null }): Array<{ id: string; rotulo: string; url: string; dica?: string }>;
export declare function alternarConsulta(consultas: ReadonlyArray<{ fonte: string; em: string }> | undefined, fonte: string, hoje?: string): Array<{ fonte: string; em: string }>;
export declare function consultasValidas(consultas: unknown): boolean;
