import { ExternalLink, Music, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { Link } from 'react-router';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { parseMedia } from '@/lib/media-embed';
import { linkPlatform } from '@/lib/song-links';
import { cn } from '@/lib/utils';
import { thumbUrl } from '../../../../supabase/functions/_shared/youtube-links.ts';
import { useSongSearch, type SongListItem } from '../api';
import { RepertoireLink } from './repertoire-link';
import {
  cleanSongTitle,
  LOOKUP_DEBOUNCE_MS,
  LOOKUP_MIN_CHARS,
  LOOKUP_UNAVAILABLE,
  lookupErrorMessage,
  LYRICS_LOOKUP_ENABLED,
  pastedLink,
  songLength,
  toSearchResult,
  useLinkGuess,
  useLyricsLookup,
  useVideoSearch,
  youtubeSearchUrl,
  type SongSearchResult,
} from '../song-lookup';

const SAVED_LIMIT = 3;
const NOT_YOUTUBE = 'Esse link não é do YouTube. Digite o nome da música.';

/**
 * Primeiro campo da "Nova música": nome da música ou link do YouTube. Mostra o que já está no
 * repertório e, ao tocar em "Buscar", os vídeos do YouTube; escolher um preenche título, artista e
 * vídeo e procura a letra. Só preenche o formulário: nada é salvo daqui, e a letra só entra no campo
 * quando a pessoa confirma.
 */
export function SongLookupBox({
  lyrics,
  video,
  onVideo,
  onChoose,
  onGuess,
  onUseLyrics,
  inputRef,
}: {
  /** O que já está em "Letra" (para confirmar antes de substituir). */
  lyrics: string;
  /** Vídeo escolhido para a música ('' = nenhum). */
  video: string;
  onVideo: (url: string) => void;
  /** Escolheu um resultado da busca. */
  onChoose: (song: SongSearchResult) => void;
  /** Título e artista lidos de um link colado (não troca o que a pessoa já digitou). */
  onGuess: (title: string, artist: string) => void;
  onUseLyrics: (lyrics: string) => void;
  /** Para devolver o foco à caixa de busca (depois de "Salvar e adicionar outra"). */
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [typed, setTyped] = useState('');
  const [debounced, setDebounced] = useState('');
  // O que foi mandado buscar no YouTube (só muda no botão ou no Enter: cada busca gasta cota).
  const [asked, setAsked] = useState('');
  const [selected, setSelected] = useState<SongSearchResult | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(typed.trim()), LOOKUP_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  // Ao escolher, a lista some: o foco vai para o aviso (senão volta ao topo da página).
  useEffect(() => {
    if (selected) statusRef.current?.focus();
  }, [selected]);

  const link = pastedLink(debounced);
  const youtubeLink = link && linkPlatform(link.lookup) === 'youtube' ? link : null;
  const guess = useLinkGuess(youtubeLink?.lookup ?? '');
  const guessed = guess.data && 'titleGuess' in guess.data ? guess.data : null;
  const unreadable = Boolean(youtubeLink && guess.data && 'unreadable' in guess.data);

  // Link colado: o título e o artista lidos entram no formulário uma vez.
  const applied = useRef('');
  useEffect(() => {
    if (!guessed || !youtubeLink || applied.current === youtubeLink.lookup) return;
    applied.current = youtubeLink.lookup;
    onGuess(guessed.titleGuess, guessed.artistGuess);
  }, [guessed, youtubeLink, onGuess]);

  const savedQuery = link ? (guessed?.titleGuess ?? '') : debounced;
  const searchSaved = selected === null && savedQuery.length >= LOOKUP_MIN_CHARS;
  const saved = useSongSearch(savedQuery, null, searchSaved);
  const savedSongs = searchSaved ? (saved.data ?? []).slice(0, SAVED_LIMIT) : [];

  const search = useVideoSearch(selected === null ? asked : '');
  const videos = search.data?.youtube ?? [];
  const results = asked && selected === null ? videos.map(toSearchResult) : [];
  const unavailable = search.data && search.data.youtube === null ? search.data.reason : null;

  const change = (value: string) => {
    setTyped(value);
    setSelected(null);
    setAsked('');
    const pasted = pastedLink(value);
    // Link do YouTube colado já fica guardado como o vídeo da música.
    if (pasted && linkPlatform(pasted.lookup) === 'youtube') onVideo(pasted.lookup);
  };

  const ask = () => {
    const value = typed.trim();
    setDebounced(value);
    setSelected(null);
    if (!pastedLink(value)) setAsked(value);
  };

  const choose = (song: SongSearchResult) => {
    const chosen = { ...song, title: cleanSongTitle(song.title) };
    setSelected(chosen);
    onChoose(chosen);
  };

  const describe = (): { text: string; error?: boolean } => {
    if (selected) {
      return { text: `Preenchido: ${selected.title} — ${selected.artist}. Confira abaixo.` };
    }
    if (link) {
      if (!youtubeLink) return { text: NOT_YOUTUBE };
      // Sem internet o TanStack Query nem tenta (fica "pausado").
      if (guess.isError) return { text: lookupErrorMessage(guess.error), error: true };
      if (guess.fetchStatus === 'paused') return { text: LOOKUP_UNAVAILABLE, error: true };
      if (!guess.data) return { text: 'Lendo o link…' };
      if (unreadable) return { text: 'Não consegui ler esse vídeo. Escreva o título abaixo.' };
      return { text: 'Vídeo guardado. Confira o título abaixo.' };
    }
    if (!debounced) return { text: '' };
    if (debounced.length < LOOKUP_MIN_CHARS) {
      return { text: `Digite pelo menos ${LOOKUP_MIN_CHARS} letras.` };
    }
    if (!asked) return { text: 'Toque em “Buscar” para procurar no YouTube.' };
    if (search.isError) return { text: lookupErrorMessage(search.error), error: true };
    if (search.fetchStatus === 'paused') return { text: LOOKUP_UNAVAILABLE, error: true };
    if (unavailable === 'quota') {
      return {
        text: 'O limite de buscas de hoje acabou. Procure no YouTube, copie o link e cole aqui.',
      };
    }
    if (unavailable) {
      return {
        text: 'A busca dentro do app ainda não está ativada. Procure no YouTube, copie o link e cole aqui.',
      };
    }
    if (!search.data) return { text: 'Buscando no YouTube…' };
    if (results.length === 0) return { text: 'Nenhum vídeo encontrado.' };
    return { text: results.length === 1 ? '1 vídeo.' : `${results.length} vídeos.` };
  };
  const status = describe();
  const media = video ? parseMedia(video) : null;

  return (
    <section aria-label="Buscar a música" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-busca`}>Nome da música ou link do YouTube</Label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={`${id}-busca`}
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={typed}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                // Enter busca, sem enviar o formulário da música.
                if (e.key !== 'Enter') return;
                e.preventDefault();
                ask();
              }}
              className="h-12 pl-11 text-base"
            />
          </div>
          <Button
            type="button"
            className="h-12 shrink-0"
            needsNetwork
            disabled={typed.trim().length < LOOKUP_MIN_CHARS}
            onClick={ask}
          >
            Buscar
          </Button>
        </div>
      </div>

      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={cn(
          'text-sm focus-visible:outline-none empty:hidden',
          status.error ? 'font-semibold' : 'text-muted-foreground',
        )}
      >
        {status.text}
      </p>

      {!link && debounced.length >= LOOKUP_MIN_CHARS && !selected && (
        <Button asChild variant="outline" className="self-start">
          <a href={youtubeSearchUrl(debounced)} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            Procurar no YouTube
            <span className="sr-only">(abre em nova aba)</span>
          </a>
        </Button>
      )}

      {savedSongs.length > 0 && <SavedSongs label="Já no repertório" songs={savedSongs} />}

      {results.length > 0 && (
        <ul
          aria-label="Vídeos encontrados"
          className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border bg-card"
        >
          {results.map((song) => (
            <li key={song.url} className="flex items-center gap-1 pr-2">
              <button
                type="button"
                onClick={() => choose(song)}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <Cover url={song.coverUrl} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 text-sm font-semibold">{song.videoTitle}</span>
                  <span className="truncate text-caption text-muted-foreground">
                    {songLength(song.durationSec)} · {song.channel}
                  </span>
                </span>
              </button>
              <a
                href={song.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex size-11 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <ExternalLink aria-hidden="true" className="size-4" />
                <span className="sr-only">Assistir no YouTube: {song.videoTitle}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {media?.provider === 'youtube' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-2">
          <Cover url={thumbUrl(media.id)} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">Vídeo escolhido</span>
            <span className="truncate text-caption text-muted-foreground">{video}</span>
          </span>
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => onVideo('')}>
            Tirar vídeo
          </Button>
        </div>
      )}

      {selected && (
        <>
          <AlreadySaved title={selected.title} />
          {LYRICS_LOOKUP_ENABLED && (
            <LyricsSuggestion
              key={`${selected.title}|${selected.artist}`}
              song={selected}
              lyrics={lyrics}
              onUse={onUseLyrics}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 self-start"
            onClick={() => setSelected(null)}
          >
            Ver os resultados de novo
          </Button>
        </>
      )}

      <RepertoireLink />
    </section>
  );
}

function Cover({ url }: { url: string }) {
  if (!url) {
    return (
      <span className="flex aspect-video w-24 shrink-0 items-center justify-center rounded-md bg-chip">
        <Music aria-hidden="true" className="size-5 text-muted-foreground" />
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      width={96}
      height={54}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="aspect-video w-24 shrink-0 rounded-md bg-chip object-cover"
    />
  );
}

/** Músicas que já existem: abrir a que está salva em vez de criar outra. */
function SavedSongs({ label, songs }: { label: string; songs: SongListItem[] }) {
  return (
    <ul
      aria-label={label}
      className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border bg-card"
    >
      {songs.map((song) => (
        <li key={song.id}>
          <Link
            to={`/repertorio/${song.id}`}
            className="flex min-h-16 flex-col justify-center gap-0.5 px-3 py-2 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
          >
            <span className="truncate font-semibold">{song.title}</span>
            {song.artist && (
              <span className="truncate text-sm text-muted-foreground">{song.artist}</span>
            )}
            <span className="self-start rounded-md bg-brand-soft px-2 py-0.5 text-caption font-semibold text-brand-text">
              Já está no repertório
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Quem digitou "música + artista" não vê a salva na busca: confere de novo pelo título. */
function AlreadySaved({ title }: { title: string }) {
  const saved = useSongSearch(title, null, title.length >= LOOKUP_MIN_CHARS);
  const songs = title.length >= LOOKUP_MIN_CHARS ? (saved.data ?? []).slice(0, SAVED_LIMIT) : [];
  return songs.length > 0 ? <SavedSongs label="Confira antes de cadastrar" songs={songs} /> : null;
}

function LyricsSuggestion({
  song,
  lyrics: current,
  onUse,
}: {
  song: SongSearchResult;
  lyrics: string;
  onUse: (lyrics: string) => void;
}) {
  const id = useId();
  const lyrics = useLyricsLookup(song);
  const [outcome, setOutcome] = useState<'used' | 'dismissed' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const found = lyrics.data && lyrics.data.found ? lyrics.data.lyrics : null;
  const messageRef = useRef<HTMLParagraphElement>(null);
  // Os botões somem depois da escolha: o foco vai para o aviso.
  useEffect(() => {
    if (outcome) messageRef.current?.focus();
  }, [outcome]);

  const use = () => {
    if (!found) return;
    setConfirming(false);
    setOutcome('used');
    onUse(found);
  };

  let message = '';
  if (outcome === 'used') message = 'Letra colocada no campo “Letra”. Confira.';
  else if (outcome === 'dismissed') message = 'Letra não usada.';
  else if (lyrics.isError || lyrics.fetchStatus === 'paused') message = LOOKUP_UNAVAILABLE;
  else if (!lyrics.data) message = 'Procurando a letra…';
  else if (!found) message = 'Não achei a letra. Cole a letra ou a cifra abaixo.';

  return (
    <div className="flex flex-col gap-2">
      <p
        ref={messageRef}
        role="status"
        tabIndex={-1}
        className="text-sm focus-visible:outline-none"
      >
        {message}
      </p>
      {found && outcome === null && (
        <section
          aria-labelledby={`${id}-titulo`}
          className="flex flex-col gap-3 rounded-xl border bg-card p-4"
        >
          <h2 id={`${id}-titulo`} className="font-semibold">
            Letra encontrada — confira antes de usar
          </h2>
          <div
            role="region"
            aria-label="Letra encontrada"
            tabIndex={0}
            className="max-h-64 overflow-y-auto rounded-lg border p-3 text-sm break-words whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {found}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => (current.trim() ? setConfirming(true) : use())}>
              Usar esta letra
            </Button>
            <Button type="button" variant="outline" onClick={() => setOutcome('dismissed')}>
              Não usar
            </Button>
          </div>
        </section>
      )}
      <ConfirmDialog
        open={confirming}
        title="Substituir a letra?"
        confirmLabel="Substituir"
        cancelLabel="Manter o que está"
        onConfirm={use}
        onCancel={() => setConfirming(false)}
      >
        O que está no campo “Letra” será trocado pela letra encontrada. A cifra não muda.
      </ConfirmDialog>
    </div>
  );
}
