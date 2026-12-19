/**
 * Diminui o arquivo antes de enviar, no próprio aparelho: WAV, FLAC e MP3/M4A de taxa alta viram
 * AAC a 160 kbps (.m4a), que no ouvido é igual e ocupa de 3 a 9 vezes menos. Arquivo que já é
 * pequeno não é mexido (recomprimir só pioraria). Qualquer falha devolve o original.
 */
import { m4aBytes, SAMPLES_PER_FRAME } from './m4a';
import { audioFileProblem, formatBytes, MAX_AUDIO_BYTES } from './limits';

export const TARGET_BITRATE = 160_000;
/** Abaixo disto (bits por segundo) o arquivo já está comprimido o bastante. */
export const WORTH_BITRATE = 220_000;
/** Maior arquivo que o app tenta diminuir (ele precisa caber na memória do celular). */
export const MAX_SOURCE_BYTES = 300 * 1024 * 1024;
const SAMPLE_RATE = 44_100;
const LOSSLESS = /\.(wav|wave|flac|aif|aiff)$|^audio\/(wav|x-wav|wave|flac|x-flac|aiff|x-aiff)$/i;

export const canCompress = () =>
  typeof AudioEncoder !== 'undefined' && typeof OfflineAudioContext !== 'undefined';

/** Vale a pena? Sem perdas, sempre; com perdas, só se a taxa for alta. */
export function worthCompressing(
  file: { size: number; type: string; name: string },
  durationSeconds: number | null,
): boolean {
  if (file.size > MAX_SOURCE_BYTES) return false;
  if (LOSSLESS.test(file.name) || LOSSLESS.test(file.type)) return file.size > 1024 * 1024;
  if (!durationSeconds) return file.size > MAX_AUDIO_BYTES;
  return (file.size * 8) / durationSeconds > WORTH_BITRATE;
}

/**
 * Problema que impede até de tentar: não é áudio, vazio, ou grande demais mesmo para diminuir.
 * Arquivo acima do limite de envio passa aqui se o aparelho consegue comprimir.
 */
export function sourceProblem(file: { size: number; type: string; name: string }): string | null {
  const compressible = canCompress() && file.size > 0 && file.size <= MAX_SOURCE_BYTES;
  return audioFileProblem(compressible ? { name: file.name, type: file.type, size: 1 } : file);
}

/** Quanto diminuiu, para mostrar ("40 MB → 4 MB"). */
export const savedNote = (before: number, after: number) =>
  after < before ? `Arquivo diminuído: ${formatBytes(before)} → ${formatBytes(after)}.` : '';

async function encodeAac(file: File): Promise<Uint8Array<ArrayBuffer> | null> {
  // Decodificar num contexto offline já converte para 44,1 kHz.
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(await file.arrayBuffer());
  const channels = Math.min(2, audio.numberOfChannels);
  const config: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate: SAMPLE_RATE,
    numberOfChannels: channels,
    bitrate: TARGET_BITRATE,
  };
  if (!(await AudioEncoder.isConfigSupported(config)).supported) return null;

  const frames: Uint8Array[] = [];
  let description: Uint8Array | null = null;
  let failure: unknown = null;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push(data);
      const extra = metadata?.decoderConfig?.description;
      if (extra && !description) {
        description = ArrayBuffer.isView(extra)
          ? new Uint8Array(extra.buffer, extra.byteOffset, extra.byteLength).slice()
          : new Uint8Array(extra).slice();
      }
    },
    error: (error) => {
      failure = error;
    },
  });
  encoder.configure(config);
  const step = SAMPLES_PER_FRAME * 32;
  for (let at = 0; at < audio.length && !failure; at += step) {
    const count = Math.min(step, audio.length - at);
    const data = new Float32Array(count * channels);
    for (let c = 0; c < channels; c += 1) {
      data.set(audio.getChannelData(c).subarray(at, at + count), c * count);
    }
    const chunk = new AudioData({
      format: 'f32-planar',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: channels,
      numberOfFrames: count,
      timestamp: Math.round((at / SAMPLE_RATE) * 1_000_000),
      data,
    });
    encoder.encode(chunk);
    chunk.close();
    // Não deixa a fila crescer: devolve a vez para a tela responder.
    if (encoder.encodeQueueSize > 8) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await encoder.flush();
  encoder.close();
  if (failure || !description || frames.length === 0) return null;
  return m4aBytes({
    frames,
    config: description,
    sampleRate: SAMPLE_RATE,
    channels,
    bitrate: TARGET_BITRATE,
  });
}

/** O arquivo menor, ou o próprio `file` quando não vale a pena ou o aparelho não consegue. */
export async function compressAudio(
  file: File,
  durationSeconds: number | null,
  encode: (file: File) => Promise<Uint8Array<ArrayBuffer> | null> = encodeAac,
): Promise<File> {
  if (!canCompress() || !worthCompressing(file, durationSeconds)) return file;
  try {
    const result = await encode(file);
    // Ganho pequeno não compensa trocar o arquivo da pessoa.
    if (!result || result.length > file.size * 0.8) return file;
    const name = file.name.replace(/\.[a-z0-9]{2,5}$/i, '') + '.m4a';
    return new File([result], name, { type: 'audio/mp4' });
  } catch {
    return file;
  }
}
