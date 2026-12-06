const ACCOUNT_TAB_KEY = 'adtis-account-tab-v1';
const ACCOUNT_SLOT_PATTERN = /^[a-f0-9]{32}$/;

export function getSelectedAccountSlot(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  const slot = sessionStorage.getItem(ACCOUNT_TAB_KEY);
  if (slot === null) return null;
  return slot === 'legacy' || ACCOUNT_SLOT_PATTERN.test(slot) ? slot : 'invalid';
}

export function analyticsHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const slot = getSelectedAccountSlot();
  if (slot && !headers.has('X-ADTIS-Account')) {
    headers.set('X-ADTIS-Account', slot);
  }
  return headers;
}

export function withAccountParam(url: string): string {
  const slot = getSelectedAccountSlot();
  if (!slot) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}account=${encodeURIComponent(slot)}`;
}

export function analyticsFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = analyticsHeaders(init.headers);
  const method = (init.method || 'GET').toUpperCase();
  let body = init.body;
  if (method !== 'GET' && method !== 'HEAD') {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (body === undefined && headers.get('Content-Type') === 'application/json') {
      body = '{}';
    }
  }
  return fetch(input, {
    ...init,
    body,
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
  });
}
