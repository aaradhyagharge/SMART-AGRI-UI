import { createContext } from 'react';
import type { AgriApi } from '../api/types';

export const ApiContext = createContext<AgriApi | null>(null);
