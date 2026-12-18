import {
  AudioLines,
  BadgeCheck,
  CalendarDays,
  History,
  UserRound,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { prefersReducedMotion, tick } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { KeyMark, StripEntry } from '../tone/play-key';

/** Largura de cada tom na faixa (px). Tem que bater com `w-14` abaixo. */
const ITEM_W = 56;

/** Marcadores sob o tom: ícone e texto curto (nunca só a cor). */
const MARKS: Record<KeyMark, { icon: LucideIcon; text: string; name: string }> = {
  culto: { icon: CalendarDays, text: 'culto', name: 'tom do culto' },
  meu: { icon: UserRound, text: 'meu', name: 'meu tom' },
  oficial: { icon: BadgeCheck, text: 'oficial', name: 'oficial' },
  video: { icon: Video, text: 'vídeo', name: 'vídeo' },
  audio: { icon: AudioLines, text: 'áudio', name: 'áudio' },
};

/**
 * Faixa de tons de rolagem lateral (CSS scroll-snap). O tom do centro (laranja) é o escolhido:
 * rolar, tocar num tom ou usar ← → muda a cifra na hora. Cada passo vibra 10 ms (se der).
 */
export function KeyStrip({
  items,
  selected,
  onSelect,
}: {
  items: StripEntry[];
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
          const [first, ...more] = item.marks;
          const Mark = first ? MARKS[first] : null;
          return (
            <button
              key={item.semitones}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={[
                `Tom ${item.key}`,
                item.diff === 'orig.' ? 'original' : item.diff,
                ...item.marks.map((mark) => MARKS[mark].name),
              ]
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
                  'flex items-center gap-0.5 text-[0.8125rem] leading-tight font-semibold',
                  on ? 'text-brand-ink' : 'text-muted-foreground',
                )}
              >
                {item.diff === 'orig.' && <History aria-hidden="true" className="size-3" />}
                {item.diff}
              </span>
              {Mark && (
                <span
                  className={cn(
                    'flex items-center gap-0.5 text-[0.6875rem] leading-none',
                    on ? 'text-brand-ink' : 'text-muted-foreground',
                  )}
                >
                  <Mark.icon aria-hidden="true" className="size-3" />
                  {Mark.text}
                  {more.length > 0 && `+${more.length}`}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
