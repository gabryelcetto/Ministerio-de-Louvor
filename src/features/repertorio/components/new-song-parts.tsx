import { Music } from 'lucide-react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Bloco numerado da "Nova música": "① Qual música?", "② Letra e cifra", "③ Onde ouvir". */
export function Step({
  number,
  title,
  headingId,
  children,
}: {
  number: number;
  title: string;
  headingId: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="flex items-center gap-2.5 text-lg font-bold">
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-brand-ink"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export type SheetTab = 'letra' | 'cifra';
const SHEET_TABS: { value: SheetTab; label: string; panelName: string }[] = [
  { value: 'letra', label: 'Letra', panelName: 'Letra da música' },
  { value: 'cifra', label: 'Cifra', panelName: 'Cifra da música' },
];

/**
 * Abas "Letra | Cifra" do bloco 2. As duas áreas ficam sempre montadas (a inativa só escondida),
 * então nada que foi digitado se perde ao trocar de aba. Um ponto marca a aba que já tem texto.
 */
export function SheetTabs({
  tab,
  onChange,
  filled,
  panels,
}: {
  tab: SheetTab;
  onChange: (tab: SheetTab) => void;
  filled: Record<SheetTab, boolean>;
  panels: Record<SheetTab, ReactNode>;
}) {
  const baseId = useId();
  const refs = useRef<Partial<Record<SheetTab, HTMLButtonElement | null>>>({});

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next: SheetTab = tab === 'letra' ? 'cifra' : 'letra';
    onChange(next);
    refs.current[next]?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        role="tablist"
        aria-label="Letra ou cifra"
        onKeyDown={onKeyDown}
        className="grid grid-cols-2 rounded-xl bg-chip p-1"
      >
        {SHEET_TABS.map(({ value, label }) => {
          const selected = tab === value;
          return (
            <button
              key={value}
              ref={(el) => {
                refs.current[value] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${value}`}
              aria-selected={selected}
              aria-controls={`${baseId}-painel-${value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(value)}
              className={cn(
                'flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-bold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                selected ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
              {filled[value] && (
                <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
              )}
            </button>
          );
        })}
      </div>
      {SHEET_TABS.map(({ value, panelName }) => (
        <div
          key={value}
          role="tabpanel"
          id={`${baseId}-painel-${value}`}
          // Nome próprio (e não o da aba): o campo de dentro já se chama "Letra" / "Cifra (acordes)".
          aria-label={panelName}
          hidden={tab !== value}
          className="flex flex-col gap-2"
        >
          {panels[value]}
        </div>
      ))}
    </div>
  );
}

/** Barra fixa de baixo da "Nova música": acima da barra de navegação do celular, com a área segura. */
export function NewSongActionBar({
  busy,
  disabled,
  onSaveAndAddAnother,
}: {
  busy: boolean;
  disabled: boolean;
  onSaveAndAddAnother: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Salvar"
      className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 border-t bg-card px-4 py-3 md:bottom-0 md:left-60 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto grid max-w-[45rem] grid-cols-2 gap-2">
        <Button type="submit" size="lg" className="px-3" disabled={disabled}>
          <Music aria-hidden="true" />
          {busy ? 'Salvando…' : 'Salvar música'}
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          needsNetwork
          className="h-auto min-h-12 px-3 py-1.5 text-sm leading-tight whitespace-normal"
          disabled={disabled}
          onClick={onSaveAndAddAnother}
        >
          Salvar e adicionar outra
        </Button>
      </div>
    </div>
  );
}
