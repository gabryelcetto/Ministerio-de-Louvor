import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { SONG_PAGE_TABS, type SongPageTab } from '@/lib/reading-prefs';
import { cn } from '@/lib/utils';

const LABELS: Record<SongPageTab, string> = {
  cifra: 'Cifra',
  letra: 'Letra',
  ouvir: 'Ouvir',
  detalhes: 'Detalhes',
};

/**
 * Abas da tela da música: Cifra | Letra | Ouvir | Detalhes (abas acessíveis: ←/→ trocam, Home e
 * End vão às pontas). Só o painel da aba aberta tem conteúdo; `keepMounted` mantém montado (e
 * escondido) o de uma aba que está sendo editada, para não perder o que foi digitado ao trocar.
 */
export function SongTabs({
  tab,
  onChange,
  panels,
  above,
  keepMounted = [],
}: {
  tab: SongPageTab;
  onChange: (tab: SongPageTab) => void;
  panels: Record<SongPageTab, ReactNode>;
  /** Entre as abas e o painel (o player aberto fica aqui, visível em qualquer aba). */
  above?: ReactNode;
  keepMounted?: readonly SongPageTab[];
}) {
  const baseId = useId();
  const refs = useRef<Partial<Record<SongPageTab, HTMLButtonElement | null>>>({});

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = SONG_PAGE_TABS.length - 1;
    const at = SONG_PAGE_TABS.indexOf(tab);
    const next =
      event.key === 'ArrowRight'
        ? (at + 1) % SONG_PAGE_TABS.length
        : event.key === 'ArrowLeft'
          ? (at + last) % SONG_PAGE_TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    const target = SONG_PAGE_TABS[next]!;
    onChange(target);
    refs.current[target]?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        data-tour="musica-abas"
        aria-label="Conteúdo da música"
        onKeyDown={onKeyDown}
        className="grid grid-cols-4 gap-1 rounded-[0.875rem] border bg-card p-1"
      >
        {SONG_PAGE_TABS.map((value) => {
          const selected = tab === value;
          const isListen = value === 'ouvir';
          return (
            <button
              key={value}
              ref={(el) => {
                refs.current[value] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${value}`}
              data-tour={isListen ? 'musica-ouvir' : undefined}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(value)}
              className={cn(
                'min-h-11 min-w-0 rounded-[0.625rem] px-1 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'bg-chip text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {LABELS[value]}
            </button>
          );
        })}
      </div>
      {above}
      {SONG_PAGE_TABS.map((value) => (
        <div
          key={value}
          role="tabpanel"
          id={`${baseId}-panel-${value}`}
          aria-labelledby={`${baseId}-tab-${value}`}
          hidden={tab !== value}
          tabIndex={0}
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {(tab === value || keepMounted.includes(value)) && panels[value]}
        </div>
      ))}
    </div>
  );
}
