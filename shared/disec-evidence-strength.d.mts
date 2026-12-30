import type { NotaCriterio, PayloadDisec } from './disec-method.mjs';
export type Forca = 'declarada' | 'documento' | 'fonte_oficial';
export declare const FORCA_VERSAO: string;
export declare const FORCAS: ReadonlyArray<readonly [Forca, string]>;
export declare const FORCA_IDS: ReadonlyArray<Forca>;
export declare function forcaDerivada(score: NotaCriterio, payload?: Partial<PayloadDisec>): Forca | null;
export declare function forcaDaNota(score: NotaCriterio, payload?: Partial<PayloadDisec>): Forca | null;
