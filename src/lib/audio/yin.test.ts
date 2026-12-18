import { describe, expect, it } from 'vitest';
import { clampA4, detectPitch, noteFromHz, tunerHint } from './yin';

const RATE = 44100;
const tone = (hz: number, n = 4096, amp = 0.5, harmonics = [1]) => {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((h, k) => {
      v += (amp / (k + 1)) * Math.sin((2 * Math.PI * hz * h * i) / RATE);
    });
    out[i] = v;
  }
  return out;
};

describe('detectPitch (YIN)', () => {
  it.each([82.41, 110, 196, 440, 659.25])('acha %f Hz num tom puro', (hz) => {
    const found = detectPitch(tone(hz), RATE);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.hz - hz) / hz).toBeLessThan(0.005);
  });

  it('acha a fundamental de um som com harmônicos (como violão e voz)', () => {
    const found = detectPitch(tone(220, 4096, 0.5, [1, 2, 3, 4]), RATE);
    expect(Math.abs(found!.hz - 220)).toBeLessThan(1.5);
  });

  it('silêncio e som muito baixo não dão nota', () => {
    expect(detectPitch(new Float32Array(4096), RATE)).toBeNull();
    expect(detectPitch(tone(440, 4096, 0.002), RATE)).toBeNull();
  });

  it('ruído branco não dá nota firme', () => {
    let seed = 7;
    const noise = new Float32Array(4096);
    for (let i = 0; i < noise.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      noise[i] = (seed / 0xffffffff - 0.5) * 0.8;
    }
    const found = detectPitch(noise, RATE);
    expect(found === null || found.clarity < 0.9).toBe(true);
  });
});

describe('noteFromHz', () => {
  it('440 Hz é Lá 4, afinado', () => {
    expect(noteFromHz(440)).toMatchObject({ note: 'A', octave: 4, cents: 0 });
  });

  it('mostra quantos cents faltam (agudo +, grave −)', () => {
    const sharp = noteFromHz(440 * 2 ** (20 / 1200));
    const flat = noteFromHz(440 * 2 ** (-30 / 1200));
    expect(sharp?.cents).toBe(20);
    expect(flat?.cents).toBe(-30);
  });

  it('Mi grave do violão e Dó central', () => {
    expect(noteFromHz(82.41)).toMatchObject({ note: 'E', octave: 2 });
    expect(noteFromHz(261.63)).toMatchObject({ note: 'C', octave: 4 });
  });

  it('o Lá de referência é ajustável (A=442)', () => {
    expect(noteFromHz(442, 442)).toMatchObject({ note: 'A', octave: 4, cents: 0 });
    expect(noteFromHz(442, 440)?.cents).toBe(8);
  });

  it('frequência inválida não vira nota; A4 fica entre 415 e 466', () => {
    expect(noteFromHz(0)).toBeNull();
    expect(noteFromHz(NaN)).toBeNull();
    expect(clampA4(300)).toBe(415);
    expect(clampA4(500)).toBe(466);
    expect(clampA4(NaN)).toBe(440);
  });
});

describe('tunerHint', () => {
  it('diz para onde ir, em palavras (não só pela cor)', () => {
    expect(tunerHint(0)).toBe('Afinado');
    expect(tunerHint(-5)).toBe('Afinado');
    expect(tunerHint(-20)).toContain('Grave');
    expect(tunerHint(20)).toContain('Agudo');
  });
});
