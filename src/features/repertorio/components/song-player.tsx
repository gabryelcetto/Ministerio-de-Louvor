import { ChevronDown, ChevronUp, ExternalLink, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useSongAudio } from '@/features/audio';
import type { ChartInfo } from '@/lib/audio/key-detect';
import { parseMedia, type EmbeddableMedia } from '@/lib/media-embed';
import { cn } from '@/lib/utils';
import type { SongLink } from '../song-links';
import { safeMediaUrl } from '../song-key';
import { videoKeyOf } from '../video-key';
import { ListenForKey, VideoKeyBadge } from './video-key';
import { YouTubeFrame } from './youtube-frame';

/** Aberto e recolhido: recolhido continua visível (não toca escondido). */
const SIZE = { open: 'aspect-video w-full', small: 'aspect-video w-32 shrink-0' };

/** Em tela estreita o rótulo quebra a linha em vez de empurrar a página. */
const PLAYER_BUTTON = 'h-auto min-h-11 max-w-full whitespace-normal';

/**
 * Vídeo da música no YouTube. O player (iframe de terceiro) só carrega depois do toque em "Ouvir".
 * Com o player aberto, o bloco fica preso abaixo do cabeçalho e dá para recolher. Nada é tocado por
 * script.
 */
export function SongPlayer({
  links,
  title,
  canManage,
  showPicker = true,
  songId,
  chart = null,
  playKey = null,
  onPlayVideoKey,
  onLinkKey,
  onOpenProvider,
}: {
  links: SongLink[];
  title: string;
  canManage: boolean;
  /** Para gravar o tom do vídeo (descobrir ouvindo). */
  songId?: string;
  chart?: ChartInfo | null;
  /** Tom de tocar (o vídeo não muda a cifra: o selo oferece mudar). */
  playKey?: string | null;
  onPlayVideoKey?: (key: string) => void;
  /** Tom conhecido do link escolhido, tocando ou não. */
  onLinkKey?: (key: string | null) => void;
  /** Player aberto agora (null: nenhum). */
  onOpenProvider?: (provider: EmbeddableMedia['provider'] | null) => void;
  /**
   * Escolha do vídeo, botão "Ouvir" e "Abrir no YouTube". Fora da aba "Ouvir" da música fica
   * `false`: o player já aberto continua visível (e tocando), mas os botões só aparecem na aba.
   */
  showPicker?: boolean;
}) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [keyVersion, setKeyVersion] = useState(0);

  // Só YouTube: links antigos de outros serviços ficam guardados, mas não tocam aqui.
  const videos = links.filter((l) => l.platform === 'youtube' && safeMediaUrl(l.url));
  const link = videos.find((l) => l.id === chosenId) ?? videos[0];
  const media = link ? parseMedia(link.url) : null;
  const open = media !== null && playing === media.src;
  // `keyVersion` muda quando o tom do aparelho é salvo (o localStorage não avisa a tela).
  // Tom do link escolhido, com o player aberto ou não.
  const linkKey = videoKeyOf(link);
  useEffect(() => {
    onLinkKey?.(linkKey);
  }, [linkKey, keyVersion, onLinkKey]);
  const provider = open ? media.provider : null;
  useEffect(() => {
    onOpenProvider?.(provider);
  }, [provider, onOpenProvider]);
  const speed = useSongAudio()?.speed ?? 1;
  if (!link) return null;

  const small = open && collapsed;
  // Recolhido, o vídeo vira miniatura com os botões ao lado.
  const thumb = small;
  const keyBadge =
    linkKey && onPlayVideoKey ? (
      <VideoKeyBadge videoKey={linkKey} playKey={playKey} onPlay={onPlayVideoKey} />
    ) : null;
  // Fora da aba "Ouvir" só o player aberto aparece; fechado, não há nada para mostrar.
  if (!showPicker && !open) return null;

  const select = (id: string) => {
    setChosenId(id);
    setPlaying(null);
    setCollapsed(false);
  };

  return (
    <>
      {showPicker && (videos.length > 1 || (!open && keyBadge)) && (
        <div className="flex flex-col gap-2">
          {videos.length > 1 && (
            <div role="group" aria-label="Vídeos da música" className="flex flex-wrap gap-2">
              {videos.map((l, index) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={l.id === link.id}
                  onClick={() => l.id !== link.id && select(l.id)}
                  className={cn(
                    'min-h-11 rounded-lg border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    l.id === link.id ? 'bg-brand-soft text-brand-text' : 'text-muted-foreground',
                  )}
                >
                  Vídeo {index + 1}
                </button>
              ))}
            </div>
          )}
          {!open && keyBadge}
        </div>
      )}

      {/* Só o player e os botões dele ficam presos no topo: o resto rola e não cobre a cifra. */}
      <section
        aria-label="Vídeo do YouTube"
        data-player-open={open || undefined}
        className={cn(
          !media && 'hidden',
          'min-w-0',
          open && 'sticky top-14 z-20 rounded-xl border bg-card p-2 shadow-md',
        )}
      >
        <div className={cn('flex min-w-0 gap-2', thumb ? 'items-center' : 'flex-col')}>
          {media && !open && (
            <Button
              type="button"
              variant="outline"
              className="h-12 self-start"
              needsNetwork
              onClick={() => setPlaying(media.src)}
            >
              <Play aria-hidden="true" />
              Ouvir
            </Button>
          )}
          {media && open && (
            <>
              <YouTubeFrame
                key={media.src}
                videoId={media.src.split('/').pop()!}
                title={`Player do YouTube: ${title}`}
                speed={speed}
                className={cn('overflow-hidden rounded-lg', SIZE[small ? 'small' : 'open'])}
              />
              {/* Sempre no mesmo lugar: recolher não pode recarregar o iframe. */}
              <div className={cn('flex min-w-0 flex-col', thumb ? 'flex-1 gap-1' : 'gap-2')}>
                {keyBadge}
                {speed !== 1 && (
                  <p className="text-[0.8125rem] text-muted-foreground">o tom do vídeo não muda</p>
                )}
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className={PLAYER_BUTTON}
                    aria-expanded={!collapsed}
                    onClick={() => setCollapsed((v) => !v)}
                  >
                    {collapsed ? (
                      <ChevronDown aria-hidden="true" />
                    ) : (
                      <ChevronUp aria-hidden="true" />
                    )}
                    {collapsed ? 'Expandir' : 'Recolher'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className={PLAYER_BUTTON}
                    onClick={() => setPlaying(null)}
                  >
                    <X aria-hidden="true" />
                    Fechar player
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {showPicker && media && songId && (
        <ListenForKey
          key={link.id}
          songId={songId}
          link={link}
          canEditLinks={canManage}
          chart={chart}
          onSaved={() => setKeyVersion((v) => v + 1)}
        />
      )}

      {showPicker && (
        <div className="flex flex-col gap-1">
          {media && (
            <p className="text-caption text-muted-foreground">
              {canManage
                ? 'O vídeo não carregou ou está bloqueado? Abra no YouTube ou troque o link abaixo.'
                : 'O vídeo não carregou ou está bloqueado? Abra no YouTube.'}
            </p>
          )}
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-brand-text underline underline-offset-2"
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            Abrir no YouTube
          </a>
        </div>
      )}
    </>
  );
}
