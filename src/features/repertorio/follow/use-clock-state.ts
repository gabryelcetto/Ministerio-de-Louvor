import { useEffect, useState } from 'react';
import type { ClockState, MediaClock } from './clock';

/** Estado do relógio como estado do React (carregando enquanto o relógio não existe). */
export function useClockState(clock: MediaClock | null): ClockState {
  const [state, setState] = useState<ClockState>({ status: 'loading' });
  useEffect(() => {
    if (!clock) return;
    return clock.onState(setState);
  }, [clock]);
  return clock ? state : { status: 'loading' };
}
