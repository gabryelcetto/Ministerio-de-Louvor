import { clampPitch, formatSemitoneShift, shortestSemitones } from '@/lib/audio/semitones';
import { normalizeKey, parseKey, transposeKey } from '@/lib/chords';
import { normalizeSemitones, semitonesTo } from '../song-key';

/**
 * Modelo de tom da música: existe UM "tom de tocar", e tudo (cifra, legenda, áudio, Acompanhar,
 * Ensaio) é calculado a partir dele. TypeScript puro, sem React.
 */

export type ToneSource = 'escala' | 'meu' | 'oficial' | 'original' | 'nenhum';

export interface ToneContext {
  /** Escolha da tela (?tom=) ou o tom que a escala pediu para esta música. */
  urlKey: string | null;
  myKey: string | null;
  officialKey: string | null;
  /** Tom original cadastrado ou, sem ele, o {key:} da cifra. */
  originalKey: string | null;
}

export interface PlayKey {
  key: string | null;
  source: ToneSource;
}

const valid = (key: string | null) => (key && parseKey(key) ? normalizeKey(key) : null);

export function playKey({ urlKey, myKey, officialKey, originalKey }: ToneContext): PlayKey {
  const order: [string | null, ToneSource][] = [
    [urlKey, 'escala'],
    [myKey, 'meu'],
    [officialKey, 'oficial'],
    [originalKey, 'original'],
  ];
  for (const [value, source] of order) {
    const key = valid(value);
    if (key) return { key, source };
  }
  return { key: null, source: 'nenhum' };
}

/** Mesma altura (A# = Bb). */
export function sameKey(a: string | null, b: string | null): boolean {
  return shortestSemitones(a, b) === 0;
}

export interface KeyOrigins {
  /** Tom que a escala pediu (null fora de escala). */
  eventKey: string | null;
  eventTitle: string | null;
  myKey: string | null;
  officialKey: string | null;
  videoKey: string | null;
  originalKey: string | null;
}

export type KeyOrigin = 'culto' | 'meu' | 'oficial' | 'video' | 'original' | 'escolhido';

/** De onde vem o tom que está sendo tocado. */
export function keyOrigin(key: string, origins: KeyOrigins): KeyOrigin {
  if (sameKey(key, origins.eventKey)) return 'culto';
  if (sameKey(key, origins.myKey)) return 'meu';
  if (sameKey(key, origins.officialKey)) return 'oficial';
  if (sameKey(key, origins.videoKey)) return 'video';
  if (sameKey(key, origins.originalKey)) return 'original';
  return 'escolhido';
}

/** Texto curto do selo: "Tocando em A · culto". */
export const ORIGIN_SHORT: Record<KeyOrigin, string> = {
  culto: 'culto',
  meu: 'seu tom',
  oficial: 'oficial',
  video: 'vídeo',
  original: 'original',
  escolhido: '',
};

/** Legenda do rodapé: "Tom do culto de domingo", "Seu tom"… */
export function originLabel(origin: KeyOrigin, eventTitle: string | null): string {
  if (origin === 'culto') {
    const title = eventTitle ?? '';
    return /^(culto|ensaio)\b/i.test(title)
      ? `Tom do ${title[0]!.toLowerCase()}${title.slice(1)}`
      : 'Tom da escala';
  }
  return {
    meu: 'Seu tom',
    oficial: 'Tom oficial',
    video: 'Tom do vídeo',
    original: 'Tom original',
    escolhido: 'Tom escolhido',
  }[origin];
}

/** Semitons aplicados à cifra desenhada (o capotraste só muda as formas). */
export function chartSemitones({
  baseKey,
  playKey: key,
  steps,
  capo,
}: {
  /** Tom em que a cifra está escrita. */
  baseKey: string | null;
  playKey: string | null;
  /** Passos escolhidos quando não há tom de referência. */
  steps: number;
  capo: number;
}): number {
  const played = baseKey ? semitonesTo(baseKey, key ?? baseKey) : steps;
  return capo ? normalizeSemitones(played - capo) : played;
}

/**
 * Semitons aplicados ao áudio: do tom DELE até o tom de tocar. Sem um dos dois, valem os passos.
 * O ajuste fino (gravação levemente desafinada) soma por cima, sem desligar o acompanhamento.
 */
export function audioPitch({
  audioKey,
  playKey: key,
  steps,
  fine,
}: {
  audioKey: string | null;
  playKey: string | null;
  steps: number;
  fine: number;
}): number {
  return clampPitch((shortestSemitones(audioKey, key) ?? steps) + fine);
}

/** A partir daqui a mudança de tom no aparelho já se ouve como artificial. */
export const ARTIFICIAL_PITCH = 5;

export const isArtificial = (pitch: number) => Math.abs(pitch) >= ARTIFICIAL_PITCH;

export const ARTIFICIAL_MESSAGE =
  'som pode ficar artificial; grave neste tom se for usar sempre';

export type KeyMark = 'culto' | 'oficial' | 'video' | 'audio' | 'meu';

export interface StripEntry {
  /** "A", "Bb" ou, sem referência, "+2". */
  key: string;
  /** Diferença para o original: "orig.", "+2", "−3" ou vazio. */
  diff: string;
  /** Identifica o item: semitons a partir do primeiro tom da faixa de referência. */
  semitones: number;
  marks: KeyMark[];
}

const diffLabel = (offset: number) => (offset === 0 ? 'orig.' : formatSemitoneShift(offset));

/** Os 12 tons, medidos a partir do original, com os marcadores de cada um. */
export function keyStrip(
  original: string,
  marks: Partial<Record<KeyMark, string | null>>,
): StripEntry[] {
  return Array.from({ length: 12 }, (_, i) => {
    const offset = i - 5;
    const key = transposeKey(original, offset);
    return {
      key,
      diff: diffLabel(offset),
      semitones: offset,
      marks: (['culto', 'meu', 'oficial', 'video', 'audio'] as const).filter((mark) =>
        sameKey(key, marks[mark] ?? null),
      ),
    };
  });
}

/** Sem tom de referência: passos −6…+6 (com o nome da nota quando o áudio tem tom). */
export function stepStrip(audioKey: string | null): StripEntry[] {
  return Array.from({ length: 13 }, (_, i) => {
    const offset = i - 6;
    return {
      key: audioKey ? transposeKey(audioKey, offset) : formatSemitoneShift(offset),
      diff: audioKey ? diffLabel(offset) : offset === 0 ? 'orig.' : '',
      semitones: offset,
      marks: [],
    };
  });
}
