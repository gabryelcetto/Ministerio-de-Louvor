import { toSheetUnits } from '@/lib/chords';
import { cn } from '@/lib/utils';
import type { FollowLine, FollowSheet } from './follow-lines';

export type FollowView = 'cifra' | 'letra';

/** A letra (ou cifra) em linhas; a linha cantada agora recebe `data-active` e o destaque varre. */
export function FollowSheetView({
  sheet,
  view,
  fontPx,
  activeSung,
  cursorSung,
  timed,
  onTap,
  register,
}: {
  sheet: FollowSheet;
  view: FollowView;
  fontPx: number;
  /** Linha cantada agora (null = nenhuma). */
  activeSung: number | null;
  /** Marcando: a linha que vai receber o próximo tempo. */
  cursorSung?: number | null;
  /** Linhas cantadas com tempo (podem ser tocadas para pular até elas). */
  timed: ReadonlySet<number>;
  onTap?: (sung: number) => void;
  register?: (sung: number, el: HTMLElement | null) => void;
}) {
  return (
    <div
      className="font-sans leading-[1.35]"
      style={{ fontSize: `${fontPx}px` }}
      data-testid="follow-sheet"
    >
      {sheet.lines.map((line) => (
        <Row
          key={line.key}
          line={line}
          showChords={view === 'cifra' && sheet.hasChords}
          active={line.sung !== null && line.sung === activeSung}
          cursor={line.sung !== null && line.sung === cursorSung}
          past={line.sung !== null && activeSung !== null && line.sung < activeSung}
          tappable={line.sung !== null && timed.has(line.sung) && Boolean(onTap)}
          onTap={onTap}
          register={register}
        />
      ))}
    </div>
  );
}

function Row({
  line,
  showChords,
  active,
  cursor,
  past,
  tappable,
  onTap,
  register,
}: {
  line: FollowLine;
  showChords: boolean;
  active: boolean;
  cursor: boolean;
  past: boolean;
  tappable: boolean;
  onTap?: (sung: number) => void;
  register?: (sung: number, el: HTMLElement | null) => void;
}) {
  if (line.kind === 'blank') return <div className="h-4" aria-hidden="true" />;
  if (line.kind === 'label') return <p className="section-label mt-5 mb-1">{line.text}</p>;

  const units = toSheetUnits(line.segments);
  const hasChord = showChords && units.some((unit) => unit.chord);
  const content = units.map((unit, i) => (
    <span key={i} className="inline-flex max-w-full flex-col">
      {hasChord && (
        <span className="min-h-[1.25em] pr-1 text-[0.8em] font-extrabold whitespace-pre text-chord">
          {unit.chord ?? ' '}
        </span>
      )}
      <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
        {unit.text === '' && hasChord ? ' ' : unit.text}
      </span>
    </span>
  ));
  const className = cn(
    'follow-line flex w-full flex-wrap items-end rounded-md px-2 py-1 text-left',
    past && 'text-muted-foreground',
    cursor && 'follow-cursor',
  );
  const common = {
    className,
    'data-active': active ? 'true' : undefined,
    'aria-current': active ? ('true' as const) : undefined,
    ref: (el: HTMLElement | null) => {
      if (line.sung !== null) register?.(line.sung, el);
    },
  };
  if (tappable && line.sung !== null) {
    const sung = line.sung;
    return (
      <button type="button" {...common} onClick={() => onTap?.(sung)}>
        {content}
      </button>
    );
  }
  return <p {...common}>{content}</p>;
}
