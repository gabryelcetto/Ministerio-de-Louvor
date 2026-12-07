import { Button } from '@/components/ui/button';

export interface DeletedSong {
  title: string;
  leftover: string[];
}

/**
 * Resultado da exclusão definitiva, na lista do repertório. Se algum arquivo de áudio ficou no
 * Storage, diz quais (nada falha em silêncio).
 */
export function DeletedSongNotice({
  deleted,
  onDismiss,
}: {
  deleted: DeletedSong;
  onDismiss: () => void;
}) {
  const { title, leftover } = deleted;
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
      <p role="status" className="font-semibold">
        “{title}” foi excluída definitivamente.
      </p>
      {leftover.length > 0 && (
        <div role="alert" className="flex flex-col gap-1">
          <p>
            {leftover.length === 1
              ? '1 arquivo de áudio não pôde ser apagado agora.'
              : `${leftover.length} arquivos de áudio não puderam ser apagados agora.`}{' '}
            A limpeza diária tenta de novo. Se o espaço não for liberado, envie estes caminhos para
            quem cuida do sistema:
          </p>
          <ul aria-label="Arquivos que ficaram" className="font-mono text-xs break-all">
            {leftover.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </div>
      )}
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={onDismiss}>
        Fechar aviso
      </Button>
    </div>
  );
}
