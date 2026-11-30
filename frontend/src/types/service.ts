export interface ApiErrorShape {
  readonly status: number;
  readonly code?: string;
  readonly message: string;
}

export interface ApiListResponse<T> {
  readonly items: readonly T[];
}

export interface ApiCursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string | null;
  readonly filteredCount?: number;
}

export interface ServiceRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
}

export type ServiceResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: ApiErrorShape };
