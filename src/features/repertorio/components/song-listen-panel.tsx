import { ReferenceAudios } from '@/features/audio';
import type { SongDetail } from '../api';
import { SongLinksSection } from './song-links-section';

/**
 * Aba "Ouvir": todo o som da música. O player e a escolha do link (YouTube, Spotify, Deezer…)
 * ficam logo acima do painel (`SongPlayer`, que continua tocando em qualquer aba); aqui entram os
 * áudios de referência do ministério e, para quem edita, a lista de links.
 */
export function SongListenPanel({
  song,
  canManageSongs,
  followSemitones,
  shownKey,
}: {
  song: SongDetail;
  canManageSongs: boolean;
  followSemitones: number | null;
  shownKey: string | null;
}) {
  const links = song.links ?? []; // cache salvo antes desta versão não tem a lista
  return (
    <div className="flex flex-col gap-4">
      {links.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {canManageSongs
            ? 'Esta música ainda não tem link para ouvir. Adicione um abaixo.'
            : 'Esta música ainda não tem link para ouvir.'}
        </p>
      )}
      <ReferenceAudios
        songId={song.id}
        songTitle={song.title}
        followSemitones={followSemitones}
        shownKey={shownKey}
      />
      {canManageSongs && (
        <SongLinksSection songId={song.id} title={song.title} artist={song.artist} links={links} />
      )}
    </div>
  );
}
