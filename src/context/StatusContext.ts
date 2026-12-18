import { createContext } from 'react';
import type { ApiError } from '../api/errors';
import type { HealthStatus } from '../api/types';

export interface StatusContextValue {
  mode: 'live' | 'demo';
  health: HealthStatus | null;
  healthError: ApiError | null;
  isCheckingHealth: boolean;
  isHealthStale: boolean;
  lastCheckedAt: number | null;
  refreshHealth: () => void;
}

export const StatusContext = createContext<StatusContextValue | null>(null);
