import { useEffect, useRef, type KeyboardEvent } from 'react';
import { prefersReducedMotion, tick } from '@/lib/motion';
import { cn } from '@/lib/utils';

/** Largura de cada tom na faixa (px). Tem que bater com `w-14` abaixo. */
const ITEM_W = 56;

export interface StripItem {
  /** "A", "Bb"… */
  key: string;
  /** Diferença para o tom original: "orig.", "+2", "−3". */
  diff: string;
  /** Semitons em relação ao tom-base da cifra (o que vai para ?tom=). */
  semitones: number;
}

/**
 * Faixa de tons de rolagem lateral (CSS scroll-snap). O tom do centro (laranja) é o escolhido:
 * rolar, tocar num tom ou usar ← → muda a cifra na hora. Cada passo vibra 10 ms (se der).
 */
export function KeyStrip({
  items,
  selected,
  onSelect,
}: {
  items: StripItem[];
  /** Índice do tom escolhido em `items`. */
  selected: number;
  onSelect: (index: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Enquanto a faixa anda sozinha (animação do scrollTo), ignora os eventos de rolagem dela.
  const ignoreUntil = useRef(0);

  const pick = (index: number) => {
    const next = Math.max(0, Math.min(items.length - 1, index));
    if (next === selected) return;
    tick();
    onSelect(next);
  };

  // O estado manda: se o tom mudou por fora (−/+, Oficial, URL), a faixa anda até ele.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const at = Math.round(el.scrollLeft / ITEM_W);
    if (at === selected) return;
    const smooth = !prefersReducedMotion();
    ignoreUntil.current = performance.now() + (smooth ? 350 : 50);
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: selected * ITEM_W, behavior: smooth ? 'smooth' : 'auto' });
    }
  }, [selected]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    pick(selected + step);
  };

  return (
    <div className="relative h-14 min-w-0 flex-1 rounded-lg bg-raised">
      {/* O quadro laranja fica parado no centro: a faixa passa por baixo dele. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-14 w-14 -translate-x-1/2 rounded-lg bg-brand"
      />
      <div
        ref={strip}
        role="radiogroup"
        aria-label="Escolher tom"
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          if (performance.now() < ignoreUntil.current) return;
          const index = Math.round(e.currentTarget.scrollLeft / ITEM_W);
          if (index >= 0 && index < items.length && index !== selected) pick(index);
        }}
        className="relative flex h-14 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ paddingInline: 'calc(50% - 1.75rem)' }}
      >
        {items.map((item, index) => {
          const on = index === selected;
          return (
            <button
              key={item.semitones}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={[`Tom ${item.key}`, item.diff === 'orig.' ? 'original' : item.diff]
                .filter(Boolean)
                .join(', ')}
              tabIndex={on ? 0 : -1}
              onClick={() => pick(index)}
              className="relative z-10 flex h-14 w-14 shrink-0 snap-center flex-col items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              style={{ scrollSnapStop: 'always' }}
            >
              <span
                className={cn(
                  'font-mono text-[1.0625rem] leading-tight font-bold',
                  on ? 'text-brand-ink' : item.diff === 'orig.' ? 'text-chord' : 'text-foreground',
                )}
              >
                {item.key}
              </span>
              <span
                className={cn(
                  'text-[0.8125rem] leading-tight font-semibold',
                  on ? 'text-brand-ink' : 'text-muted-foreground',
                )}
              >
                {item.diff}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
