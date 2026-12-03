import type { ApiErrorShape, ServiceRequestOptions } from '../types/service';

interface LegacyAdtisBridge {
  readonly request?: (
    path: string,
    options?: Record<string, unknown>,
  ) => Promise<unknown>;
}

const ACCOUNT_TAB_KEY = 'adtis-account-tab-v1';
const ACCOUNT_SLOT_PATTERN = /^[a-f0-9]{32}$/;

/**
 * Typed HTTP error raised by the V3 frontend API client.
 */
export class ApiClientError extends Error implements ApiErrorShape {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    if (code !== undefined) {
      this.code = code;
    }
  }
}

function readSelectedAccountSlot(): string | null {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
    return null;
  }
  const slot = window.sessionStorage.getItem(ACCOUNT_TAB_KEY);
  if (slot === null) {
    return null;
  }
  if (slot === 'legacy' || ACCOUNT_SLOT_PATTERN.test(slot)) {
    return slot;
  }
  return 'invalid';
}

export function getSelectedAccountSlot(): string {
  const slot = readSelectedAccountSlot();
  return slot && slot !== 'invalid' ? slot : 'legacy';
}

export function buildAuthenticatedFileUrl(fileId: string): string {
  return `/api/files/${encodeURIComponent(fileId)}?account=${encodeURIComponent(getSelectedAccountSlot())}`;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function isApiAuthError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 401;
}

export function isApiForbiddenError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 403;
}

export function isApiConflictError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 409;
}

export function formatApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError || error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

/**
 * Executes an optional same-origin GET request where 403/404 degrades to `null`.
 * Authentication failures (401), conflicts (409), 5xx, and aborts still propagate.
 */
export async function optionalRequest<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  try {
    return await requestJson<T>(path, signal ? { signal } : {});
  } catch (error: unknown) {
    if (error instanceof ApiClientError && (error.status === 403 || error.status === 404)) {
      return null;
    }
    throw error;
  }
}

function getLegacyBridge(): LegacyAdtisBridge | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const candidate = (window as unknown as { adtisApiReal?: LegacyAdtisBridge }).adtisApiReal;
  return candidate && typeof candidate.request === 'function' ? candidate : undefined;
}

/**
 * Executes a same-origin JSON request against the existing ADTIS API.
 * Delegates to the legacy authenticated bridge when present on `window.adtisApiReal`.
 */
export async function requestJson<T>(
  path: string,
  options: ServiceRequestOptions = {},
): Promise<T> {
  const bridge = getLegacyBridge();
  if (bridge?.request) {
    try {
      return (await bridge.request(path, {
        method: options.method,
        body: options.body,
        headers: options.headers,
        signal: options.signal,
      })) as T;
    } catch (error: unknown) {
      const err = error as { message?: string; status?: number; code?: string };
      throw new ApiClientError(
        err?.message || 'Falha ao consultar a API do ADTIS.',
        typeof err?.status === 'number' ? err.status : 0,
        err?.code,
      );
    }
  }

  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  const slot = readSelectedAccountSlot();
  if (!headers['X-ADTIS-Account'] && slot) {
    headers['X-ADTIS-Account'] = slot;
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    if (typeof options.body === 'string') {
      body = options.body;
    } else {
      body = JSON.stringify(options.body);
      headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
    }
  }

  if (!['GET', 'HEAD'].includes(method) && !headers['Idempotency-Key']) {
    headers['Idempotency-Key'] = crypto.randomUUID();
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: options.signal,
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiClientError('Não foi possível conectar à API do ADTIS.', 0);
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const message =
      (typeof payload.message === 'string' && payload.message) ||
      (typeof payload.detail === 'string' && payload.detail) ||
      (typeof payload.error === 'string' && payload.error) ||
      `A API retornou HTTP ${response.status}`;
    const code = typeof payload.code === 'string' ? payload.code : undefined;
    throw new ApiClientError(message, response.status, code);
  }

  return payload as T;
}
