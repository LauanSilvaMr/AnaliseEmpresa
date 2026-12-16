import { useCallback, useEffect, useRef, useState } from 'react';
import type { LoadState } from '../types/async';

export interface UseAsyncStateReturn<T, E = string> {
  readonly state: LoadState<T, E>;
  readonly run: (executor: (signal: AbortSignal) => Promise<T>) => Promise<T | undefined>;
  readonly reset: () => void;
}

/**
 * Manages asynchronous loading state with automatic cancellation of superseded calls.
 */
export function useAsyncState<T, E = string>(
  mapError?: (error: unknown) => E,
): UseAsyncStateReturn<T, E> {
  const [state, setState] = useState<LoadState<T, E>>({ status: 'idle' });
  const generationRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const previousDataRef = useRef<T | undefined>(undefined);

  useEffect(() => {
    if (state.status === 'success') {
      previousDataRef.current = state.data;
    } else if (state.status === 'idle') {
      previousDataRef.current = undefined;
    }
  }, [state]);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  const reset = useCallback(() => {
    generationRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    previousDataRef.current = undefined;
    setState({ status: 'idle' });
  }, []);

  const run = useCallback(
    async (executor: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> => {
      const generation = ++generationRef.current;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      const previousData = previousDataRef.current;
      setState(
        previousData !== undefined
          ? { status: 'loading', previousData }
          : { status: 'loading' },
      );

      try {
        const data = await executor(controller.signal);
        if (generation !== generationRef.current || controller.signal.aborted) {
          return undefined;
        }
        setState({ status: 'success', data });
        return data;
      } catch (error: unknown) {
        if (generation !== generationRef.current || controller.signal.aborted) {
          return undefined;
        }
        const mapped = mapError
          ? mapError(error)
          : ((error instanceof Error ? error.message : String(error)) as E);
        setState(
          previousData !== undefined
            ? { status: 'error', error: mapped, previousData }
            : { status: 'error', error: mapped },
        );
        return undefined;
      }
    },
    [mapError],
  );

  return { state, run, reset };
}
