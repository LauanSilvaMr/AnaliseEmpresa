export declare function manageMfa(request: (path: string, options?: unknown) => Promise<unknown>): Promise<unknown>;
export declare function completeMfa(
  request: (path: string, options?: unknown) => Promise<unknown>,
  options?: { setupRequired?: boolean; password?: string; regenerateRecovery?: boolean },
): Promise<unknown>;
