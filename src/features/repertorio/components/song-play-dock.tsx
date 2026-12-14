import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useId, type ReactNode, type RefObject } from 'react';
import { SongAudioBar, useSongAudio } from '@/features/audio';
import { TEXT_SIZES, type TextSizeIndex } from '@/lib/reading-prefs';
import {
  formatSemitones,
  keyOptions,
  normalizeSemitones,
  semitonesTo,
  transposeLegend,
} from '../song-key';
import { AutoScroll } from './auto-scroll';

/**
 * Dock fixo embaixo do modo tocar, no máximo 2 linhas no celular:
 * 1) reprodução do áudio de referência (se houver) + "Rolar";
 * 2) [−] [tom atual + legenda] [+] [Oficial] [Aa].
 */
export function SongPlayDock({
  baseKey,
  semitones,
  shownKey,
  officialKey,
  officialSemitones,
  onChange,
  size,
  onSize,
  endRef,
}: {
  baseKey: string | null;
  semitones: number;
  shownKey: string | null;
  officialKey: string | null;
  officialSemitones: number;
  onChange: (semitones: number) => void;
  size: TextSizeIndex;
  onSize: () => void;
  /** Fim da letra/cifra, onde a rolagem automática para. */
  endRef: RefObject<HTMLElement | null>;
}) {
  const selectId = useId();
  const audio = useSongAudio();
  const hasAudio = Boolean(audio?.selected?.url);
  const isOfficial = Boolean(officialKey) && semitones === officialSemitones;
  const legend = transposeLegend(
    normalizeSemitones(semitones - officialSemitones),
    !audio?.selected ? 'none' : audio.follow ? 'follow' : 'manual',
  );

  return (
    <div
      role="region"
      aria-label="Controles da música"
      data-dock
      className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 border-t bg-card px-3 pt-2 pb-2 md:bottom-0 md:left-60 md:pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        <div className="flex items-center gap-2">
          <SongAudioBar />
          <AutoScroll endRef={endRef} fill={!hasAudio} />
        </div>
        <div
          role="toolbar"
          aria-label="Tom"
          data-tour="musica-tom"
          className="flex items-center gap-1.5"
        >
          <DockButton label="Descer meio tom" onClick={() => onChange(semitones - 1)}>
            <Minus aria-hidden="true" className="size-5" />
          </DockButton>

          <div className="flex min-w-0 flex-1 flex-col items-center leading-tight">
            {baseKey ? (
              <>
                <label htmlFor={selectId} className="sr-only">
                  Tom
                </label>
                <select
                  id={selectId}
                  value={shownKey ?? ''}
                  onChange={(e) => onChange(semitonesTo(baseKey, e.target.value))}
                  className="h-9 appearance-none rounded-lg bg-transparent px-2 text-center text-2xl font-extrabold text-chord focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {keyOptions(baseKey).map((key) => (
                    <option key={key} value={key}>
                      {key}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <span className="text-2xl font-extrabold text-chord" aria-live="polite">
                <span className="sr-only">Transposição: </span>
                {formatSemitones(semitones)}
              </span>
            )}
            <span className="max-w-full truncate text-caption text-muted-foreground">
              {officialKey ? legend : 'sem tom oficial definido'}
            </span>
          </div>

          <DockButton label="Subir meio tom" onClick={() => onChange(semitones + 1)}>
            <Plus aria-hidden="true" className="size-5" />
          </DockButton>
          <button
            type="button"
            onClick={() => onChange(officialSemitones)}
            disabled={!officialKey || isOfficial}
            title={
              officialKey ? `Voltar ao tom oficial (${officialKey})` : 'Sem tom oficial definido'
            }
            className="flex h-11 items-center gap-1 rounded-lg bg-chip px-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            Oficial
          </button>
          <button
            type="button"
            onClick={onSize}
            title="Tamanho da letra"
            data-tour="musica-tamanho"
            className="flex size-11 items-center justify-center rounded-lg bg-chip font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span aria-hidden="true">Aa</span>
            <span className="sr-only">Tamanho da letra: {TEXT_SIZES[size].label}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function DockButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  );
}
