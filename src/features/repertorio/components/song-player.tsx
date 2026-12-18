import { ChevronDown, ChevronUp, ExternalLink, Music, Play, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import type { ChartInfo } from '@/lib/audio/key-detect';
import { formatSemitoneShift, shortestSemitones } from '@/lib/audio/semitones';
import { parseMedia, type EmbeddableMedia } from '@/lib/media-embed';
import { PLATFORM_NAME, PLATFORMS, type LinkPlatform } from '@/lib/song-links';
import { cn } from '@/lib/utils';
import type { SongLink } from '../song-links';
import { mediaHost, safeMediaUrl } from '../song-key';
import { videoKeyOf } from '../video-key';
import { ListenForKey, VideoKeyToggle } from './video-key';

/** Aberto e recolhido: recolhido continua visível (não toca escondido). */
const SIZE: Record<EmbeddableMedia['provider'], { open: string; small: string }> = {
  youtube: { open: 'aspect-video w-full', small: 'aspect-video w-32 shrink-0' },
  spotify: { open: 'h-[152px] w-full', small: 'h-20 w-full' },
  deezer: { open: 'h-[150px] w-full', small: 'h-[92px] w-full' },
};

/** Em tela estreita o rótulo quebra a linha em vez de empurrar a página. */
const PLAYER_BUTTON = 'h-auto min-h-11 max-w-full whitespace-normal';

/**
 * "Onde ouvir": uma aba por plataforma. O player (iframe de terceiro) só carrega depois do toque em
 * "Ouvir", e existe um de cada vez: trocar de aba ou de link fecha o anterior. Com o player aberto,
 * o bloco fica preso abaixo do cabeçalho e dá para recolher. Nada é tocado por script.
 */
export function SongPlayer({
  links,
  title,
  canManage,
  showPicker = true,
  songId,
  chart = null,
  churchKey = null,
  followVideo = true,
  onVideoKey,
  onLinkKey,
  onToggleFollowVideo,
}: {
  links: SongLink[];
  title: string;
  canManage: boolean;
  /** Para gravar o tom do vídeo (descobrir ouvindo). */
  songId?: string;
  chart?: ChartInfo | null;
  /** Tom do culto na tela (para o botão "Voltar ao tom do culto"). */
  churchKey?: string | null;
  followVideo?: boolean;
  /** Tom do vídeo aberto (null: nenhum vídeo com tom conhecido tocando). */
  onVideoKey?: (key: string | null) => void;
  /** Tom conhecido do link escolhido, tocando ou não. */
  onLinkKey?: (key: string | null) => void;
  onToggleFollowVideo?: () => void;
  /**
   * Abas de plataforma, botão "Ouvir" e "Abrir em". Fora da aba "Ouvir" da música fica `false`:
   * o player já aberto continua visível (e tocando), mas a escolha do link só aparece na aba.
   */
  showPicker?: boolean;
}) {
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<LinkPlatform, HTMLButtonElement | null>>>({});
  const [chosenTab, setTab] = useState<LinkPlatform | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [keyVersion, setKeyVersion] = useState(0);

  const safe = links.filter((link) => safeMediaUrl(link.url));
  const tabs = PLATFORMS.filter((p) => safe.some((link) => link.platform === p));
  const tab = chosenTab && tabs.includes(chosenTab) ? chosenTab : tabs[0];
  const group = safe.filter((link) => link.platform === tab);
  const link = group.find((l) => l.id === chosenId) ?? group[0];
  const media = link ? parseMedia(link.url) : null;
  const open = media !== null && playing === media.src;
  // `keyVersion` muda quando o tom do aparelho é salvo (o localStorage não avisa a tela).
  const videoKey = open && media.provider === 'youtube' ? videoKeyOf(link) : null;
  useEffect(() => {
    onVideoKey?.(videoKey);
  }, [videoKey, keyVersion, onVideoKey]);
  // Tom do link escolhido, com o player aberto ou não (a legenda do rodapé usa).
  const linkKey = videoKeyOf(link);
  useEffect(() => {
    onLinkKey?.(linkKey);
  }, [linkKey, onLinkKey]);
  if (!tab || !link) return null;

  const small = open && collapsed;
  // Recolhido, o vídeo vira miniatura com os botões ao lado.
  const thumb = small && media.provider === 'youtube';
  // O tom na cifra é o do vídeo enquanto ela o acompanha; fora disso, o do culto.
  const sheetKey = videoKey && followVideo ? videoKey : churchKey;
  const shift = shortestSemitones(linkKey, sheetKey);
  const name = PLATFORM_NAME[tab];
  // Fora da aba "Ouvir" só o player aberto aparece; fechado, não há nada para mostrar.
  if (!showPicker && !open) return null;

  const select = (next: LinkPlatform, id: string | null = null) => {
    setTab(next);
    setChosenId(id);
    setPlaying(null);
    setCollapsed(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length]!;
    select(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      {showPicker && (
        <div className="flex flex-col gap-2">
          <div
            role="tablist"
            aria-label="Plataforma"
            onKeyDown={onKeyDown}
            className="flex gap-1 rounded-lg bg-chip p-1"
          >
            {tabs.map((p) => (
              <button
                key={p}
                ref={(el) => {
                  tabRefs.current[p] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-${p}`}
                aria-selected={p === tab}
                aria-controls={`${baseId}-painel`}
                tabIndex={p === tab ? 0 : -1}
                onClick={() => p !== tab && select(p)}
                className={cn(
                  'min-h-11 flex-1 rounded-md text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  p === tab ? 'bg-card shadow-sm' : 'text-muted-foreground',
                )}
              >
                {PLATFORM_NAME[p]}
              </button>
            ))}
          </div>
          {group.length > 1 && (
            <div role="group" aria-label={`Links do ${name}`} className="flex flex-wrap gap-2">
              {group.map((l, index) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={l.id === link.id}
                  onClick={() => l.id !== link.id && select(tab, l.id)}
                  className={cn(
                    'min-h-11 rounded-lg border px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    l.id === link.id ? 'bg-brand-soft text-brand-text' : 'text-muted-foreground',
                  )}
                >
                  Link {index + 1}
                </button>
              ))}
            </div>
          )}
          {linkKey && sheetKey && shift ? (
            <p className="inline-flex min-h-8 items-center gap-1.5 self-start rounded-full border bg-card px-3 text-[0.8125rem] font-semibold">
              <Music aria-hidden="true" className="size-3.5 text-chord" />
              {`Vídeo em ${linkKey} · cifra em ${sheetKey} (${formatSemitoneShift(shift)})`}
            </p>
          ) : null}
        </div>
      )}

      {/* Só o player e os botões dele ficam presos no topo: o resto rola e não cobre a cifra. */}
      <section
        aria-label="Onde ouvir"
        data-player-open={open || undefined}
        className={cn(
          !media && 'hidden',
          'min-w-0',
          open && 'sticky top-14 z-20 rounded-xl border bg-card p-2 shadow-md',
        )}
      >
        <div
          role={showPicker ? 'tabpanel' : undefined}
          id={`${baseId}-painel`}
          aria-labelledby={showPicker ? `${baseId}-${tab}` : undefined}
          className={cn('flex min-w-0 gap-2', thumb ? 'items-center' : 'flex-col')}
        >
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
              <iframe
                key={media.src}
                src={media.src}
                title={`Player do ${name}: ${title}`}
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation"
                allow="autoplay; encrypted-media"
                tabIndex={0}
                className={cn(
                  'rounded-lg border-0',
                  SIZE[media.provider][small ? 'small' : 'open'],
                )}
              />
              {/* Sempre no mesmo lugar: recolher não pode recarregar o iframe. */}
              <div className={cn('flex min-w-0 flex-col', thumb ? 'flex-1 gap-1' : 'gap-2')}>
                {videoKey && onToggleFollowVideo && (
                  <VideoKeyToggle
                    videoKey={videoKey}
                    churchKey={churchKey}
                    following={followVideo}
                    onToggle={onToggleFollowVideo}
                  />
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

      {showPicker && media?.provider === 'youtube' && songId && (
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
              {media.provider === 'youtube'
                ? canManage
                  ? 'O vídeo não carregou ou está bloqueado? Abra no YouTube ou adicione outro link em “Links de onde ouvir”.'
                  : 'O vídeo não carregou ou está bloqueado? Abra no YouTube.'
                : `Para ouvir inteira, entre no ${name} neste navegador; sem login toca só um trecho. No YouTube toca inteira.`}
            </p>
          )}
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-brand-text underline underline-offset-2"
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            {tab === 'other' ? `Abrir link (${mediaHost(link.url)})` : `Abrir em ${name}`}
          </a>
        </div>
      )}
    </>
  );
}
