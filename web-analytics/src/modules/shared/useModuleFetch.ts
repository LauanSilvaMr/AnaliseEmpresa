import { useCallback, useEffect, useRef } from 'react';
import { analyticsFetch } from '../../utils/apiClient';

/** A module owns its requests through body consumption and aborts them on exit. */
export function useModuleFetch() {
  const lifetime = useRef(new AbortController());
  useEffect(() => {
    if (lifetime.current.signal.aborted) lifetime.current = new AbortController();
    const controller = lifetime.current;
    return () => controller.abort();
  }, []);
  return useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await analyticsFetch(path, {
    ...init,
    signal: init.signal ? AbortSignal.any([lifetime.current.signal, init.signal]) : lifetime.current.signal,
    });
    if (response.status === 401) window.dispatchEvent(new Event('adtis:module-session-expired'));
    return response;
  }, []);
}
