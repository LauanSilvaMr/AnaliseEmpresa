export type AsyncStatus = 'idle' | 'loading' | 'success' | 'error';

export type LoadState<T, E = string> =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly previousData?: T }
  | { readonly status: 'success'; readonly data: T }
  | { readonly status: 'error'; readonly error: E; readonly previousData?: T };
