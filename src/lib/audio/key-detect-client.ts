import type { AnalyzeOptions, KeyAnalysis } from './key-detect';
import type { KeyWorkerRequest } from './key-detect.worker';

/** Tamanho máximo do arquivo analisado (o mesmo teto dos áudios do app). */
export const MAX_ANALYZE_BYTES = 45 * 1024 * 1024;
/** Quanto do meio da música vai para a análise. */
export const ANALYZE_SECONDS = 60;
/** Teto de tempo da análise inteira (decodificar + calcular). */
export const ANALYZE_TIMEOUT_MS = 45_000;

const failure = (motivo: NonNullable<KeyAnalysis['motivo']>): KeyAnalysis => ({
  tom: null,
  confianca: 0,
  bpm: null,
  origem: 'perfil',
  motivo,
});

/** Mistura os canais em mono e recorta `seconds` do meio. */
export function middleMono(buffer: AudioBuffer, seconds = ANALYZE_SECONDS): Float32Array {
  const want = Math.min(buffer.length, Math.round(seconds * buffer.sampleRate));
  const from = Math.floor((buffer.length - want) / 2);
  const out = new Float32Array(want);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c).subarray(from, from + want);
    for (let i = 0; i < want; i++) out[i] = out[i]! + data[i]! / buffer.numberOfChannels;
  }
  return out;
}

async function decode(blob: Blob): Promise<AudioBuffer> {
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error('sem AudioContext');
  const context = new Ctx();
  try {
    return await context.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void context.close();
  }
}

/**
 * Descobre o tom e o BPM de um áudio (arquivo ou gravação do microfone). A decodificação é do
 * navegador; a análise roda num Web Worker, com teto de tempo e de tamanho, e pode ser cancelada.
 * Nunca lança: o motivo da falha vai em `motivo`.
 */
export async function analyzeBlob(
  blob: Blob,
  options: { chart?: AnalyzeOptions['chart']; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<KeyAnalysis> {
  const { chart = null, signal, timeoutMs = ANALYZE_TIMEOUT_MS } = options;
  if (blob.size > MAX_ANALYZE_BYTES) return failure('grande');
  if (signal?.aborted) return failure('cancelado');
  let buffer: AudioBuffer;
  try {
    buffer = await decode(blob);
  } catch {
    return failure('ruido');
  }
  if (signal?.aborted) return failure('cancelado');
  const samples = middleMono(buffer);
  const sampleRate = buffer.sampleRate;

  return new Promise<KeyAnalysis>((resolve) => {
    const worker = new Worker(new URL('./key-detect.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = (result: KeyAnalysis) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      resolve(result);
    };
    const onAbort = () => finish(failure('cancelado'));
    const timer = setTimeout(() => finish(failure('tempo')), timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = (event: MessageEvent<KeyAnalysis>) => finish(event.data);
    worker.onerror = () => finish(failure('ruido'));
    const message: KeyWorkerRequest = { samples, sampleRate, chart };
    worker.postMessage(message, [samples.buffer]);
  });
}
