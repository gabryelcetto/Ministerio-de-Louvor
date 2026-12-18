import { useEffect, useRef, useState } from 'react';
import type { MediaClock } from '../follow/clock';
import { createYouTubeClock } from '../follow/youtube-clock';

/**
 * Player do YouTube pela IFrame API (host nocookie), criado só depois do toque em "Ouvir". Assim a
 * velocidade do rodapé vale no vídeo; o tom dele a plataforma não deixa mudar.
 */
export function YouTubeFrame({
  videoId,
  title,
  className,
  speed,
}: {
  videoId: string;
  title: string;
  className?: string;
  speed: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const clock = useRef<MediaClock | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const created = createYouTubeClock(element, videoId);
    clock.current = created;
    const name = () => element.querySelector('iframe')?.setAttribute('title', title);
    const off = created.onState((state) => {
      name();
      setError(state.status === 'error' ? (state.error?.message ?? null) : null);
    });
    return () => {
      off();
      created.destroy();
      clock.current = null;
    };
  }, [videoId, title]);

  useEffect(() => {
    clock.current?.setRate?.(speed);
  }, [speed, videoId]);

  return (
    <>
      <div ref={host} data-testid="youtube-player" className={className} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
