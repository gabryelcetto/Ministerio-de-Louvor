import { Pause, Play } from 'lucide-react';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { pxPerSecond, SCROLL_SPEEDS, scrollStep } from '@/lib/auto-scroll';
import { readScrollSpeed, saveScrollSpeed } from '@/lib/reading-prefs';
import { cn } from '@/lib/utils';

/** Teclas que rolam a página: quem as usa assume a rolagem. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/**
 * "Rolar": desce a página devagar até o fim da letra/cifra. Para ao tocar ou rolar fora dos
 * controles. Rolagem direta, sem animação (vale também com "reduzir movimento").
 */
export function AutoScroll({ endRef }: { endRef: RefObject<HTMLElement | null> }) {
  const name = useId();
  const controls = useRef<HTMLDivElement>(null);
  const [speed, setSpeed] = useState(() => readScrollSpeed());
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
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
  }, [running, speed, endRef]);

  return (
    <div ref={controls} role="group" aria-label="Rolagem automática" className="flex gap-1.5">
      <Button
        type="button"
        variant={running ? 'default' : 'outline'}
        className="h-11 min-w-24"
        onClick={() => setRunning((v) => !v)}
      >
        {running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        {running ? 'Parar' : 'Rolar'}
      </Button>
      <fieldset className="grid flex-1 grid-cols-3 gap-1 rounded-lg bg-chip p-1">
        <legend className="sr-only">Velocidade da rolagem</legend>
        {SCROLL_SPEEDS.map(({ id, label }) => (
          <label
            key={id}
            className={cn(
              'flex min-h-9 cursor-pointer items-center justify-center rounded-md text-sm font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
              speed === id ? 'bg-card shadow-sm' : 'text-muted-foreground',
            )}
          >
            <input
              type="radio"
              name={name}
              value={id}
              checked={speed === id}
              onChange={() => {
                setSpeed(id);
                saveScrollSpeed(id);
              }}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
