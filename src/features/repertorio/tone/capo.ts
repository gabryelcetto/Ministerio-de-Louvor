import { parseChord, transposeChord } from '@/lib/chords';

/** Capotraste: só muda as formas desenhadas; o som continua no tom de tocar. */
export const CAPO_MAX = 7;

/** Formas abertas, fáceis no violão. */
const OPEN_MAJOR = new Set(['C', 'D', 'E', 'G', 'A']);
const OPEN_MINOR = new Set(['Am', 'Em', 'Dm']);

function isOpenShape(chord: string): boolean {
  const parsed = parseChord(chord);
  if (!parsed) return false;
  const minor = /^(m(?!aj)|min|-)/.test(parsed.suffix);
  return minor ? OPEN_MINOR.has(`${parsed.root}m`) : OPEN_MAJOR.has(parsed.root);
}

/** A casa em que mais acordes viram formas abertas (empate: a mais baixa). */
export function suggestCapo(chords: readonly string[]): number {
  let best = 0;
  let bestScore = -1;
  for (let capo = 0; capo <= CAPO_MAX; capo++) {
    const score = chords.filter((chord) =>
      // Sustenidos: as formas abertas não têm acidente, a grafia não muda a contagem.
      isOpenShape(transposeChord(chord, -capo, false)),
    ).length;
    if (score > bestScore) {
      best = capo;
      bestScore = score;
    }
  }
  return best;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const PREFIX = 'louvor.capo.';

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readCapo(songId: string, storage: StorageLike | null = defaultStorage()): number {
  try {
    const value = Number(storage?.getItem(PREFIX + songId));
    return Number.isInteger(value) && value > 0 && value <= CAPO_MAX ? value : 0;
  } catch {
    return 0;
  }
}

export function saveCapo(
  songId: string,
  capo: number,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    if (capo > 0 && capo <= CAPO_MAX) storage?.setItem(PREFIX + songId, String(capo));
    else storage?.removeItem(PREFIX + songId);
  } catch {
    // sem armazenamento (modo privado): vale só até fechar a tela
  }
}
