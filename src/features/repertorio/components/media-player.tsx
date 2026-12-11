import { ExternalLink, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { parseMedia, PROVIDER_NAME, type EmbeddableMedia } from '@/lib/media-embed';
import { cn } from '@/lib/utils';
import { mediaHost } from '../song-key';

const SIZE = {
  youtube: 'aspect-video',
  spotify: 'h-[152px]',
  deezer: 'h-[150px]',
} as const;

const LINK_CLASS =
  'inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg font-semibold text-brand-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Link da música na tela dela. YouTube, Spotify e Deezer ganham o botão "Ouvir": o player de fora
 * só é carregado depois do toque (nada de terceiros ao abrir a música, e poupa os dados do
 * celular). Os outros links ficam como sempre. Nada é baixado nem guardado.
 */
export function MediaPlayer({ url, title }: { url: string; title: string }) {
  const media = parseMedia(url);
  return (
    <div className="flex flex-col gap-2">
      {/* key: trocar o link da música fecha o player anterior. */}
      {media && <Embed key={media.src} media={media} title={title} />}
      <a href={url} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        <ExternalLink aria-hidden="true" className="size-4" />
        {media
          ? `Abrir no ${PROVIDER_NAME[media.provider]}`
          : `Ouvir / assistir (${mediaHost(url)})`}
        <span className="sr-only">(abre em nova aba)</span>
      </a>
    </div>
  );
}

function Embed({ media, title }: { media: EmbeddableMedia; title: string }) {
  const [open, setOpen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  // O botão some: o foco vai para o player.
  useEffect(() => {
    if (open) frame.current?.focus();
  }, [open]);

  return (
    <>
      {open ? (
        <iframe
          ref={frame}
          src={media.src}
          title={`Player do ${PROVIDER_NAME[media.provider]}: ${title}`}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation"
          allow="autoplay"
          className={cn('w-full rounded-xl border-0 bg-chip', SIZE[media.provider])}
        />
      ) : (
        <Button type="button" needsNetwork className="self-start" onClick={() => setOpen(true)}>
          <Play aria-hidden="true" />
          Ouvir
        </Button>
      )}
      {media.provider !== 'youtube' && (
        <p className="text-caption text-muted-foreground">
          No Deezer e no Spotify o trecho é de 30 s. A música inteira toca no YouTube.
        </p>
      )}
    </>
  );
}
