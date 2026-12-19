/**
 * Envio de vários áudios: o nome do arquivo sugere a música. A pessoa sempre confirma ou troca
 * antes de enviar, então aqui é só um palpite.
 */

/** Palavras de nome de arquivo que não dizem qual é a música. */
const NOISE = new Set(
  'audio aud ptt wa whatsapp gravacao gravado ensaio playback pb voz guia tom final novo copia mp'.split(
    ' ',
  ),
);

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Palavras úteis de um nome: sem extensão, números, traços nem ruído. */
export function nameWords(name: string): string[] {
  return plain(name.replace(/\.[a-z0-9]{2,5}$/i, ''))
    .split(/[^a-z]+/)
    .filter((word) => word.length > 1 && !NOISE.has(word));
}

/**
 * A música cujo título melhor aparece no nome do arquivo (pelo menos 60% das palavras do título);
 * null quando nada convence.
 */
export function suggestSong(
  fileName: string,
  songs: readonly { id: string; title: string }[],
): string | null {
  const words = new Set(nameWords(fileName));
  let best: { id: string; share: number; hits: number } | null = null;
  for (const song of songs) {
    const title = plain(song.title)
      .split(/[^a-z]+/)
      .filter((word) => word.length > 1);
    if (title.length === 0) continue;
    const hits = title.filter((word) => words.has(word)).length;
    const share = hits / title.length;
    if (share < 0.6) continue;
    if (!best || share > best.share || (share === best.share && hits > best.hits)) {
      best = { id: song.id, share, hits };
    }
  }
  return best?.id ?? null;
}
