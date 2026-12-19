/**
 * Link do YouTube → player embutido. O endereço do iframe é montado SÓ a partir do provedor e do ID
 * validado por regex: a URL guardada nunca vai para o `src`. A conferência de https, host exato,
 * usuário/porta e ID é a mesma da busca (supabase/functions/_shared/song-lookup.ts).
 */
import { parseSupportedLink } from '../../supabase/functions/_shared/song-lookup.ts';

export type MediaProvider = 'youtube';

export interface EmbeddableMedia {
  provider: MediaProvider;
  id: string;
  src: string;
}

/** `null`: não é um vídeo que dê para tocar aqui dentro. */
export function parseMedia(url: string | null | undefined): EmbeddableMedia | null {
  const link = url ? parseSupportedLink(url.trim()) : null;
  if (!link?.id) return null;
  const src = `https://www.youtube-nocookie.com/embed/${link.id}`;
  return { provider: link.provider, id: link.id, src };
}
