import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { TourKey } from '@/lib/tour/types';
import { TourContext } from '../context';

export function TourProvider({ children }: { children: ReactNode }) {
  const [requested, setRequested] = useState<TourKey | null>(null);
  const clear = useCallback(() => setRequested(null), []);
  const value = useMemo(() => ({ requested, request: setRequested, clear }), [requested, clear]);
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}
