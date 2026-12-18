/**
 * Afinador: altura da nota pelo algoritmo YIN (de Cheveigné e Kawahara, 2002), em TS puro.
 * Recebe um bloco de amostras do microfone e devolve a frequência — nada é gravado.
 */

export interface PitchResult {
  hz: number;
  /** 0 a 1: quanto o som é "uma nota só" (1 = limpo). */
  clarity: number;
}

export interface YinOptions {
  /** Quanto menor, mais exigente (padrão 0,15). */
  threshold?: number;
  minHz?: number;
  maxHz?: number;
  /** Volume mínimo (RMS) para tentar; abaixo disso é silêncio. */
  minRms?: number;
}

export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  { threshold = 0.15, minHz = 60, maxHz = 1200, minRms = 0.01 }: YinOptions = {},
): PitchResult | null {
  const half = Math.floor(buffer.length / 2);
  let energy = 0;
  for (let i = 0; i < buffer.length; i++) energy += buffer[i]! * buffer[i]!;
  if (Math.sqrt(energy / buffer.length) < minRms) return null;

  const maxTau = Math.min(half - 1, Math.floor(sampleRate / minHz));
  const minTau = Math.max(2, Math.floor(sampleRate / maxHz));
  if (maxTau <= minTau) return null;

  // Passo 1-2: diferença e diferença normalizada pela média acumulada.
  const d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const delta = buffer[i]! - buffer[i + tau]!;
      sum += delta * delta;
    }
    d[tau] = sum;
  }
  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += d[tau]!;
    cmnd[tau] = running === 0 ? 1 : (d[tau]! * tau) / running;
  }

  // Passo 3: o primeiro vale abaixo do limiar (e desce até o fundo dele).
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) {
    if (cmnd[t]! < threshold) {
      while (t + 1 <= maxTau && cmnd[t + 1]! < cmnd[t]!) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;

  // Passo 5: interpolação parabólica para passar da precisão de 1 amostra.
  const before = cmnd[tau - 1] ?? cmnd[tau]!;
  const after = cmnd[tau + 1] ?? cmnd[tau]!;
  const denominator = before + after - 2 * cmnd[tau]!;
  const shift = denominator === 0 ? 0 : (before - after) / (2 * denominator);
  const exact = tau + Math.max(-1, Math.min(1, shift));
  const hz = sampleRate / exact;
  if (hz < minHz || hz > maxHz) return null;
  return { hz, clarity: Math.max(0, Math.min(1, 1 - cmnd[tau]!)) };
}

// ---------------------------------------------------------------------------------------- Notas

export const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;
export const DEFAULT_A4 = 440;
export const MIN_A4 = 415;
export const MAX_A4 = 466;

export const clampA4 = (value: number): number =>
  Number.isFinite(value) ? Math.max(MIN_A4, Math.min(MAX_A4, Math.round(value))) : DEFAULT_A4;

export interface NoteReading {
  /** "A", "C#"… */
  note: string;
  octave: number;
  /** Quanto falta para a nota certa, de −50 (grave) a +50 (agudo). */
  cents: number;
  /** Frequência da nota certa. */
  target: number;
}

export function noteFromHz(hz: number, a4 = DEFAULT_A4): NoteReading | null {
  if (!Number.isFinite(hz) || hz <= 0) return null;
  const exact = 69 + 12 * Math.log2(hz / a4);
  const midi = Math.round(exact);
  return {
    note: NOTE_NAMES[((midi % 12) + 12) % 12]!,
    octave: Math.floor(midi / 12) - 1,
    cents: Math.round((exact - midi) * 100),
    target: a4 * 2 ** ((midi - 69) / 12),
  };
}

/** Afinado = até 5 cents para qualquer lado. */
export const IN_TUNE_CENTS = 5;

export function tunerHint(cents: number): string {
  if (Math.abs(cents) <= IN_TUNE_CENTS) return 'Afinado';
  return cents < 0 ? 'Grave: suba a afinação' : 'Agudo: desça a afinação';
}
