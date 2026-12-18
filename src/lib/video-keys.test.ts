import { describe, expect, it } from 'vitest';
import { readLocalVideoKey, saveLocalVideoKey } from './video-keys';

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('tom do vídeo guardado no aparelho', () => {
  it('guarda, lê e apaga por link', () => {
    const storage = memory();
    expect(readLocalVideoKey('a', storage)).toBeNull();
    saveLocalVideoKey('a', 'Bb', storage);
    saveLocalVideoKey('b', 'F#m', storage);
    expect(readLocalVideoKey('a', storage)).toBe('Bb');
    expect(readLocalVideoKey('b', storage)).toBe('F#m');
    saveLocalVideoKey('a', null, storage);
    expect(readLocalVideoKey('a', storage)).toBeNull();
  });

  it('ignora valor que não é um tom (dado alterado à mão)', () => {
    const storage = memory();
    storage.setItem('louvor.tom-video.x', '<script>');
    expect(readLocalVideoKey('x', storage)).toBeNull();
    saveLocalVideoKey('x', 'H', storage);
    expect(readLocalVideoKey('x', storage)).toBeNull();
  });

  it('sem armazenamento não quebra', () => {
    expect(readLocalVideoKey('a', null)).toBeNull();
    expect(() => saveLocalVideoKey('a', 'G', null)).not.toThrow();
  });
});
