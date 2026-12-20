import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  clampSpeed,
  formatSpeed,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
  YOUTUBE_SPEEDS,
} from '@/lib/audio/semitones';

const PRESETS = [0.5, 0.75, 1, 1.25];

/** Passo anterior ou seguinte dentro de uma lista fixa de velocidades. */
function neighbor(steps: readonly number[], speed: number, direction: 1 | -1): number {
  const next =
    direction === 1
      ? steps.find((s) => s > speed + 0.001)
      : [...steps].reverse().find((s) => s < speed - 0.001);
  return next ?? speed;
}

/**
 * Velocidade: − e +, barra para arrastar e atalhos. O tom não muda. `videoOnly`: só o vídeo do
 * YouTube está tocando, que aceita apenas passos de 25%.
 */
export function SpeedControl({
  speed,
  onChange,
  videoOnly = false,
}: {
  speed: number;
  onChange: (speed: number) => void;
  videoOnly?: boolean;
}) {
  const move = (direction: 1 | -1) =>
    onChange(
      videoOnly
        ? neighbor(YOUTUBE_SPEEDS, speed, direction)
        : clampSpeed(speed + direction * SPEED_STEP),
    );
  return (
    <div role="group" aria-label="Velocidade" className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          disabled={speed <= SPEED_MIN}
          onClick={() => move(-1)}
          aria-label="Diminuir velocidade"
        >
          <Minus aria-hidden="true" />
        </Button>
        <input
          type="range"
          min={SPEED_MIN}
          max={SPEED_MAX}
          step={videoOnly ? 0.25 : SPEED_STEP}
          value={speed}
          onChange={(e) => onChange(clampSpeed(Number(e.target.value)))}
          aria-label="Ajustar velocidade"
          aria-valuetext={formatSpeed(speed)}
          className="h-11 min-w-0 flex-1 cursor-pointer accent-[var(--ds-accent)]"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          disabled={speed >= SPEED_MAX}
          onClick={() => move(1)}
          aria-label="Aumentar velocidade"
        >
          <Plus aria-hidden="true" />
        </Button>
        <output
          aria-label="Velocidade atual"
          className="w-14 shrink-0 text-right font-mono text-sm font-bold tabular-nums"
        >
          {formatSpeed(speed)}
        </output>
      </div>
      <div className="flex gap-1">
        {PRESETS.map((preset) => (
          <Button
            key={preset}
            type="button"
            variant={Math.abs(speed - preset) < 0.001 ? 'default' : 'ghost'}
            className="h-11 flex-1 px-1"
            aria-pressed={Math.abs(speed - preset) < 0.001}
            onClick={() => onChange(preset)}
          >
            {formatSpeed(preset)}
          </Button>
        ))}
      </div>
      {videoOnly && (
        <p className="text-caption text-muted-foreground">
          O vídeo do YouTube só muda em passos de 25%.
        </p>
      )}
    </div>
  );
}
