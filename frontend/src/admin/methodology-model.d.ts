import type { Method } from '../features/methodology/types';
export declare const pillars: Record<string, string>;
export declare const routes: string[];
export declare function prepareMethod(config: Method): Method;
export declare function diffMethod(base: Method, proposal: Method): unknown;
