import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { usePolledResource } from '../hooks/usePolledResource';
import { useApi } from './useApi';
import { StatusContext, type StatusContextValue } from './StatusContext';

const HEALTH_POLL_MS = 10_000;

export function StatusProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const health = usePolledResource('health', (signal) => api.getHealth(signal), {
    intervalMs: HEALTH_POLL_MS,
  });

  const value = useMemo<StatusContextValue>(
    () => ({
      mode: api.mode,
      health: health.data,
      healthError: health.error,
      isCheckingHealth: health.isLoading || health.isRefreshing,
      isHealthStale: health.isStale,
      lastCheckedAt: health.lastUpdatedAt,
      refreshHealth: health.refetch,
    }),
    [
      api.mode,
      health.data,
      health.error,
      health.isLoading,
      health.isRefreshing,
      health.isStale,
      health.lastUpdatedAt,
      health.refetch,
    ],
  );

  return <StatusContext.Provider value={value}>{children}</StatusContext.Provider>;
}
