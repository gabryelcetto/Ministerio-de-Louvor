import { Link } from 'react-router';
import { ScreenHeader } from '@/components/layout/screen-header';
import { Button } from '@/components/ui/button';

/** Evento que não existe mais (excluído, ou um link antigo de notificação) ou sem acesso. */
export function EventNotFound() {
  return (
    <>
      <ScreenHeader title="Evento não encontrado" back="/escalas" />
      <div className="mx-auto flex max-w-[45rem] flex-col items-start gap-4">
        <p className="text-muted-foreground">
          Ele pode ter sido excluído ou você não tem acesso a ele.
        </p>
        <Button asChild>
          <Link to="/escalas">Voltar para as escalas</Link>
        </Button>
      </div>
    </>
  );
}
