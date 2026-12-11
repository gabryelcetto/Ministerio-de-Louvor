/**
 * Link da música → player embutido. O endereço do iframe é montado SÓ a partir do provedor e do ID
 * validado por regex: a URL guardada nunca vai para o `src`. A conferência de https, host exato,
 * usuário/porta e ID é a mesma da busca (supabase/functions/_shared/song-lookup.ts).
 */
import {
  parseSupportedLink,
  type LinkProvider,
} from '../../supabase/functions/_shared/song-lookup.ts';

export type MediaProvider = LinkProvider;

export interface EmbeddableMedia {
  provider: MediaProvider;
  id: string;
  src: string;
}

export const PROVIDER_NAME: Record<MediaProvider, string> = {
  youtube: 'YouTube',
  spotify: 'Spotify',
  deezer: 'Deezer',
};

const EMBED: Record<MediaProvider, (id: string) => string> = {
  youtube: (id) => `https://www.youtube-nocookie.com/embed/${id}`,
  spotify: (id) => `https://open.spotify.com/embed/track/${id}`,
  deezer: (id) => `https://widget.deezer.com/widget/auto/track/${id}`,
};

/** `null`: não é uma música que dê para tocar aqui dentro (a tela mostra só o link). */
export function parseMedia(url: string | null | undefined): EmbeddableMedia | null {
  const link = url ? parseSupportedLink(url.trim()) : null;
  if (!link?.id) return null;
  return { provider: link.provider, id: link.id, src: EMBED[link.provider](link.id) };
}
