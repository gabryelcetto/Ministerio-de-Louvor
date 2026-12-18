import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { initials } from '@/features/escalas';
import { useAvatarActions, useAvatarUrl } from '../api';
import { hint, Panel, Problem } from './parts';

/** Foto de perfil (ou as iniciais), reduzida no aparelho antes de enviar. */
export function AvatarCard({ userId, name }: { userId: string; name: string }) {
  const inputId = useId();
  const url = useAvatarUrl(userId);
  const { upload, remove } = useAvatarActions(userId);
  const busy = upload.isPending || remove.isPending;
  return (
    <Panel title="Foto">
      <div className="flex items-center gap-4">
        {url.data ? (
          <img src={url.data} alt="Sua foto" className="size-16 rounded-full object-cover" />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-16 items-center justify-center rounded-full bg-brand-soft text-xl font-bold text-brand-text"
          >
            {initials(name)}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={inputId}
            type="file"
            accept="image/*"
            disabled={busy}
            className="peer sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) upload.mutate(file);
            }}
          />
          <label
            htmlFor={inputId}
            className="flex h-11 cursor-pointer items-center rounded-lg border border-input px-4 text-sm font-medium peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
          >
            {busy ? 'Aguarde…' : url.data ? 'Trocar foto' : 'Escolher foto'}
          </label>
          {url.data && (
            <Button
              type="button"
              variant="ghost"
              needsNetwork
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              Remover
            </Button>
          )}
        </div>
      </div>
      <p className={hint}>A foto é cortada em quadrado e reduzida; a localização não vai junto.</p>
      <Problem error={upload.error ?? remove.error} />
    </Panel>
  );
}
