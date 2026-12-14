import { Music } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { parseMedia } from '@/lib/media-embed';
import { checkNewLink, MAX_SONG_LINKS } from '@/lib/song-links';
import type {
  LinksInput,
  LinksResponse,
  YoutubeSuggestion,
} from '../../../../supabase/functions/_shared/youtube-links.ts';
import { lookupErrorMessage, songLength, useLinkSuggestions } from '../song-lookup';

const THUMB_HOST = 'https://i.ytimg.com/';
const MIN_TITLE = 2;

const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;

const sameInput = (a: LinksInput | null, b: LinksInput) =>
  a !== null && a.title === b.title && a.artist === b.artist && a.durationSec === b.durationSec;

/** Vídeos do YouTube que já estão na lista (qualquer formato de link: watch, youtu.be, shorts…). */
function addedVideoIds(links: readonly string[]): Set<string> {
  const ids = new Set<string>();
  for (const url of links) {
    const media = parseMedia(url);
    if (media?.provider === 'youtube') ids.add(media.id);
  }
  return ids;
}

/**
 * "Sugestões": até 3 vídeos do YouTube parecidos com a música (a busca roda no servidor, com cache e
 * limite por pessoa). Só busca quando a pessoa toca no botão — cada busca nova gasta cota — e NUNCA
 * adiciona sozinho: o "Adicionar" segue o mesmo caminho do campo de link (`onAdd`).
 */
export function LinkSuggestions({
  title,
  artist,
  durationSec,
  links,
  onAdd,
  busy = false,
  needsNetwork = false,
}: {
  title: string;
  artist: string;
  durationSec?: number | undefined;
  /** Links que a música já tem (ou tem no formulário). */
  links: readonly string[];
  onAdd: (url: string) => void;
  busy?: boolean;
  /** Grava direto no banco: os botões de adicionar desligam sem internet. */
  needsNetwork?: boolean;
}) {
  const current: LinksInput = { title: title.trim(), artist: artist.trim(), durationSec };
  const [asked, setAsked] = useState<LinksInput | null>(null);
  const [error, setError] = useState('');
  const search = useLinkSuggestions(asked);
  const added = addedVideoIds(links);
  const full = links.length >= MAX_SONG_LINKS;
  const canAsk = current.title.length >= MIN_TITLE;

  const ask = () => {
    setError('');
    if (sameInput(asked, current)) void search.refetch();
    else setAsked(current);
  };

  const add = (videoId: string) => {
    const result = checkNewLink(watchUrl(videoId), links);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError('');
    onAdd(result.url);
  };

  const askLabel = asked ? 'Buscar de novo' : 'Sugerir links do YouTube';

  return (
    <section aria-label="Sugestões do YouTube" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Sugestões</h3>
      {!asked && (
        <p className="text-caption text-muted-foreground">
          Procura no YouTube vídeos parecidos com esta música. Você escolhe o que adicionar.
        </p>
      )}
      {(!sameInput(asked, current) || search.isError) && (
        <Button
          type="button"
          variant="outline"
          className="h-11 self-start"
          disabled={!canAsk}
          needsNetwork
          onClick={ask}
        >
          {search.isError ? 'Tentar de novo' : askLabel}
        </Button>
      )}

      {search.isFetching && (
        <p role="status" className="text-sm text-muted-foreground">
          Buscando sugestões…
        </p>
      )}
      {search.isError && !search.isFetching && (
        <p role="alert" className="text-sm text-destructive">
          {lookupErrorMessage(search.error)}
        </p>
      )}
      {search.data && !search.isFetching && (
        <Results
          data={search.data}
          added={added}
          full={full}
          busy={busy}
          needsNetwork={needsNetwork}
          error={error}
          onAdd={add}
        />
      )}
    </section>
  );
}

function Results({
  data,
  added,
  full,
  busy,
  needsNetwork,
  error,
  onAdd,
}: {
  data: LinksResponse;
  added: ReadonlySet<string>;
  full: boolean;
  busy: boolean;
  needsNetwork: boolean;
  error: string;
  onAdd: (videoId: string) => void;
}) {
  if (data.youtube === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {data.reason === 'quota'
          ? 'O limite de sugestões de hoje acabou. Use os botões de busca abaixo ou tente amanhã.'
          : 'As sugestões do YouTube ainda não foram ativadas neste app. Use os botões de busca abaixo.'}
      </p>
    );
  }
  if (data.youtube.length === 0) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Nenhuma sugestão encontrada. Use os botões de busca abaixo.
      </p>
    );
  }
  return (
    <>
      <ul aria-label="Vídeos sugeridos" className="flex flex-col gap-2">
        {data.youtube.map((video) => (
          <Card
            key={video.videoId}
            video={video}
            added={added.has(video.videoId)}
            full={full}
            busy={busy}
            needsNetwork={needsNetwork}
            onAdd={() => onAdd(video.videoId)}
          />
        ))}
      </ul>
      {full && (
        <p className="text-caption text-muted-foreground">
          Máximo de {MAX_SONG_LINKS} links por música: remova um para adicionar outro.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

function Card({
  video,
  added,
  full,
  busy,
  needsNetwork,
  onAdd,
}: {
  video: YoutubeSuggestion;
  added: boolean;
  full: boolean;
  busy: boolean;
  needsNetwork: boolean;
  onAdd: () => void;
}) {
  const thumb = video.thumbUrl.startsWith(THUMB_HOST) ? video.thumbUrl : '';
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-2">
      {thumb ? (
        <img
          src={thumb}
          alt=""
          width={96}
          height={54}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="aspect-video w-24 shrink-0 rounded-md bg-chip object-cover"
        />
      ) : (
        <span className="flex aspect-video w-24 shrink-0 items-center justify-center rounded-md bg-chip">
          <Music aria-hidden="true" className="size-5 text-muted-foreground" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {video.bestMatch && (
          <span className="self-start rounded-full bg-chip px-2 py-0.5 text-caption font-semibold">
            Mais parecida
          </span>
        )}
        <span className="line-clamp-2 text-sm font-semibold">{video.title}</span>
        <span className="truncate text-caption text-muted-foreground">
          {video.channel} · {songLength(video.durationSec)}
        </span>
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 shrink-0"
        disabled={added || full || busy}
        needsNetwork={needsNetwork}
        onClick={onAdd}
        aria-label={`${added ? 'Já adicionado' : 'Adicionar'}: ${video.title}`}
      >
        {added ? 'Já adicionado' : 'Adicionar'}
      </Button>
    </li>
  );
}
