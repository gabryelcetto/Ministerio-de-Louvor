/**
 * "Há versão nova do app": o service worker avisa (main.tsx) e a faixa na tela escuta.
 * Fica fora do React porque o aviso pode chegar antes de a tela montar.
 * Fechar só vale para esta abertura: na próxima, o service worker que ficou esperando avisa de novo.
 */
type ApplyUpdate = () => void;

let pending: ApplyUpdate | null = null;
const listeners = new Set<() => void>();

function set(next: ApplyUpdate | null): void {
  pending = next;
  listeners.forEach((listener) => listener());
}

/** Há uma versão esperando; `apply` ativa o service worker novo e recarrega. */
export function announceUpdate(apply: ApplyUpdate): void {
  set(apply);
}

export function dismissUpdate(): void {
  set(null);
}

/** Como ativar a versão que está esperando, ou null se não há aviso para mostrar. */
export function getPendingUpdate(): ApplyUpdate | null {
  return pending;
}

export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
