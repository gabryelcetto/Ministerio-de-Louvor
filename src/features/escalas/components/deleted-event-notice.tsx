import { DeletedNotice } from '@/components/common/deleted-notice';

export interface DeletedEvent {
  title: string;
  leftover: string[];
}

/** Resultado da exclusão de um evento, na tela de escalas. */
export function DeletedEventNotice({
  deleted,
  onDismiss,
}: {
  deleted: DeletedEvent;
  onDismiss: () => void;
}) {
  return (
    <DeletedNotice
      message={`“${deleted.title}” foi excluído definitivamente.`}
      leftover={deleted.leftover}
      onDismiss={onDismiss}
    />
  );
}
