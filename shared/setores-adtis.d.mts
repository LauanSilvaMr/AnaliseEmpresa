export declare const SETOR_SAUDE: 'Saúde';
export declare const SETOR_DTI: 'Desenvolvimento tecnológico e inovação';
export declare const SETORES_ADTIS: string[];
export declare const SEGMENTOS_POR_SETOR: Record<string, string[]>;
export declare const SEGMENTOS_ADTIS: string[];
export declare function segmentoDe(valor: unknown): string;
export declare function setorDe(valor: unknown): string;
export declare function segmentosDoSetor(setor: string): string[];
