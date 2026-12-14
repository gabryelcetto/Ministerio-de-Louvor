import { useState } from 'react';
import { FormError } from '@/components/common/form-error';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { MAX_SONG_LINKS } from '@/lib/song-links';
import type { SongDetail } from '../api';
import { useAddSongLink, useRemoveSongLink } from '../song-links';
import { SongLinksField } from './song-links-field';

/** "Links de onde ouvir" (songs.manage): adiciona e remove na hora. */
export function SongLinksSection({
  songId,
  links,
}: {
  songId: string;
  links: SongDetail['links'];
}) {
  const [draft, setDraft] = useState('');
  const add = useAddSongLink(songId);
  const remove = useRemoveSongLink(songId);
  const once = useSingleFlight();

  return (
    <details className="rounded-xl border bg-card">
      <summary className="flex min-h-12 cursor-pointer items-center rounded-xl px-4 font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        Links de onde ouvir ({links.length} de {MAX_SONG_LINKS})
      </summary>
      <div className="flex flex-col gap-2 border-t p-4">
        <SongLinksField
          links={links.map((l) => ({ key: l.id, url: l.url }))}
          draft={draft}
          onDraft={setDraft}
          busy={add.isPending || remove.isPending}
          needsNetwork
          onAdd={(url) => {
            const position = Math.max(-1, ...links.map((l) => l.position)) + 1;
            void once(async () => {
              await add.mutateAsync({ url, position });
              setDraft('');
            }).catch(() => undefined); // o erro aparece pelo add.error
          }}
          onRemove={(id) => remove.mutate(id)}
        />
        <FormError error={add.error ?? remove.error} fallback="Não foi possível salvar o link." />
      </div>
    </details>
  );
}
