import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { SpeedControl, useAudioEngine, useSongAudio } from '@/features/audio';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/common/states';
import type { SongDetail } from '../api';
import type { SongLink } from '../song-links';
import { createAudioClock, type MediaClock } from './clock';
import { buildFollowSheet, type FollowSheet } from './follow-lines';
import { FollowBody } from './follow-body';
import { buildSources, pickSource, type FollowSource } from './sources';
import { useClockState } from './use-clock-state';
import { timingsFor, useSongTimings, type SongTimings } from './timings';
import { createYouTubeClock } from './youtube-clock';

/** O que as duas fontes recebem, igual para ambas. */
interface SessionProps {
  songId: string;
  sheet: FollowSheet;
  source: FollowSource;
  timings: SongTimings | null;
  canMark: boolean;
  fontPx: number;
  unsavedRef: RefObject<(() => boolean) | null>;
}

/**
 * Velocidade do modo: a mesma da tela da música. Marcando tempos, a marcação manda (devagar) e o
 * controle some; ao sair volta a escolhida.
 */
function useFollowSpeed() {
  const songAudio = useSongAudio();
  const [local, setLocal] = useState(1);
  const speed = songAudio?.speed ?? local;
  const setSpeed = songAudio?.setSpeed ?? setLocal;
  const [forced, setForced] = useState<number | null>(null);
  // Estável: o efeito da marcação depende desta função.
  const setRate = useCallback((rate: number) => setForced(rate === 1 ? null : rate), []);
  return { speed, setSpeed, rate: forced ?? speed, marking: forced !== null, setRate };
}

/** Vídeo do YouTube: o player fica sempre à vista, com pelo menos 200×200 px. */
function YouTubeSession(props: SessionProps) {
  const videoId = props.source.videoId ?? '';
  const [clock, setClock] = useState<MediaClock | null>(null);
  const created = useRef<MediaClock | null>(null);
  // Ref de callback: o player nasce quando o contêiner entra na página e morre quando sai.
  const hostRef = useCallback(
    (host: HTMLDivElement | null) => {
      if (host && videoId) {
        created.current = createYouTubeClock(host, videoId);
        setClock(created.current);
      } else {
        created.current?.destroy();
        created.current = null;
        setClock(null);
      }
    },
    [videoId],
  );
  const clockState = useClockState(clock);
  const { speed, setSpeed, rate, marking, setRate } = useFollowSpeed();
  useEffect(() => {
    clock?.setRate?.(rate);
  }, [clock, rate]);
  return (
    <FollowBody
      {...props}
      clock={clock}
      clockState={clockState}
      setRate={setRate}
      media={
        <>
          <div className="flex justify-center bg-black">
            <div
              ref={hostRef}
              data-testid="follow-video"
              className="aspect-video min-h-[200px] w-full max-w-md min-w-[200px]"
            />
          </div>
          {!marking && (
            <div className="border-b bg-card px-3 py-2">
              <SpeedControl speed={speed} onChange={setSpeed} videoOnly />
            </div>
          )}
        </>
      }
    />
  );
}

/** Áudio de referência do app (com o tom e a velocidade da tela da música). */
function AudioSession(props: SessionProps) {
  const songAudio = useSongAudio();
  const audio = props.source.audio;
  const { speed, setSpeed, rate, marking, setRate } = useFollowSpeed();
  const engine = useAudioEngine({
    speed: rate,
    pitch: songAudio?.pitch ?? 0,
    durationSeconds: audio?.durationSeconds ?? null,
  });
  const { audioRef, toggle } = engine;
  const [clock, setClock] = useState<MediaClock | null>(null);
  const startRef = useRef<() => Promise<void>>(() => Promise.resolve());
  useEffect(() => {
    startRef.current = async () => {
      if (audioRef.current?.paused) await toggle();
    };
  });
  useEffect(() => {
    const element = audioRef.current;
    if (!element) return;
    const created = createAudioClock(element, () => startRef.current());
    setClock(created);
    return () => {
      created.destroy();
      setClock(null);
    };
  }, [audioRef]);
  const clockState = useClockState(clock);

  return (
    <FollowBody
      {...props}
      clock={clock}
      clockState={clockState}
      setRate={setRate}
      media={
        <div className="border-b bg-card px-4 py-3">
          <audio ref={audioRef} src={audio?.url ?? undefined} {...engine.audioProps} />
          <p className="text-sm font-semibold">{props.source.label}</p>
          {!marking && <SpeedControl speed={speed} onChange={setSpeed} />}
        </div>
      }
    />
  );
}

/**
 * Modo Acompanhar: tela cheia que segue a música (YouTube ou áudio de referência) acendendo a
 * linha cantada. A tela de trás fica inerte (foco e leitor de tela só veem esta).
 */
export function FollowMode({
  song,
  links,
  semitones,
  baseKey,
  fontPx,
  canMark,
  onClose,
}: {
  song: SongDetail;
  links: readonly SongLink[];
  semitones: number;
  baseKey: string | null;
  fontPx: number;
  canMark: boolean;
  onClose: () => void;
}) {
  const songAudio = useSongAudio();
  const timingsQuery = useSongTimings(song.id);
  const sources = useMemo(
    () => buildSources(links, songAudio?.references ?? []),
    [links, songAudio?.references],
  );
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const source =
    sources.find((s) => s.key === chosenKey) ?? pickSource(sources, timingsQuery.data) ?? null;

  const sheet = useMemo(
    () => buildFollowSheet({ chords: song.chords, lyrics: song.lyrics, semitones, baseKey }),
    [song.chords, song.lyrics, semitones, baseKey],
  );

  // Quem está marcando/revisando avisa aqui se há tempos sem salvar.
  const unsavedRef = useRef<(() => boolean) | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const requestClose = () => {
    if (unsavedRef.current?.()) setConfirmingClose(true);
    else onClose();
  };
  const requestCloseRef = useRef(requestClose);
  useEffect(() => {
    requestCloseRef.current = requestClose;
  });

  useWakeLock(true);

  // Abre: para o que estiver tocando, põe o foco no "Fechar" e deixa o resto da página inerte.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    document.querySelectorAll('audio').forEach((a) => a.pause());
    closeRef.current?.focus();
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      root?.removeAttribute('inert');
      previous?.focus?.();
    };
  }, []);

  const timings = source ? timingsFor(timingsQuery.data, source.kind, source.id) : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Acompanhar ${song.title}`}
      className="fixed inset-0 z-[70] flex flex-col bg-background text-foreground"
    >
      <header className="flex items-center gap-2 border-b bg-card px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
        <Button
          ref={closeRef}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Fechar o modo Acompanhar"
          onClick={requestClose}
        >
          <X aria-hidden="true" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold">{song.title}</h1>
          {sources.length > 1 && (
            <select
              aria-label="Fonte do tempo"
              className="h-11 w-full rounded-md border bg-card px-2 text-sm"
              value={source?.key ?? ''}
              onChange={(e) => {
                if (unsavedRef.current?.()) setConfirmingClose(true);
                else setChosenKey(e.target.value);
              }}
            >
              {sources.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {confirmingClose && (
        <div
          role="alertdialog"
          aria-label="Tempos sem salvar"
          className="entra flex flex-col gap-2 border-b bg-accent p-3 text-accent-foreground"
        >
          <p className="text-sm font-semibold">Há tempos ainda não salvos. Descartar e sair?</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmingClose(false)}>
              Continuar marcando
            </Button>
            <Button type="button" variant="destructive" onClick={onClose}>
              Descartar e sair
            </Button>
          </div>
        </div>
      )}

      {timingsQuery.isPending ? (
        <LoadingState label="Carregando tempos…" />
      ) : timingsQuery.isError ? (
        <ErrorState onRetry={() => void timingsQuery.refetch()} />
      ) : !source ? (
        <p className="p-4 text-muted-foreground">
          Para acompanhar, a música precisa de um link do YouTube ou de um áudio de referência (aba
          Ouvir).
        </p>
      ) : source.kind === 'link' ? (
        <YouTubeSession
          key={source.key}
          songId={song.id}
          sheet={sheet}
          source={source}
          timings={timings}
          canMark={canMark}
          fontPx={fontPx}
          unsavedRef={unsavedRef}
        />
      ) : (
        <AudioSession
          key={source.key}
          songId={song.id}
          sheet={sheet}
          source={source}
          timings={timings}
          canMark={canMark}
          fontPx={fontPx}
          unsavedRef={unsavedRef}
        />
      )}
    </div>,
    document.body,
  );
}
