import { ChevronsDown, Pause } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { pxPerSecond, scrollStep } from '@/lib/auto-scroll';
import { readScrollSpeed } from '@/lib/reading-prefs';
import { DockTool } from './dock-tool';

/** Teclas que rolam a página: quem as usa assume a rolagem. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/**
 * "Rolar": desce a página devagar até o fim da letra/cifra. Para ao tocar ou rolar fora dos
 * controles. Rolagem direta, sem animação (vale também com "reduzir movimento"). A velocidade
 * vem da preferência guardada no aparelho (aba Detalhes) e é lida a cada vez que começa.
 */
export function AutoScroll({ endRef }: { endRef: RefObject<HTMLElement | null> }) {
  const controls = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const speed = readScrollSpeed();
    let frame = 0;
    let last: number | null = null;
    let carry = 0;
    const tick = (now: number) => {
      const step = scrollStep(carry, last === null ? 0 : now - last, pxPerSecond(speed));
      last = now;
      carry = step.carry;
      if (step.pixels > 0) window.scrollBy({ top: step.pixels, behavior: 'instant' });
      // Fim: o último verso passou para cima dos controles, ou a página acabou.
      const dock = controls.current?.closest('[data-dock]') ?? controls.current;
      const end = endRef.current?.getBoundingClientRect().bottom ?? 0;
      const pageEnd =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      if (pageEnd || (dock && end <= dock.getBoundingClientRect().top)) {
        setRunning(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    const stop = (event: Event) => {
      if (controls.current?.contains(event.target as Node)) return;
      if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return;
      setRunning(false);
    };
    const events = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;
    for (const type of events) window.addEventListener(type, stop, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      for (const type of events) window.removeEventListener(type, stop);
    };
  }, [running, endRef]);

  return (
    <div
      ref={controls}
      role="group"
      aria-label="Rolagem automática"
      className="flex min-w-14 flex-1 items-stretch"
    >
      <DockTool
        label={running ? 'Parar' : 'Rolar'}
        active={running}
        className="w-full"
        onClick={() => setRunning((v) => !v)}
        symbol={
          running ? (
            <Pause aria-hidden="true" className="size-5" />
          ) : (
            <ChevronsDown aria-hidden="true" className="size-5" />
          )
        }
      />
    </div>
  );
}
