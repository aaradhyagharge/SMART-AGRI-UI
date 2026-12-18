import { useContext } from 'react';
import type { AgriApi } from '../api/types';
import { ApiContext } from './ApiContext';

export function useApi(): AgriApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi must be used inside ApiProvider.');
  return api;
}
