import { Captions, Minus, Plus } from 'lucide-react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { AudioToneStatus, nextSpeed, SongAudioBar, useSongAudio } from '@/features/audio';
import { friendlyError } from '@/lib/errors';
import { useHideOnScroll } from '@/hooks/use-hide-on-scroll';
import { formatSpeed } from '@/lib/audio/semitones';
import { tick } from '@/lib/motion';
import { TEXT_SIZES, type TextSizeIndex } from '@/lib/reading-prefs';
import { cn } from '@/lib/utils';
import {
  ARTIFICIAL_MESSAGE,
  isArtificial,
  keyOrigin,
  keyStrip,
  originLabel,
  sameKey,
  stepStrip,
} from '../tone/play-key';
import { AutoScroll } from './auto-scroll';
import { DockTool } from './dock-tool';
import { KeyStrip } from './key-strip';

const PILL =
  'h-11 shrink-0 rounded-full border px-3.5 text-[0.8125rem] font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50';

/** Os tons de onde sai tudo o que o rodapé mostra. */
export interface DockTone {
  /** Tom de tocar (null = a música não tem tom). */
  playKey: string | null;
  /** Tom em que a cifra está escrita. */
  baseKey: string | null;
  originalKey: string | null;
  officialKey: string | null;
  eventKey: string | null;
  eventTitle: string | null;
  myKey: string | null;
  /** Tom conhecido do link escolhido no player. */
  videoKey: string | null;
  /** Passos escolhidos quando não há tom de referência. */
  steps: number;
}

/**
 * Rodapé fixo da música. Fechado: progresso, Play de 64 px e 5 itens com rótulo
 * (Tom · Velocidade · Rolar · Acompanhar · Texto). Tocar em "Tom" troca o conteúdo do próprio
 * rodapé por uma faixa de tons de rolagem lateral (sem modal, sem overlay): a cifra muda ao vivo.
 * É o ÚNICO controle de tom da música: a cifra e o áudio seguem o que for escolhido aqui.
 */
export function SongPlayDock({
  tone,
  hasChords,
  hasVideo,
  onSelectKey,
  onSteps,
  actions,
  onDefineAudioKey,
  speedOnVideo,
  speedReason,
  size,
  onSize,
  endRef,
  onFollow,
  canFollow,
  hideOnScroll = false,
  error,
  onAddAudio,
}: {
  tone: DockTone;
  hasChords: boolean;
  /** Há link com player (YouTube, Spotify ou Deezer)? */
  hasVideo: boolean;
  onSelectKey: (key: string) => void;
  onSteps: (steps: number) => void;
  /** "Salvar como meu tom", "Definir como oficial"… só os que mudam algo. */
  actions: { label: string; onClick: () => void }[];
  /** Leva ao tom do áudio (quando ele é desconhecido). */
  onDefineAudioKey: () => void;
  /** O vídeo aberto muda de velocidade (YouTube). */
  speedOnVideo: boolean;
  /** Por que a velocidade está desativada. */
  speedReason: string;
  size: TextSizeIndex;
  onSize: () => void;
  /** Fim da letra/cifra, onde a rolagem automática para. */
  endRef: RefObject<HTMLElement | null>;
  /** Abre o modo Acompanhar. */
  onFollow: () => void;
  /** Há letra ou cifra para acompanhar? */
  canFollow: boolean;
  /** Na aba Cifra: sai da frente ao rolar para baixo. */
  hideOnScroll?: boolean;
  /** Falha ao salvar um tom (aparece aqui, ao lado dos botões que a causaram). */
  error?: unknown;
  /** Leva a "Áudios de referência" para enviar ou gravar. */
  onAddAudio: () => void;
}) {
  const audio = useSongAudio();
  const hasAudio = Boolean(audio?.selected?.url);
  const hasSpeed = hasAudio || speedOnVideo;
  const [tomOpen, setTomOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const hidden = useHideOnScroll(dockRef, hideOnScroll);

  const { playKey, baseKey, originalKey, officialKey, steps } = tone;
  // A faixa é de tons quando há um tom de referência; com cifra sem tom escrito (ou só um áudio
  // de tom desconhecido), é de passos.
  const reference = originalKey ?? baseKey ?? officialKey ?? audio?.audioKey ?? playKey;
  // Áudio de tom desconhecido (sem cifra nem original para supor) só anda em passos: numa faixa
  // de tons a tela mudaria e a voz não.
  const audioUnknown = Boolean(audio?.selected && !audio.audioKey);
  const mode = (hasChords && !baseKey) || audioUnknown ? 'steps' : reference ? 'key' : 'none';
  const strip =
    mode === 'key'
      ? keyStrip(originalKey ?? baseKey ?? reference!, {
          culto: tone.eventKey,
          meu: tone.myKey,
          oficial: officialKey,
          video: tone.videoKey,
          audio: audio?.selected && audio.audioKeySource !== 'cifra' ? audio.audioKey : null,
        })
      : mode === 'steps'
        ? // O nome das notas só quando os passos são mesmo o que move o áudio.
          stepStrip(playKey ? null : (audio?.audioKey ?? null))
        : [];
  const selected = Math.max(
    0,
    strip.findIndex((item) =>
      mode === 'key' ? sameKey(item.key, playKey ?? reference) : item.semitones === steps,
    ),
  );
  const current = strip[selected];
  const symbol = mode === 'key' ? (playKey ?? reference) : (current?.key ?? null);
  const select = (index: number) => {
    const item = strip[index];
    if (!item) return;
    if (mode === 'key') onSelectKey(item.key);
    else onSteps(item.semitones);
  };
  const hasKey = strip.length > 0;

  const source =
    mode !== 'key'
      ? null
      : playKey
        ? originLabel(keyOrigin(playKey, tone), tone.eventTitle)
        : 'sem tom definido';
  const videoAt = tone.videoKey ?? originalKey;
  const videoOnly = hasVideo && Boolean(audio?.ready) && !audio?.selected;
  // O vídeo fica num tom e a tela em outro: dizer o que fazer para ouvir no tom escolhido.
  const videoDiffers = videoOnly && Boolean(videoAt && playKey) && !sameKey(videoAt, playKey);
  const note =
    hasVideo && !audio?.selected
      ? videoDiffers
        ? 'muda só a cifra'
        : `muda só a cifra · o vídeo toca ${videoAt ? `em ${videoAt}` : 'no tom original'}`
      : audioUnknown
        ? 'Defina o tom do áudio para ele acompanhar a cifra'
        : audio?.selected
          ? playKey
            ? 'áudio acompanha'
            : 'Tom do áudio · a música não tem tom definido'
          : mode === 'steps'
            ? 'a música não tem tom definido'
            : null;
  const legend = [source, note].filter(Boolean).join(' · ');

  const tools = (
    <div className="flex items-stretch gap-1">
      <DockTool
        label="Tom"
        aria-expanded={hasKey ? tomOpen : undefined}
        disabled={!hasKey}
        active={tomOpen}
        onClick={() => setTomOpen((v) => !v)}
        data-tour="musica-tom"
        symbol={
          <span className="font-mono text-[1.0625rem] font-bold text-chord">{symbol ?? '—'}</span>
        }
      />
      <DockTool
        label="Velocidade"
        disabled={!hasSpeed}
        title={hasSpeed ? undefined : speedReason}
        aria-description={hasSpeed ? undefined : speedReason}
        onClick={() => audio && audio.setSpeed(nextSpeed(audio.speed))}
        symbol={
          <span className="font-mono text-sm font-bold">{formatSpeed(audio?.speed ?? 1)}</span>
        }
      />
      <AutoScroll endRef={endRef} />
      <DockTool
        label="Acompanhar"
        disabled={!canFollow}
        onClick={onFollow}
        symbol={<Captions aria-hidden="true" className="size-5" />}
      />
      <DockTool
        label="Texto"
        data-tour="musica-tamanho"
        onClick={onSize}
        symbol={
          <>
            <span className="text-[1.0625rem] font-bold">Aa</span>
            <span className="sr-only">. Tamanho da letra: {TEXT_SIZES[size].label}</span>
          </>
        }
      />
    </div>
  );

  return (
    <div
      ref={dockRef}
      role="region"
      aria-label="Controles da música"
      data-dock
      data-hidden={hidden || undefined}
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 rounded-t-[1.25rem] border-t bg-card px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out md:left-60',
        hidden && 'translate-y-full',
      )}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {/* O SongAudioBar fica sempre no MESMO lugar da árvore: trocar de posição remontaria o
            <audio> e cortaria o som que está tocando ao abrir ou fechar a faixa de tom. */}
        <div className={strip.length > 0 && tomOpen ? 'flex items-center gap-3' : 'contents'}>
          <SongAudioBar compact={hasKey && tomOpen} />
          {tomOpen && hasKey && (
            <>
              <div className="min-w-0 flex-1 text-[0.9375rem] leading-tight font-bold">
                Tom {symbol}{' '}
                <span className="font-mono text-[0.8125rem] font-semibold text-muted-foreground">
                  {current?.diff}
                </span>
              </div>
              <button
                type="button"
                onClick={() => (mode === 'key' ? onSelectKey(officialKey!) : onSteps(0))}
                disabled={
                  mode === 'key' ? !officialKey || sameKey(playKey, officialKey) : steps === 0
                }
                title={
                  mode !== 'key'
                    ? 'Voltar ao original'
                    : officialKey
                      ? `Voltar ao tom oficial (${officialKey})`
                      : 'Sem tom oficial definido'
                }
                className={PILL}
              >
                {mode !== 'key' ? 'Original' : `Oficial${officialKey ? ` (${officialKey})` : ''}`}
              </button>
            </>
          )}
        </div>
        <AudioToneStatus />
        {error ? (
          <p role="alert" className="text-[0.8125rem] leading-tight text-destructive">
            {friendlyError(error, 'Não foi possível salvar o tom.')}
          </p>
        ) : null}
        {/* Linhas próprias: ao lado do play não sobra largura em tela estreita. */}
        {tomOpen && hasKey && (
          <div className="flex flex-col gap-1 text-[0.8125rem] leading-tight text-muted-foreground">
            <p>
              <span>{legend}</span>
              {audioUnknown && (
                <button
                  type="button"
                  onClick={onDefineAudioKey}
                  className="-my-3 min-h-11 px-2 font-semibold text-brand-text underline underline-offset-2"
                >
                  Definir
                </button>
              )}
            </p>
            {audio?.selected && isArtificial(audio.pitch) && <p>{ARTIFICIAL_MESSAGE}</p>}
          </div>
        )}
        {tomOpen && mode === 'key' && actions.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {actions.map((action) => (
              <button key={action.label} type="button" onClick={action.onClick} className={PILL}>
                {action.label}
              </button>
            ))}
          </div>
        )}
        {tomOpen && hasKey && (
          <div className="flex items-center gap-2">
            <StepButton
              label="Descer meio tom"
              disabled={selected <= 0}
              onClick={() => {
                tick();
                select(selected - 1);
              }}
            >
              <Minus aria-hidden="true" className="size-5" />
            </StepButton>
            <KeyStrip items={strip} selected={selected} onSelect={select} />
            <StepButton
              label="Subir meio tom"
              disabled={selected >= strip.length - 1}
              onClick={() => {
                tick();
                select(selected + 1);
              }}
            >
              <Plus aria-hidden="true" className="size-5" />
            </StepButton>
          </div>
        )}
        {tomOpen && videoDiffers && (
          <div className="flex flex-col gap-1 text-[0.8125rem] leading-tight">
            <p>
              O som do vídeo não muda de tom (continua em {videoAt}). Para ouvir em {playKey}, envie
              um áudio da música.
            </p>
            <button
              type="button"
              onClick={onAddAudio}
              className="min-h-11 self-start font-semibold text-brand-text underline underline-offset-2"
            >
              Adicionar áudio
            </button>
          </div>
        )}
        {tools}
      </div>
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={cn(
        'flex h-14 w-11 shrink-0 items-center justify-center rounded-lg bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        'disabled:opacity-40',
      )}
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  );
}
