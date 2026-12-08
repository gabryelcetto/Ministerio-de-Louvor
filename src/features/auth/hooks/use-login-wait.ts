import { useEffect, useRef, useState } from 'react';

/**
 * Contagem regressiva da espera do login. O fim é calculado pelo relógio (não pela quantidade de
 * "tiques"), então continua certo se o navegador pausar a aba. `onEnd` roda uma vez.
 */
export function useLoginWait(onEnd: () => void) {
  const [until, setUntil] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const ended = useRef(onEnd);
  useEffect(() => {
    ended.current = onEnd;
  });

  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(left);
      if (left === 0) {
        setUntil(null);
        ended.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [until]);

  return {
    seconds,
    start(total: number) {
      setSeconds(Math.ceil(total));
      setUntil(Date.now() + total * 1000);
    },
  };
}
