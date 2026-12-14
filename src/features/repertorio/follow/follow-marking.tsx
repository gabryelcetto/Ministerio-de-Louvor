import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { captureTime, formatMarkTime } from '@/lib/follow-timing';
import type { MediaClock } from './clock';
import type { FollowSheet } from './follow-lines';
import { FollowSheetView, type FollowView } from './follow-sheet-view';

/** Velocidade usada para marcar: mais devagar, errar menos. */
export const MARKING_RATE = 0.75;

/** O que a tela de marcar devolve ao terminar (ou ao "Revisar agora"). */
export type MarkedTimes = (number | null)[];

/**
 * "Marcar tempos": a pessoa ouve e toca em "Próxima linha" (ou Espaço) no instante em que cada
 * linha começa. O tempo gravado é o do toque menos 0,3 s (tempo de reação), nunca antes da
 * linha anterior. Ao marcar a última linha, abre a revisão.
 */
export function FollowMarking({
  sheet,
  view,
  fontPx,
  clock,
  ready,
  initial,
  onDone,
  onCancel,
  onDirty,
}: {
  sheet: FollowSheet;
  view: FollowView;
  fontPx: number;
  clock: MediaClock;
  /** A mídia já pode tocar? */
  ready: boolean;
  initial: MarkedTimes;
  onDone: (times: MarkedTimes) => void;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const total = sheet.fps.length;
  const [times, setTimes] = useState<MarkedTimes>(() => initial.map(() => null));
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const cursorEl = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onDirty(cursor > 0);
  }, [cursor, onDirty]);

  const markNext = () => {
    if (cursor >= total) return;
    let previous: number | null = null;
    for (let i = cursor - 1; i >= 0; i--) {
      const value = times[i];
      if (value != null) {
        previous = value;
        break;
      }
    }
    const t = captureTime(clock.currentTime(), previous);
    const next = times.slice();
    next[cursor] = t;
    setTimes(next);
    setCursor(cursor + 1);
    if (cursor + 1 >= total) onDone(next);
  };

  const undo = () => {
    if (cursor === 0) return;
    const next = times.slice();
    next[cursor - 1] = null;
    setTimes(next);
    setCursor(cursor - 1);
  };

  // Espaço marca (fora de botões e campos, onde ele já tem outro papel).
  const markRef = useRef(markNext);
  useEffect(() => {
    markRef.current = markNext;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, select, textarea, a, [contenteditable="true"]')) return;
      e.preventDefault();
      markRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Mantém a linha da vez à vista.
  useEffect(() => {
    cursorEl.current?.scrollIntoView?.({ block: 'center' });
  }, [cursor]);

  const current = sheet.lines.find((l) => l.sung === cursor);
  const marked = new Set(times.flatMap((t, i) => (t === null ? [] : [i])));
  const last = cursor > 0 ? times[cursor - 1] : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="follow-marking">
      <div className="flex flex-col gap-2 border-b bg-card px-4 py-3">
        <p className="text-sm font-semibold" role="status" aria-live="polite">
          Linha {Math.min(cursor + 1, total)} de {total}
          {last != null && (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">
              última marca {formatMarkTime(last)}
            </span>
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          Toque em <strong>Próxima linha</strong> (ou aperte Espaço) no instante em que a linha
          destacada começa a ser cantada. O vídeo toca a {String(MARKING_RATE).replace('.', ',')}×.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!ready}
            onClick={() => {
              clock.seek(0);
              void clock.play();
            }}
          >
            Tocar do início
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => clock.pause()}>
            Pausar
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={cursor === 0} onClick={undo}>
            Desfazer última
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </div>

      <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto px-3 py-4">
        <FollowSheetView
          sheet={sheet}
          view={view}
          fontPx={fontPx}
          activeSung={null}
          cursorSung={cursor < total ? cursor : null}
          timed={marked}
          register={(sung, el) => {
            if (sung === cursor) cursorEl.current = el;
          }}
        />
        {current && <span className="sr-only">Próxima a marcar: {current.text}</span>}
      </div>

      <div className="border-t bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Button
          type="button"
          size="lg"
          className="h-20 w-full text-xl"
          disabled={!ready || cursor >= total}
          onClick={markNext}
        >
          Próxima linha
        </Button>
      </div>
    </div>
  );
}
