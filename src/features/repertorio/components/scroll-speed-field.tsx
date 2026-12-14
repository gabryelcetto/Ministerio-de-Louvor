import { useId, useState } from 'react';
import { SCROLL_SPEEDS } from '@/lib/auto-scroll';
import { readScrollSpeed, saveScrollSpeed } from '@/lib/reading-prefs';
import { cn } from '@/lib/utils';

/** Velocidade do botão "Rolar" do dock (3 opções, guardada neste aparelho). */
export function ScrollSpeedField() {
  const name = useId();
  const [speed, setSpeed] = useState(() => readScrollSpeed());
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-sm font-semibold">Velocidade da rolagem</legend>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-chip p-1">
        {SCROLL_SPEEDS.map(({ id, label }) => (
          <label
            key={id}
            className={cn(
              'flex min-h-11 cursor-pointer items-center justify-center rounded-md text-sm font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
              speed === id ? 'bg-card shadow-sm' : 'text-muted-foreground',
            )}
          >
            <input
              type="radio"
              name={name}
              value={id}
              checked={speed === id}
              onChange={() => {
                setSpeed(id);
                saveScrollSpeed(id);
              }}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
      <p className="text-caption text-muted-foreground">
        Vale para o botão “Rolar” de baixo. Tocar na tela ou rolar com o dedo para a rolagem.
      </p>
    </fieldset>
  );
}
