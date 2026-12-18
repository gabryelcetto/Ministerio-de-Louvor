/**
 * Tom de um vídeo/link guardado SÓ neste aparelho, para quem não pode editar links (quem pode
 * grava no banco, no próprio link). TypeScript puro, sem React.
 */
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PREFIX = 'louvor.tom-video.';
const KEY_RE = /^[A-G][#b]?m?$/;

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readLocalVideoKey(
  linkId: string,
  storage: StorageLike | null = defaultStorage(),
): string | null {
  try {
    const value = storage?.getItem(PREFIX + linkId) ?? null;
    return value && KEY_RE.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveLocalVideoKey(
  linkId: string,
  key: string | null,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    if (key && KEY_RE.test(key)) storage?.setItem(PREFIX + linkId, key);
    else storage?.removeItem(PREFIX + linkId);
  } catch {
    // sem armazenamento (modo privado): o tom vale só até fechar a tela
  }
}
