import { useQueryClient } from '@tanstack/react-query';
import { Check, TriangleAlert, Upload, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';
import {
  analyzeInBackground,
  readAudioDuration,
  setMediaKey,
  StorageNotice,
  uploadAudio,
  UploadProgress,
} from '@/features/audio';
import { suggestSong } from '@/lib/audio/batch';
import { compressAudio, savedNote, sourceProblem } from '@/lib/audio/compress';
import { extensionFor } from '@/lib/audio/format';
import { audioFileProblem, formatBytes, MAX_AUDIO_BYTES } from '@/lib/audio/limits';
import { friendlyError } from '@/lib/errors';
import { fetchSong, useSongSearch, type SongListItem } from '../api';
import { chartInfo } from '../song-key';

type Status = 'pronto' | 'enviando' | 'enviado' | 'erro' | 'recusado';

interface Item {
  key: number;
  file: File;
  /** null: a pessoa ainda não mexeu, vale a sugestão pelo nome. */
  chosen: string | null;
  status: Status;
  progress: number;
  message: string;
  /** "Arquivo diminuído: 40 MB → 4 MB." */
  note?: string;
}

const songOf = (item: Item, songs: SongListItem[]) =>
  item.chosen ?? suggestSong(item.file.name, songs) ?? '';

/** Envio de vários áudios de referência de uma vez: um de cada, com a música confirmada antes. */
export function BatchUploadPage() {
  const id = useId();
  const client = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);
  const songs = useSongSearch('', null).data ?? [];
  const [items, setItems] = useState<Item[]>([]);
  const [sending, setSending] = useState(false);

  const change = (key: number, patch: Partial<Item>) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const add = (files: File[]) =>
    setItems((list) => [
      ...list,
      ...files.map((file): Item => {
        const problem = sourceProblem(file);
        return {
          key: nextKey.current++,
          file,
          chosen: null,
          status: problem ? 'recusado' : 'pronto',
          progress: 0,
          message: problem ?? '',
        };
      }),
    ]);

  const waiting = items.filter((i) => i.status === 'pronto' || i.status === 'erro');
  const ready = waiting.filter((i) => songOf(i, songs));
  const done = items.filter((i) => i.status === 'enviado').length;

  const send = async () => {
    setSending(true);
    // Um de cada vez: o celular e a internet da igreja agradecem. Uma falha não para a fila.
    for (const item of ready) {
      const songId = songOf(item, songs);
      change(item.key, { status: 'enviando', chosen: songId, progress: 0, message: '' });
      try {
        change(item.key, { note: 'Preparando o arquivo…' });
        const duration = await readAudioDuration(item.file);
        const file = await compressAudio(item.file, duration);
        const issue = audioFileProblem(file);
        if (issue) {
          change(item.key, { status: 'recusado', message: issue });
          continue;
        }
        change(item.key, { note: savedNote(item.file.size, file.size) });
        const mediaId = await uploadAudio({
          kind: 'reference',
          targetId: songId,
          blob: file,
          mimeType: file.type || 'audio/mpeg',
          extension: extensionFor(file.type, file.name),
          durationSeconds: duration,
          onProgress: (progress) => change(item.key, { progress }),
        });
        change(item.key, { status: 'enviado' });
        void client.invalidateQueries({ queryKey: ['media'] });
        void analyzeInBackground(
          file,
          async () => {
            const song = await fetchSong(songId);
            return song ? chartInfo(song.chords, song.original_key) : null;
          },
          async (result) => {
            await setMediaKey({
              id: mediaId,
              key: result.tom,
              confidence: result.tom ? result.confianca : null,
              source: result.tom ? 'auto' : null,
              bpm: result.bpm,
            });
            await client.invalidateQueries({ queryKey: ['media'] });
          },
        );
      } catch (error) {
        change(item.key, {
          status: 'erro',
          message: friendlyError(error, 'Não foi possível enviar o áudio.'),
        });
      }
    }
    setSending(false);
  };

  return (
    <>
      <ScreenHeader title="Enviar áudios" back="/repertorio" />
      <section className="mx-auto flex max-w-[45rem] flex-col gap-3 pb-16">
        <p className="text-sm text-muted-foreground">
          Escolha vários arquivos e confira a música de cada um antes de enviar. Arquivo grande é
          diminuído antes do envio (limite de {formatBytes(MAX_AUDIO_BYTES)} cada).
        </p>
        <StorageNotice />
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={sending}
          onClick={() => inputRef.current?.click()}
        >
          <Upload aria-hidden="true" />
          Escolher arquivos
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="audio/*"
          multiple
          className="sr-only"
          aria-label="Arquivos de áudio"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            add(files);
          }}
        />

        <ul aria-label="Fila de envio" className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.key} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 text-sm break-all">
                  <span className="font-semibold">{item.file.name}</span>{' '}
                  <span className="text-muted-foreground">· {formatBytes(item.file.size)}</span>
                </p>
                {item.status !== 'enviando' && item.status !== 'enviado' && (
                  <button
                    type="button"
                    onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}
                    className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <X aria-hidden="true" className="size-4" />
                    <span className="sr-only">Tirar {item.file.name} da fila</span>
                  </button>
                )}
              </div>
              {(item.status === 'pronto' || item.status === 'erro') && (
                <div className="flex flex-col gap-1">
                  <label htmlFor={`${id}-${item.key}`} className="text-[0.8125rem]">
                    Música
                  </label>
                  <select
                    id={`${id}-${item.key}`}
                    value={songOf(item, songs)}
                    disabled={sending}
                    onChange={(e) => change(item.key, { chosen: e.target.value })}
                    className="h-11 w-full rounded-lg border bg-card px-3 text-base"
                  >
                    <option value="">Escolha a música…</option>
                    {songs.map((song) => (
                      <option key={song.id} value={song.id}>
                        {song.artist ? `${song.title} · ${song.artist}` : song.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {item.status === 'enviando' && <UploadProgress value={item.progress} />}
              {item.status === 'enviado' && (
                <p role="status" className="flex items-center gap-1.5 text-sm font-semibold">
                  <Check aria-hidden="true" className="size-4 text-ok" />
                  Enviado em {songs.find((s) => s.id === item.chosen)?.title}
                </p>
              )}
              {item.note && <p className="text-[0.8125rem]">{item.note}</p>}
              {item.message && (
                <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {item.message}
                </p>
              )}
            </li>
          ))}
        </ul>

        {items.length > 0 && (
          <>
            <Button
              type="button"
              size="lg"
              needsNetwork
              disabled={sending || ready.length === 0}
              onClick={() => void send()}
            >
              {sending
                ? 'Enviando…'
                : `Enviar ${ready.length} ${ready.length === 1 ? 'áudio' : 'áudios'}`}
            </Button>
            <p role="status" className="text-sm text-muted-foreground">
              {done > 0 && `${done} enviado(s). O tom é descoberto em segundo plano.`}
              {!sending && waiting.length > ready.length && ' Escolha a música dos que faltam.'}
            </p>
          </>
        )}
      </section>
    </>
  );
}
