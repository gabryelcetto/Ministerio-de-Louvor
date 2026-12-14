import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Modo culto: "‹ Anterior · 2 de 5 · Próxima ›". Os destinos vêm prontos (com o tom do dia). */
export function SongSequenceNav({
  index,
  total,
  prevHref,
  nextHref,
  onGo,
}: {
  index: number;
  total: number;
  prevHref: string | null;
  nextHref: string | null;
  onGo: (href: string) => void;
}) {
  return (
    <nav
      aria-label="Sequência do repertório"
      className="mx-auto mb-3 flex max-w-3xl items-center justify-between gap-2"
    >
      <Button
        type="button"
        variant="outline"
        disabled={!prevHref}
        onClick={() => prevHref && onGo(prevHref)}
      >
        <ChevronLeft aria-hidden="true" />
        Anterior
      </Button>
      <span className="text-caption text-muted-foreground">
        {index + 1} de {total}
      </span>
      <Button
        type="button"
        variant="outline"
        disabled={!nextHref}
        onClick={() => nextHref && onGo(nextHref)}
      >
        Próxima
        <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  );
}
