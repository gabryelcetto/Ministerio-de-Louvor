import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { lineProgress, locate, markTime, timedIndex } from '@/lib/follow-timing';
import type { MediaClock } from './clock';

/** Quanto tempo a rolagem fica parada depois que a pessoa mexe na tela. */
export const MANUAL_SCROLL_MS = 4000;
/** Onde a linha ativa fica na tela (fração da altura, a partir do topo). */
export const ACTIVE_LINE_POSITION = 0.35;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Acompanha o relógio da mídia: acende a linha cantada, varre o destaque por ela (variável CSS
 * `--follow-p` gravada direto no elemento, sem re-render por quadro) e mantém a linha ativa em
 * ~35% da altura. Tocar/rolar à mão pausa o acompanhamento por 4 s.
 */
export function useFollowTracking({
  clock,
  enabled,
  times,
  offsetMs,
  containerRef,
}: {
  clock: MediaClock | null;
  enabled: boolean;
  /** Tempo de cada linha cantada (null = sem tempo). */
  times: readonly (number | null)[];
  offsetMs: number;
  containerRef: RefObject<HTMLElement | null>;
}) {
  const index = useMemo(() => timedIndex(times), [times]);
  const [activeSung, setActiveSung] = useState<number | null>(null);
  const [manual, setManual] = useState(false);
  const lineEls = useRef(new Map<number, HTMLElement>());
  const pausedUntil = useRef(0);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = prefersReducedMotion();
  }, []);

  useEffect(() => {
    if (!enabled || !clock || index.lines.length === 0) return;
    let frame = 0;
    let lastPos = -2;
    let lastP = -1;

    const center = (sung: number) => {
      const box = containerRef.current;
      const el = lineEls.current.get(sung);
      if (!box || !el) return;
      const top = el.offsetTop - box.clientHeight * ACTIVE_LINE_POSITION + el.offsetHeight / 2;
      box.scrollTo({ top: Math.max(0, top), behavior: reduced.current ? 'auto' : 'smooth' });
    };

    const tick = (now: number) => {
      const t = markTime(clock.currentTime(), offsetMs);
      const position = locate(index, t);
      const sung = position >= 0 ? (index.lines[position] ?? null) : null;
      const holding = pausedUntil.current > now;
      if (!holding && pausedUntil.current !== 0) {
        pausedUntil.current = 0;
        setManual(false);
        if (sung !== null) center(sung);
      }
      if (position !== lastPos) {
        lastPos = position;
        lastP = -1;
        setActiveSung(sung);
        if (sung !== null && !holding) center(sung);
      }
      if (sung !== null) {
        const p = reduced.current
          ? 1
          : lineProgress(index, position, t, clock.duration() || undefined);
        if (Math.abs(p - lastP) >= 0.005) {
          lastP = p;
          lineEls.current.get(sung)?.style.setProperty('--follow-p', p.toFixed(3));
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clock, enabled, index, offsetMs, containerRef]);

  // Mexer na tela à mão (roda, dedo, teclas de rolagem) pausa o acompanhamento.
  useEffect(() => {
    const box = containerRef.current;
    if (!enabled || !box) return;
    const hold = () => {
      pausedUntil.current = performance.now() + MANUAL_SCROLL_MS;
      setManual(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) hold();
    };
    box.addEventListener('wheel', hold, { passive: true });
    box.addEventListener('touchstart', hold, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      box.removeEventListener('wheel', hold);
      box.removeEventListener('touchstart', hold);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled, containerRef]);

  /** Seek para o começo de uma linha cantada (toque na linha). */
  const seekToLine = (sung: number) => {
    const at = index.lines.indexOf(sung);
    const time = index.times[at];
    if (!clock || time === undefined) return false;
    clock.seek(time + offsetMs / 1000);
    pausedUntil.current = 0;
    return true;
  };

  return {
    activeSung: enabled ? activeSung : null,
    manual,
    hasTimes: index.lines.length > 0,
    timedLines: index.lines,
    seekToLine,
    registerLine: (sung: number, el: HTMLElement | null) => {
      if (el) lineEls.current.set(sung, el);
      else lineEls.current.delete(sung);
    },
  };
}
