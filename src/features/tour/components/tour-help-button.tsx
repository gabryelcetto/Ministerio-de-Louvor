import { CircleHelp } from 'lucide-react';
import { useLocation } from 'react-router';
import { tourForPath } from '@/lib/tour/routes';
import { useTourContext } from '../context';

const LABEL = 'Rever o tutorial desta tela';

/** "?" do cabeçalho. Não aparece em telas sem tutorial. */
export function TourHelpButton() {
  const context = useTourContext();
  const { pathname } = useLocation();
  const key = tourForPath(pathname);
  if (!context || !key) return null;
  return (
    <button
      type="button"
      onClick={() => context.request(key)}
      aria-label={LABEL}
      title={LABEL}
      className="flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CircleHelp aria-hidden="true" className="size-5" />
    </button>
  );
}
