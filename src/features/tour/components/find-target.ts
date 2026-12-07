/** O primeiro elemento VISÍVEL com data-tour="id" (o menu existe duas vezes: celular e lateral). */
export function findTarget(id: string): HTMLElement | null {
  const found = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`);
  return Array.from(found).find(isShown) ?? null;
}

function isShown(element: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (node.hidden) return false;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}
