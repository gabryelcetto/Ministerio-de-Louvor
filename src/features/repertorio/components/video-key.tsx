import { Mic, Music, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { KEY_FAILURE_MESSAGES } from '@/features/audio';
import { friendlyError } from '@/lib/errors';
import type { ChartInfo, KeyAnalysis } from '@/lib/audio/key-detect';
import { HIGH_CONFIDENCE } from '@/lib/audio/key-detect';
import { analyzeBlob } from '@/lib/audio/key-detect-client';
import { MICROPHONE_MESSAGES, MicrophoneError, recordMicrophone } from '@/lib/audio/microphone';
import { saveLocalVideoKey } from '@/lib/video-keys';
import type { SongLink } from '../song-links';
import { useSetLinkKey } from '../song-links';
import { LISTEN_SECONDS, videoKeyOf } from '../video-key';

type Phase =
  | { name: 'parado' }
  | { name: 'ouvindo'; remaining: number }
  | { name: 'analisando' }
  | { name: 'resultado'; result: KeyAnalysis }
  | { name: 'erro'; message: string };

/**
 * Tom de um vídeo ouvindo pelo microfone: o YouTube não deixa o app acessar o som e o player não
 * muda de tom. O microfone abre SÓ depois do toque, sem eco/ruído/ganho automáticos, por 20 s; o
 * som é analisado no aparelho e descartado. Quem edita links salva no link; os outros, só aqui.
 */
export function ListenForKey({
  songId,
  link,
  canEditLinks,
  chart,
  onSaved,
}: {
  songId: string;
  link: SongLink;
  canEditLinks: boolean;
  chart: ChartInfo | null;
  /** Avisa que o tom do link mudou (para a cifra acompanhar). */
  onSaved: (key: string | null) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ name: 'parado' });
  const [saveError, setSaveError] = useState<unknown>(null);
  const abort = useRef<AbortController | null>(null);
  const setLinkKey = useSetLinkKey(songId);
  const known = videoKeyOf(link);

  // Sair da tela (ou trocar de link) para a escuta: o microfone fecha.
  useEffect(() => () => abort.current?.abort(), []);

  const start = async () => {
    setSaveError(null);
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ name: 'ouvindo', remaining: LISTEN_SECONDS });
    try {
      const blob = await recordMicrophone(LISTEN_SECONDS, {
        signal: controller.signal,
        onTick: (remaining) => setPhase({ name: 'ouvindo', remaining }),
      });
      if (controller.signal.aborted) return setPhase({ name: 'parado' });
      setPhase({ name: 'analisando' });
      const result = await analyzeBlob(blob, { chart, signal: controller.signal });
      if (controller.signal.aborted) return setPhase({ name: 'parado' });
      if (!result.tom) {
        return setPhase({ name: 'erro', message: KEY_FAILURE_MESSAGES[result.motivo ?? 'ruido'] });
      }
      setPhase({ name: 'resultado', result });
    } catch (error) {
      if (controller.signal.aborted) return setPhase({ name: 'parado' });
      setPhase({
        name: 'erro',
        message:
          error instanceof MicrophoneError
            ? MICROPHONE_MESSAGES[error.problem]
            : friendlyError(error, 'Não foi possível ouvir o vídeo.'),
      });
    }
  };

  const save = async (key: string) => {
    setSaveError(null);
    try {
      if (canEditLinks) await setLinkKey.mutateAsync({ linkId: link.id, key });
      else saveLocalVideoKey(link.id, key);
      onSaved(key);
      setPhase({ name: 'parado' });
    } catch (error) {
      setSaveError(error);
    }
  };

  const clear = async () => {
    setSaveError(null);
    try {
      if (canEditLinks && link.detectedKey) {
        await setLinkKey.mutateAsync({ linkId: link.id, key: null });
      }
      saveLocalVideoKey(link.id, null);
      onSaved(null);
    } catch (error) {
      setSaveError(error);
    }
  };

  return (
    <section
      aria-label="Tom do vídeo"
      className="flex flex-col gap-2 rounded-xl border bg-card p-3"
    >
      <h3 className="section-label">Tom do vídeo</h3>
      <p className="text-sm text-muted-foreground">
        O YouTube não deixa o app acessar o som do vídeo, e o player não muda de tom. Para descobrir
        o tom, o app escuta pelo microfone por {LISTEN_SECONDS} segundos: deixe o vídeo tocando
        alto, perto do aparelho. O som é analisado aqui e descartado — nada é gravado em arquivo nem
        enviado.
      </p>
      {known && phase.name === 'parado' && (
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <Music aria-hidden="true" className="size-4 text-chord" />
          Tom do vídeo: {known}
          <span className="font-normal text-muted-foreground">
            {link.detectedKey ? '(salvo no link)' : '(só neste aparelho)'}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => void clear()}>
            Limpar
          </Button>
        </p>
      )}
      {phase.name === 'ouvindo' && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
          <Mic aria-hidden="true" className="size-4 text-destructive" />
          Ouvindo… faltam {phase.remaining} s
          <Button type="button" size="sm" variant="outline" onClick={() => abort.current?.abort()}>
            Cancelar
          </Button>
        </div>
      )}
      {phase.name === 'analisando' && (
        <p role="status" className="text-sm text-muted-foreground">
          Analisando tom…
        </p>
      )}
      {phase.name === 'resultado' && phase.result.tom && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">
            {phase.result.confianca >= HIGH_CONFIDENCE
              ? `Tom ${phase.result.tom} detectado`
              : `Parece estar em ${phase.result.tom}`}
          </span>
          <Button type="button" size="sm" onClick={() => void save(phase.result.tom!)}>
            Usar este tom
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void start()}>
            <RotateCcw aria-hidden="true" />
            Ouvir de novo
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setPhase({ name: 'parado' })}
          >
            Descartar
          </Button>
        </div>
      )}
      {phase.name === 'erro' && (
        <p role="alert" className="text-sm text-destructive">
          {phase.message}
        </p>
      )}
      {saveError ? (
        <p role="alert" className="text-sm text-destructive">
          {friendlyError(saveError, 'Não foi possível salvar o tom.')}
        </p>
      ) : null}
      {(phase.name === 'parado' || phase.name === 'erro') && (
        <Button type="button" variant="outline" className="self-start" onClick={() => void start()}>
          <Mic aria-hidden="true" />
          Descobrir tom ouvindo
        </Button>
      )}
      {!canEditLinks && (
        <p className="text-[0.8125rem] text-muted-foreground">
          Quem não edita os links guarda o tom só neste aparelho.
        </p>
      )}
    </section>
  );
}

/** Enquanto o vídeo toca, a cifra mostra o tom do vídeo; um toque volta ao tom do culto. */
export function VideoKeyToggle({
  videoKey,
  churchKey,
  following,
  onToggle,
}: {
  videoKey: string;
  churchKey: string | null;
  following: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-1.5 font-semibold">
        <Music aria-hidden="true" className="size-4 text-chord" />
        {following ? `Cifra no tom do vídeo (${videoKey})` : `Vídeo em ${videoKey}`}
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-auto min-h-11 max-w-full py-1 whitespace-normal"
        onClick={onToggle}
      >
        {following
          ? `Voltar ao tom do culto${churchKey ? ` (${churchKey})` : ''}`
          : `Mostrar no tom do vídeo (${videoKey})`}
      </Button>
    </div>
  );
}
