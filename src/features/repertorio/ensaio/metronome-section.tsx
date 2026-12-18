import { Minus, Plus, Square, Play, Hand } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useSongAudio } from '@/features/audio';
import {
  addTap,
  clampBpm,
  createMetronome,
  DEFAULT_BPM,
  MAX_COUNT_IN,
  playClick,
  tapTempo,
  type BeatEvent,
  type Metronome,
} from '@/lib/audio/metronome';
import { cn } from '@/lib/utils';

type AudioContextCtor = typeof AudioContext;
const audioContextCtor = (): AudioContextCtor | null =>
  window.AudioContext ??
  (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ??
  null;

const BEATS = [2, 3, 4, 6] as const;
/** O pisca dura pouco: é só o "agora" do clique. */
const FLASH_MS = 110;

/**
 * Metrônomo: cliques agendados no relógio do áudio (não num temporizador solto), pré-contagem de
 * 1 a 4 tempos, andamento ±1, tap tempo e pisca visual. O andamento inicial vem do áudio de
 * referência escolhido, quando ele tem BPM.
 */
export function MetronomeSection() {
  const songAudio = useSongAudio();
  const audioBpm = songAudio?.selected?.bpm ? clampBpm(songAudio.selected.bpm) : null;
  const [bpm, setBpmState] = useState(audioBpm ?? DEFAULT_BPM);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [countIn, setCountIn] = useState(0);
  const [running, setRunning] = useState(false);
  const [lit, setLit] = useState<BeatEvent | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const engineRef = useRef<Metronome | null>(null);
  const flashRef = useRef<number | undefined>(undefined);
  const tapsRef = useRef<number[]>([]);

  useEffect(
    () => () => {
      engineRef.current?.stop();
      window.clearTimeout(flashRef.current);
      void ctxRef.current?.close();
    },
    [],
  );

  const setBpm = (value: number) => {
    const next = clampBpm(value);
    setBpmState(next);
    engineRef.current?.setBpm(next);
  };

  const flash = (event: BeatEvent) => {
    setLit(event);
    window.clearTimeout(flashRef.current);
    flashRef.current = window.setTimeout(() => setLit(null), FLASH_MS);
  };

  const start = async () => {
    const Ctor = audioContextCtor();
    if (!Ctor) {
      setProblem('Este navegador não consegue tocar o metrônomo.');
      return;
    }
    try {
      const ctx = (ctxRef.current ??= new Ctor());
      await ctx.resume();
      engineRef.current ??= createMetronome({
        now: () => ctx.currentTime,
        click: (at, accent) => playClick(ctx, at, accent),
        onBeat: flash,
      });
      setProblem(null);
      engineRef.current.start({ bpm, beatsPerBar, countIn });
      setRunning(true);
    } catch {
      setProblem('Não foi possível ligar o som do metrônomo.');
    }
  };

  const stop = () => {
    engineRef.current?.stop();
    window.clearTimeout(flashRef.current);
    setLit(null);
    setRunning(false);
  };

  const tap = () => {
    tapsRef.current = addTap(tapsRef.current, performance.now());
    const next = tapTempo(tapsRef.current);
    if (next !== null) setBpm(next);
  };

  const status = !running
    ? 'Parado'
    : lit?.countIn
      ? `Pré-contagem ${lit.beat}`
      : lit
        ? `Tempo ${lit.beat}`
        : 'Tocando';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Diminuir 1 BPM"
          onClick={() => setBpm(bpm - 1)}
        >
          <Minus aria-hidden="true" />
        </Button>
        <label className="flex flex-1 flex-col items-center">
          <input
            type="number"
            inputMode="numeric"
            min={30}
            max={300}
            value={bpm}
            aria-label="Andamento em BPM"
            onChange={(e) => setBpm(Number(e.target.value))}
            className="h-14 w-28 rounded-lg border bg-card text-center text-3xl font-bold tabular-nums"
          />
          <span className="mt-1 text-[0.8125rem] text-muted-foreground">BPM</span>
        </label>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Aumentar 1 BPM"
          onClick={() => setBpm(bpm + 1)}
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={tap}>
          <Hand aria-hidden="true" />
          Toque no ritmo
        </Button>
        {audioBpm !== null && audioBpm !== bpm && (
          <Button type="button" variant="outline" onClick={() => setBpm(audioBpm)}>
            Usar {audioBpm} BPM do áudio
          </Button>
        )}
      </div>

      <div
        role="status"
        aria-label={status}
        className={cn(
          'flex h-16 items-center justify-center gap-3 rounded-[1rem] border',
          lit ? 'bg-foreground text-background' : 'bg-raised',
        )}
      >
        {Array.from({ length: beatsPerBar }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={cn(
              'flex size-8 items-center justify-center rounded-full border text-sm font-semibold tabular-nums',
              lit && !lit.countIn && lit.beat === i + 1
                ? 'border-background bg-background text-foreground'
                : 'border-current',
            )}
          >
            {i + 1}
          </span>
        ))}
      </div>
      <p className="text-[0.8125rem] text-muted-foreground" aria-hidden="true">
        {status}
      </p>

      <div className="grid grid-cols-2 gap-3">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-semibold">Tempos por compasso</legend>
          <div className="flex gap-1">
            {BEATS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={beatsPerBar === n}
                onClick={() => setBeatsPerBar(n)}
                className={cn(
                  'h-11 flex-1 rounded-lg border text-sm font-semibold',
                  beatsPerBar === n ? 'bg-foreground text-background' : 'bg-card',
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-semibold">Pré-contagem</legend>
          <div className="flex gap-1">
            {Array.from({ length: MAX_COUNT_IN + 1 }, (_, n) => (
              <button
                key={n}
                type="button"
                aria-pressed={countIn === n}
                aria-label={n === 0 ? 'Sem pré-contagem' : `Pré-contagem de ${n} tempos`}
                onClick={() => setCountIn(n)}
                className={cn(
                  'h-11 flex-1 rounded-lg border text-sm font-semibold',
                  countIn === n ? 'bg-foreground text-background' : 'bg-card',
                )}
              >
                {n === 0 ? '—' : n}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {running ? (
        <Button type="button" variant="outline" size="lg" onClick={stop}>
          <Square aria-hidden="true" />
          Parar metrônomo
        </Button>
      ) : (
        <Button type="button" size="lg" onClick={() => void start()}>
          <Play aria-hidden="true" />
          Iniciar metrônomo
        </Button>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
