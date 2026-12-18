import { Captions, Minus, Plus } from 'lucide-react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { SongAudioBar, useSongAudio } from '@/features/audio';
import { formatSemitoneShift, formatSpeed } from '@/lib/audio/semitones';
import { useHideOnScroll } from '@/hooks/use-hide-on-scroll';
import { TEXT_SIZES, type TextSizeIndex } from '@/lib/reading-prefs';
import { tick } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { nextSpeed } from '@/features/audio';
import { transposeKey } from '@/lib/chords';
import { normalizeSemitones, semitonesTo, transposeLegend } from '../song-key';
import { AutoScroll } from './auto-scroll';
import { DockTool } from './dock-tool';
import { KeyStrip, type StripItem } from './key-strip';

/** "orig.", "+2", "−3": diferença de um tom para o original. */
function diffLabel(offset: number): string {
  return offset === 0 ? 'orig.' : offset > 0 ? `+${offset}` : `−${Math.abs(offset)}`;
}

/**
 * Rodapé fixo da música. Fechado: progresso, Play de 64 px e 5 itens com rótulo
 * (Tom · Velocidade · Rolar · Acompanhar · Texto). Tocar em "Tom" troca o conteúdo do próprio
 * rodapé por uma faixa de tons de rolagem lateral (sem modal, sem overlay): a cifra muda ao vivo.
 */
export function SongPlayDock({
  baseKey,
  originalKey,
  semitones,
  shownKey,
  officialKey,
  officialSemitones,
  onChange,
  size,
  onSize,
  endRef,
  onFollow,
  canFollow,
  hideOnScroll = false,
  hasChords = false,
  video = null,
}: {
  baseKey: string | null;
  /** Tom original da música (a faixa mostra a diferença para ele). */
  originalKey: string | null;
  semitones: number;
  shownKey: string | null;
  officialKey: string | null;
  officialSemitones: number;
  onChange: (semitones: number) => void;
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
  /** Há cifra? Sem tom definido, ela ainda pode subir e descer em passos. */
  hasChords?: boolean;
  /** Música com vídeo: o tom em que ele toca (null: tom desconhecido). */
  video?: { key: string | null } | null;
}) {
  const audio = useSongAudio();
  const hasAudio = Boolean(audio?.selected?.url);
  const [tomOpen, setTomOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const hidden = useHideOnScroll(dockRef, hideOnScroll);

  // Com tom-base, a faixa mexe na cifra (e o áudio acompanha). Sem tom-base: com áudio, mexe só
  // nele (o mesmo estado de "Ajustes do áudio"); só com cifra, sobe e desce a cifra em passos.
  const mode = baseKey ? 'key' : audio && hasAudio ? 'audio' : hasChords ? 'steps' : 'none';
  const value =
    mode === 'audio' ? audio!.pitch : mode === 'steps' ? normalizeSemitones(semitones) : 0;
  // Nome do tom a `offset` semitons de `from`; sem referência, o próprio número de passos.
  const nameAt = (from: string | null, offset: number) =>
    from ? transposeKey(from, offset) : formatSemitoneShift(offset);

  let strip: StripItem[] = [];
  if (baseKey) {
    const reference = originalKey ?? baseKey;
    const originOffset = semitonesTo(baseKey, reference);
    strip = Array.from({ length: 12 }, (_, i) => {
      const offset = i - 5;
      return {
        key: transposeKey(reference, offset),
        diff: diffLabel(offset),
        semitones: normalizeSemitones(originOffset + offset),
      };
    });
  } else if (mode !== 'none') {
    const from = mode === 'audio' ? audio!.audioKey : null;
    const first = mode === 'audio' ? -6 : -5;
    strip = Array.from({ length: 7 - first }, (_, i) => {
      const offset = first + i;
      return {
        key: nameAt(from, offset),
        diff: from ? diffLabel(offset) : offset === 0 ? 'orig.' : '',
        semitones: offset,
      };
    });
  }
  const current = mode === 'key' ? normalizeSemitones(semitones) : value;
  const selected = Math.max(
    0,
    strip.findIndex((item) => item.semitones === current),
  );
  const isOfficial = Boolean(officialKey) && semitones === officialSemitones;
  const videoOnly = !audio?.selected ? video : null;
  const legend = transposeLegend(
    normalizeSemitones(semitones - officialSemitones),
    !audio?.selected ? 'none' : audio.follow ? 'follow' : 'manual',
    videoOnly,
  );
  const note = videoOnly
    ? legend
    : mode === 'audio'
      ? 'Tom do áudio · a música não tem tom definido'
      : mode === 'steps'
        ? 'a música não tem tom definido'
        : officialKey
          ? legend
          : 'sem tom oficial definido';
  const apply = (next: number) => (mode === 'audio' ? audio!.setManualPitch(next) : onChange(next));
  const select = (index: number) => {
    const item = strip[index];
    if (item) apply(item.semitones);
  };
  const hasKey = strip.length > 0;
  const keyName =
    mode === 'key'
      ? shownKey
      : mode === 'none'
        ? null
        : nameAt(mode === 'audio' ? audio!.audioKey : null, value);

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
          <span className="font-mono text-[1.0625rem] font-bold text-chord">{keyName ?? '—'}</span>
        }
      />
      <DockTool
        label="Velocidade"
        disabled={!hasAudio}
        title={hasAudio ? undefined : 'Sem áudio de referência'}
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
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[0.9375rem] font-bold">
                  Tom {keyName}{' '}
                  <span className="font-mono text-[0.8125rem] font-semibold text-muted-foreground">
                    {strip[selected]?.diff}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => (mode === 'key' ? onChange(officialSemitones) : apply(0))}
                disabled={mode === 'key' ? !officialKey || isOfficial : value === 0}
                title={
                  mode !== 'key'
                    ? 'Voltar ao original'
                    : officialKey
                      ? `Voltar ao tom oficial (${officialKey})`
                      : 'Sem tom oficial definido'
                }
                className="h-11 shrink-0 rounded-full border px-3.5 text-[0.8125rem] font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
              >
                {mode !== 'key' ? 'Original' : `Oficial${officialKey ? ` (${officialKey})` : ''}`}
              </button>
            </>
          )}
        </div>
        {/* Linha própria: ao lado do play não sobra largura em tela estreita. */}
        {tomOpen && hasKey && (
          <div className="text-[0.8125rem] leading-tight text-muted-foreground">{note}</div>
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
