import { useEffect, useRef } from 'react';
import { withAccountParam } from '../../utils/apiClient';

const ALL_DOMAINS = ['overview', 'analyses', 'ranking', 'people', 'portfolio', 'child', 'methodology'];

let standaloneSource: EventSource | null = null;
let standaloneSubscribers = 0;
let standaloneConnected = false;
let cleanupStandalone: (() => void) | null = null;

function dispatchDomains(domains: string[]): void {
  if (!domains.length || typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('adtis:domain-invalidated', { detail: { domains } }));
}

function retainStandaloneStream(): () => void {
  standaloneSubscribers += 1;
  if (
    standaloneSubscribers === 1 &&
    typeof window !== 'undefined' &&
    window.parent === window &&
    typeof EventSource === 'function' &&
    !standaloneSource
  ) {
    try {
      const es = new EventSource(withAccountParam('/api/events/stream'));
      standaloneSource = es;
      standaloneConnected = false;

      const onConnected = () => {
        if (standaloneConnected) dispatchDomains(ALL_DOMAINS);
        standaloneConnected = true;
      };
      const onInvalidation = (ev: Event) => {
        try {
          const data = JSON.parse((ev as MessageEvent<string>).data || '{}');
          if (Array.isArray(data?.domains)) dispatchDomains(data.domains);
        } catch {
          // Ignore malformed SSE payload
        }
      };
      const onVisibility = () => {
        if (document.visibilityState === 'visible') dispatchDomains(ALL_DOMAINS);
      };
      const onPageHide = () => {
        es.close();
        standaloneSource = null;
      };

      es.addEventListener('connected', onConnected);
      es.addEventListener('domain_invalidation', onInvalidation);
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pagehide', onPageHide);

      cleanupStandalone = () => {
        es.removeEventListener('connected', onConnected);
        es.removeEventListener('domain_invalidation', onInvalidation);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pagehide', onPageHide);
        es.close();
        if (standaloneSource === es) standaloneSource = null;
        standaloneConnected = false;
      };
    } catch {
      standaloneSource = null;
    }
  }

  return () => {
    standaloneSubscribers = Math.max(0, standaloneSubscribers - 1);
    if (standaloneSubscribers === 0 && cleanupStandalone) {
      cleanupStandalone();
      cleanupStandalone = null;
    }
  };
}

/**
 * Inscreve o módulo React nas notificações em tempo real (`adtis:domain-invalidated`).
 * Quando incorporado no shell, recebe eventos encaminhados do `/api/events/stream` pai;
 * em aba standalone, mantém um EventSource único compartilhado.
 */
export function useDomainRealtime(
  domains: readonly string[],
  onInvalidate: () => void,
  options?: { enabled?: boolean; debounceMs?: number },
): void {
  const onInvalidateRef = useRef(onInvalidate);
  useEffect(() => {
    onInvalidateRef.current = onInvalidate;
  }, [onInvalidate]);

  const enabled = options?.enabled ?? true;
  const debounceMs = options?.debounceMs ?? 300;
  const domainKey = domains.join(',');

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const watched = new Set(domainKey ? domainKey.split(',') : []);
    if (watched.size === 0) return;

    let timer: number | null = null;
    const releaseStream = retainStandaloneStream();

    const onEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ domains?: unknown; domain?: unknown }>).detail;
      const incoming = Array.isArray(detail?.domains)
        ? detail.domains
        : typeof detail?.domain === 'string'
          ? [detail.domain]
          : [];
      if (!incoming.some((d) => typeof d === 'string' && watched.has(d))) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        onInvalidateRef.current();
      }, debounceMs);
    };

    window.addEventListener('adtis:domain-invalidated', onEvent);
    return () => {
      window.removeEventListener('adtis:domain-invalidated', onEvent);
      if (timer !== null) window.clearTimeout(timer);
      releaseStream();
    };
  }, [enabled, debounceMs, domainKey]);
}
