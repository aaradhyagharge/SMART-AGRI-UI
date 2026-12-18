import { HttpApiClient } from './client';
import { DemoApiClient } from './demoClient';
import type { AgriApi } from './types';

export * from './types';
export { ApiError, isAbortError } from './errors';
export { HttpApiClient } from './client';
export { DemoApiClient } from './demoClient';

/**
 * Demo mode is opt-in and must be explicitly enabled with VITE_DEMO_MODE=true.
 * Any other value (including unset) uses the live FastAPI backend.
 */
export function isDemoModeEnabled(value: string | undefined): boolean {
  return value === 'true';
}

export function createApiClient(env: {
  VITE_API_URL?: string;
  VITE_DEMO_MODE?: string;
}): AgriApi {
  if (isDemoModeEnabled(env.VITE_DEMO_MODE)) {
    return new DemoApiClient();
  }
  return new HttpApiClient(env.VITE_API_URL);
}

export const api: AgriApi = createApiClient(import.meta.env);
