/** Preferência "reduzir movimento" do aparelho. Sem `matchMedia` (testes), assume movimento. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Abana o formulário cuja entrada falhou; chamar de novo recomeça a animação. */
export function shake(element: HTMLElement | null | undefined): void {
  if (!element || prefersReducedMotion()) return;
  element.classList.remove('shake');
  // Ler a largura faz o navegador "ver" a saída da classe: só assim a animação recomeça.
  void element.offsetWidth;
  element.classList.add('shake');
}

/** Vibração curta a cada passo (ex.: trocar de tom). Só onde existe e sem "reduzir movimento". */
export function tick(ms = 10): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (prefersReducedMotion()) return;
  navigator.vibrate(ms);
}
