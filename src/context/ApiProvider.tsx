import type { ReactNode } from 'react';
import type { AgriApi } from '../api/types';
import { ApiContext } from './ApiContext';

export function ApiProvider({ api, children }: { api: AgriApi; children: ReactNode }) {
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>;
}
