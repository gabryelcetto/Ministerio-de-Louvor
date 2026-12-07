import { createContext, useContext } from 'react';
import type { TourKey } from '@/lib/tour/types';

export interface TourContextValue {
  /** Tutorial que a pessoa pediu para rever ("?" ou Ajuda); espera a tela dele abrir. */
  requested: TourKey | null;
  request: (key: TourKey) => void;
  clear: () => void;
}

export const TourContext = createContext<TourContextValue | null>(null);

/** null fora do TourProvider (telas soltas em testes): o tutorial simplesmente não aparece. */
export function useTourContext(): TourContextValue | null {
  return useContext(TourContext);
}
