import { LABELS } from '@/lib/messages';
import type { SongDetail } from '../api';
import { chordProToLyrics } from '../editor-checks';
import { ChordSheet } from './chord-sheet';
import { ChordsEditor, LyricsEditor } from './song-editors';

/** Aba "Cifra": a cifra transposta, o editor ou o aviso de que ainda não há. */
export function ChordsPanel({
  song,
  editing,
  semitones,
  baseKey,
  fontPx,
  onDone,
}: {
  song: SongDetail;
  editing: boolean;
  semitones: number;
  baseKey: string | null;
  fontPx: number;
  onDone: (saved: boolean) => void;
}) {
  if (editing) {
    return (
      <ChordsEditor
        songId={song.id}
        title={song.title}
        artist={song.artist ?? ''}
        initial={
          song.chords ??
          (song.lyrics
            ? `${song.original_key ? `{key: ${song.original_key}}\n` : ''}${song.lyrics}`
            : '')
        }
        onDone={onDone}
      />
    );
  }
  if (!song.chords)
    return <p className="text-muted-foreground">Esta música ainda não tem cifra.</p>;
  return (
    <div className="flex flex-col gap-3">
      {song.chordsStatus === 'pending' && (
        <p role="note" className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">
          Cifra enviada por um integrante · <strong>{LABELS.pending}</strong>.
        </p>
      )}
      <ChordSheet
        content={song.chords}
        semitones={semitones}
        fromKey={baseKey}
        style={{ fontSize: `${fontPx}px` }}
      />
    </div>
  );
}

/** Aba "Letra": a letra, o editor, a letra tirada da cifra ou o aviso de que ainda não há. */
export function LyricsPanel({
  song,
  editing,
  fontPx,
  onDone,
}: {
  song: SongDetail;
  editing: boolean;
  fontPx: number;
  onDone: (saved: boolean) => void;
}) {
  if (editing) {
    return (
      <LyricsEditor
        songId={song.id}
        initial={song.lyrics ?? (song.chords ? chordProToLyrics(song.chords) : '')}
        onDone={onDone}
      />
    );
  }
  if (song.lyrics) {
    return (
      <p className="leading-[1.35] whitespace-pre-line" style={{ fontSize: `${fontPx}px` }}>
        {song.lyrics}
      </p>
    );
  }
  // Sem letra cadastrada: mostra a letra da própria cifra, sem acordes.
  if (song.chords) {
    return (
      <ChordSheet content={song.chords} showChords={false} style={{ fontSize: `${fontPx}px` }} />
    );
  }
  return <p className="text-muted-foreground">Esta música ainda não tem letra.</p>;
}
