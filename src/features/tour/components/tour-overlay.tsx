/**
 * O tutorial na tela: fundo escurecido com um "buraco" no que está sendo explicado e o cartão
 * com a chama de guia. É um <dialog> modal: o resto da tela não recebe cliques nem foco.
 */
import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { FlameLogo } from '@/components/brand/flame-logo';
import { Button } from '@/components/ui/button';
import { placeCard, spotlightBox, type Box, type CardPlacement } from '@/lib/tour/position';
import { neighborStep } from '@/lib/tour/steps';
import type { TourOutcome, TourStep } from '@/lib/tour/types';
import { cn } from '@/lib/utils';
import { findTarget } from './find-target';

const hasTarget = (target: string) => findTarget(target) !== null;

/** Faíscas do último passo (só enfeite; não aparecem com "reduzir movimento"). */
const SPARKS = [
  ['-1.75rem', '-1rem'],
  ['0rem', '-1.75rem'],
  ['1.75rem', '-1rem'],
  ['-1.5rem', '1rem'],
  ['1.5rem', '1rem'],
] as const;

export default function TourOverlay({
  steps,
  onClose,
}: {
  steps: TourStep[];
  onClose: (outcome: TourOutcome) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const titleId = useId();
  const bodyId = useId();
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<{ box: Box | null; placement: CardPlacement }>({
    box: null,
    placement: { mode: 'center' },
  });
  const step = steps[index] as TourStep;
  const previous = neighborStep(steps, index, -1, hasTarget);
  const next = neighborStep(steps, index, 1, hasTarget);
  const position = `Passo ${index + 1} de ${steps.length}`;

  const finish = (outcome: TourOutcome) => {
    if (finished.current) return;
    finished.current = true;
    onClose(outcome);
  };

  // Abre como modal e, ao sair, devolve o foco para onde estava.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const before = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      dialog?.close();
      if (before?.isConnected) before.focus();
    };
  }, []);

  const measure = useCallback(() => {
    const target = step.target ? findTarget(step.target) : null;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const box = target ? spotlightBox(target.getBoundingClientRect(), viewport) : null;
    const card = cardRef.current;
    const size = { width: card?.offsetWidth || 360, height: card?.offsetHeight || 240 };
    setLayout({ box, placement: placeCard(box, viewport, size) });
  }, [step]);

  useLayoutEffect(() => {
    if (step.target) findTarget(step.target)?.scrollIntoView?.({ block: 'center' });
    measure();
    cardRef.current?.querySelector<HTMLElement>('[data-primary]')?.focus();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, measure]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish('skipped');
      return;
    }
    if (event.key !== 'Tab') return;
    // Foco preso no cartão.
    const card = cardRef.current;
    const buttons = Array.from(card?.querySelectorAll<HTMLElement>('button') ?? []);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const outside = !card?.contains(document.activeElement);
    if (event.shiftKey && (outside || document.activeElement === first)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (outside || document.activeElement === last)) {
      event.preventDefault();
      first?.focus();
    }
  };

  const { box, placement } = layout;
  const style: CSSProperties =
    placement.mode === 'balloon' ? { top: placement.top, left: placement.left } : {};

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        finish('skipped');
      }}
      // Alguns navegadores fecham no segundo Esc mesmo com preventDefault. (O StrictMode fecha e
      // reabre na montagem: aí o diálogo já está aberto de novo e nada acontece.)
      onClose={() => {
        if (!dialogRef.current?.open) finish('skipped');
      }}
      // Tocar no fundo não faz nada e não tira o foco do cartão.
      onMouseDown={(e) => {
        if (!cardRef.current?.contains(e.target as Node)) e.preventDefault();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 text-card-foreground backdrop:bg-transparent"
    >
      {box ? (
        <div
          aria-hidden="true"
          data-testid="tour-spotlight"
          style={box}
          className="pointer-events-none fixed rounded-xl border-2 border-brand shadow-[0_0_0_100vmax_var(--overlay)] motion-safe:transition-all motion-safe:duration-200"
        />
      ) : (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-overlay" />
      )}

      <p aria-live="polite" className="sr-only">
        {position}: {step.title}. {step.body}
      </p>

      <div
        ref={cardRef}
        style={style}
        data-placement={placement.mode}
        className={cn(
          'fixed flex max-h-[80dvh] flex-col gap-3 overflow-y-auto border bg-card p-4 shadow-xl',
          placement.mode === 'sheet' && 'inset-x-0',
          placement.mode === 'sheet' &&
            placement.edge === 'bottom' &&
            'bottom-0 rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]',
          placement.mode === 'sheet' &&
            placement.edge === 'top' &&
            'top-0 rounded-b-2xl pt-[calc(1rem+env(safe-area-inset-top))]',
          placement.mode !== 'sheet' && 'w-[min(22.5rem,calc(100vw-1.5rem))] rounded-2xl',
          placement.mode === 'center' && 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
        )}
      >
        <div className="flex items-start gap-3">
          <span className="relative flex shrink-0">
            <FlameLogo
              tile
              className={cn(
                'size-11',
                next === null && 'motion-safe:animate-[tour-pop_600ms_ease]',
              )}
            />
            {next === null &&
              SPARKS.map(([x, y]) => (
                <span
                  key={`${x}${y}`}
                  aria-hidden="true"
                  style={{ '--spark-x': x, '--spark-y': y } as CSSProperties}
                  className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 rounded-full bg-brand opacity-0 motion-safe:animate-[tour-spark_900ms_ease-out_2]"
                />
              ))}
          </span>
          <div className="flex min-w-0 flex-col">
            <p className="text-caption text-muted-foreground">{position}</p>
            <h2 id={titleId} className="text-card-title">
              {step.title}
            </h2>
          </div>
        </div>
        <p id={bodyId} className="text-[0.9375rem] leading-relaxed">
          {step.body}
        </p>
        <div
          role="progressbar"
          aria-label="Progresso do tutorial"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={index + 1}
          className="h-1.5 shrink-0 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-brand motion-safe:transition-[width]"
            style={{ width: `${((index + 1) / steps.length) * 100}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => finish('skipped')}>
            Pular tutorial
          </Button>
          <span className="flex-1" />
          {previous !== null && (
            <Button type="button" variant="outline" size="sm" onClick={() => setIndex(previous)}>
              Voltar
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            data-primary
            onClick={() => (next === null ? finish('completed') : setIndex(next))}
          >
            {next === null ? 'Concluir' : 'Próximo'}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
