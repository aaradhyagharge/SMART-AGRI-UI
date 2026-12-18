import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, isAbortError, toApiError } from '../api/errors';

export const LIVE_POLL_MS = 5_000;
export const SLOW_POLL_MS = 30_000;
export const HISTORY_POLL_MS = 60_000;

export interface PolledResource<T> {
  data: T | null;
  error: ApiError | null;
  /** True until the first request settles (success or error). */
  isLoading: boolean;
  /** True while a background refresh is in flight. */
  isRefreshing: boolean;
  /** True when a refresh failed but earlier data is still being shown. */
  isStale: boolean;
  lastUpdatedAt: number | null;
  refetch: () => void;
}

/**
 * Polls an async resource without overlapping requests.
 * - Keeps the previous data visible while refreshing.
 * - Pauses interval ticks while the tab is hidden and refreshes on return.
 * - Resets state when `key` changes (use the key for params like fieldId/range).
 */
export function usePolledResource<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: { intervalMs?: number; enabled?: boolean } = {},
): PolledResource<T> {
  const { intervalMs = LIVE_POLL_MS, enabled = true } = options;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fetcherRef = useRef(fetcher);
  const inFlightRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  const runFetch = useCallback(async () => {
    if (inFlightRef.current) return; // Never overlap requests.
    const controller = new AbortController();
    inFlightRef.current = controller;
    setIsRefreshing(true);
    try {
      const result = await fetcherRef.current(controller.signal);
      if (controller.signal.aborted) return;
      setData(result);
      setError(null);
      setLastUpdatedAt(Date.now());
      setIsLoading(false);
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) return;
      setError(toApiError(caught));
      setIsLoading(false);
    } finally {
      if (inFlightRef.current === controller) {
        inFlightRef.current = null;
        if (!controller.signal.aborted) setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setError(null);
      setLastUpdatedAt(null);
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    setData(null);
    setError(null);
    setLastUpdatedAt(null);
    setIsLoading(true);
    setIsRefreshing(false);
    void runFetch();

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runFetch();
    }, intervalMs);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void runFetch();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      const active = inFlightRef.current;
      inFlightRef.current = null;
      active?.abort();
    };
  }, [key, intervalMs, enabled, attempt, runFetch]);

  const refetch = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  return {
    data,
    error,
    isLoading,
    isRefreshing,
    isStale: data !== null && error !== null,
    lastUpdatedAt,
    refetch,
  };
}
