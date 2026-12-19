import { AudioDiagnostics } from '@/features/audio';
import { History, KeyRound, SquarePen } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { LABELS } from '@/lib/messages';
import type { SongDetail } from '../api';
import { PlayedIn } from './played-in';
import { ScrollSpeedField } from './scroll-speed-field';
import { SongDataEditor } from './song-data-editor';
import { OfficialKeyEditor } from './song-editors';

/** O que se edita na aba "Detalhes". */
export type DetailsEditing = 'dados' | 'tom' | null;

/**
 * Aba "Detalhes": sobre a música, editar dados, tom oficial, histórico, onde já foi tocada e a
 * velocidade da rolagem. Os editores ficam aqui (e não mais no topo da tela).
 */
export function SongDetailsPanel({
  song,
  editing,
  shownKey,
  canManageSongs,
  canSetKey,
  onEdit,
  onDone,
}: {
  song: SongDetail;
  editing: DetailsEditing;
  shownKey: string | null;
  canManageSongs: boolean;
  canSetKey: boolean;
  onEdit: (what: 'dados' | 'tom') => void;
  onDone: (saved: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {editing === 'dados' && <SongDataEditor song={song} onDone={onDone} />}
      {editing === 'tom' && (
        <OfficialKeyEditor
          songId={song.id}
          current={song.official_key}
          shownKey={shownKey}
          onDone={onDone}
        />
      )}

      <section
        aria-label="Sobre a música"
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-sm"
      >
        <h2 className="section-label">Sobre a música</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <Fact label="Artista" value={song.artist} />
          <Fact label="Categoria" value={song.category} />
          <Fact label="Tom original" value={song.original_key} />
          <Fact label={LABELS.officialKey} value={song.official_key} />
        </dl>
        {song.notes && <p className="whitespace-pre-line">{song.notes}</p>}
        <div className="flex flex-wrap gap-2">
          {canManageSongs && editing !== 'dados' && (
            <ActionButton icon={<SquarePen aria-hidden="true" />} onClick={() => onEdit('dados')}>
              Editar dados
            </ActionButton>
          )}
          {canSetKey && editing !== 'tom' && (
            <ActionButton icon={<KeyRound aria-hidden="true" />} onClick={() => onEdit('tom')}>
              Definir tom oficial
            </ActionButton>
          )}
          <Button asChild variant="outline" className="h-11">
            <Link to={`/repertorio/${song.id}/historico`}>
              <History aria-hidden="true" />
              Histórico
            </Link>
          </Button>
        </div>
      </section>

      <PlayedIn songId={song.id} />

      <section
        aria-label="Leitura"
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-sm"
      >
        <h2 className="section-label">Leitura</h2>
        <ScrollSpeedField />
      </section>
      {canManageSongs && <AudioDiagnostics />}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-semibold break-words">{value || '—'}</dd>
    </>
  );
}

function ActionButton({
  icon,
  onClick,
  children,
}: {
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button type="button" variant="outline" className="h-11" onClick={onClick}>
      {icon}
      {children}
    </Button>
  );
}
