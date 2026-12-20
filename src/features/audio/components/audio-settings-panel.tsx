import { Minus, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  clampSpeed,
  formatSemitoneShift,
  formatSpeed,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
} from '@/lib/audio/semitones';
import { FINE_MAX, type SongAudioState } from '../song-audio';

/**
 * Ajustes do áudio que está no dock: velocidade (50–100%, sem mudar o tom), o tom em que a
 * gravação está e um ajuste fino. O tom em que ele TOCA é o da música, escolhido no rodapé.
 */
export function AudioSettingsPanel({
  state,
  canCorrect = false,
}: {
  state: SongAudioState;
  /** Dono do áudio ou songs.manage (o banco confere). */
  canCorrect?: boolean;
}) {
  const id = useId();
  const [fineOpen, setFineOpen] = useState(state.fine !== 0);
  // Abre a correção na linha do próprio áudio, logo acima.
  const correct = () => {
    const button = document.querySelector<HTMLButtonElement>(
      `[data-corrigir-tom="${state.selected?.id}"]`,
    );
    button?.scrollIntoView?.({ block: 'center' });
    button?.focus();
    button?.click();
  };
  return (
    <section
      aria-labelledby={`${id}-titulo`}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <h3 id={`${id}-titulo`} className="section-label">
        Ajustes do áudio
      </h3>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">Velocidade</legend>
        <span className="w-24 text-sm font-semibold" id={`${id}-vel`}>
          Velocidade
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => state.setSpeed(clampSpeed(state.speed - SPEED_STEP))}
          disabled={state.speed <= SPEED_MIN}
          aria-label="Diminuir velocidade"
        >
          <Minus aria-hidden="true" />
        </Button>
        <output
          aria-labelledby={`${id}-vel`}
          aria-live="polite"
          className="w-14 text-center text-lg font-bold tabular-nums"
        >
          {formatSpeed(state.speed)}
        </output>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => state.setSpeed(clampSpeed(state.speed + SPEED_STEP))}
          disabled={state.speed >= SPEED_MAX}
          aria-label="Aumentar velocidade"
        >
          <Plus aria-hidden="true" />
        </Button>
        {[0.5, 0.75, 1, 1.25].map((preset) => (
          <Button
            key={preset}
            type="button"
            variant={state.speed === preset ? 'default' : 'ghost'}
            onClick={() => state.setSpeed(preset)}
            aria-pressed={state.speed === preset}
          >
            {formatSpeed(preset)}
          </Button>
        ))}
      </fieldset>

      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <span className="font-semibold">
          {state.audioKey
            ? `Tom do áudio: ${state.audioKey} (${
                state.audioKeySource === 'cifra' ? 'o da cifra' : state.audioKeySource
              })`
            : 'Tom do áudio: desconhecido'}
        </span>
        {canCorrect && (
          <Button type="button" variant="link" className="h-11 px-1" onClick={correct}>
            {state.audioKey ? 'Corrigir' : 'Definir'}
          </Button>
        )}
      </p>

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="ghost"
          className="self-start"
          aria-expanded={fineOpen}
          onClick={() => setFineOpen(!fineOpen)}
        >
          Ajuste fino{state.fine ? ` (${formatSemitoneShift(state.fine)})` : ''}
        </Button>
        {fineOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={state.fine <= -FINE_MAX}
              onClick={() => state.setFine(state.fine - 1)}
              aria-label="Descer meio tom no ajuste fino"
            >
              <Minus aria-hidden="true" />
            </Button>
            <output
              aria-label="Ajuste fino"
              aria-live="polite"
              className="w-14 text-center text-lg font-bold tabular-nums"
            >
              {formatSemitoneShift(state.fine)}
            </output>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={state.fine >= FINE_MAX}
              onClick={() => state.setFine(state.fine + 1)}
              aria-label="Subir meio tom no ajuste fino"
            >
              <Plus aria-hidden="true" />
            </Button>
            <span className="text-[0.8125rem] text-muted-foreground">
              Para gravação levemente desafinada.
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
