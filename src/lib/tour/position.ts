/** Onde desenhar o destaque e o cartão do tutorial (contas puras, em pixels da janela). */

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export const SPOTLIGHT_PADDING = 6;
const MARGIN = 12;
const GAP = 14;
/** Abaixo disto (breakpoint md do Tailwind) o cartão é uma folha presa à borda. */
export const SHEET_MAX_WIDTH = 767;

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** O "buraco": o alvo com uma folga, sem sair da janela. */
export function spotlightBox(target: Box, viewport: Size, padding = SPOTLIGHT_PADDING): Box {
  const top = clamp(target.top - padding, 0, viewport.height);
  const left = clamp(target.left - padding, 0, viewport.width);
  return {
    top,
    left,
    width: clamp(target.left + target.width + padding, 0, viewport.width) - left,
    height: clamp(target.top + target.height + padding, 0, viewport.height) - top,
  };
}

export type CardPlacement =
  /** Celular: preso embaixo; em cima só quando embaixo esconderia o alvo. */
  | { mode: 'sheet'; edge: 'bottom' | 'top' }
  /** Computador: balão ao lado do alvo. */
  | { mode: 'balloon'; top: number; left: number }
  | { mode: 'center' };

export function placeCard(target: Box | null, viewport: Size, card: Size): CardPlacement {
  if (viewport.width <= SHEET_MAX_WIDTH) {
    if (!target) return { mode: 'sheet', edge: 'bottom' };
    const hiddenAtBottom = Math.max(
      0,
      target.top + target.height - (viewport.height - card.height - MARGIN),
    );
    const hiddenAtTop = Math.max(0, card.height + MARGIN - target.top);
    return { mode: 'sheet', edge: hiddenAtTop < hiddenAtBottom ? 'top' : 'bottom' };
  }
  if (!target) return { mode: 'center' };

  const bottom = target.top + target.height;
  const right = target.left + target.width;
  const maxLeft = viewport.width - card.width - MARGIN;
  const maxTop = viewport.height - card.height - MARGIN;
  const centered = clamp(target.left + target.width / 2 - card.width / 2, MARGIN, maxLeft);
  const aligned = clamp(target.top, MARGIN, maxTop);

  if (bottom + GAP <= maxTop) return { mode: 'balloon', top: bottom + GAP, left: centered };
  if (target.top - GAP - card.height >= MARGIN) {
    return { mode: 'balloon', top: target.top - GAP - card.height, left: centered };
  }
  if (right + GAP <= maxLeft) return { mode: 'balloon', top: aligned, left: right + GAP };
  if (target.left - GAP - card.width >= MARGIN) {
    return { mode: 'balloon', top: aligned, left: target.left - GAP - card.width };
  }
  return { mode: 'center' };
}
