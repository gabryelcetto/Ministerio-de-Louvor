import { Pause, Play, Repeat } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useAudioEngine, useSongAudio } from '@/features/audio';
import { formatClock, isValidLoop, loopFromLines, watchLoop, type Loop } from '@/lib/ab-loop';
import { FINE_STEP_S } from '@/lib/follow-timing';
import { cn } from '@/lib/utils';
import type { SongDetail } from '../api';
import type { SongLink } from '../song-links';
import { createAudioClock, type MediaClock } from '../follow/clock';
import { buildFollowSheet } from '../follow/follow-lines';
import { buildSources, pickSource, type FollowSource } from '../follow/sources';
import { timingsFor, useSongTimings } from '../follow/timings';
import { useClockState } from '../follow/use-clock-state';
import { createYouTubeClock } from '../follow/youtube-clock';

/** O que cada fonte (YouTube ou áudio) entrega ao painel do trecho. */
interface StageProps {
  clock: MediaClock | null;
  /** Linhas cantadas com tempo marcado no modo Acompanhar (vazio = sem marcas). */
  times: (number | null)[];
  lines: string[];
}

export function LoopControls({ clock, times, lines }: StageProps) {
  const state = useClockState(clock);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [now, setNow] = useState(0);
  const timed = useMemo(
    () => times.map((t, line) => ({ t, line })).filter((x) => x.t !== null),
    [times],
  );
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const loop: Loop | null = a !== null && b !== null ? { a, b } : null;
  const valid = isValidLoop(loop);
  const loopRef = useRef<Loop | null>(null);
  useEffect(() => {
    loopRef.current = valid ? loop : null;
  });

  // Enquanto a repetição está ligada, vigia o relógio e volta ao A quando passa do B.
  useEffect(() => {
    if (!clock || !enabled) return;
    return watchLoop(clock, () => loopRef.current);
  }, [clock, enabled]);

  // O relógio da tela (só para mostrar o tempo).
  useEffect(() => {
    if (!clock) return;
    const timer = window.setInterval(() => setNow(clock.currentTime()), 250);
    return () => window.clearInterval(timer);
  }, [clock]);

  const pickLines = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
    if (nextFrom === '' || nextTo === '') return;
    const found = loopFromLines(times, Number(nextFrom), Number(nextTo), clock?.duration() || null);
    if (found) {
      setA(found.a);
      setB(found.b);
    }
  };

  const toggle = () => {
    if (!clock) return;
    if (state.status === 'playing') clock.pause();
    else void clock.play();
  };

  const turnOn = () => {
    if (!enabled && valid && clock) {
      const at = clock.currentTime();
      if (at < loop.a || at >= loop.b) clock.seek(loop.a);
    }
    setEnabled(!enabled);
  };

  const fine = (which: 'a' | 'b', delta: number) => {
    const set = which === 'a' ? setA : setB;
    const value = which === 'a' ? a : b;
    if (value !== null) set(Math.max(0, Math.round((value + delta) * 10) / 10));
  };

  const ready = state.status !== 'loading' && state.status !== 'error';
  const playing = state.status === 'playing';

  return (
    <div className="flex flex-col gap-4">
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error.message}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={playing ? 'Pausar' : 'Tocar'}
          disabled={!ready}
          onClick={toggle}
        >
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        <p className="text-sm tabular-nums" aria-label="Tempo atual">
          {formatClock(now)}
        </p>
      </div>

      {timed.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(['from', 'to'] as const).map((which) => (
            <label key={which} className="flex flex-col gap-1 text-sm">
              <span className="font-semibold">
                {which === 'from' ? 'Do começo da linha' : 'Até o fim da linha'}
              </span>
              <select
                value={which === 'from' ? from : to}
                onChange={(e) =>
                  which === 'from' ? pickLines(e.target.value, to) : pickLines(from, e.target.value)
                }
                className="h-11 rounded-lg border bg-card px-2"
              >
                <option value="">Escolher…</option>
                {timed.map(({ t, line }) => (
                  <option key={line} value={line}>
                    {formatClock(t!)} · {(lines[line] ?? '').slice(0, 40)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {(['a', 'b'] as const).map((which) => {
          const value = which === 'a' ? a : b;
          return (
            <div key={which} className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!ready}
                  onClick={() =>
                    (which === 'a' ? setA : setB)(Math.round(clock!.currentTime() * 10) / 10)
                  }
                >
                  Marcar {which.toUpperCase()} aqui
                </Button>
                <span className="text-sm font-semibold tabular-nums">
                  {value === null ? '—' : formatClock(value)}
                </span>
              </div>
              {value !== null && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${which.toUpperCase()} −${FINE_STEP_S} s`}
                    onClick={() => fine(which, -FINE_STEP_S)}
                    className="h-11 min-w-11 rounded-lg border bg-card text-sm"
                  >
                    −0,1
                  </button>
                  <button
                    type="button"
                    aria-label={`${which.toUpperCase()} +${FINE_STEP_S} s`}
                    onClick={() => fine(which, FINE_STEP_S)}
                    className="h-11 min-w-11 rounded-lg border bg-card text-sm"
                  >
                    +0,1
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {a !== null && b !== null && !valid && (
        <p role="alert" className="text-sm text-destructive">
          O B precisa ficar pelo menos 1 segundo depois do A.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          aria-pressed={enabled}
          disabled={!valid}
          onClick={turnOn}
          className={cn(enabled && 'bg-foreground text-background hover:bg-foreground/90')}
        >
          <Repeat aria-hidden="true" />
          {enabled ? 'Repetindo o trecho' : 'Repetir o trecho'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={a === null && b === null}
          onClick={() => {
            setA(null);
            setB(null);
            setFrom('');
            setTo('');
            setEnabled(false);
          }}
        >
          Limpar
        </Button>
      </div>
    </div>
  );
}

/** Vídeo do YouTube: o player fica à vista (mínimo 200×200 px); o relógio é o da IFrame API. */
function YouTubeStage({ source, ...rest }: Omit<StageProps, 'clock'> & { source: FollowSource }) {
  const videoId = source.videoId ?? '';
  const [clock, setClock] = useState<MediaClock | null>(null);
  const created = useRef<MediaClock | null>(null);
  const hostRef = useCallback(
    (host: HTMLDivElement | null) => {
      if (host && videoId) {
        created.current = createYouTubeClock(host, videoId);
        setClock(created.current);
      } else {
        created.current?.destroy();
        created.current = null;
        setClock(null);
      }
    },
    [videoId],
  );
  return (
    <Stage
      media={
        <div className="flex justify-center rounded-[1rem] bg-black">
          <div
            ref={hostRef}
            data-testid="loop-video"
            className="aspect-video min-h-[200px] w-full max-w-md min-w-[200px]"
          />
        </div>
      }
    >
      <LoopControls clock={clock} {...rest} />
    </Stage>
  );
}

/** Áudio de referência do app, com o tom e a velocidade da tela da música. */
function AudioStage({ source, ...rest }: Omit<StageProps, 'clock'> & { source: FollowSource }) {
  const songAudio = useSongAudio();
  const audio = source.audio;
  const engine = useAudioEngine({
    speed: songAudio?.speed ?? 1,
    pitch: songAudio?.pitch ?? 0,
    durationSeconds: audio?.durationSeconds ?? null,
  });
  const { audioRef, toggle } = engine;
  const [clock, setClock] = useState<MediaClock | null>(null);
  const startRef = useRef<() => Promise<void>>(() => Promise.resolve());
  useEffect(() => {
    startRef.current = async () => {
      // Um som de cada vez: o que estiver tocando no dock para.
      document.querySelectorAll('audio').forEach((el) => {
        if (el !== audioRef.current) el.pause();
      });
      if (audioRef.current?.paused) await toggle();
    };
  });
  useEffect(() => {
    const element = audioRef.current;
    if (!element) return;
    const created = createAudioClock(element, () => startRef.current());
    setClock(created);
    return () => {
      created.destroy();
      setClock(null);
    };
  }, [audioRef]);
  return (
    <Stage
      media={
        <div className="rounded-[1rem] border bg-raised px-4 py-3">
          <audio ref={audioRef} src={audio?.url ?? undefined} {...engine.audioProps} />
          <p className="text-sm font-semibold">{source.label}</p>
        </div>
      }
    >
      <LoopControls clock={clock} {...rest} />
    </Stage>
  );
}

function Stage({ media, children }: { media: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      {media}
      {children}
    </div>
  );
}

/**
 * Repetir um trecho (A–B) do vídeo do YouTube ou do áudio de referência. O trecho vem de duas
 * linhas da letra (com os tempos do modo Acompanhar) ou de dois pontos marcados à mão; ao passar
 * do B o relógio volta ao A.
 */
export function LoopSection({ song, links }: { song: SongDetail; links: readonly SongLink[] }) {
  const songAudio = useSongAudio();
  const timingsQuery = useSongTimings(song.id);
  const sources = useMemo(
    () => buildSources(links, songAudio?.references ?? []),
    [links, songAudio?.references],
  );
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const source =
    sources.find((s) => s.key === chosenKey) ?? pickSource(sources, timingsQuery.data) ?? null;
  const sheet = useMemo(
    () => buildFollowSheet({ chords: song.chords, lyrics: song.lyrics }),
    [song.chords, song.lyrics],
  );

  if (!source) {
    return (
      <p className="text-sm text-muted-foreground">
        Para repetir um trecho, a música precisa de um vídeo do YouTube ou de um áudio de
        referência.
      </p>
    );
  }

  const timing = timingsFor(timingsQuery.data, source.kind, source.id);
  const times: (number | null)[] = sheet.fps.map(() => null);
  timing?.marks.forEach((mark) => {
    if (mark.line < times.length) times[mark.line] = mark.t;
  });
  const lines = sheet.lines.filter((l) => l.sung !== null).map((l) => l.text);

  return (
    <div className="flex flex-col gap-4">
      {sources.length > 1 && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">Fonte</span>
          <select
            value={source.key}
            onChange={(e) => setChosenKey(e.target.value)}
            className="h-11 rounded-lg border bg-card px-2"
          >
            {sources.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {source.kind === 'link' ? (
        <YouTubeStage key={source.key} source={source} times={times} lines={lines} />
      ) : (
        <AudioStage key={source.key} source={source} times={times} lines={lines} />
      )}
      {times.every((t) => t === null) && (
        <p className="text-[0.8125rem] text-muted-foreground">
          Sem marcas do modo Acompanhar nesta fonte: marque o A e o B ouvindo. Com marcas, dá para
          escolher as linhas.
        </p>
      )}
    </div>
  );
}
