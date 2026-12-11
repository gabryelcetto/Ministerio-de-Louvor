import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { checkNewLink, linkPlatform, MAX_SONG_LINKS, PLATFORM_NAME } from '@/lib/song-links';

/**
 * Lista de links "onde ouvir" com a plataforma, remover e adicionar (até 5). Não é um <form>: é
 * usada também dentro do formulário da nova música (Enter adiciona o link, não envia a música).
 */
export function SongLinksField({
  links,
  draft,
  onDraft,
  onAdd,
  onRemove,
  busy = false,
  needsNetwork = false,
}: {
  links: { key: string; url: string }[];
  /** Texto do campo (de quem usa, para não se perder ao salvar). */
  draft: string;
  onDraft: (value: string) => void;
  onAdd: (url: string) => void;
  onRemove: (key: string) => void;
  busy?: boolean;
  /** Grava direto no banco: os botões desligam sem internet. */
  needsNetwork?: boolean;
}) {
  const id = useId();
  const [error, setError] = useState('');
  const full = links.length >= MAX_SONG_LINKS;

  const add = () => {
    const result = checkNewLink(
      draft,
      links.map((l) => l.url),
    );
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError('');
    onAdd(result.url);
  };

  return (
    <div className="flex flex-col gap-3">
      {links.length > 0 && (
        <ul aria-label="Links da música" className="flex flex-col divide-y divide-line">
          {links.map(({ key, url }) => {
            const platform = PLATFORM_NAME[linkPlatform(url)];
            return (
              <li key={key} className="flex items-center gap-2 py-1">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{platform}</span>
                  <span className="truncate text-caption text-muted-foreground">{url}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  className="size-11 shrink-0"
                  disabled={busy}
                  needsNetwork={needsNetwork}
                  onClick={() => onRemove(key)}
                >
                  <Trash2 aria-hidden="true" />
                  <span className="sr-only">
                    Remover link do {platform}: {url}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {full ? (
        <p className="text-caption text-muted-foreground">
          Máximo de {MAX_SONG_LINKS} links por música.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id}>Adicionar link</Label>
          <div className="flex gap-2">
            <Input
              id={id}
              inputMode="url"
              autoComplete="off"
              placeholder="https://"
              className="h-11 min-w-0 flex-1 text-base"
              value={draft}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-erro` : undefined}
              onChange={(e) => {
                setError('');
                onDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                add();
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy || !draft.trim()}
              needsNetwork={needsNetwork}
              onClick={add}
            >
              Adicionar
            </Button>
          </div>
          {error && (
            <p id={`${id}-erro`} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
