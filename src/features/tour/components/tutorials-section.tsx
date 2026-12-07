import { RotateCcw } from 'lucide-react';
import { useId } from 'react';
import { useNavigate } from 'react-router';
import { FormError } from '@/components/common/form-error';
import { Button } from '@/components/ui/button';
import { TOUR_KEYS, type TourKey } from '@/lib/tour/types';
import { firstSongPath, useResetTours } from '../api';
import { useTourContext } from '../context';
import { TOURS } from '../tours';

/** Ajuda → Tutoriais: rever o de uma tela ou começar todos de novo. */
export function TutorialsSection() {
  const context = useTourContext();
  const navigate = useNavigate();
  const reset = useResetTours();
  const titleId = useId();
  if (!context) return null;

  const open = async (key: TourKey) => {
    const path = key === 'musica' ? await firstSongPath() : TOURS[key].path;
    context.request(key);
    await navigate(path);
  };
  const resetAll = () => reset.mutate(undefined, { onSuccess: () => void open('inicio') });

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-card-title">
          Tutoriais
        </h2>
        <p className="text-sm text-muted-foreground">Reveja o passo a passo de cada tela.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TOUR_KEYS.map((key) => (
          <Button key={key} type="button" variant="outline" onClick={() => void open(key)}>
            <span className="sr-only">Rever o tutorial: </span>
            {TOURS[key].label}
          </Button>
        ))}
      </div>
      <Button
        type="button"
        needsNetwork
        variant="secondary"
        className="self-start"
        disabled={reset.isPending}
        onClick={resetAll}
      >
        <RotateCcw aria-hidden="true" />
        Rever todos
      </Button>
      <FormError error={reset.error} />
    </section>
  );
}
