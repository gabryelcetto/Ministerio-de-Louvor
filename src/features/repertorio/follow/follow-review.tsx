import { useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/common/form-error';
import {
  clampOffsetMs,
  COARSE_STEP_S,
  FINE_STEP_S,
  formatMarkTime,
  marksFromTimes,
  setFingerprint,
  shiftTime,
  type Mark,
} from '@/lib/follow-timing';
import type { MediaClock } from './clock';
import type { FollowSheet } from './follow-lines';
import type { MarkedTimes } from './follow-marking';

const sign = (n: number) => (n > 0 ? '+' : '−');
const label = (n: number) => `${sign(n)}${String(Math.abs(n)).replace('.', ',')} s`;

/**
 * Revisão dos tempos: ajuste fino de cada linha (±0,1 / ±0,5 s), ajuste global (adianta ou
 * atrasa tudo) e salvar. Marcas sem linha igual na letra atual (órfãs) ficam à parte e só saem
 * se a pessoa pedir.
 */
export function FollowReview({
  sheet,
  clock,
  initialTimes,
  initialOffsetMs,
  initialOrphans,
  saving,
  error,
  onSave,
  onCancel,
  onDirty,
}: {
  sheet: FollowSheet;
  clock: MediaClock;
  initialTimes: MarkedTimes;
  initialOffsetMs: number;
  initialOrphans: Mark[];
  saving: boolean;
  error: unknown;
  onSave: (input: { marks: Mark[]; offsetMs: number; chordsFp: string }) => void;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [times, setTimes] = useState<MarkedTimes>(initialTimes);
  const [offsetMs, setOffsetMs] = useState(initialOffsetMs);
  const [orphans, setOrphans] = useState<Mark[]>(initialOrphans);

  const change = (apply: () => void) => {
    apply();
    onDirty(true);
  };
  const shift = (sung: number, delta: number) =>
    change(() =>
      setTimes((prev) => prev.map((t, i) => (i === sung && t !== null ? shiftTime(t, delta) : t))),
    );
  const setHere = (sung: number) =>
    change(() =>
      setTimes((prev) =>
        prev.map((t, i) => (i === sung ? Math.round(clock.currentTime() * 10) / 10 : t)),
      ),
    );
  const playFrom = (sung: number) => {
    const t = times[sung];
    clock.seek((t ?? 0) + offsetMs / 1000);
    void clock.play();
  };
  const missing = times.filter((t) => t === null).length;

  const save = () => {
    const marks = [...marksFromTimes(sheet.fps, times), ...orphans].sort(
      (a, b) => a.line - b.line || a.t - b.t,
    );
    onSave({ marks, offsetMs: clampOffsetMs(offsetMs), chordsFp: setFingerprint(sheet.fps) });
  };

  const sungLines = sheet.lines.filter((l) => l.sung !== null);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="follow-review">
      <div className="flex flex-col gap-2 border-b bg-card px-4 py-3">
        <h2 className="text-base font-bold">Revisar tempos</h2>
        <p className="text-sm text-muted-foreground">
          Toque em ▶ para ouvir a partir da linha e ajuste o que ficou cedo ou tarde.
          {missing > 0 && ` ${missing} linha(s) sem tempo — elas ficam sem destaque.`}
        </p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ajuste geral">
          <span className="text-sm font-semibold">Ajuste geral</span>
          {[-COARSE_STEP_S, -FINE_STEP_S, FINE_STEP_S, COARSE_STEP_S].map((delta) => (
            <Button
              key={delta}
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Ajuste geral ${label(delta)}`}
              onClick={() =>
                change(() => setOffsetMs((prev) => clampOffsetMs(prev + delta * 1000)))
              }
            >
              {label(delta)}
            </Button>
          ))}
          <span className="text-sm tabular-nums" aria-live="polite">
            {offsetMs === 0
              ? 'sem ajuste'
              : `${offsetMs > 0 ? '+' : '−'}${(Math.abs(offsetMs) / 1000).toFixed(1).replace('.', ',')} s`}
          </span>
        </div>
      </div>

      <ol className="min-h-0 flex-1 list-none overflow-y-auto px-3 py-3">
        {sungLines.map((line) => {
          const sung = line.sung!;
          const t = times[sung] ?? null;
          return (
            <li key={line.key} className="flex flex-col gap-1 border-b py-2" data-sung={sung}>
              <p className="text-sm">{line.text}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Tocar a partir da linha ${sung + 1}`}
                  disabled={t === null}
                  onClick={() => playFrom(sung)}
                >
                  <Play aria-hidden="true" />
                </Button>
                {t === null ? (
                  <>
                    <span className="text-sm text-muted-foreground">sem tempo</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => setHere(sung)}>
                      Definir agora
                    </Button>
                  </>
                ) : (
                  <>
                    {[-COARSE_STEP_S, -FINE_STEP_S].map((delta) => (
                      <Button
                        key={delta}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Linha ${sung + 1} ${label(delta)}`}
                        onClick={() => shift(sung, delta)}
                      >
                        {label(delta)}
                      </Button>
                    ))}
                    <span
                      className="min-w-14 text-center text-sm font-semibold tabular-nums"
                      data-testid={`tempo-${sung}`}
                    >
                      {formatMarkTime(t)}
                    </span>
                    {[FINE_STEP_S, COARSE_STEP_S].map((delta) => (
                      <Button
                        key={delta}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Linha ${sung + 1} ${label(delta)}`}
                        onClick={() => shift(sung, delta)}
                      >
                        {label(delta)}
                      </Button>
                    ))}
                  </>
                )}
              </div>
            </li>
          );
        })}
        {orphans.length > 0 && (
          <li className="mt-4 rounded-lg border border-accent bg-accent p-3 text-sm">
            <p className="font-semibold">
              {orphans.length} marca(s) sem linha correspondente na letra atual
            </p>
            <p className="mt-1">
              A letra mudou depois de marcar. Elas continuam guardadas; remova se não servem mais.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => change(() => setOrphans([]))}
            >
              Remover estas marcas
            </Button>
          </li>
        )}
      </ol>

      <div className="flex flex-col gap-2 border-t bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <FormError error={error} />
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            Descartar
          </Button>
          <Button type="button" className="flex-1" needsNetwork disabled={saving} onClick={save}>
            {saving ? 'Salvando…' : 'Salvar tempos'}
          </Button>
        </div>
      </div>
    </div>
  );
}
