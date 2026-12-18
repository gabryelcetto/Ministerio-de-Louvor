import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { ErrorState, LoadingState } from '@/components/common/states';
import { OverflowMenu } from '@/components/layout/overflow-menu';
import { ScreenHeader } from '@/components/layout/screen-header';
import { SongAudioProvider } from '@/features/audio';
import { usePermission } from '@/features/auth';
import {
  setlistPosition,
  songInEventHref,
  swipeDirection,
  useEventDetail,
} from '@/features/escalas';
import { TourHelpButton } from '@/features/tour';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { shortestSemitones } from '@/lib/audio/semitones';
import { parseMedia } from '@/lib/media-embed';
import { LABELS } from '@/lib/messages';
import { cn } from '@/lib/utils';
import {
  isSongTab,
  nextTextSize,
  parseSongPageTab,
  readLastTab,
  readTextSize,
  saveLastTab,
  saveTextSize,
  TEXT_SIZES,
  type SongPageTab,
  type TextSizeIndex,
} from '@/lib/reading-prefs';
import { useFavorites, useSong, type SongDetail } from '../api';
import { chartInfo, currentKey, normalizeSemitones, semitonesTo, sheetBaseKey } from '../song-key';
import { FollowMode } from '../follow/follow-mode';
import { FavoriteToggle } from './favorite-toggle';
import { DeleteSongDialog } from './delete-song-dialog';
import { ArchiveSongDialog } from './song-data-editor';
import { SongDetailsPanel } from './song-details-panel';
import { SongListenPanel } from './song-listen-panel';
import { buildSongMenu, type SongEditing } from './song-menu';
import { SongPlayer } from './song-player';
import { SongBadges } from './song-badges';
import { SongPlayDock } from './song-play-dock';
import { SongSequenceNav } from './song-sequence-nav';
import { ChordsPanel, LyricsPanel } from './song-sheet';
import { SongTabs } from './song-tabs';

/** Tela da música ("modo tocar"). */
export function SongPage() {
  const { songId } = useParams();
  const query = useSong(songId);

  if (query.isPending || query.isError || query.data === null) {
    return (
      <>
        <ScreenHeader
          title={query.data === null ? 'Música não encontrada' : 'Música'}
          back="/repertorio"
        />
        {query.isPending ? (
          <LoadingState label="Carregando música…" />
        ) : query.isError ? (
          <ErrorState onRetry={() => void query.refetch()} />
        ) : (
          <p className="mx-auto max-w-[45rem] text-muted-foreground">
            Ela pode ter sido removida do repertório.
          </p>
        )}
      </>
    );
  }
  // key: trocar de música (modo culto) recomeça a tela e para o player da anterior.
  return <SongView key={query.data.id} song={query.data} />;
}

const SAVED_MESSAGE: Record<SongEditing, string> = {
  letra: 'Letra salva.',
  cifra: 'Cifra salva.',
  tom: 'Tom oficial salvo.',
  dados: 'Dados da música salvos.',
};

/** Aba onde cada edição acontece. */
const EDITING_TAB: Record<SongEditing, SongPageTab> = {
  letra: 'letra',
  cifra: 'cifra',
  tom: 'detalhes',
  dados: 'detalhes',
};

/** Leva o foco ao botão "Gravar" dos áudios de referência (que aparecem com a aba Ouvir). */
function focusRecordButton(onFound: () => void): () => void {
  let frame = 0;
  let tries = 0;
  const find = () => {
    const section = document.getElementById('audios-referencia');
    const button = section?.querySelector<HTMLButtonElement>('button[data-gravar]');
    if (section && button) {
      section.scrollIntoView({ block: 'start' });
      button.focus();
      onFound();
    } else if (tries++ < 60) {
      frame = requestAnimationFrame(find);
    } else {
      onFound();
    }
  };
  find();
  return () => cancelAnimationFrame(frame);
}

function SongView({ song }: { song: SongDetail }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [size, setSizeState] = useState<TextSizeIndex>(() => readTextSize());
  const [editing, setEditing] = useState<SongEditing | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canEditChords = usePermission('chords.edit_official');
  const canSetKey = usePermission('songs.set_official_key');
  const canManageSongs = usePermission('songs.manage');
  const canArchive = usePermission('songs.delete');
  const favorites = useFavorites();
  // Vindo de uma escala: "Tom oficial G · Culto de domingo em A".
  const eventId = params.get('evento') ?? undefined;
  const event = useEventDetail(eventId);
  // Modo tocar: a tela não apaga enquanto a música está aberta (quando o aparelho deixa).
  useWakeLock(editing === null);

  const tab: SongPageTab =
    parseSongPageTab(params.get('aba')) ?? (!song.chords ? 'letra' : (readLastTab() ?? 'cifra'));

  // Tom: guardado na URL (?tom=A), o que permite abrir já no "tom do dia" vindo de uma escala.
  const baseKey = sheetBaseKey(song.chords, song.original_key);
  const officialSemitones = semitonesTo(baseKey, song.official_key);
  const tomParam = params.get('tom');
  const semitones = baseKey
    ? tomParam
      ? semitonesTo(baseKey, tomParam)
      : officialSemitones
    : normalizeSemitones(Number(params.get('st')) || 0);
  const shownKey = currentKey(baseKey, semitones);
  // Vídeo aberto com tom conhecido: a cifra mostra o tom do vídeo; um toque volta ao do culto.
  const [videoKey, setVideoKey] = useState<string | null>(null);
  // "Voltar ao tom do culto" vale para este vídeo até ele fechar.
  const [offFor, setOffFor] = useState<string | null>(null);
  const followVideo = videoKey !== null && offFor !== videoKey;
  const sheetSemitones =
    videoKey && followVideo && baseKey ? semitonesTo(baseKey, videoKey) : semitones;
  // Tom do link escolhido no player, mesmo fechado (legenda "o vídeo toca em…").
  const [linkKey, setLinkKey] = useState<string | null>(null);
  const hasVideo = (song.links ?? []).some((l) => parseMedia(l.url) !== null);
  const onVideoKey = (key: string | null) => {
    setVideoKey(key);
    if (key === null) setOffFor(null);
  };
  const followSemitones = shortestSemitones(song.original_key ?? baseKey, shownKey);

  const update = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [name, value] of Object.entries(changes)) {
          if (value === null) next.delete(name);
          else next.set(name, value);
        }
        return next;
      },
      { replace: true },
    );

  // Modo Acompanhar: ?acompanhar=1. Abrir empilha uma entrada no histórico (o Voltar fecha); fechar
  // desfaz essa entrada, ou só limpa o parâmetro quando a tela foi aberta direto pelo endereço.
  const following = params.get('acompanhar') === '1';
  const openFollow = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('acompanhar', '1');
        return next;
      },
      { state: { follow: true } },
    );
  const closeFollow = () => {
    if ((location.state as { follow?: boolean } | null)?.follow) void navigate(-1);
    else update({ acompanhar: null });
  };

  const setSemitones = (value: number) => {
    const n = normalizeSemitones(value);
    if (baseKey) update({ tom: currentKey(baseKey, n), st: null });
    else update({ st: n === 0 ? null : String(n), tom: null });
  };

  const setTab = (value: SongPageTab) => {
    if (isSongTab(value)) saveLastTab(value);
    update({ aba: value });
  };

  const cycleSize = () => {
    const next = nextTextSize(size);
    setSizeState(next);
    saveTextSize(next);
  };

  const startEditing = (what: SongEditing) => {
    setNotice(null);
    setEditing(what);
    update({ aba: EDITING_TAB[what] });
  };
  const finishEditing = (saved: boolean) => {
    if (saved && editing) setNotice(SAVED_MESSAGE[editing]);
    setEditing(null);
  };

  // "Gravar áudio de referência": abre a aba Ouvir e leva o foco ao botão "Gravar".
  const [wantRecord, setWantRecord] = useState(false);
  const recordAudio = () => {
    setWantRecord(true);
    if (tab !== 'ouvir') update({ aba: 'ouvir' });
  };
  useEffect(() => {
    if (tab !== 'ouvir' || !wantRecord) return;
    return focusRecordButton(() => setWantRecord(false));
  }, [tab, wantRecord]);

  // Modo culto: "2 de 5 · Culto de domingo", com ‹ Anterior e Próxima › no tom do dia.
  const sequence = event.data && eventId ? setlistPosition(event.data.songs, song.id) : null;
  const neighborHref = (item: { songId: string; key: string | null } | null) =>
    item && eventId ? songInEventHref(item.songId, item.key, eventId) : null;
  const goTo = (href: string | null) => {
    if (href) void navigate(href, { replace: true });
  };
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const subtitle = sequence
    ? `${sequence.index + 1} de ${sequence.total} · ${event.data!.event.title}${tomParam ? ` em ${tomParam}` : ''}`
    : [
        song.official_key
          ? `${LABELS.officialKey} ${song.official_key}`
          : song.original_key
            ? `Tom original ${song.original_key}`
            : null,
        event.data && tomParam ? `${event.data.event.title} em ${tomParam}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

  const menu = buildSongMenu({
    song,
    can: {
      editChords: canEditChords,
      manageSongs: canManageSongs,
      setKey: canSetKey,
      archive: canArchive,
    },
    startEditing,
    openHistory: () => void navigate(`/repertorio/${song.id}/historico`),
    recordAudio,
    archive: () => setArchiving(true),
    deleteForever: () => setDeleting(true),
  });

  const sheetRef = useRef<HTMLDivElement>(null);
  const fontPx = TEXT_SIZES[size].px;
  const links = song.links ?? []; // cache salvo antes desta versão não tem a lista

  return (
    <SongAudioProvider
      songId={song.id}
      // O áudio de referência está no tom ORIGINAL: o player muda o tom pela diferença até o
      // tom que está na tela (caminho mais curto, −6 a +5).
      followSemitones={followSemitones}
      shownKey={shownKey}
    >
      <ScreenHeader
        title={song.title}
        subtitle={subtitle || undefined}
        back="/repertorio"
        actions={
          <>
            <FavoriteToggle
              songId={song.id}
              title={song.title}
              favorite={favorites.data?.has(song.id) ?? false}
            />
            <TourHelpButton />
            <span data-tour="musica-menu">
              <OverflowMenu items={menu} />
            </span>
          </>
        }
      />
      <ArchiveSongDialog
        songId={song.id}
        title={song.title}
        archived={Boolean(song.archived_at)}
        open={archiving}
        onClose={() => setArchiving(false)}
      />
      {canArchive && song.archived_at && (
        <DeleteSongDialog
          songId={song.id}
          title={song.title}
          open={deleting}
          onClose={() => setDeleting(false)}
          onDeleted={({ leftover }) =>
            void navigate('/repertorio?filtro=arquivadas', {
              replace: true,
              state: { deletedSong: { title: song.title, leftover } },
            })
          }
        />
      )}

      {sequence && (
        <SongSequenceNav
          index={sequence.index}
          total={sequence.total}
          prevHref={neighborHref(sequence.prev)}
          nextHref={neighborHref(sequence.next)}
          onGo={goTo}
        />
      )}

      <section
        className="mx-auto flex max-w-3xl flex-col gap-4"
        // Deslizar para os lados troca de música (só gesto horizontal claro; rolar continua normal).
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStart.current =
            sequence && editing === null && t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          const t = e.changedTouches[0];
          touchStart.current = null;
          if (!start || !t || !sequence) return;
          const dir = swipeDirection(t.clientX - start.x, t.clientY - start.y);
          if (dir === 1) goTo(neighborHref(sequence.next));
          if (dir === -1) goTo(neighborHref(sequence.prev));
        }}
      >
        {song.archived_at && (
          <p role="status" className="rounded-lg border border-accent bg-accent p-3 text-sm">
            Esta música foi <strong>excluída</strong> e não aparece na lista do repertório.
          </p>
        )}
        <p
          role="status"
          aria-live="polite"
          className={cn(
            'text-sm font-semibold text-brand-text empty:hidden',
            // Pulso único ao salvar (a chave faz a animação rodar de novo a cada aviso).
            notice && 'save-pulse',
          )}
          key={notice ?? 'sem-aviso'}
        >
          {notice}
        </p>

        <div ref={sheetRef}>
          <SongTabs
            tab={tab}
            onChange={setTab}
            keepMounted={editing ? [EDITING_TAB[editing]] : []}
            // O player aberto continua à vista (e tocando) nas outras abas; a escolha do link
            // só aparece em "Ouvir".
            above={
              <>
                <SongBadges
                  shownKey={shownKey}
                  isOfficial={Boolean(song.official_key) && semitones === officialSemitones}
                  originalKey={song.original_key}
                  officialKey={song.official_key}
                  onDefine={
                    canManageSongs
                      ? () => startEditing('dados')
                      : canSetKey
                        ? () => startEditing('tom')
                        : undefined
                  }
                />
                <SongPlayer
                  links={links}
                  title={song.title}
                  canManage={canManageSongs}
                  showPicker={tab === 'ouvir'}
                  songId={song.id}
                  chart={chartInfo(song.chords, song.original_key)}
                  churchKey={shownKey}
                  followVideo={followVideo}
                  onVideoKey={onVideoKey}
                  onLinkKey={setLinkKey}
                  onToggleFollowVideo={() => setOffFor(followVideo ? videoKey : null)}
                />
              </>
            }
            panels={{
              cifra: (
                <ChordsPanel
                  song={song}
                  editing={editing === 'cifra'}
                  semitones={sheetSemitones}
                  baseKey={baseKey}
                  fontPx={fontPx}
                  onDone={finishEditing}
                />
              ),
              letra: (
                <LyricsPanel
                  song={song}
                  editing={editing === 'letra'}
                  fontPx={fontPx}
                  onDone={finishEditing}
                />
              ),
              ouvir: (
                <SongListenPanel
                  song={song}
                  canManageSongs={canManageSongs}
                  followSemitones={followSemitones}
                  shownKey={shownKey}
                  onFollow={openFollow}
                />
              ),
              detalhes: (
                <SongDetailsPanel
                  song={song}
                  editing={editing === 'dados' || editing === 'tom' ? editing : null}
                  shownKey={shownKey}
                  canManageSongs={canManageSongs}
                  canSetKey={canSetKey}
                  onEdit={startEditing}
                  onDone={finishEditing}
                />
              ),
            }}
          />
        </div>

        {/* Espaço para o dock fixo não cobrir o fim da página. */}
        {editing === null && <div aria-hidden="true" className="h-72" />}
      </section>

      {following && (
        <FollowMode
          song={song}
          links={links}
          semitones={sheetSemitones}
          baseKey={baseKey}
          fontPx={fontPx}
          canMark={canManageSongs}
          onClose={closeFollow}
        />
      )}

      {editing === null && (
        <SongPlayDock
          hideOnScroll={tab === 'cifra'}
          baseKey={baseKey}
          originalKey={song.original_key}
          semitones={semitones}
          shownKey={shownKey}
          officialKey={song.official_key}
          officialSemitones={officialSemitones}
          onChange={setSemitones}
          size={size}
          onSize={cycleSize}
          endRef={sheetRef}
          onFollow={openFollow}
          canFollow={Boolean(song.chords?.trim() || song.lyrics?.trim())}
          hasChords={Boolean(song.chords?.trim())}
          video={hasVideo ? { key: linkKey ?? song.original_key } : null}
        />
      )}
    </SongAudioProvider>
  );
}
