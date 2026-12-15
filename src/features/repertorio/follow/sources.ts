/** Fontes de mídia que o modo Acompanhar sabe seguir: vídeos do YouTube e áudios de referência. */
import type { MediaItem } from '@/features/audio';
import { mediaTitle } from '@/features/audio';
import { parseMedia } from '@/lib/media-embed';
import type { SongLink } from '../song-links';
import type { SongTimings, SourceKind } from './timings';

export interface FollowSource {
  /** `link:<id>` ou `audio:<id>`: identifica a fonte na tela e na URL. */
  key: string;
  kind: SourceKind;
  id: string;
  label: string;
  /** YouTube: id do vídeo. */
  videoId?: string;
  /** Áudio de referência. */
  audio?: MediaItem;
}

export function buildSources(
  links: readonly SongLink[],
  references: readonly MediaItem[],
): FollowSource[] {
  const sources: FollowSource[] = [];
  let youtube = 0;
  for (const link of links) {
    const media = parseMedia(link.url);
    if (media?.provider !== 'youtube') continue;
    youtube += 1;
    sources.push({
      key: `link:${link.id}`,
      kind: 'link',
      id: link.id,
      label: `Vídeo do YouTube ${youtube}`,
      videoId: media.id,
    });
  }
  references.forEach((audio, index) => {
    if (!audio.url) return;
    sources.push({
      key: `audio:${audio.id}`,
      kind: 'audio',
      id: audio.id,
      label: `Áudio: ${mediaTitle('reference', audio.label, references.length - index)}`,
      audio,
    });
  });
  return sources;
}

/** Abre na fonte que já tem tempos; sem nenhuma, na primeira (o vídeo vem antes do áudio). */
export function pickSource(
  sources: readonly FollowSource[],
  timings: readonly SongTimings[] | undefined,
): FollowSource | null {
  const withMarks = sources.find((s) =>
    timings?.some((t) => t.sourceKind === s.kind && t.sourceId === s.id && t.marks.length > 0),
  );
  return withMarks ?? sources[0] ?? null;
}
