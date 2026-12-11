import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCROLL_SPEED,
  isScrollSpeed,
  MAX_FRAME_MS,
  pxPerSecond,
  scrollStep,
} from './auto-scroll';
import { readScrollSpeed, saveScrollSpeed, SCROLL_SPEED_STORAGE_KEY } from './reading-prefs';

describe('rolagem automática', () => {
  it('três velocidades, da lenta à rápida', () => {
    expect([pxPerSecond('lenta'), pxPerSecond('media'), pxPerSecond('rapida')]).toEqual([
      12, 24, 40,
    ]);
    expect(isScrollSpeed('media')).toBe(true);
    expect(isScrollSpeed('turbo')).toBe(false);
  });

  it('acumula a fração de pixel entre os quadros', () => {
    // 16 ms a 12 px/s = 0,192 px: nada nos primeiros quadros, depois 1 px.
    let carry = 0;
    let total = 0;
    for (let i = 0; i < 100; i++) {
      const step = scrollStep(carry, 16, 12);
      carry = step.carry;
      total += step.pixels;
    }
    expect(total).toBe(19);
    expect(carry).toBeCloseTo(0.2);
  });

  it('não dá salto depois de uma pausa longa nem anda para trás', () => {
    expect(scrollStep(0, 60_000, 40).pixels).toBe((MAX_FRAME_MS * 40) / 1000);
    expect(scrollStep(0, -50, 40)).toEqual({ pixels: 0, carry: 0 });
  });

  it('lembra a velocidade; sem armazenamento usa a média', () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    };
    expect(readScrollSpeed(storage)).toBe(DEFAULT_SCROLL_SPEED);
    saveScrollSpeed('rapida', storage);
    expect(saved.get(SCROLL_SPEED_STORAGE_KEY)).toBe('rapida');
    expect(readScrollSpeed(storage)).toBe('rapida');
    saved.set(SCROLL_SPEED_STORAGE_KEY, 'turbo');
    expect(readScrollSpeed(storage)).toBe('media');

    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('cheio');
      },
    };
    expect(readScrollSpeed(broken)).toBe('media');
    expect(() => saveScrollSpeed('lenta', broken)).not.toThrow();
    expect(readScrollSpeed(null)).toBe('media');
  });
});
