import { describe, expect, it } from 'vitest';
import { baseKeyDoubt } from './base-key';
import { readCapo, saveCapo, suggestCapo } from './capo';
import {
  audioPitch,
  chartSemitones,
  isArtificial,
  keyOrigin,
  keyStrip,
  originLabel,
  playKey,
  stepStrip,
} from './play-key';

const all = { urlKey: 'B', myKey: 'E', officialKey: 'A', originalKey: 'G' };
const origins = {
  eventKey: 'B',
  eventTitle: 'Culto de domingo',
  myKey: 'E',
  officialKey: 'A',
  videoKey: 'F',
  originalKey: 'G',
};

describe('tom de tocar', () => {
  it('prioridade: escala → meu → oficial → original → nenhum', () => {
    expect(playKey(all)).toEqual({ key: 'B', source: 'escala' });
    expect(playKey({ ...all, urlKey: null })).toEqual({ key: 'E', source: 'meu' });
    expect(playKey({ ...all, urlKey: null, myKey: null })).toEqual({ key: 'A', source: 'oficial' });
    expect(playKey({ urlKey: null, myKey: null, officialKey: null, originalKey: 'G' })).toEqual({
      key: 'G',
      source: 'original',
    });
    expect(playKey({ urlKey: 'xx', myKey: null, officialKey: null, originalKey: null })).toEqual({
      key: null,
      source: 'nenhum',
    });
  });

  it('a legenda diz a fonte', () => {
    const label = (key: string) => originLabel(keyOrigin(key, origins), origins.eventTitle);
    expect(label('B')).toBe('Tom do culto de domingo');
    expect(label('E')).toBe('Seu tom');
    expect(label('A')).toBe('Tom oficial');
    expect(label('F')).toBe('Tom do vídeo');
    expect(label('G')).toBe('Tom original');
    expect(label('C')).toBe('Tom escolhido');
    expect(originLabel('culto', 'Vigília')).toBe('Tom da escala');
  });

  it('cifra: do tom em que foi escrita até o tom de tocar, menos o capotraste', () => {
    expect(chartSemitones({ baseKey: 'G', playKey: 'A', steps: 0, capo: 0 })).toBe(2);
    expect(chartSemitones({ baseKey: 'G', playKey: null, steps: 3, capo: 0 })).toBe(0);
    expect(chartSemitones({ baseKey: null, playKey: 'A', steps: 3, capo: 0 })).toBe(3);
    expect(chartSemitones({ baseKey: 'G', playKey: 'A', steps: 0, capo: 2 })).toBe(0);
  });

  it('áudio: parte do tom dele; o ajuste fino soma por cima', () => {
    expect(audioPitch({ audioKey: 'D', playKey: 'E', steps: 0, fine: 0 })).toBe(2);
    expect(audioPitch({ audioKey: 'D', playKey: 'E', steps: 0, fine: -1 })).toBe(1);
    expect(audioPitch({ audioKey: null, playKey: 'E', steps: -3, fine: 1 })).toBe(-2);
    expect(audioPitch({ audioKey: 'C', playKey: 'F', steps: 0, fine: 2 })).toBe(6);
  });

  it('avisa a partir de 5 semitons', () => {
    expect([4, 5, -5, 0].map(isArtificial)).toEqual([false, true, true, false]);
  });

  it('a faixa mede a partir do original e marca os tons conhecidos', () => {
    const strip = keyStrip('G', { oficial: 'A', meu: 'A', video: 'F', culto: null });
    expect(strip).toHaveLength(12);
    expect(strip.find((s) => s.key === 'G')).toMatchObject({ diff: 'orig.', marks: [] });
    expect(strip.find((s) => s.key === 'A')).toMatchObject({
      diff: '+2',
      marks: ['meu', 'oficial'],
    });
    expect(strip.find((s) => s.key === 'F')?.marks).toEqual(['video']);
  });

  it('sem referência: passos −6…+6', () => {
    const steps = stepStrip(null);
    expect([steps[0]?.key, steps[6]?.key, steps[12]?.key]).toEqual(['−6', '0', '+6']);
    expect(stepStrip('D')[8]).toMatchObject({ key: 'E', diff: '+2' });
  });
});

describe('tom em que a cifra está escrita', () => {
  const inG = '[G]um [C]dois [D]três [G]fim';

  it('pergunta quando os acordes apontam para outro tom', () => {
    expect(baseKeyDoubt(inG, 'F')).toBe('G');
  });

  it('não pergunta com {key:}, sem original, igual ou relativo', () => {
    expect(baseKeyDoubt(`{key: G}\n${inG}`, 'F')).toBeNull();
    expect(baseKeyDoubt(inG, null)).toBeNull();
    expect(baseKeyDoubt(inG, 'G')).toBeNull();
    expect(baseKeyDoubt(inG, 'Em')).toBeNull();
    expect(baseKeyDoubt('só letra', 'F')).toBeNull();
  });
});

describe('capotraste', () => {
  it('sugere a casa com mais formas abertas', () => {
    expect(suggestCapo(['A', 'D', 'E'])).toBe(0);
    // Bb Eb F com capo na 1ª casa viram A D E.
    expect(suggestCapo(['Bb', 'Eb', 'F'])).toBe(1);
    expect(suggestCapo(['F#m', 'Bm', 'C#m'])).toBe(2);
    expect(suggestCapo([])).toBe(0);
  });

  it('fica guardado no aparelho por música', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    saveCapo('a', 2, storage);
    expect([readCapo('a', storage), readCapo('b', storage)]).toEqual([2, 0]);
    saveCapo('a', 0, storage);
    expect(readCapo('a', storage)).toBe(0);
  });
});
