import { useState } from 'react';

/** Foto redonda de 40 px; sem foto (ou se ela falhar), a inicial. O espaço é sempre o mesmo. */
export function MemberAvatar({ name, url }: { name: string; url?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      aria-hidden="true"
      className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-semibold text-secondary-foreground"
    >
      {name.charAt(0).toUpperCase()}
      {url && failed !== url && (
        <img
          src={url}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(url)}
          className="absolute inset-0 size-10 object-cover"
        />
      )}
    </span>
  );
}
