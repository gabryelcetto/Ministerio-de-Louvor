/// <reference lib="webworker" />
import { analyzeAudio, type AnalyzeOptions, type KeyAnalysis } from './key-detect';

export interface KeyWorkerRequest {
  samples: Float32Array;
  sampleRate: number;
  chart?: AnalyzeOptions['chart'];
}

/** Web Worker: a análise (FFT em ~60 s de áudio) não trava a tela. */
self.onmessage = (event: MessageEvent<KeyWorkerRequest>) => {
  const { samples, sampleRate, chart } = event.data;
  const result: KeyAnalysis = analyzeAudio(samples, sampleRate, { chart: chart ?? null });
  (self as DedicatedWorkerGlobalScope).postMessage(result);
};
