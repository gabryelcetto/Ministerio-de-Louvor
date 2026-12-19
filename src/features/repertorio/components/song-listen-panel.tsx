import { Captions, Copy, ExternalLink, Metronome, Plus } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { ReferenceAudios, useSongAudio } from '@/features/audio';
import { Button } from '@/components/ui/button';
import { parseMedia } from '@/lib/media-embed';
import type { SongDetail } from '../api';
import { chartInfo } from '../song-key';
import { youtubeSearchUrl } from '../song-lookup';
import { RepertoireLink } from './repertoire-link';
import { SongLinksSection } from './song-links-section';

// Fora do pacote inicial: só baixa quando a pessoa abre as ferramentas de ensaio.
const EnsaioPanel = lazy(() => import('../ensaio/ensaio-panel'));

/**
 * Atalho para a pessoa achar um playback e copiar o link do vídeo. O app só abre a busca: não lê,
 * baixa nem extrai áudio de lugar nenhum.
 */
function PlaybackHelp({ song, videoUrl }: { song: SongDetail; videoUrl?: string }) {
  const [copied, setCopied] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(videoUrl!);
      setCopied('Link copiado.');
    } catch {
      setCopied('Não deu para copiar. Abra o vídeo e copie o endereço.');
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <a
            href={youtubeSearchUrl([song.title, song.artist, 'playback'].filter(Boolean).join(' '))}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink aria-hidden="true" />
            Procurar playback
            <span className="sr-only">(abre em nova aba)</span>
          </a>
        </Button>
        {videoUrl && (
          <Button type="button" variant="outline" onClick={() => void copy()}>
            <Copy aria-hidden="true" />
            Copiar link do vídeo
          </Button>
        )}
        <RepertoireLink />
      </div>
      <p className="text-sm text-muted-foreground">
        Se você já tem o playback ou uma gravação, envie o arquivo aqui.
      </p>
      <p role="status" className="text-sm font-semibold empty:hidden">
        {copied}
      </p>
    </div>
  );
}

/**
 * Aba "Ouvir": todo o som da música. O player e a escolha do link (YouTube, Spotify, Deezer…)
 * ficam logo acima do painel (`SongPlayer`, que continua tocando em qualquer aba); aqui entram os
 * áudios de referência do ministério e, para quem edita, a lista de links.
 */
export function SongListenPanel({
  song,
  canManageSongs,
  onFollow,
}: {
  song: SongDetail;
  canManageSongs: boolean;
  /** Abre o modo Acompanhar (tela cheia que segue a letra com o vídeo ou o áudio). */
  onFollow: () => void;
}) {
  const links = song.links ?? []; // cache salvo antes desta versão não tem a lista
  const canFollow = Boolean(song.chords?.trim() || song.lyrics?.trim());
  const [ensaio, setEnsaio] = useState(false);
  const audio = useSongAudio();
  const videoOnly =
    audio?.ready && audio.references.length === 0 && links.some((l) => parseMedia(l.url) !== null);
  // Leva aos botões de "Áudios de referência", logo abaixo (gravar ou enviar arquivo).
  const addAudio = () => {
    const section = document.getElementById('audios-referencia');
    section?.scrollIntoView?.({ block: 'start' });
    section?.querySelector<HTMLButtonElement>('button[data-gravar]')?.focus();
  };
  return (
    <div className="flex flex-col gap-4">
      {videoOnly && (
        <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
          <p className="text-sm">
            O som do vídeo não muda de tom. Para tocar em outro tom, adicione um áudio (gravação do
            ministério ou arquivo seu).
          </p>
          {/* Como em "Áudios de referência": qualquer integrante envia, com internet. */}
          <Button
            type="button"
            variant="outline"
            className="self-start"
            needsNetwork
            onClick={addAudio}
          >
            <Plus aria-hidden="true" />
            Adicionar áudio
          </Button>
        </div>
      )}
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
      <PlaybackHelp song={song} videoUrl={links.find((l) => l.platform === 'youtube')?.url} />
      <ReferenceAudios
        songId={song.id}
        songTitle={song.title}
        chart={chartInfo(song.chords, song.original_key)}
      />
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          variant="outline"
          className="self-start"
          aria-expanded={ensaio}
          onClick={() => setEnsaio(!ensaio)}
        >
          <Metronome aria-hidden="true" />
          {ensaio ? 'Fechar ferramentas de ensaio' : 'Ferramentas de ensaio'}
        </Button>
        {!ensaio && (
          <p className="text-sm text-muted-foreground">
            Metrônomo com pré-contagem, repetir um trecho e afinador.
          </p>
        )}
        {ensaio && (
          <Suspense
            fallback={
              <p role="status" className="text-sm text-muted-foreground">
                Carregando…
              </p>
            }
          >
            <EnsaioPanel song={song} links={links} />
          </Suspense>
        )}
      </div>
      {canManageSongs && (
        <SongLinksSection songId={song.id} title={song.title} artist={song.artist} links={links} />
      )}
    </div>
  );
}
