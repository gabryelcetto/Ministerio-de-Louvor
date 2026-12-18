import { getDeclaredKey, guessKey, keyFit, parseKey } from '@/lib/chords';

/**
 * A cifra sem {key:} parece estar em outro tom que não o original? Devolve o tom provável, para
 * perguntar à pessoa (nada muda sem confirmação). O relativo (G e Em) usa os mesmos acordes e não
 * conta.
 */
export function baseKeyDoubt(chords: string, originalKey: string | null): string | null {
  const original = originalKey ? parseKey(originalKey) : null;
  if (!original || !originalKey || getDeclaredKey(chords)) return null;
  const guess = guessKey(chords);
  // Empate (cifra curta, relativo menor) não é dúvida: só quando o outro tom cabe melhor.
  const parsed = guess ? parseKey(guess) : null;
  const relative =
    parsed &&
    parsed.minor !== original.minor &&
    (parsed.pitch + (parsed.minor ? 3 : 0)) % 12 ===
      (original.pitch + (original.minor ? 3 : 0)) % 12;
  return guess && !relative && keyFit(chords, guess) > keyFit(chords, originalKey) ? guess : null;
}
