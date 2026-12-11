/** Rolagem automática da letra/cifra: velocidades e contas (sem DOM). */
export const SCROLL_SPEEDS = [
  { id: 'lenta', label: 'Lenta', pxPerSecond: 12 },
  { id: 'media', label: 'Média', pxPerSecond: 24 },
  { id: 'rapida', label: 'Rápida', pxPerSecond: 40 },
] as const;

export type ScrollSpeed = (typeof SCROLL_SPEEDS)[number]['id'];

export const DEFAULT_SCROLL_SPEED: ScrollSpeed = 'media';

/** Intervalo máximo entre dois quadros: voltando de outra aba, a página não dá um salto. */
export const MAX_FRAME_MS = 100;

export function isScrollSpeed(value: unknown): value is ScrollSpeed {
  return SCROLL_SPEEDS.some((speed) => speed.id === value);
}

export function pxPerSecond(speed: ScrollSpeed): number {
  return SCROLL_SPEEDS.find((s) => s.id === speed)!.pxPerSecond;
}

/** Quantos pixels inteiros rolar neste quadro; a sobra (`carry`) vai para o próximo. */
export function scrollStep(carry: number, elapsedMs: number, speed: number) {
  const elapsed = Math.min(Math.max(elapsedMs, 0), MAX_FRAME_MS);
  const total = carry + (elapsed * speed) / 1000;
  const pixels = Math.floor(total);
  return { pixels, carry: total - pixels };
}
