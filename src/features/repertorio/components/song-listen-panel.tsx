import { Captions } from 'lucide-react';
import { ReferenceAudios } from '@/features/audio';
import { Button } from '@/components/ui/button';
import type { SongDetail } from '../api';
import { chartInfo } from '../song-key';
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
  onFollow,
}: {
  song: SongDetail;
  canManageSongs: boolean;
  followSemitones: number | null;
  shownKey: string | null;
  /** Abre o modo Acompanhar (tela cheia que segue a letra com o vídeo ou o áudio). */
  onFollow: () => void;
}) {
  const links = song.links ?? []; // cache salvo antes desta versão não tem a lista
  const canFollow = Boolean(song.chords?.trim() || song.lyrics?.trim());
  return (
    <div className="flex flex-col gap-4">
      {canFollow && (
        <div className="flex flex-col gap-1">
          <Button type="button" variant="outline" className="self-start" onClick={onFollow}>
            <Captions aria-hidden="true" />
            Acompanhar com a letra
          </Button>
          <p className="text-sm text-muted-foreground">
            Tela cheia: a letra acompanha o vídeo do YouTube ou o áudio de referência.
          </p>
        </div>
      )}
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
        chart={chartInfo(song.chords, song.original_key)}
      />
      {canManageSongs && (
        <SongLinksSection songId={song.id} title={song.title} artist={song.artist} links={links} />
      )}
    </div>
  );
}
