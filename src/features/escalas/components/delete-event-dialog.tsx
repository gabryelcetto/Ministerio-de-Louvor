import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { FormError } from '@/components/common/form-error';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Input } from '@/components/ui/input';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { friendlyError } from '@/lib/errors';
import { titleMatches } from '@/lib/title-match';
import {
  useDeleteEvent,
  useDeleteEventImpact,
  type DeleteEventImpact,
  type DeleteEventResult,
} from '../delete-event';

/**
 * "Excluir evento" (events.manage, cancelado ou terminado): mostra o impacto. Com gravações, que
 * não voltam, pede também o título digitado.
 */
export function DeleteEventDialog({
  eventId,
  title,
  open,
  onClose,
  onDeleted,
}: {
  eventId: string;
  title: string;
  open: boolean;
  onClose: () => void;
  onDeleted: (result: DeleteEventResult) => void;
}) {
  const inputId = useId();
  const [typed, setTyped] = useState('');
  const impact = useDeleteEventImpact(eventId, open);
  const remove = useDeleteEvent(eventId);
  const client = useQueryClient();
  const once = useSingleFlight({ keepLockedOnSuccess: true });
  const blocked = impact.data?.canDelete === false;
  const needsTitle = (impact.data?.recordings ?? 0) > 0;
  const ready = Boolean(impact.data) && !blocked && (!needsTitle || titleMatches(typed, title));

  const close = () => {
    setTyped('');
    remove.reset();
    onClose();
  };

  const confirm = () => {
    void once(async () => {
      const result = await remove.mutateAsync();
      onDeleted(result);
      // A do impacto fica de fora: o diálogo ainda está na tela e, sem ela, perguntaria de novo
      // por um evento que não existe mais (ela já some sozinha ao fechar, gcTime 0).
      client.removeQueries({
        predicate: ({ queryKey }) => queryKey.includes(eventId) && queryKey[1] !== 'delete-impact',
      });
    }).catch(() => {
      // O erro aparece no diálogo; o evento pode ter mudado (alguém reativou).
      void impact.refetch();
    });
  };

  return (
    <ConfirmDialog
      open={open}
      title="Excluir este evento?"
      confirmLabel="Excluir evento"
      cancelLabel={blocked ? 'Fechar' : 'Voltar'}
      destructive
      busy={remove.isPending}
      confirmDisabled={!ready}
      onCancel={close}
      onConfirm={confirm}
    >
      <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto">
        {impact.isPending ? (
          <LoadingState label="Conferindo o que o evento tem…" />
        ) : impact.isError ? (
          <ErrorState message={friendlyError(impact.error)} onRetry={() => void impact.refetch()} />
        ) : blocked ? (
          <p role="alert" className="text-foreground">
            {impact.data.reason}
          </p>
        ) : (
          <>
            <Summary title={title} impact={impact.data} />
            {needsTitle && (
              <label htmlFor={inputId} className="flex flex-col gap-1.5 text-foreground">
                <span>
                  Para confirmar, digite o título: <strong>{title}</strong>
                </span>
                <Input
                  id={inputId}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={remove.isPending}
                />
              </label>
            )}
          </>
        )}
        <FormError error={remove.error} fallback="Não foi possível excluir o evento." />
      </div>
    </ConfirmDialog>
  );
}

function Summary({ title, impact }: { title: string; impact: DeleteEventImpact }) {
  const { people, songs, recordings, scheduledAnnouncements } = impact;
  const lines = [
    people > 0 &&
      (people === 1
        ? '1 pessoa escalada: o evento sai do histórico dela.'
        : `${people} pessoas escaladas: o evento sai do histórico delas.`),
    songs > 0 &&
      (songs === 1
        ? '1 música no repertório. Ela continua cadastrada.'
        : `${songs} músicas no repertório. Elas continuam cadastradas.`),
    recordings > 0 &&
      (recordings === 1
        ? '1 gravação do ensaio será apagada.'
        : `${recordings} gravações do ensaio serão apagadas.`),
    scheduledAnnouncements > 0 &&
      (scheduledAnnouncements === 1
        ? '1 comunicado agendado para esta equipe ficará sem destinatários. Mude o público dele antes.'
        : `${scheduledAnnouncements} comunicados agendados para esta equipe ficarão sem destinatários. Mude o público deles antes.`),
  ].filter((line): line is string => Boolean(line));

  return (
    <>
      <p>
        <strong className="text-foreground">{title}</strong> será apagado da agenda e das escalas.
        Ninguém recebe aviso. <strong className="text-foreground">Não dá para desfazer.</strong>
      </p>
      {lines.length > 0 && (
        <ul aria-label="O que o evento tem" className="list-disc pl-5 text-foreground">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </>
  );
}
