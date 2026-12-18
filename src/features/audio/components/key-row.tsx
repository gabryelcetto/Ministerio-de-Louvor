import { Check, Loader2, Music } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { allKeys } from '@/lib/chords';
import { HIGH_CONFIDENCE } from '@/lib/audio/key-detect';
import { friendlyError } from '@/lib/errors';
import type { MediaItem } from '../api';

/** Tom e BPM de um áudio de referência: selo, "Parece estar em…", "Descobrir tom". */
export function KeyRow({
  item,
  canWrite,
  analyzing,
  disabled,
  error,
  onDiscover,
  onSet,
}: {
  item: MediaItem;
  /** Dono do áudio ou songs.manage (o banco confere de novo). */
  canWrite: boolean;
  analyzing: boolean;
  /** Outra análise em andamento: um por vez. */
  disabled: boolean;
  error?: string;
  onDiscover: () => void;
  onSet: (key: string) => Promise<unknown>;
}) {
  const selectId = useId();
  const [correcting, setCorrecting] = useState(false);
  const [choice, setChoice] = useState(item.detectedKey ?? 'C');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);

  const save = async (key: string) => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSet(key);
      setCorrecting(false);
    } catch (e) {
      setSaveError(e);
    } finally {
      setSaving(false);
    }
  };

  const key = item.detectedKey;
  const sure = item.keySource === 'manual' || (item.keyConfidence ?? 0) >= HIGH_CONFIDENCE;

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {analyzing && (
          <p role="status" className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            Analisando tom…
          </p>
        )}
        {!analyzing && key && sure && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[0.8125rem] font-semibold">
            <Music aria-hidden="true" className="size-3.5 text-chord" />
            {item.keySource === 'manual' ? `Tom ${key} confirmado` : `Tom ${key} detectado`}
          </span>
        )}
        {!analyzing && key && !sure && (
          <>
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[0.8125rem] font-semibold">
              <Music aria-hidden="true" className="size-3.5 text-chord" />
              Parece estar em {key}
            </span>
            {canWrite && !correcting && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void save(key)}
                >
                  <Check aria-hidden="true" />
                  Confirmar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-corrigir-tom={item.id}
                  onClick={() => setCorrecting(true)}
                >
                  Corrigir
                </Button>
              </>
            )}
          </>
        )}
        {!analyzing && key && sure && canWrite && !correcting && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            data-corrigir-tom={item.id}
            onClick={() => setCorrecting(true)}
          >
            Corrigir
          </Button>
        )}
        {!analyzing && !key && canWrite && !correcting && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            data-corrigir-tom={item.id}
            onClick={() => setCorrecting(true)}
          >
            Informar o tom
          </Button>
        )}
        {!analyzing && !key && canWrite && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            needsNetwork
            disabled={disabled}
            onClick={onDiscover}
            title={disabled ? 'Espere a análise em andamento terminar' : undefined}
          >
            <Music aria-hidden="true" />
            Descobrir tom
          </Button>
        )}
        {item.bpm ? (
          <span className="text-[0.8125rem] text-muted-foreground">{item.bpm} BPM</span>
        ) : null}
      </div>
      {correcting && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={selectId} className="font-medium">
            Tom do áudio
          </label>
          <select
            id={selectId}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
            className="h-11 rounded-lg border bg-card px-3"
          >
            {[...allKeys(false), ...allKeys(true)].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <Button type="button" size="sm" disabled={saving} onClick={() => void save(choice)}>
            Salvar tom
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setCorrecting(false)}>
            Cancelar
          </Button>
        </div>
      )}
      {error && !analyzing && (
        <p role="status" className="text-muted-foreground">
          {error}
        </p>
      )}
      {saveError ? (
        <p role="alert" className="text-destructive">
          {friendlyError(saveError, 'Não foi possível salvar o tom.')}
        </p>
      ) : null}
    </div>
  );
}
