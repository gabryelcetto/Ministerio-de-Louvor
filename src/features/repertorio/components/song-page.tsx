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
import { clampPitch } from '@/lib/audio/semitones';
import { extractChords, transposeChordPro } from '@/lib/chords';
import { friendlyError } from '@/lib/errors';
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
import { useSetOfficialKey } from '../editing';
import { useMyKey, useSaveEventKey, useSaveMyKey } from '../my-key';
import { chartInfo, sheetBaseKey } from '../song-key';
import { readCapo, saveCapo, suggestCapo } from '../tone/capo';
import { chartSemitones, keyOrigin, ORIGIN_SHORT, playKey, sameKey } from '../tone/play-key';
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
import { CapoDialog, DefineKeyDialog } from './tone-dialogs';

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

/** Leva o foco a um botão dos áudios de referência (que aparecem com a aba Ouvir). */
function focusInAudios(selector: string, onFound: () => void): () => void {
  let frame = 0;
  let tries = 0;
  const find = () => {
    const section = document.getElementById('audios-referencia');
    const button = section?.querySelector<HTMLButtonElement>(selector);
    if (section && button) {
      button.scrollIntoView?.({ block: 'center' });
      button.focus();
      // "Informar o tom" / "Corrigir" já abrem a escolha.
      if (button.dataset.corrigirTom) button.click();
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
  const canSchedules = usePermission('schedules.manage');
  const favorites = useFavorites();
  // Vindo de uma escala: "Tom oficial G · Culto de domingo em A".
  const eventId = params.get('evento') ?? undefined;
  const event = useEventDetail(eventId);
  // Modo tocar: a tela não apaga enquanto a música está aberta (quando o aparelho deixa).
  useWakeLock(editing === null);

  const tab: SongPageTab =
    parseSongPageTab(params.get('aba')) ?? (!song.chords ? 'letra' : (readLastTab() ?? 'cifra'));

  // Tom: um só "tom de tocar" (?tom= ou escala → meu tom → oficial → original); tudo vem dele.
  const baseKey = sheetBaseKey(song.chords, song.original_key);
  const originalKey = song.original_key ?? baseKey;
  const eventSong = event.data?.songs.find((s) => s.songId === song.id);
  const eventKey = eventSong?.keySource === 'event' ? eventSong.key : null;
  const tomParam = params.get('tom');
  const myKey = useMyKey(song.id);
  const { key: playedKey } = playKey({
    urlKey: tomParam ?? eventKey,
    myKey,
    officialKey: song.official_key,
    originalKey,
  });
  // Sem tom de referência, o rodapé sobe e desce em passos (?st=).
  const steps = clampPitch(Number(params.get('st')) || 0);
  const [capo, setCapoState] = useState(() => readCapo(song.id));
  const [capoOpen, setCapoOpen] = useState(false);
  const setCapo = (value: number) => {
    setCapoState(value);
    saveCapo(song.id, value);
  };
  const sheetSemitones = chartSemitones({ baseKey, playKey: playedKey, steps, capo });
  // Tom do link escolhido no player e o player aberto agora.
  const [linkKey, setLinkKey] = useState<string | null>(null);
  const [openProvider, setOpenProvider] = useState<string | null>(null);
  const [definingKey, setDefiningKey] = useState(false);
  const providers = (song.links ?? []).map((l) => parseMedia(l.url)?.provider).filter(Boolean);
  const origins = {
    eventKey,
    eventTitle: event.data?.event.title ?? null,
    myKey,
    officialKey: song.official_key,
    videoKey: linkKey,
    originalKey,
  };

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

  const selectKey = (key: string) => update({ tom: key, st: null });
  const setSteps = (value: number) => update({ st: value === 0 ? null : String(value) });

  const saveMine = useSaveMyKey(song.id);
  const saveOfficial = useSetOfficialKey(song.id);
  const saveCulto = useSaveEventKey(eventId, song.id);
  const keyError = saveMine.error ?? saveOfficial.error ?? saveCulto.error;
  // Cada botão só aparece quando muda algo.
  const keyActions = [
    ...(playedKey && !sameKey(playedKey, myKey)
      ? [{ label: 'Salvar como meu tom', onClick: () => saveMine.mutate(playedKey) }]
      : []),
    ...(myKey ? [{ label: 'Remover meu tom', onClick: () => saveMine.mutate(null) }] : []),
    ...(canSetKey && playedKey && !sameKey(playedKey, song.official_key)
      ? [{ label: 'Definir como oficial', onClick: () => saveOfficial.mutate(playedKey) }]
      : []),
    ...(canSchedules && eventSong && playedKey && !sameKey(playedKey, eventSong.key)
      ? [{ label: 'Salvar como tom do culto', onClick: () => saveCulto.mutate(playedKey) }]
      : []),
  ];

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

  // "Gravar áudio de referência" (e "Definir" o tom do áudio): abre a aba Ouvir e leva o foco.
  const [wanted, setWanted] = useState<string | null>(null);
  const goToAudio = (selector: string) => {
    setWanted(selector);
    if (tab !== 'ouvir') update({ aba: 'ouvir' });
  };
  const recordAudio = () => goToAudio('button[data-gravar]');
  useEffect(() => {
    if (tab !== 'ouvir' || !wanted) return;
    return focusInAudios(wanted, () => setWanted(null));
  }, [tab, wanted]);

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
    openCapo: () => setCapoOpen(true),
    archive: () => setArchiving(true),
    deleteForever: () => setDeleting(true),
  });

  const sheetRef = useRef<HTMLDivElement>(null);
  const fontPx = TEXT_SIZES[size].px;
  const links = song.links ?? []; // cache salvo antes desta versão não tem a lista

  return (
    <SongAudioProvider
      songId={song.id}
      // O player leva o áudio do tom DELE até o tom de tocar.
      playKey={playedKey}
      baseKey={baseKey}
      steps={steps}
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

        {keyError ? (
          <p role="alert" className="text-sm text-destructive">
            {friendlyError(keyError, 'Não foi possível salvar o tom.')}
          </p>
        ) : null}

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
                  playKey={playedKey}
                  origin={playedKey ? ORIGIN_SHORT[keyOrigin(playedKey, origins)] : ''}
                  originalKey={song.original_key}
                  capo={capo}
                  onCapo={() => setCapoOpen(true)}
                  onDefine={canManageSongs ? () => setDefiningKey(true) : undefined}
                />
                <SongPlayer
                  links={links}
                  title={song.title}
                  canManage={canManageSongs}
                  showPicker={tab === 'ouvir'}
                  songId={song.id}
                  chart={chartInfo(song.chords, song.original_key)}
                  playKey={playedKey}
                  onPlayVideoKey={selectKey}
                  onLinkKey={setLinkKey}
                  onOpenProvider={setOpenProvider}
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
                  canEdit={canEditChords}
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
                  onFollow={openFollow}
                />
              ),
              detalhes: (
                <SongDetailsPanel
                  song={song}
                  editing={editing === 'dados' || editing === 'tom' ? editing : null}
                  shownKey={playedKey}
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
        {editing === null && <div aria-hidden="true" className="h-80" />}
      </section>

      {definingKey && (
        <DefineKeyDialog
          songId={song.id}
          chords={song.chords}
          onClose={() => setDefiningKey(false)}
        />
      )}
      {capoOpen && (
        <CapoDialog
          capo={capo}
          onSuggest={() =>
            suggestCapo(
              extractChords(
                transposeChordPro(
                  song.chords ?? '',
                  chartSemitones({ baseKey, playKey: playedKey, steps, capo: 0 }),
                  { fromKey: baseKey },
                ),
              ),
            )
          }
          onApply={setCapo}
          onClose={() => setCapoOpen(false)}
        />
      )}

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
          tone={{ ...origins, playKey: playedKey, baseKey, steps }}
          hasChords={Boolean(song.chords?.trim())}
          hasVideo={providers.length > 0}
          onSelectKey={selectKey}
          onSteps={setSteps}
          actions={keyActions}
          onDefineAudioKey={() => goToAudio('[data-corrigir-tom]')}
          speedOnVideo={openProvider === 'youtube'}
          speedReason={
            providers.includes('youtube')
              ? 'Toque em Ouvir para mudar a velocidade do vídeo'
              : providers.length > 0
                ? 'O player do Spotify e do Deezer não muda a velocidade'
                : 'Sem áudio de referência'
          }
          size={size}
          onSize={cycleSize}
          endRef={sheetRef}
          onFollow={openFollow}
          canFollow={Boolean(song.chords?.trim() || song.lyrics?.trim())}
        />
      )}
    </SongAudioProvider>
  );
}
