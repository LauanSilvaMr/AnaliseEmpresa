import { useCallback, useEffect, useRef, useState } from 'react';
import { analyticsFetch } from '../../utils/apiClient';

export type DashboardSession = { actor?: { id: string }; [key: string]: any };
type Status = 'loading' | 'ready' | 'unauthenticated' | 'error';

/** Session checks do not reset in-progress forms when authorization is unchanged. */
export function useDashboardSession() {
  const [session, setSession] = useState<DashboardSession | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [generation, setGeneration] = useState(0);
  const validateRef = useRef<(blocking?: boolean) => void>(() => {});
  const revalidate = useCallback(() => validateRef.current(true), []);
  useEffect(() => {
    let current: AbortController | null = null;
    let disposed = false;
    let fingerprint = '';
    const invalidate = (next: Status) => {
      current?.abort();
      current = null;
      fingerprint = '';
      setSession(null);
      setStatus(next);
    };
    const validate = async (blocking = false) => {
      if (disposed) return;
      if (blocking) invalidate('loading');
      if (current) return;
      const controller = new AbortController();
      current = controller;
      try {
        const response = await analyticsFetch('/api/session', { signal: controller.signal });
        if (controller.signal.aborted || disposed) return;
        if (response.status === 401) { invalidate('unauthenticated'); return; }
        if (!response.ok) throw new Error('session');
        const snapshot: DashboardSession = await response.json();
        if (controller.signal.aborted || disposed) return;
        if (!snapshot?.actor) { invalidate('unauthenticated'); return; }
        const next = JSON.stringify({ actor: snapshot.actor, activeContext: snapshot.activeContext,
          capabilities: Array.isArray(snapshot.capabilities) ? [...snapshot.capabilities].map(item => JSON.stringify(item)).sort() : null });
        if (next !== fingerprint) {
          fingerprint = next;
          setSession(snapshot);
          setGeneration(value => value + 1);
        }
        setStatus('ready');
      } catch {
        if (!controller.signal.aborted && !disposed) invalidate('error');
      } finally {
        if (current === controller) current = null;
      }
    };
    validateRef.current = validate;
    const expired = () => invalidate('unauthenticated');
    const changed = () => { void validate(true); };
    const focus = () => { if (!document.hidden) void validate(); };
    const timer = window.setInterval(focus, 30_000);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    window.addEventListener('adtis:module-session-expired', expired);
    window.addEventListener('adtis:session-changed', changed);
    void validate();
    return () => {
      disposed = true;
      current?.abort();
      validateRef.current = () => {};
      window.clearInterval(timer);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener('adtis:module-session-expired', expired);
      window.removeEventListener('adtis:session-changed', changed);
    };
  }, []);
  return { session, status, generation, revalidate };
}
