import { RefreshCw, X } from 'lucide-react';
import { useRef, useSyncExternalStore, type FocusEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { dismissUpdate, getPendingUpdate, subscribeUpdate } from '@/lib/app-update';

/**
 * Faixa "Nova versão disponível", no lugar da caixa nativa do navegador (que travava a tela e se
 * comporta mal no app instalado no iPhone). Não bloqueia nada: dá para continuar usando, fechar
 * ou atualizar. Não puxa o foco sozinha; o leitor de tela anuncia pela região `status`, que fica
 * sempre montada (região criada junto com o texto nem sempre é anunciada).
 */
export function UpdateBanner() {
  const apply = useSyncExternalStore(subscribeUpdate, getPendingUpdate);
  // Para onde o foco volta quando a pessoa fecha a faixa pelo teclado.
  const returnFocusTo = useRef<HTMLElement | null>(null);

  const rememberFocus = (event: FocusEvent<HTMLDivElement>) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
      returnFocusTo.current = from;
    }
  };

  const close = () => {
    dismissUpdate();
    returnFocusTo.current?.focus();
  };

  return (
    <div
      role="status"
      onFocus={rememberFocus}
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4rem)] z-40 flex justify-center px-4"
    >
      {apply && (
        <Card className="entra pointer-events-auto flex w-full max-w-md items-center gap-2 py-2 pr-2 pl-4 shadow-lg">
          <RefreshCw aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
          <p className="min-w-0 flex-1 text-sm font-semibold">Nova versão disponível</p>
          <Button type="button" size="sm" onClick={apply}>
            Atualizar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Fechar aviso"
            onClick={close}
          >
            <X aria-hidden="true" />
          </Button>
        </Card>
      )}
    </div>
  );
}
