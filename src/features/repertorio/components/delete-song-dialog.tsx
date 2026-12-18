import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { FormError } from '@/components/common/form-error';
import { ErrorState, LoadingState } from '@/components/common/states';
import { Input } from '@/components/ui/input';
import { useSingleFlight } from '@/hooks/use-single-flight';
import { formatShortDate, formatTime } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import {
  titleMatches,
  useDeleteImpact,
  useDeleteSong,
  type DeleteSongImpact,
  type DeleteSongResult,
} from '../delete-song';
import { songKeys } from '../editing';

/**
 * "Excluir definitivamente" (songs.delete, música arquivada): mostra o impacto e pede o título
 * digitado. Com a música num evento que ainda vai acontecer, só explica em quais.
 */
export function DeleteSongDialog({
  songId,
  title,
  open,
  onClose,
  onDeleted,
}: {
  songId: string;
  title: string;
  open: boolean;
  onClose: () => void;
  onDeleted: (result: DeleteSongResult) => void;
}) {
  const inputId = useId();
  const [typed, setTyped] = useState('');
  const impact = useDeleteImpact(songId, open);
  const remove = useDeleteSong(songId);
  const client = useQueryClient();
  const once = useSingleFlight({ keepLockedOnSuccess: true });
  const blocked = (impact.data?.futureEvents.length ?? 0) > 0;
  const ready = Boolean(impact.data) && !blocked;

  const close = () => {
    setTyped('');
    remove.reset();
    onClose();
  };

  const confirm = () => {
    void once(async () => {
      const result = await remove.mutateAsync();
      onDeleted(result);
      client.removeQueries({ queryKey: songKeys.detail(songId) });
    }).catch(() => {
      // O erro aparece no diálogo; o impacto pode ter mudado (alguém incluiu numa escala).
      void impact.refetch();
    });
  };

  return (
    <ConfirmDialog
      open={open}
      title="Excluir definitivamente?"
      confirmLabel="Excluir definitivamente"
      cancelLabel={blocked ? 'Fechar' : 'Cancelar'}
      destructive
      holdToConfirm
      busy={remove.isPending}
      confirmDisabled={!ready || !titleMatches(typed, title)}
      onCancel={close}
      onConfirm={confirm}
    >
      <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto">
        {impact.isPending ? (
          <LoadingState label="Conferindo onde a música é usada…" />
        ) : impact.isError ? (
          <ErrorState message={friendlyError(impact.error)} onRetry={() => void impact.refetch()} />
        ) : blocked ? (
          <Blocked title={title} events={impact.data.futureEvents} />
        ) : (
          <>
            <Summary title={title} impact={impact.data} />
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
          </>
        )}
        <FormError error={remove.error} fallback="Não foi possível excluir a música." />
      </div>
    </ConfirmDialog>
  );
}

function Blocked({ title, events }: { title: string; events: DeleteSongImpact['futureEvents'] }) {
  return (
    <div role="alert" className="flex flex-col gap-2 text-foreground">
      <p>
        Não dá para excluir agora: <strong>{title}</strong> está no repertório de eventos que ainda
        vão acontecer.
      </p>
      <ul aria-label="Eventos que usam a música" className="flex flex-col gap-1">
        {events.map((event) => (
          <li key={event.id}>
            <Link
              to={`/escalas/${event.id}`}
              className="inline-flex min-h-11 items-center font-semibold text-brand-text underline-offset-4 hover:underline"
            >
              {event.title} · {formatShortDate(event.startsAt)} às {formatTime(event.startsAt)}
            </Link>
          </li>
        ))}
      </ul>
      <p>Tire a música do repertório desses eventos e tente de novo.</p>
    </div>
  );
}

function Summary({ title, impact }: { title: string; impact: DeleteSongImpact }) {
  const { pastEvents, cancelledEvents, referenceAudios } = impact;
  const lines = [
    referenceAudios > 0 &&
      (referenceAudios === 1
        ? '1 áudio de referência também será apagado.'
        : `${referenceAudios} áudios de referência também serão apagados.`),
    pastEvents > 0 &&
      (pastEvents === 1
        ? '1 evento passado perde esta música do repertório.'
        : `${pastEvents} eventos passados perdem esta música do repertório.`),
    cancelledEvents > 0 &&
      (cancelledEvents === 1
        ? '1 evento cancelado também perde esta música.'
        : `${cancelledEvents} eventos cancelados também perdem esta música.`),
  ].filter((line): line is string => Boolean(line));

  return (
    <>
      <p>
        <strong className="text-foreground">{title}</strong> será apagada com letra, cifra,
        histórico e favoritos. <strong className="text-foreground">Não dá para desfazer.</strong>
      </p>
      {lines.length > 0 && (
        <ul aria-label="O que mais muda" className="list-disc pl-5 text-foreground">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </>
  );
}
