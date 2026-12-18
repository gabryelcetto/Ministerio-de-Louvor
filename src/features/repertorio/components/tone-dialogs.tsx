import { useId, useState } from 'react';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { FormError } from '@/components/common/form-error';
import { useSongAudio } from '@/features/audio';
import { Button } from '@/components/ui/button';
import { guessKey, parseKey } from '@/lib/chords';
import { useSaveOriginalKey } from '../my-key';
import { CAPO_MAX } from '../tone/capo';
import { KeyOptions, selectClass } from './song-data-fields';

/** "A cifra parece estar em G, mas o tom original é F. Em que tom a cifra está escrita?" */
export function BaseKeyDialog({
  guess,
  original,
  onPick,
  onCancel,
}: {
  guess: string;
  original: string;
  onPick: (key: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<'guess' | 'original' | 'other'>('guess');
  const [other, setOther] = useState(guess);
  const key = choice === 'guess' ? guess : choice === 'original' ? original : other;
  const option = (value: typeof choice, label: string) => (
    <label className="flex min-h-11 items-center gap-2 text-foreground">
      <input
        type="radio"
        name={id}
        checked={choice === value}
        onChange={() => setChoice(value)}
        className="size-5 accent-[var(--ds-accent)]"
      />
      {label}
    </label>
  );
  return (
    <ConfirmDialog
      open
      title="Em que tom a cifra está escrita?"
      confirmLabel="Confirmar"
      onConfirm={() => onPick(key)}
      onCancel={onCancel}
    >
      <p>
        A cifra parece estar em {guess}, mas o tom original é {original}.
      </p>
      <fieldset className="flex flex-col">
        <legend className="sr-only">Tom da cifra</legend>
        {option('guess', guess)}
        {option('original', original)}
        {option('other', 'Outro')}
      </fieldset>
      {choice === 'other' && (
        <select
          aria-label="Outro tom"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          className={selectClass}
        >
          <KeyOptions />
        </select>
      )}
    </ConfirmDialog>
  );
}

/** "Tom não definido · Definir": sugere pelo que a cifra ou o áudio mostram (songs.manage). */
export function DefineKeyDialog({
  songId,
  chords,
  onClose,
}: {
  songId: string;
  chords: string | null;
  onClose: () => void;
}) {
  const id = useId();
  const audio = useSongAudio();
  const fromChords = chords ? guessKey(chords) : null;
  const fromAudio = audio?.audioKeySource ? audio.audioKey : null;
  const suggestion = [fromChords, fromAudio].find((k) => k && parseKey(k)) ?? null;
  const [value, setValue] = useState(suggestion ?? 'C');
  const save = useSaveOriginalKey(songId);
  return (
    <ConfirmDialog
      open
      title="Definir o tom da música"
      confirmLabel="Salvar tom original"
      busy={save.isPending}
      onConfirm={() => save.mutate(value, { onSuccess: onClose })}
      onCancel={onClose}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="font-medium text-foreground">
          Tom original
        </label>
        <select
          id={id}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={selectClass}
        >
          <KeyOptions />
        </select>
        {suggestion && (
          <p>
            Sugerido pel{fromChords === suggestion ? 'a cifra' : 'o áudio'}: {suggestion}.
          </p>
        )}
        <FormError error={save.error} fallback="Não foi possível salvar o tom." />
      </div>
    </ConfirmDialog>
  );
}

/** Capotraste: só muda as formas desenhadas; guardado no aparelho. */
export function CapoDialog({
  capo,
  onSuggest,
  onApply,
  onClose,
}: {
  capo: number;
  onSuggest: () => number;
  onApply: (capo: number) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState(capo);
  return (
    <ConfirmDialog
      open
      title="Capotraste"
      confirmLabel="Aplicar"
      onConfirm={() => {
        onApply(value);
        onClose();
      }}
      onCancel={onClose}
    >
      <div className="flex flex-col gap-3">
        <p>A cifra passa a mostrar as formas; o som continua no mesmo tom.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={id} className="flex flex-col gap-1.5 font-medium text-foreground">
            Casa do capotraste
            <select
              id={id}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              className={selectClass}
            >
              {Array.from({ length: CAPO_MAX + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Sem capotraste' : `${n}ª casa`}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" variant="outline" onClick={() => setValue(onSuggest())}>
            Sugerir
          </Button>
        </div>
      </div>
    </ConfirmDialog>
  );
}
