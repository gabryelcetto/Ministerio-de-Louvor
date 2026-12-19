import { Music, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { Link } from 'react-router';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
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
  useLinkGuess,
  useLyricsLookup,
  useNameSearch,
  type SongSearchResult,
} from '../song-lookup';

const SAVED_LIMIT = 3;

/**
 * Primeiro campo da "Nova música": nome da música ou link. Mostra o que já está no repertório,
 * depois as sugestões; escolher uma preenche título e artista e procura a letra. Só preenche o
 * formulário: nada é salvo daqui, e a letra só entra no campo quando a pessoa confirma.
 */
export function SongLookupBox({
  lyrics,
  formQuery,
  linkNote,
  onSearchEdit,
  onChoose,
  onUseLyrics,
  onManual,
  onVideoQuery,
  inputRef,
}: {
  /** O que já está em "Letra" (para confirmar antes de substituir). */
  lyrics: string;
  /** "Título artista" do formulário, para o atalho do YouTube quando a caixa não diz o nome. */
  formQuery: string;
  /** Aviso sobre o link que a escolha guardou. */
  linkNote: string;
  /** A caixa mudou: o link colado nela (ou `null`) e se ficou vazia. */
  onSearchEdit: (pasted: string | null, emptied: boolean) => void;
  /** `deezerUrl` vem vazio quando há um link colado na caixa. */
  onChoose: (song: {
    title: string;
    artist: string;
    deezerUrl: string;
    /** Em segundos (0 = o Deezer não informou). */
    durationSec: number;
  }) => void;
  onUseLyrics: (lyrics: string) => void;
  /** "Cadastrar manualmente": o texto que deve ir para o título (pode ser vazio). */
  onManual: (title: string) => void;
  /**
   * O que procurar em "Procurar no YouTube" (bloco "Onde ouvir"): a música escolhida, ou o que
   * está sendo buscado, ou o título + artista do formulário. Vazio = nada para procurar.
   */
  onVideoQuery: (query: string) => void;
  /** Para devolver o foco à caixa de busca (depois de "Salvar e adicionar outra"). */
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [typed, setTyped] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<SongSearchResult | null>(null);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(typed.trim()), LOOKUP_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  // Ao escolher, a lista some: o foco vai para o aviso (senão volta ao topo da página).
  useEffect(() => {
    if (selected) statusRef.current?.focus();
  }, [selected]);

  const link = pastedLink(debounced);
  const guess = useLinkGuess(link?.lookup ?? '');
  const guessed = link && guess.data && 'titleGuess' in guess.data ? guess.data : null;
  const unreadable = Boolean(link && guess.data && 'unreadable' in guess.data);
  const query = link
    ? [guessed?.titleGuess, guessed?.artistGuess].filter(Boolean).join(' ')
    : debounced;
  const savedQuery = link ? (guessed?.titleGuess ?? '') : debounced;
  const active = !manual && selected === null && debounced !== '';

  const search = useNameSearch(active ? query : '', link ? savedQuery : '');
  const saved = useSongSearch(savedQuery, null, active && savedQuery.length >= LOOKUP_MIN_CHARS);
  const savedSongs =
    active && savedQuery.length >= LOOKUP_MIN_CHARS ? (saved.data ?? []).slice(0, SAVED_LIMIT) : [];
  const suggestions = active && query.length >= LOOKUP_MIN_CHARS ? (search.data ?? []) : [];

  const change = (value: string) => {
    setTyped(value);
    setSelected(null);
    setManual(false);
    onSearchEdit(pastedLink(value)?.raw ?? null, !value.trim());
  };

  const choose = (song: SongSearchResult) => {
    const title = cleanSongTitle(song.title);
    setSelected(song);
    // "?? ''": uma função ainda não republicada não devolve deezerUrl.
    const deezerUrl = link ? '' : (song.deezerUrl ?? '');
    onChoose({
      title,
      artist: song.artist,
      deezerUrl,
      durationSec: song.durationSec ?? 0,
    });
  };

  const goManual = () => {
    const value = typed.trim();
    setManual(true);
    setSelected(null);
    onManual(pastedLink(value) ? (guessed?.titleGuess ?? '') : value);
  };

  const describe = (): { text: string; error?: boolean } => {
    if (selected) {
      return {
        text: `Preenchido: ${cleanSongTitle(selected.title)} — ${selected.artist}. Confira abaixo. ${linkNote}`,
      };
    }
    if (!active) return { text: '' };
    // Sem internet o TanStack Query nem tenta (fica "pausado").
    if (guess.isError) return { text: lookupErrorMessage(guess.error), error: true };
    if (link && guess.fetchStatus === 'paused') return { text: LOOKUP_UNAVAILABLE, error: true };
    if (link && !guess.data) return { text: 'Lendo o link…' };
    if (unreadable) return { text: 'Não consegui ler esse link. Digite o nome da música.' };
    if (query.length < LOOKUP_MIN_CHARS) {
      return { text: `Digite pelo menos ${LOOKUP_MIN_CHARS} letras.` };
    }
    if (search.isError) return { text: lookupErrorMessage(search.error), error: true };
    if (search.fetchStatus === 'paused') return { text: LOOKUP_UNAVAILABLE, error: true };
    if (!search.data) return { text: 'Buscando…' };
    return { text: summary(savedSongs.length, suggestions.length) };
  };
  const status = describe();
  const chosen = selected ? `${cleanSongTitle(selected.title)} ${selected.artist}` : '';
  const videoQuery = chosen || (active ? query : '') || formQuery;
  useEffect(() => onVideoQuery(videoQuery), [videoQuery, onVideoQuery]);

  return (
    <section aria-label="Buscar a música" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-busca`}>Digite o nome da música ou cole um link</Label>
        <div className="relative">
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
            aria-describedby={`${id}-dica`}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              // Enter busca na hora, sem enviar o formulário da música.
              if (e.key !== 'Enter') return;
              e.preventDefault();
              setDebounced(typed.trim());
            }}
            className="h-12 pl-11 text-base"
          />
        </div>
        <p id={`${id}-dica`} className="text-caption text-muted-foreground">
          O link (YouTube, Spotify ou Deezer) é opcional: descobre o nome e entra em “Onde ouvir”.
        </p>
      </div>

      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={cn(
          'text-sm focus-visible:outline-none',
          status.error ? 'font-semibold' : 'text-muted-foreground',
        )}
      >
        {status.text}
      </p>

      {savedSongs.length > 0 && <SavedSongs label="Já no repertório" songs={savedSongs} />}

      {suggestions.length > 0 && (
        <ul
          aria-label="Sugestões"
          className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border bg-card"
        >
          {suggestions.map((song, index) => (
            <li key={`${index}-${song.title}`}>
              <button
                type="button"
                onClick={() => choose(song)}
                className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <Cover url={song.coverUrl} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{song.title}</span>
                  <span className="truncate text-sm text-muted-foreground">{song.artist}</span>
                </span>
                {song.durationSec > 0 && (
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {songLength(song.durationSec)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <>
          <AlreadySaved title={cleanSongTitle(selected.title)} />
          {LYRICS_LOOKUP_ENABLED && (
            <LyricsSuggestion
              key={`${selected.title}|${selected.artist}|${selected.durationSec}`}
              song={selected}
              lyrics={lyrics}
              onUse={onUseLyrics}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setSelected(null)}
          >
            Ver os resultados de novo
          </Button>
        </>
      )}

      <Button type="button" variant="outline" className="self-start" onClick={goManual}>
        Não achei, cadastrar manualmente
      </Button>
      <RepertoireLink />
    </section>
  );
}

function summary(saved: number, suggestions: number): string {
  const parts = [];
  if (saved > 0) parts.push(`${saved} já no repertório`);
  if (suggestions > 0) {
    parts.push(suggestions === 1 ? '1 sugestão' : `${suggestions} sugestões`);
  }
  return parts.length > 0 ? `${parts.join(' e ')}.` : 'Nenhuma música encontrada.';
}

function Cover({ url }: { url: string }) {
  if (!url) {
    return (
      <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-chip">
        <Music aria-hidden="true" className="size-5 text-muted-foreground" />
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="size-12 shrink-0 rounded-md"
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
