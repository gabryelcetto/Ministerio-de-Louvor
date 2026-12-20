import { Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { usePermission, useSession } from '@/features/auth';
import type { ChartInfo } from '@/lib/audio/key-detect';
import { friendlyError } from '@/lib/errors';
import { compressAudio, savedNote, sourceProblem } from '@/lib/audio/compress';
import { extensionFor } from '@/lib/audio/format';
import { audioFileProblem, formatBytes, MAX_AUDIO_BYTES } from '@/lib/audio/limits';
import { formatSemitoneShift } from '@/lib/audio/semitones';
import {
  MAX_REFERENCES_PER_SONG,
  readAudioDuration,
  useSongReferences,
  useUploadAudio,
} from '../api';
import { useAudioNaming } from './use-audio-naming';
import { AudioRecorder, UploadProgress } from './audio-recorder';
import { useSongAudio } from '../song-audio';
import { useKeyAnalysis } from '../use-key-analysis';
import { KeyRow } from './key-row';
import { AudioSettingsPanel } from './audio-settings-panel';
import { MediaList } from './media-list';
import { StorageNotice } from './storage-notice';

/** Teto de uma gravação feita na aba Ouvir. */
const REHEARSAL_MAX_SECONDS = 12 * 60;

/**
 * Áudios de referência da música (não expiram, até 3 por música): gravar na hora ou enviar um
 * arquivo, dar nome e ouvir. O tom do player acompanha o tom escolhido na cifra:
 * `followSemitones` = diferença do tom original para o tom na tela.
 */
export function ReferenceAudios({
  songId,
  followSemitones = null,
  shownKey = null,
  songTitle,
  chart = null,
}: {
  songId: string;
  /** Título da música: começo do nome dos arquivos baixados. */
  songTitle?: string;
  /** Só fora da tela da música: lá o tom vem do contexto do áudio. */
  followSemitones?: number | null;
  shownKey?: string | null;
  /** Cifra da música: com ela o tom do áudio sai bem mais certo. */
  chart?: ChartInfo | null;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const references = useSongReferences(songId);
  const songAudio = useSongAudio();
  const upload = useUploadAudio('reference', songId);
  const naming = useAudioNaming('reference', songId);
  const { session } = useSession();
  const canManageSongs = usePermission('songs.manage');
  const analysis = useKeyAnalysis(songId, chart);
  // Gravações novas: esperam o áudio aparecer na lista (com o link para tocar) para serem analisadas.
  const queued = useRef(new Set<string>());
  useEffect(() => {
    if (queued.current.size === 0 || !references.data) return;
    for (const item of references.data) {
      if (!queued.current.has(item.id) || !item.url) continue;
      queued.current.delete(item.id);
      void analysis.discover(item);
    }
  }, [references.data, analysis]);
  const [problem, setProblem] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [saved, setSaved] = useState('');
  // O banco recusa o 4º; aqui só evitamos que a pessoa grave ou escolha um arquivo à toa.
  const full = (references.data?.length ?? 0) >= MAX_REFERENCES_PER_SONG;

  const send = async (original: File) => {
    setProblem(null);
    setSaved('');
    const early = sourceProblem(original);
    if (early) {
      setProblem(early);
      return;
    }
    setPreparing(true);
    const duration = await readAudioDuration(original);
    const file = await compressAudio(original, duration);
    setPreparing(false);
    const issue = audioFileProblem(file);
    if (issue) {
      setProblem(issue);
      return;
    }
    setSaved(savedNote(original.size, file.size));
    setLastFile(file);
    setProgress(0);
    upload.mutate(
      {
        blob: file,
        mimeType: file.type || 'audio/mpeg',
        extension: extensionFor(file.type, file.name),
        durationSeconds: duration,
        onProgress: setProgress,
      },
      {
        onSuccess: (mediaId) => {
          naming.open(mediaId, null, true);
          void analysis.analyzeFile(mediaId, file); // tom e BPM em segundo plano
        },
      },
    );
  };

  const following = songAudio
    ? songAudio.audioKey && songAudio.playKey
      ? { key: songAudio.playKey, semitones: songAudio.pitch }
      : null
    : followSemitones !== null && shownKey
      ? { key: shownKey, semitones: followSemitones }
      : null;
  const shift = following ? `${following.key}: ${formatSemitoneShift(following.semitones)}` : null;

  return (
    <section
      id="audios-referencia"
      aria-labelledby={`${id}-titulo`}
      className="flex scroll-mt-20 flex-col gap-3"
    >
      <div className="flex flex-col gap-3">
        <h2 id={`${id}-titulo`} className="section-label">
          Áudios de referência
        </h2>

        <StorageNotice />
        <AudioRecorder
          kind="reference"
          targetId={songId}
          startLabel="Gravar ensaio"
          large
          maxSeconds={REHEARSAL_MAX_SECONDS}
          autoGainControl={false}
          preview
          disabled={full || upload.isPending || preparing}
          onUploaded={(mediaId) => {
            queued.current.add(mediaId);
          }}
          extraActions={
            <>
              <Button
                type="button"
                needsNetwork
                variant="outline"
                onClick={() => inputRef.current?.click()}
                disabled={full || upload.isPending || preparing}
              >
                <Upload aria-hidden="true" />
                Enviar áudio
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept="audio/*"
                className="sr-only"
                aria-label="Arquivo de áudio de referência"
                disabled={full}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void send(file);
                }}
              />
            </>
          }
          hint={
            <>
              Grave na hora ou envie um arquivo, no máximo {MAX_REFERENCES_PER_SONG} por música.
              Arquivo grande é diminuído antes do envio (limite de {formatBytes(MAX_AUDIO_BYTES)}).
              O tom do áudio acompanha o tom escolhido na cifra
              {shift ? ` (agora ${shift})` : ''}.
            </>
          }
        />
      </div>

      {full && (
        <p role="status" className="text-sm font-medium">
          Esta música já tem {MAX_REFERENCES_PER_SONG} áudios de referência. Apague um para gravar
          ou enviar outro.
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {(preparing || saved) && (
        <p role="status" className="text-sm font-semibold">
          {preparing ? 'Diminuindo o arquivo…' : saved}
        </p>
      )}
      {upload.isPending && <UploadProgress value={progress} />}
      {upload.isError && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {friendlyError(upload.error, 'Não foi possível enviar o áudio.')}
          {lastFile && !full && (
            <Button
              type="button"
              needsNetwork
              variant="outline"
              size="sm"
              onClick={() => void send(lastFile)}
            >
              Tentar de novo
            </Button>
          )}
        </p>
      )}
      {references.isPending ? (
        <LoadingState label="Carregando áudios…" />
      ) : references.isError ? (
        <ErrorState onRetry={() => void references.refetch()} />
      ) : (
        <MediaList
          items={references.data}
          kind="reference"
          targetId={songId}
          followSemitones={followSemitones}
          followLabel={shift ?? undefined}
          onRename={(item) => naming.open(item.id, item.label, false)}
          // Na tela da música, o áudio toca no dock (embaixo); aqui só se escolhe qual.
          onSelect={songAudio ? (item) => songAudio.select(item.id) : undefined}
          selectedId={songAudio?.selected?.id ?? null}
          emptyText="Nenhum áudio de referência ainda."
          downloadPrefix={songTitle}
          extra={(item) => (
            <KeyRow
              item={item}
              canWrite={canManageSongs || item.createdBy === session?.user.id}
              analyzing={analysis.analyzing.has(item.id)}
              disabled={analysis.busy}
              error={analysis.errors[item.id]}
              onDiscover={() => void analysis.discover(item)}
              onSet={(key) => analysis.setManual(item, key)}
            />
          )}
        />
      )}
      {songAudio?.selected && (
        <AudioSettingsPanel
          state={songAudio}
          canCorrect={canManageSongs || songAudio.selected.createdBy === session?.user.id}
        />
      )}
      {naming.dialog}
    </section>
  );
}
