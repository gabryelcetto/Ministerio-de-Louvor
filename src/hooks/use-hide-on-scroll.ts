import { useEffect, useState, type RefObject } from 'react';

/** Menos que isso é tremido do dedo, não rolagem. */
const STEP = 8;

/** Algo em uso no rodapé (ou um player aberto na tela): o botão de parar não pode sumir. */
function inUse(bar: HTMLElement | null): boolean {
  if (document.querySelector('[data-player-open]')) return true;
  if (!bar) return false;
  if (bar.querySelector('[data-active], [aria-expanded="true"]')) return true;
  if ([...bar.querySelectorAll('audio')].some((audio) => !audio.paused)) return true;
  // Quem navega pelo teclado não perde de vista o que está focado.
  const focused = document.activeElement;
  try {
    return bar.contains(focused) && Boolean(focused?.matches(':focus-visible'));
  } catch {
    return false;
  }
}

/**
 * Esconder a barra fixa de baixo ao rolar para baixo; volta ao rolar para cima, ao tocar na tela
 * ou ao usar o teclado. Só lê a posição (listener passivo); quem anima é o CSS, com transform.
 */
export function useHideOnScroll(bar: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let last = Math.max(0, window.scrollY);
    const onScroll = () => {
      const y = Math.max(0, window.scrollY); // o "elástico" do iOS passa de zero
      const delta = y - last;
      if (Math.abs(delta) < STEP && y > STEP) return;
      last = y;
      setHidden(delta > 0 && y > STEP && !inUse(bar.current));
    };
    const show = () => setHidden(false);
    window.addEventListener('scroll', onScroll, { passive: true });
    // pointerup: só toque de verdade (quando o gesto vira rolagem, o navegador cancela).
    window.addEventListener('pointerup', show, { passive: true });
    window.addEventListener('keydown', show);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointerup', show);
      window.removeEventListener('keydown', show);
    };
  }, [bar, enabled]);

  return enabled && hidden;
}
