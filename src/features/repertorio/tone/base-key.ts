import { getDeclaredKey, guessKey, parseKey, semitonesBetween } from '@/lib/chords';

/**
 * A cifra sem {key:} parece estar em outro tom que não o original? Devolve o tom provável, para
 * perguntar à pessoa (nada muda sem confirmação). Relativos (G e Em) usam os mesmos acordes e não
 * contam como dúvida.
 */
export function baseKeyDoubt(chords: string, originalKey: string | null): string | null {
  const original = originalKey ? parseKey(originalKey) : null;
  if (!original || !originalKey || getDeclaredKey(chords)) return null;
  const guess = guessKey(chords);
  const parsed = guess ? parseKey(guess) : null;
  if (!guess || !parsed) return null;
  // Menor vira o relativo maior (3 semitons acima) para comparar o mesmo campo harmônico.
  const shift = (parsed.minor ? 3 : 0) - (original.minor ? 3 : 0);
  return (semitonesBetween(originalKey, guess) + shift + 24) % 12 === 0 ? null : guess;
}
