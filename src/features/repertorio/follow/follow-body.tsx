import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { pxPerSecond, scrollStep } from '@/lib/auto-scroll';
import { reconcileMarks, timingsOutdated, type Mark } from '@/lib/follow-timing';
import { readScrollSpeed } from '@/lib/reading-prefs';
import type { ClockState, MediaClock } from './clock';
import type { FollowSheet } from './follow-lines';
import { FollowMarking, MARKING_RATE, type MarkedTimes } from './follow-marking';
import { FollowReview } from './follow-review';
import { FollowSheetView, type FollowView } from './follow-sheet-view';
import { useSaveSongTimings, type SongTimings } from './timings';
import type { FollowSource } from './sources';
import { useFollowTracking } from './use-follow-tracking';

type Mode = 'follow' | 'mark' | 'review';

/** Rolagem automática de reserva (fonte sem tempos): o mesmo ritmo do botão "Rolar". */
function useBoxAutoScroll(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [speed] = useState(() => pxPerSecond(readScrollSpeed()));
  useEffect(() => {
    const box = ref.current;
    if (!active || !box) return;
    let frame = 0;
    let last = performance.now();
    let carry = 0;
    const tick = (now: number) => {
      const step = scrollStep(carry, now - last, speed);
      carry = step.carry;
      last = now;
      if (step.pixels > 0) box.scrollTop += step.pixels;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ref, active, speed]);
}

/**
 * Corpo do modo Acompanhar: seguir (padrão), marcar e revisar. Quem escolhe a fonte e monta o
 * relógio é `FollowMode`; aqui só existe `clock`.
 */
export function FollowBody({
  songId,
  sheet,
  clock,
  clockState,
  source,
  timings,
  canMark,
  fontPx,
  setRate,
  media,
  unsavedRef,
}: {
  songId: string;
  sheet: FollowSheet;
  clock: MediaClock | null;
  clockState: ClockState;
  source: FollowSource;
  timings: SongTimings | null;
  canMark: boolean;
  fontPx: number;
  setRate: (rate: number) => void;
  /** Vídeo (sempre à vista) ou controles do áudio. */
  media: ReactNode;
  /** Quem fecha a tela pergunta aqui se há tempos não salvos. */
  unsavedRef: RefObject<(() => boolean) | null>;
}) {
  const [mode, setMode] = useState<Mode>('follow');
  const [view, setView] = useState<FollowView>(sheet.hasChords ? 'cifra' : 'letra');
  const [scrolling, setScrolling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ times: MarkedTimes } | null>(null);
  const dirty = useRef(false);
  const markDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  const listRef = useRef<HTMLDivElement>(null);
  const save = useSaveSongTimings(songId);

  const reconciled = useMemo(
    () => reconcileMarks(timings?.marks ?? [], sheet.fps),
    [timings, sheet.fps],
  );
  const offsetMs = timings?.offsetMs ?? 0;
  const outdated =
    Boolean(timings) &&
    (reconciled.orphans.length > 0 ||
      reconciled.moved > 0 ||
      timingsOutdated(timings?.chordsFp, sheet.fps));

  useEffect(() => {
    unsavedRef.current = () => dirty.current;
    return () => {
      unsavedRef.current = null;
    };
  }, [unsavedRef]);

  // Marcar tempos: mais devagar. Ao sair, volta a 100%.
  useEffect(() => {
    if (mode !== 'mark') return;
    setRate(MARKING_RATE);
    return () => setRate(1);
  }, [mode, setRate]);

  const following = mode === 'follow';
  const tracking = useFollowTracking({
    clock,
    enabled: following,
    times: reconciled.times,
    offsetMs,
    containerRef: listRef,
  });
  const timedSet = useMemo(() => new Set(tracking.timedLines), [tracking.timedLines]);
  const hasTimes = tracking.hasTimes;
  useBoxAutoScroll(listRef, following && !hasTimes && scrolling);

  const failed = clockState.status === 'error';
  const ready = clock !== null && !failed && clockState.status !== 'loading';
  const playing = clockState.status === 'playing';

  const finish = (message: string) => {
    dirty.current = false;
    setFresh(null);
    setNotice(message);
    setMode('follow');
  };

  if (mode === 'mark' && clock) {
    return (
      <>
        {media}
        <FollowMarking
          sheet={sheet}
          view={view}
          fontPx={fontPx}
          clock={clock}
          ready={ready}
          initial={reconciled.times}
          onDirty={markDirty}
          onCancel={() => finish('')}
          onDone={(times) => {
            setFresh({ times });
            setMode('review');
          }}
        />
      </>
    );
  }

  if (mode === 'review' && clock) {
    const orphans: Mark[] = reconciled.orphans;
    return (
      <>
        {media}
        <FollowReview
          sheet={sheet}
          clock={clock}
          initialTimes={fresh?.times ?? reconciled.times}
          initialOffsetMs={fresh ? 0 : offsetMs}
          initialOrphans={orphans}
          saving={save.isPending}
          error={save.error}
          onDirty={markDirty}
          onCancel={() => finish('')}
          onSave={({ marks, offsetMs: nextOffset, chordsFp }) =>
            save.mutate(
              {
                sourceKind: source.kind,
                sourceId: source.id,
                marks,
                offsetMs: nextOffset,
                chordsFp,
              },
              { onSuccess: () => finish('Tempos salvos.') },
            )
          }
        />
      </>
    );
  }

  return (
    <>
      {media}
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2">
        <Button
          type="button"
          size="lg"
          className="min-w-32"
          disabled={!ready}
          onClick={() => (playing ? clock?.pause() : void clock?.play())}
        >
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? 'Pausar' : 'Tocar'}
        </Button>
        {sheet.hasChords && (
          <div role="group" aria-label="Mostrar" className="flex overflow-hidden rounded-lg border">
            {(['cifra', 'letra'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                onClick={() => setView(value)}
                className="h-11 px-3 text-sm font-semibold capitalize aria-pressed:bg-brand aria-pressed:text-brand-ink"
              >
                {value}
              </button>
            ))}
          </div>
        )}
        {!hasTimes && (
          <Button
            type="button"
            variant="outline"
            aria-pressed={scrolling}
            onClick={() => setScrolling((v) => !v)}
          >
            {scrolling ? 'Parar de rolar' : 'Rolar'}
          </Button>
        )}
        {canMark && ready && (
          <>
            <Button type="button" variant="outline" onClick={() => setMode('mark')}>
              {hasTimes ? 'Refazer tempos' : 'Marcar tempos'}
            </Button>
            {hasTimes && (
              <Button type="button" variant="outline" onClick={() => setMode('review')}>
                Ajustar tempos
              </Button>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-1 px-3 empty:hidden">
        {failed && clockState.error && (
          <p role="alert" className="mt-2 rounded-lg border border-destructive/40 p-3 text-sm">
            {clockState.error.message}
          </p>
        )}
        {!failed && !hasTimes && (
          <p role="note" className="mt-2 rounded-lg bg-accent p-3 text-sm text-accent-foreground">
            Esta fonte ainda não tem tempos; marque para acompanhar.
            {canMark
              ? ' Toque em “Marcar tempos”. Enquanto isso, use “Rolar” para a letra descer sozinha.'
              : ' Peça a quem cuida do repertório para marcar. Enquanto isso, use “Rolar”.'}
          </p>
        )}
        {outdated && (
          <p role="note" className="mt-2 rounded-lg bg-accent p-3 text-sm text-accent-foreground">
            A letra mudou depois que os tempos foram marcados
            {reconciled.orphans.length > 0 &&
              ` (${reconciled.orphans.length} marca(s) sem linha)`}.{' '}
            {canMark ? 'Confira em “Ajustar tempos”.' : 'Avise quem cuida do repertório.'}
          </p>
        )}
        {tracking.manual && hasTimes && (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            Rolagem manual: o acompanhamento volta em instantes.
          </p>
        )}
        <p
          role="status"
          aria-live="polite"
          className="mt-2 text-sm font-semibold text-brand-text empty:hidden"
        >
          {notice}
        </p>
      </div>

      <div
        ref={listRef}
        role="region"
        aria-label="Letra"
        tabIndex={0}
        className="relative min-h-0 flex-1 overflow-y-auto px-3 py-4 [scroll-padding-top:35%]"
      >
        {sheet.fps.length === 0 ? (
          <p className="text-muted-foreground">Esta música ainda não tem letra para acompanhar.</p>
        ) : (
          <FollowSheetView
            sheet={sheet}
            view={view}
            fontPx={fontPx}
            activeSung={tracking.activeSung}
            timed={timedSet}
            onTap={(sung) => tracking.seekToLine(sung)}
            register={tracking.registerLine}
          />
        )}
        <div aria-hidden="true" className="h-[60vh]" />
      </div>
    </>
  );
}
