import { readLocalVideoKey } from '@/lib/video-keys';
import type { SongLink } from './song-links';

/** Quanto tempo o app escuta o vídeo (s). */
export const LISTEN_SECONDS = 20;

/** Tom do vídeo: o do banco (salvo por quem edita links) ou, senão, o guardado neste aparelho. */
export function videoKeyOf(link: Pick<SongLink, 'id' | 'detectedKey'> | undefined): string | null {
  if (!link) return null;
  return link.detectedKey ?? readLocalVideoKey(link.id);
}
