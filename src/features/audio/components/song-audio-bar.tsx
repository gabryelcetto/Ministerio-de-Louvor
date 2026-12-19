import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import { useEffect } from 'react';
import { formatDuration } from '@/lib/audio/limits';
import { mediaTitle } from '../api';
import { useSongAudio, type EngineInfo } from '../song-audio';
import { useAudioEngine } from '../use-audio-engine';

/**
 * Reprodução do áudio de referência no rodapé da tela da música (só quando a música tem áudio):
 * nome e tempo, barra de progresso e o Play de 64 px entre "voltar 5 s" e "avançar 5 s".
 * `compact` (faixa de tom aberta): só o Play de 44 px e o tempo, na mesma linha do tom.
 * O mesmo <audio> continua tocando ao alternar entre os dois modos.
 */
export function SongAudioBar({ compact = false }: { compact?: boolean }) {
  const state = useSongAudio();
  const selected = state?.selected;
  if (!state || !selected?.url) return null;
  const position = state.references.length - state.references.indexOf(selected);
  // key: trocar de áudio recomeça o motor (outro <audio>).
  return (
    <AudioBarInner
      key={selected.id}
      src={selected.url}
      label={mediaTitle('reference', selected.label, position)}
      id={selected.id}
      report={state.reportEngine}
      durationSeconds={selected.durationSeconds}
      speed={state.speed}
      pitch={state.pitch}
      compact={compact}
    />
  );
}

function AudioBarInner({
  id,
  report,
  src,
  label,
  durationSeconds,
  speed,
  pitch,
  compact,
}: {
  id: string;
  report: (info: EngineInfo) => void;
  src: string;
  label: string;
  durationSeconds: number | null;
  speed: number;
  pitch: number;
  compact: boolean;
}) {
  const {
    audioRef,
    audioProps,
    playing,
    time,
    total,
    engine,
    blocked,
    error,
    toggle,
    seekTo,
    seekBy,
  } = useAudioEngine({ speed, pitch, durationSeconds });
  useEffect(() => report({ id, engine, blocked }), [report, id, engine, blocked]);
  const size = compact ? 'size-11' : 'size-16';
  const clock = `${formatDuration(time)} / ${total ? formatDuration(total) : '—'}`;
  const playButton = (
    <button
      type="button"
      onClick={() => void toggle()}
      className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-brand text-brand-ink transition-transform duration-150 ease-out motion-safe:active:scale-[.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none`}
    >
      {playing ? (
        <Pause aria-hidden="true" className={compact ? 'size-5' : 'size-7'} />
      ) : (
        <Play
          aria-hidden="true"
          className={compact ? 'size-5 translate-x-px' : 'size-7 translate-x-px'}
        />
      )}
      <span className="sr-only">{playing ? `Pausar ${label}` : `Tocar ${label}`}</span>
    </button>
  );

  return (
    <div
      className="flex min-w-0 flex-col gap-1"
      data-testid="audio-player"
      data-engine={engine}
      data-pitch={pitch}
      data-speed={speed}
    >
      <audio ref={audioRef} src={src} {...audioProps} />
      {compact ? (
        <div className="flex items-center gap-2">
          {playButton}
          <span className="text-caption text-muted-foreground tabular-nums">{clock}</span>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-caption text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="shrink-0 font-mono tabular-nums">{clock}</span>
          </div>
          <input
            type="range"
            min={0}
            max={total || 0}
            step={1}
            value={Math.min(time, total || time)}
            disabled={!total}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label={`Posição em ${label}`}
            className="h-6 w-full cursor-pointer accent-[var(--ds-accent)]"
          />
          <div className="flex items-center justify-center gap-7">
            <button
              type="button"
              onClick={() => seekBy(-5)}
              className="flex size-12 items-center justify-center rounded-full transition-transform duration-150 ease-out motion-safe:active:scale-[.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <RotateCcw aria-hidden="true" className="size-6" />
              <span className="sr-only">Voltar 5 segundos</span>
            </button>
            {playButton}
            <button
              type="button"
              onClick={() => seekBy(5)}
              className="flex size-12 items-center justify-center rounded-full transition-transform duration-150 ease-out motion-safe:active:scale-[.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <RotateCw aria-hidden="true" className="size-6" />
              <span className="sr-only">Avançar 5 segundos</span>
            </button>
          </div>
        </>
      )}
      {/* Sem o motor de tom, quem avisa é a linha de estado (AudioToneStatus). */}
      {error && engine !== 'nativo' && (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
