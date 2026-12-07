import { DeletedNotice } from '@/components/common/deleted-notice';

export interface DeletedSong {
  title: string;
  leftover: string[];
}

/** Resultado da exclusão definitiva de uma música, na lista do repertório. */
export function DeletedSongNotice({
  deleted,
  onDismiss,
}: {
  deleted: DeletedSong;
  onDismiss: () => void;
}) {
  return (
    <DeletedNotice
      message={`“${deleted.title}” foi excluída definitivamente.`}
      leftover={deleted.leftover}
      onDismiss={onDismiss}
    />
  );
}
