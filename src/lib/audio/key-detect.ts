/**
 * Descobre o tom (e o andamento) de um trecho de áudio, em TypeScript puro, sem dependências
 * (nada de Essentia: AGPL). Roda num Web Worker (key-detect.worker.ts).
 *
 * Como funciona:
 * 1. pega ~60 s do MEIO da música, em mono, e reamostra para ~11 kHz (média de blocos);
 * 2. FFT própria (radix-2) com janela de Hann → cromagrama: a energia de cada uma das 12 notas;
 * 3. com a cifra da música: correlaciona o cromagrama com o perfil das notas da cifra nas 12
 *    rotações; a melhor rotação diz quantos semitons o áudio está acima/abaixo da cifra. Sem
 *    cifra: perfis de Krumhansl-Schmuckler (24 tons);
 * 4. BPM: autocorrelação do fluxo espectral (onsets) na mesma passada.
 *
 * É uma estimativa: devolve também a confiança (0 a 1) para a tela pedir confirmação.
 */
import { keyName, noteToPitch, parseChord, transposeKey } from '@/lib/chords';

export type DetectFailure = 'silencio' | 'ruido' | 'curto' | 'grande' | 'cancelado' | 'tempo';

export interface KeyAnalysis {
  /** "G", "Bb", "F#m"… ou null quando não deu para decidir (veja `motivo`). */
  tom: string | null;
  /** 0 a 1. Perto de 1: certeza; abaixo de `HIGH_CONFIDENCE`, pedir confirmação. */
  confianca: number;
  /** Batidas por minuto (60–200), ou null se não houver pulso claro. */
  bpm: number | null;
  /** O que decidiu: perfil das notas da cifra ou perfis gerais (Krumhansl-Schmuckler). */
  origem: 'cifra' | 'perfil';
  motivo?: DetectFailure;
}

export interface ChartInfo {
  /** Acordes da cifra, em ordem (repetidos contam mais). */
  chords: readonly string[];
  /** Tom em que a cifra está escrita; sem ele, vem do perfil das notas da cifra. */
  key?: string | null;
}

export interface AnalyzeOptions {
  chart?: ChartInfo | null;
  /** Quanto do meio da música analisar (s). */
  windowSeconds?: number;
  /** Menos que isto não dá para decidir (s). */
  minSeconds?: number;
  /** Mais amostras que isto: recusa (tamanho). */
  maxSamples?: number;
  /** Teto de tempo da análise (ms). */
  deadlineMs?: number;
  /** Chamada a cada quadro: true cancela. */
  shouldCancel?: () => boolean;
  /** Relógio (testes). */
  now?: () => number;
}

/** Confiança a partir da qual o tom é "detectado"; abaixo, "parece estar em…". */
export const HIGH_CONFIDENCE = 0.6;
/** Abaixo disto o resultado é ruído: não se oferece tom nenhum. */
export const MIN_CONFIDENCE = 0.25;

/** Diferença (relativa à média) entre a nota mais e a menos forte abaixo da qual é ruído. */
const FLAT_CONTRAST = 0.25;
const TARGET_RATE = 11025;
const CHROMA_N = 4096;
const CHROMA_HOP = 2048;
const FLUX_N = 1024;
const FLUX_HOP = 256;

// ---------------------------------------------------------------------------------------------
// FFT
// ---------------------------------------------------------------------------------------------

/** Transformada de Fourier radix-2 no lugar. `re` e `im` têm tamanho potência de 2. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    const half = len >> 1;
    for (let start = 0; start < n; start += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

function hann(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
}

// ---------------------------------------------------------------------------------------------
// Perfis
// ---------------------------------------------------------------------------------------------

/** Perfis de Krumhansl-Schmuckler (tônica na posição 0). */
export const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
export const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Correlação de Pearson entre dois vetores de 12 posições (0 se algum for constante). */
export function pearson(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < 12; i++) {
    ma += a[i]!;
    mb += b[i]!;
  }
  ma /= 12;
  mb /= 12;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < 12; i++) {
    const x = a[i]! - ma;
    const y = b[i]! - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  const den = Math.sqrt(da * db);
  return den < 1e-12 ? 0 : num / den;
}

/** Vetor `v` deslocado `shift` casas para cima (v[i - shift]). */
function rotate(v: ArrayLike<number>, shift: number): number[] {
  return Array.from({ length: 12 }, (_, i) => v[(((i - shift) % 12) + 12) % 12]!);
}

/**
 * Perfil das notas de uma cifra: cada acorde soma a tônica (1), a terça (0,8), a quinta (0,6), a
 * sétima (0,4) e o baixo (0,5). Acordes que o app não entende são ignorados.
 */
export function chartProfile(chords: readonly string[]): { profile: number[]; used: number } {
  const profile = new Array<number>(12).fill(0);
  let used = 0;
  for (const text of chords) {
    const chord = parseChord(text);
    if (!chord) continue;
    used++;
    const root = noteToPitch(chord.root);
    const s = chord.suffix;
    const dim = /^(dim|°|º|ø)|m7b5|m7\(b5\)/.test(s);
    const aug = /^(aug|\+)/.test(s);
    const minor = !dim && /^(m(?!aj)|min|-)/.test(s);
    const sus2 = /sus2/.test(s);
    const sus = /sus/.test(s);
    const third = sus2 ? 2 : sus ? 5 : minor || dim ? 3 : 4;
    const fifth = dim ? 6 : aug ? 8 : 7;
    const add = (interval: number, weight: number) => {
      const pc = (root + interval) % 12;
      profile[pc] = profile[pc]! + weight;
    };
    add(0, 1);
    add(third, 0.8);
    add(fifth, 0.6);
    if (/maj7|7M|M7|maj9|9M/.test(s)) add(11, 0.4);
    else if (/7|9|11|13/.test(s) && !/add/.test(s)) add(dim && !/ø|m7b5/.test(s) ? 9 : 10, 0.4);
    if (chord.bass) {
      const pc = noteToPitch(chord.bass) % 12;
      profile[pc] = profile[pc]! + 0.5;
    }
  }
  return { profile, used };
}

interface KeyScore {
  pitch: number;
  minor: boolean;
  score: number;
}

/** Tom mais provável de um vetor de notas, pelos perfis de Krumhansl-Schmuckler. */
export function bestKeyByProfile(chroma: ArrayLike<number>): KeyScore[] {
  const scores: KeyScore[] = [];
  for (let pitch = 0; pitch < 12; pitch++) {
    scores.push({ pitch, minor: false, score: pearson(chroma, rotate(KS_MAJOR, pitch)) });
    scores.push({ pitch, minor: true, score: pearson(chroma, rotate(KS_MINOR, pitch)) });
  }
  return scores.sort((a, b) => b.score - a.score);
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Confiança a partir da melhor correlação e da distância para a segunda melhor. */
export function confidenceOf(best: number, second: number): number {
  return clamp01(0.6 * clamp01((best - second) / 0.1) + 0.4 * clamp01((best - 0.3) / 0.5));
}

/**
 * Confiança só pelos perfis gerais: o tom e o seu vizinho (dominante, relativo) correlacionam
 * quase igual, então a régua é mais dura — raramente passa de "parece estar em…".
 */
export function confidenceByProfile(best: number, second: number): number {
  return clamp01(0.5 * clamp01((best - second) / 0.05) + 0.5 * clamp01((best - 0.5) / 0.4));
}

// ---------------------------------------------------------------------------------------------
// Análise
// ---------------------------------------------------------------------------------------------

class Stop extends Error {
  constructor(readonly reason: 'cancelado' | 'tempo') {
    super(reason);
  }
}

/** Reamostra por média de blocos (filtro simples, suficiente para notas abaixo de 5 kHz). */
function decimate(samples: Float32Array, factor: number): Float32Array {
  if (factor <= 1) return samples;
  const out = new Float32Array(Math.floor(samples.length / factor));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    const base = i * factor;
    for (let k = 0; k < factor; k++) sum += samples[base + k]!;
    out[i] = sum / factor;
  }
  return out;
}

/** Soma da energia de cada nota (cromagrama) do sinal inteiro. */
function chromagram(signal: Float32Array, rate: number, check: () => void): Float32Array {
  const chroma = new Float32Array(12);
  const window = hann(CHROMA_N);
  const re = new Float32Array(CHROMA_N);
  const im = new Float32Array(CHROMA_N);
  const lo = Math.ceil((65 * CHROMA_N) / rate);
  const hi = Math.min(CHROMA_N / 2 - 1, Math.floor((2100 * CHROMA_N) / rate));
  const pcOfBin = new Int8Array(hi + 1).fill(-1);
  for (let k = lo; k <= hi; k++) {
    const f = (k * rate) / CHROMA_N;
    pcOfBin[k] = (((Math.round(12 * Math.log2(f / 440)) + 69) % 12) + 12) % 12;
  }
  // Quantos contenedores caem em cada nota: o ruído branco enche todos igual, então dividir por
  // isso evita que as notas com mais contenedores (por causa do arredondamento) pareçam mais fortes.
  const binsPerNote = new Float32Array(12);
  for (let k = lo; k <= hi; k++) binsPerNote[pcOfBin[k]!] = binsPerNote[pcOfBin[k]!]! + 1;
  const frame = new Float32Array(12);
  for (let start = 0; start + CHROMA_N <= signal.length; start += CHROMA_HOP) {
    check();
    for (let i = 0; i < CHROMA_N; i++) {
      re[i] = signal[start + i]! * window[i]!;
      im[i] = 0;
    }
    fft(re, im);
    frame.fill(0);
    for (let k = lo; k <= hi; k++) {
      const mag = Math.hypot(re[k]!, im[k]!);
      frame[pcOfBin[k]!] = frame[pcOfBin[k]!]! + Math.sqrt(mag);
    }
    for (let i = 0; i < 12; i++) frame[i] = frame[i]! / Math.max(1, binsPerNote[i]!);
    // Cada quadro vale o mesmo (sem ele, os trechos mais altos mandariam sozinhos).
    let total = 0;
    for (let i = 0; i < 12; i++) total += frame[i]!;
    if (total > 1e-9) for (let i = 0; i < 12; i++) chroma[i] = chroma[i]! + frame[i]! / total;
  }
  return chroma;
}

/** Andamento por autocorrelação do fluxo espectral; null se não houver pulso claro. */
function estimateBpm(signal: Float32Array, rate: number, check: () => void): number | null {
  const window = hann(FLUX_N);
  const re = new Float32Array(FLUX_N);
  const im = new Float32Array(FLUX_N);
  const bins = FLUX_N / 2;
  let previous = new Float32Array(bins);
  const current = new Float32Array(bins);
  const flux: number[] = [];
  for (let start = 0; start + FLUX_N <= signal.length; start += FLUX_HOP) {
    check();
    for (let i = 0; i < FLUX_N; i++) {
      re[i] = signal[start + i]! * window[i]!;
      im[i] = 0;
    }
    fft(re, im);
    let sum = 0;
    for (let k = 1; k < bins; k++) {
      const mag = Math.log1p(10 * Math.hypot(re[k]!, im[k]!));
      current[k] = mag;
      const rise = mag - previous[k]!;
      if (rise > 0) sum += rise;
    }
    flux.push(sum);
    previous = Float32Array.from(current);
  }
  const n = flux.length;
  const fps = rate / FLUX_HOP;
  if (n < fps * 6) return null;
  // Tira a média móvel (~0,5 s) para ficar só com os picos.
  const half = Math.round(fps / 4);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let c = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
      s += flux[j]!;
      c++;
    }
    env[i] = Math.max(0, flux[i]! - s / c);
  }
  const minLag = Math.floor((fps * 60) / 200);
  const maxLag = Math.ceil((fps * 60) / 60);
  let energy = 0;
  for (let i = 0; i < n; i++) energy += env[i]! * env[i]!;
  if (energy < 1e-9) return null;
  const acf = new Float32Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += env[i]! * env[i + lag]!;
    acf[lag] = s / energy;
  }
  let best = -1;
  let bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (fps * 60) / lag;
    // Preferência suave por andamentos comuns (em torno de 110), para não escolher o dobro/metade.
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.7) ** 2);
    const isPeak = acf[lag]! >= acf[lag - 1]! && acf[lag]! >= acf[lag + 1]!;
    const score = acf[lag]! * prior;
    if (isPeak && score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  if (best < 0 || acf[best]! < 0.08) return null;
  // Interpolação parabólica do pico.
  const a = acf[best - 1]!;
  const b = acf[best]!;
  const c = acf[best + 1]!;
  const denom = a - 2 * b + c;
  const shift = Math.abs(denom) < 1e-12 ? 0 : (0.5 * (a - c)) / denom;
  return Math.round((fps * 60) / (best + shift));
}

function fail(motivo: DetectFailure, origem: 'cifra' | 'perfil'): KeyAnalysis {
  return { tom: null, confianca: 0, bpm: null, origem, motivo };
}

/**
 * Analisa `samples` (mono). Nunca lança: falhas voltam em `motivo` (silêncio, ruído, arquivo curto,
 * grande demais, cancelado, tempo esgotado).
 */
export function analyzeAudio(
  samples: Float32Array,
  sampleRate: number,
  options: AnalyzeOptions = {},
): KeyAnalysis {
  const {
    chart = null,
    windowSeconds = 60,
    minSeconds = 8,
    maxSamples = 48_000 * 60 * 20,
    deadlineMs = 20_000,
    shouldCancel,
    now = () => Date.now(),
  } = options;
  const chartData = chart ? chartProfile(chart.chords) : null;
  const useChart = Boolean(chartData && chartData.used >= 3);
  const origem = useChart ? 'cifra' : 'perfil';

  if (!(sampleRate > 0) || samples.length > maxSamples) return fail('grande', origem);
  if (samples.length < sampleRate * minSeconds) return fail('curto', origem);

  const startedAt = now();
  const check = () => {
    if (shouldCancel?.()) throw new Stop('cancelado');
    if (now() - startedAt > deadlineMs) throw new Stop('tempo');
  };

  try {
    // 60 s do meio da música.
    const want = Math.min(samples.length, Math.round(windowSeconds * sampleRate));
    const from = Math.floor((samples.length - want) / 2);
    const factor = Math.max(1, Math.round(sampleRate / TARGET_RATE));
    const signal = decimate(samples.subarray(from, from + want), factor);
    const rate = sampleRate / factor;

    let power = 0;
    for (let i = 0; i < signal.length; i++) power += signal[i]! * signal[i]!;
    if (Math.sqrt(power / Math.max(1, signal.length)) < 1e-4) return fail('silencio', origem);

    const chroma = chromagram(signal, rate, check);
    // Ruído (ou som sem notas) deixa as 12 notas parecidas: não há tom a decidir.
    const mean = chroma.reduce((sum, v) => sum + v, 0) / 12;
    const flat = mean < 1e-9 || (Math.max(...chroma) - Math.min(...chroma)) / mean < FLAT_CONTRAST;
    let tom: string | null = null;
    let confianca = 0;

    if (!flat) {
      if (useChart && chartData) {
        const written = chart?.key ? parseKeyOrNull(chart.key) : null;
        const chartKey = written ?? keyFromProfile(chartData.profile);
        const scores = Array.from({ length: 12 }, (_, shift) => ({
          shift,
          score: pearson(chroma, rotate(chartData.profile, shift)),
        })).sort((a, b) => b.score - a.score);
        const [best, second] = scores as [(typeof scores)[number], (typeof scores)[number]];
        confianca = confidenceOf(best.score, second.score);
        tom = transposeKey(chartKey, best.shift);
      } else {
        const [best, second] = bestKeyByProfile(chroma) as [KeyScore, KeyScore];
        // Perfis de tons vizinhos (relativo, dominante) são parecidos: compara com o melhor de outra tônica.
        const rival = bestKeyByProfile(chroma).find(
          (k) => k.pitch !== best.pitch || k.minor !== best.minor,
        )!;
        confianca = confidenceByProfile(best.score, Math.max(second.score, rival.score));
        tom = keyName(best.pitch, best.minor);
      }
    }

    const bpm = estimateBpm(signal, rate, check);
    if (!tom || confianca < MIN_CONFIDENCE) {
      return { tom: null, confianca, bpm, origem, motivo: 'ruido' };
    }
    return { tom, confianca, bpm, origem };
  } catch (error) {
    if (error instanceof Stop) return fail(error.reason, origem);
    throw error;
  }
}

function parseKeyOrNull(key: string): string | null {
  try {
    transposeKey(key, 0);
    return key;
  } catch {
    return null;
  }
}

/** Tom (maior ou menor) em que uma cifra provavelmente está escrita, pelo perfil das notas. */
function keyFromProfile(profile: ArrayLike<number>): string {
  const best = bestKeyByProfile(profile)[0]!;
  return keyName(best.pitch, best.minor);
}
