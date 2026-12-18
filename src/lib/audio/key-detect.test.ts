import { describe, expect, it } from 'vitest';
import {
  analyzeAudio,
  chartProfile,
  fft,
  HIGH_CONFIDENCE,
  MIN_CONFIDENCE,
  pearson,
} from './key-detect';

const RATE = 22_050;

/** Frequência de uma nota MIDI. */
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Acorde com 4 harmônicos por nota (sinal sintético: nada de música real no repositório). */
function chordSignal(notes: number[], seconds: number, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (const midi of notes) {
    for (let h = 1; h <= 4; h++) {
      const f = hz(midi) * h;
      const amp = 1 / h / notes.length;
      for (let i = 0; i < out.length; i++)
        out[i] = out[i]! + amp * Math.sin((2 * Math.PI * f * i) / rate);
    }
  }
  return out;
}

/** Progressão I–IV–V–I em `root` (MIDI da tônica, oitava 3), cada acorde com `each` segundos. */
function progression(root: number, each: number, repeat: number): Float32Array {
  const triad = (r: number, minor = false) => [r, r + (minor ? 3 : 4), r + 7];
  const chords = [triad(root), triad(root + 5), triad(root + 7), triad(root)];
  const parts: Float32Array[] = [];
  for (let n = 0; n < repeat; n++) for (const c of chords) parts.push(chordSignal(c, each));
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Ruído branco determinístico (gerador congruencial). */
function noise(seconds: number, rate = RATE): Float32Array {
  let seed = 12345;
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    out[i] = (seed / 0xffffffff - 0.5) * 0.6;
  }
  return out;
}

/** Soma cliques (estouros curtos de ruído) a cada 60/bpm segundos. */
function withClicks(signal: Float32Array, bpm: number, rate = RATE): Float32Array {
  const out = Float32Array.from(signal);
  const period = Math.round((60 / bpm) * rate);
  const click = noise(0.03, rate);
  for (let start = 0; start + click.length < out.length; start += period) {
    for (let i = 0; i < click.length; i++) {
      out[start + i] = out[start + i]! + click[i]! * 2.5 * Math.exp(-i / (0.006 * rate));
    }
  }
  return out;
}

const G_MAJOR_CHART = ['G', 'C', 'D', 'G', 'G', 'C', 'D', 'G'];

describe('fft', () => {
  it('acha a frequência de uma senoide', () => {
    const n = 1024;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 50 * i) / n);
    fft(re, im);
    let peak = 0;
    for (let k = 1; k < n / 2; k++)
      if (Math.hypot(re[k]!, im[k]!) > Math.hypot(re[peak]!, im[peak]!)) peak = k;
    expect(peak).toBe(50);
  });
});

describe('perfil da cifra', () => {
  it('soma tônica, terça, quinta e sétima; ignora o que não é acorde', () => {
    const { profile, used } = chartProfile(['Am7', 'N.C.', 'x2']);
    expect(used).toBe(1);
    expect(profile[9]).toBe(1); // A
    expect(profile[0]).toBe(0.8); // C (terça menor)
    expect(profile[4]).toBe(0.6); // E
    expect(profile[7]).toBe(0.4); // G (sétima menor)
  });

  it('pearson de vetores constantes é 0', () => {
    expect(pearson(new Array(12).fill(1), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe(0);
  });
});

describe('analyzeAudio', () => {
  it('sem cifra: acha o tom pelos perfis (G maior)', () => {
    const result = analyzeAudio(progression(55, 4, 3), RATE); // G2 = MIDI 43; usa G3 = 55
    expect(result.tom).toBe('G');
    expect(result.origem).toBe('perfil');
    // Só pelos perfis gerais, G e o vizinho D quase empatam: acerta, mas não passa de "parece".
    expect(result.confianca).toBeGreaterThan(MIN_CONFIDENCE);
    expect(result.confianca).toBeLessThan(HIGH_CONFIDENCE);
  });

  it('sem cifra: outro tom (Bb maior)', () => {
    expect(analyzeAudio(progression(58, 4, 3), RATE).tom).toBe('Bb');
  });

  it('com a cifra em G e o áudio 2 semitons acima: A', () => {
    const result = analyzeAudio(progression(57, 4, 3), RATE, {
      chart: { chords: G_MAJOR_CHART, key: 'G' },
    });
    expect(result.tom).toBe('A');
    expect(result.origem).toBe('cifra');
    expect(result.confianca).toBeGreaterThanOrEqual(HIGH_CONFIDENCE);
  });

  it('com a cifra em G e o áudio no mesmo tom: G', () => {
    const result = analyzeAudio(progression(55, 4, 3), RATE, {
      chart: { chords: G_MAJOR_CHART, key: 'G' },
    });
    expect(result.tom).toBe('G');
  });

  it('cifra sem tom declarado: o tom da cifra sai das notas dela', () => {
    const result = analyzeAudio(progression(55, 4, 3), RATE, { chart: { chords: G_MAJOR_CHART } });
    expect(result.tom).toBe('G');
  });

  it('cifra com poucos acordes entendidos cai nos perfis', () => {
    const result = analyzeAudio(progression(55, 4, 3), RATE, { chart: { chords: ['G', 'x2'] } });
    expect(result.origem).toBe('perfil');
    expect(result.tom).toBe('G');
  });

  it('silêncio: sem tom', () => {
    const result = analyzeAudio(new Float32Array(RATE * 30), RATE);
    expect(result).toMatchObject({ tom: null, confianca: 0, motivo: 'silencio' });
  });

  it('ruído: não inventa tom', () => {
    const result = analyzeAudio(noise(30), RATE);
    expect(result.tom).toBeNull();
    expect(result.motivo).toBe('ruido');
  });

  it('arquivo curto: sem tom', () => {
    const result = analyzeAudio(progression(55, 1, 1), RATE);
    expect(result).toMatchObject({ tom: null, motivo: 'curto' });
  });

  it('grande demais: recusa antes de analisar', () => {
    const result = analyzeAudio(new Float32Array(RATE * 30), RATE, { maxSamples: 1000 });
    expect(result.motivo).toBe('grande');
  });

  it('cancelável e com teto de tempo', () => {
    const audio = progression(55, 4, 3);
    expect(analyzeAudio(audio, RATE, { shouldCancel: () => true }).motivo).toBe('cancelado');
    let t = 0;
    const result = analyzeAudio(audio, RATE, { deadlineMs: 100, now: () => (t += 60) });
    expect(result.motivo).toBe('tempo');
  });

  it('BPM por autocorrelação dos onsets (100 BPM)', () => {
    const audio = withClicks(progression(55, 4, 3), 100);
    const result = analyzeAudio(audio, RATE);
    expect(result.bpm).toBeGreaterThanOrEqual(98);
    expect(result.bpm).toBeLessThanOrEqual(102);
    expect(result.tom).toBe('G');
  });

  it('sem pulso claro, BPM é null', () => {
    expect(analyzeAudio(progression(55, 8, 2), RATE).bpm).toBeNull();
  });
});
