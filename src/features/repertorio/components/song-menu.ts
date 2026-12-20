import {
  ALargeSmall,
  Archive,
  ArchiveRestore,
  Guitar,
  History,
  KeyRound,
  Mic,
  Pencil,
  SquarePen,
  Trash2,
} from 'lucide-react';
import type { OverflowMenuItem } from '@/components/layout/overflow-menu';
import type { SongDetail } from '../api';

export type SongEditing = 'letra' | 'cifra' | 'tom' | 'dados';

/** Menu ⋯ da música: edição, histórico, gravar áudio e excluir (cada item conforme a permissão). */
export function buildSongMenu({
  song,
  can,
  startEditing,
  openHistory,
  recordAudio,
  openCapo,
  archive,
  deleteForever,
  textSize,
}: {
  /** Tamanho da letra e da cifra na tela: o nome do atual e como passar ao próximo. */
  textSize: { label: string; next: () => void };
  song: Pick<SongDetail, 'chords' | 'archived_at'>;
  can: { editChords: boolean; manageSongs: boolean; setKey: boolean; archive: boolean };
  startEditing: (what: SongEditing) => void;
  openHistory: () => void;
  recordAudio: () => void;
  openCapo: () => void;
  archive: () => void;
  deleteForever: () => void;
}): OverflowMenuItem[] {
  return [
    ...(can.editChords
      ? [
          {
            label: song.chords ? 'Editar cifra' : 'Adicionar cifra',
            icon: Pencil,
            onSelect: () => startEditing('cifra'),
          },
        ]
      : []),
    { label: 'Editar letra', icon: Pencil, onSelect: () => startEditing('letra') },
    ...(song.chords ? [{ label: 'Capo', icon: Guitar, onSelect: openCapo }] : []),
    { label: `Tamanho da letra: ${textSize.label}`, icon: ALargeSmall, onSelect: textSize.next },
    ...(can.manageSongs
      ? [{ label: 'Editar dados', icon: SquarePen, onSelect: () => startEditing('dados') }]
      : []),
    ...(can.setKey
      ? [{ label: 'Definir tom oficial', icon: KeyRound, onSelect: () => startEditing('tom') }]
      : []),
    { label: 'Histórico', icon: History, onSelect: openHistory },
    { label: 'Gravar áudio de referência', icon: Mic, onSelect: recordAudio },
    ...(can.archive
      ? [
          song.archived_at
            ? { label: 'Restaurar música', icon: ArchiveRestore, onSelect: archive }
            : { label: 'Excluir', icon: Archive, destructive: true, onSelect: archive },
        ]
      : []),
    // Só depois de arquivada: apagar de vez é um segundo passo, consciente.
    ...(can.archive && song.archived_at
      ? [
          {
            label: 'Excluir definitivamente',
            icon: Trash2,
            destructive: true,
            onSelect: deleteForever,
          },
        ]
      : []),
  ];
}
