import {
  ArchiveRestore,
  CalendarDays,
  Headphones,
  Music,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  Video,
  VolumeX,
  Activity,
} from 'lucide-react';
import { FavoriteToggle } from './favorite-toggle';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePermission } from '@/features/auth';
import { cn } from '@/lib/utils';
import { useSetSongArchived } from '../song-data';
import { relativeAgo } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import {
  useArchivedSongs,
  useFavorites,
  useSongCategories,
  useSongListExtras,
  useSongSearch,
  useSongStats,
  useSongsWithAudio,
  type SongListExtras,
  type SongListItem,
} from '../api';
import {
  applyFilter,
  FILTER_LABEL,
  ORDER_LABEL,
  parseFilter,
  parseOrder,
  sortSongs,
  type SongFilter,
  type SongOrder,
  type SongStat,
} from '../song-list';
import { LABELS } from '@/lib/messages';
import { DeleteSongDialog } from './delete-song-dialog';
import { DeletedSongNotice, type DeletedSong } from './deleted-song-notice';

/** Espera o usuário parar de digitar antes de consultar o banco. */
function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Repertório: busca sem acento (search_songs) + filtro por categoria. Estado na URL. */
export function SongsPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  // Vindo da tela da música apagada. Lido uma vez: gravar a busca na URL descarta o state.
  const [deleted, setDeleted] = useState<DeletedSong | null>(
    () => (location.state as { deletedSong?: DeletedSong } | null)?.deletedSong ?? null,
  );
  const [toDelete, setToDelete] = useState<SongListItem | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const category = params.get('categoria');
  const [text, setText] = useState(params.get('busca') ?? '');
  const query = useDebounced(text);

  // Guarda a busca na URL (voltar da música mantém a lista como estava).
  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (query.trim()) next.set('busca', query.trim());
        else next.delete('busca');
        return next;
      },
      { replace: true },
    );
  }, [query, setParams]);

  const setParam = (name: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  const setCategory = (value: string | null) => setParam('categoria', value);

  const canAdd = usePermission('songs.manage');
  const canArchive = usePermission('songs.delete');
  const order = parseOrder(params.get('ordem'));
  const filter = parseFilter(params.get('filtro'), canArchive);
  const archivedView = filter === 'arquivadas';

  const search = useSongSearch(query, category);
  const archived = useArchivedSongs(query, archivedView);
  const songs = archivedView ? archived : search;
  const categories = useSongCategories();
  const withAudio = useSongsWithAudio();
  const favorites = useFavorites();
  const stats = useSongStats();
  const extras = useSongListExtras();
  const shown = songs.data
    ? sortSongs(
        applyFilter(songs.data, filter, {
          withAudio: withAudio.data,
          favorites: favorites.data,
          nextService: extras.data?.nextService?.songIds,
        }),
        order,
        stats.data,
      )
    : [];
  // "Próximo culto" é um chip da fileira principal; aqui ficam os demais filtros.
  const filterOptions: SongFilter[] = canArchive
    ? ['audio', 'sem-audio', 'favoritas', 'arquivadas']
    : ['audio', 'sem-audio', 'favoritas'];
  const nextCount = extras.data?.nextService?.songIds.size ?? 0;
  // Contagem do repertório inteiro: com busca ou categoria ela confundiria.
  const audioCount =
    !archivedView && !query.trim() && !category && withAudio.data && search.data?.length
      ? `${search.data.filter((s) => withAudio.data.has(s.id)).length} de ${search.data.length} músicas com áudio`
      : null;

  return (
    <section className="mx-auto flex max-w-[45rem] flex-col gap-4 pb-16 md:pb-0">
      <div className="-order-2 flex items-center justify-between gap-3">
        <h1 className="text-screen-title">Repertório</h1>
        {canAdd && (
          <Button asChild size="lg" className="rounded-full">
            <Link to="/repertorio/nova" data-tour="repertorio-nova" aria-label="Nova música">
              <Plus aria-hidden="true" />
              Nova
            </Link>
          </Button>
        )}
      </div>

      {!archivedView && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <p className="text-sm font-semibold empty:hidden">{audioCount}</p>
          <Button asChild variant="link" className="h-11 px-0">
            <Link to="/repertorio/enviar-audios">
              <Upload aria-hidden="true" />
              Enviar vários áudios
            </Link>
          </Button>
        </div>
      )}

      {deleted && <DeletedSongNotice deleted={deleted} onDismiss={() => setDeleted(null)} />}
      {/* Fora da lista: continua montado quando a música sai dela. */}
      {toDelete && (
        <DeleteSongDialog
          key={toDelete.id}
          songId={toDelete.id}
          title={toDelete.title}
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onDeleted={({ leftover }) => {
            setDeleteOpen(false);
            setDeleted({ title: toDelete.title, leftover });
          }}
        />
      )}

      <div data-tour="repertorio-filtros" className="flex flex-wrap items-center gap-2">
        <label className="flex max-w-full items-center gap-2 text-sm font-semibold whitespace-nowrap">
          Ordenar por
          <select
            value={order}
            onChange={(e) => setParam('ordem', e.target.value === 'az' ? null : e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-lg border bg-card px-3 text-sm font-normal"
          >
            {(Object.keys(ORDER_LABEL) as SongOrder[]).map((o) => (
              <option key={o} value={o}>
                {ORDER_LABEL[o]}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Mostrar só" className="flex flex-wrap gap-2">
          {filterOptions.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setParam('filtro', filter === value ? null : value)}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                filter === value
                  ? 'border-foreground bg-foreground font-semibold text-background'
                  : 'bg-card text-foreground hover:bg-muted',
              )}
            >
              {value === 'audio' && <Headphones aria-hidden="true" className="size-4" />}
              {value === 'favoritas' && <Star aria-hidden="true" className="size-4" />}
              {FILTER_LABEL[value]}
            </button>
          ))}
        </div>
      </div>

      {!archivedView && (
        // Rolagem horizontal: os chips não quebram linha no celular.
        <div
          role="group"
          aria-label="Filtrar por categoria"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0"
        >
          <FilterChip
            active={!category && filter !== 'proximo'}
            onClick={() => {
              setCategory(null);
              if (filter === 'proximo') setParam('filtro', null);
            }}
          >
            Todas
          </FilterChip>
          {nextCount > 0 && (
            <FilterChip
              active={filter === 'proximo'}
              onClick={() => setParam('filtro', filter === 'proximo' ? null : 'proximo')}
            >
              Próximo culto
            </FilterChip>
          )}
          {(categories.data ?? []).map((value) => (
            <FilterChip key={value} active={category === value} onClick={() => setCategory(value)}>
              {value}
            </FilterChip>
          ))}
        </div>
      )}

      {songs.isPending ? (
        <ListSkeleton />
      ) : songs.isError ? (
        <ErrorState onRetry={() => void songs.refetch()} />
      ) : shown.length === 0 ? (
        <div data-tour="repertorio-lista">
          <EmptyState>
            {archivedView
              ? 'Nenhuma música arquivada.'
              : query.trim() || category || filter
                ? 'Nenhuma música encontrada com esses filtros.'
                : 'Nenhuma música cadastrada ainda.'}
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="text-caption text-muted-foreground" aria-live="polite">
            {shown.length === 1 ? '1 música' : `${shown.length} músicas`}
            {archivedView ? (shown.length === 1 ? ' arquivada' : ' arquivadas') : ''}
          </p>
          <ul
            aria-label="Músicas"
            className={cn('flex flex-col gap-2', songs.isPlaceholderData && 'opacity-60')}
          >
            {shown.map((song, index) => (
              <li
                key={song.id}
                data-tour={index === 0 ? 'repertorio-lista' : undefined}
                // Entrada em sequência (40 ms por cartão) só nos 8 primeiros.
                className={index < 8 ? 'enter-seq' : undefined}
                style={index < 8 ? ({ '--i': index } as React.CSSProperties) : undefined}
              >
                {archivedView ? (
                  <ArchivedRow
                    song={song}
                    onDelete={() => {
                      setDeleted(null);
                      setToDelete(song);
                      setDeleteOpen(true);
                    }}
                  />
                ) : (
                  <SongListRow
                    song={song}
                    hasAudio={withAudio.data?.has(song.id) ?? false}
                    audioKnown={withAudio.data !== undefined}
                    bpm={withAudio.data?.get(song.id) ?? null}
                    favorite={favorites.data?.has(song.id) ?? false}
                    stat={stats.data?.get(song.id)}
                    extras={extras.data}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div
        data-tour="repertorio-busca"
        className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 md:static md:inset-auto md:-order-1"
      >
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          inputMode="search"
          aria-label="Buscar música"
          placeholder="Buscar música ou artista"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-12 rounded-full bg-raised pl-11 text-base"
        />
      </div>
    </section>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'border-foreground bg-foreground font-semibold text-background'
          : 'bg-card text-foreground hover:bg-muted',
      )}
    >
      {children}
    </button>
  );
}

/** Esqueleto da lista: mesmos cartões, sem texto (o leitor de tela ouve "Carregando"). */
function ListSkeleton() {
  return (
    <div
      role="status"
      data-loading
      aria-label="Carregando músicas…"
      className="flex flex-col gap-2"
    >
      <span className="sr-only">Carregando músicas…</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex items-center gap-3 rounded-[1.25rem] border bg-card p-3"
        >
          <div className="skeleton size-14 rounded-[0.5rem]" />
          <div className="flex flex-1 flex-col gap-2">
            <div className="skeleton h-4 w-3/5 rounded-md" />
            <div className="skeleton h-3.5 w-2/5 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SongListRow({
  song,
  hasAudio,
  audioKnown,
  bpm,
  favorite,
  stat,
  extras,
}: {
  song: SongListItem;
  hasAudio: boolean;
  audioKnown: boolean;
  bpm: number | null;
  favorite: boolean;
  stat: SongStat | undefined;
  extras: SongListExtras | undefined;
}) {
  const key = song.official_key ?? song.original_key;
  const played = stat?.lastPlayedAt ? `tocada ${relativeAgo(stat.lastPlayedAt)}` : null;
  const hasChords = extras?.withChords.has(song.id) ?? false;
  const hasVideo = extras?.withVideo.has(song.id) ?? false;
  const inNext = extras?.nextService?.songIds.has(song.id) ?? false;
  return (
    <div className="flex items-center rounded-[1.25rem] border bg-card">
      <Link
        to={`/repertorio/${song.id}`}
        className="flex min-h-[4.75rem] min-w-0 flex-1 items-center gap-3 rounded-[1.25rem] p-3 transition-colors duration-150 ease-out hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="flex size-14 shrink-0 flex-col items-center justify-center rounded-[0.5rem] bg-raised leading-tight">
          <span className="sr-only">
            {song.official_key ? LABELS.officialKey : 'Tom original'}:{' '}
          </span>
          <span
            className={cn(
              'font-mono text-lg font-bold',
              key ? 'text-chord' : 'text-muted-foreground',
            )}
          >
            {key ?? '?'}
          </span>
          <span aria-hidden="true" className="text-[0.8125rem] text-muted-foreground">
            tom
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-semibold">{song.title}</span>
          {(song.artist || played) && (
            <span className="truncate text-[0.8125rem] text-muted-foreground">
              {[song.artist, played].filter(Boolean).join(' · ')}
            </span>
          )}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.8125rem] text-muted-foreground">
            {hasChords && (
              <span className="inline-flex items-center gap-1">
                <Music aria-hidden="true" className="size-3.5" />
                Cifra
              </span>
            )}
            {hasAudio && (
              <span className="inline-flex items-center gap-1">
                <Headphones aria-hidden="true" className="size-3.5" />
                <span className="sr-only">Tem áudio de referência: </span>Áudio
              </span>
            )}
            {hasVideo && (
              <span className="inline-flex items-center gap-1">
                <Video aria-hidden="true" className="size-3.5" />
                Vídeo
              </span>
            )}
            {bpm ? (
              <span className="inline-flex items-center gap-1">
                <Activity aria-hidden="true" className="size-3.5" />
                {bpm} BPM
              </span>
            ) : null}
            {hasVideo && audioKnown && !hasAudio && (
              <span className="inline-flex items-center gap-1 font-semibold">
                <VolumeX aria-hidden="true" className="size-3.5 shrink-0" />
                Sem áudio · só a cifra muda
              </span>
            )}
          </span>
        </span>
        {inNext && extras?.nextService && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-chip px-2 py-1 text-[0.8125rem] font-semibold">
            <CalendarDays aria-hidden="true" className="size-3.5" />
            {extras.nextService.weekday}
          </span>
        )}
      </Link>
      <FavoriteToggle songId={song.id} title={song.title} favorite={favorite} />
    </div>
  );
}

/** Música arquivada (só quem pode arquivar vê): abre, "Desarquivar" ou excluir de vez. */
function ArchivedRow({ song, onDelete }: { song: SongListItem; onDelete: () => void }) {
  const restore = useSetSongArchived(song.id);
  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/repertorio/${song.id}`}
          className="min-w-0 flex-1 basis-40 truncate font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {song.title}
        </Link>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={restore.isPending}
          onClick={() => restore.mutate(false)}
        >
          <ArchiveRestore aria-hidden="true" />
          Desarquivar
          <span className="sr-only">: {song.title}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-transparent hover:underline"
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" />
          Excluir definitivamente
          <span className="sr-only">: {song.title}</span>
        </Button>
      </div>
      {restore.isError && (
        <p role="alert" className="text-sm text-destructive">
          {friendlyError(restore.error)}
        </p>
      )}
    </div>
  );
}
