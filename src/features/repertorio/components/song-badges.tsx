import { Activity, History, Music, type LucideIcon } from 'lucide-react';
import { useSongAudio } from '@/features/audio';
import { shortestSemitones } from '@/lib/audio/semitones';

function Badge({
  icon: Icon,
  tone,
  children,
}: {
  icon: LucideIcon;
  tone: 'key' | 'plain';
  children: string;
}) {
  return (
    <span
      className={
        tone === 'key'
          ? 'inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[0.8125rem] font-semibold'
          : 'inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[0.8125rem] text-muted-foreground'
      }
    >
      <Icon aria-hidden="true" className={tone === 'key' ? 'size-3.5 text-chord' : 'size-3.5'} />
      {children}
    </span>
  );
}

/** "+2" / "−3" (menos tipográfico); 0 = vazio. */
function signed(semitones: number): string {
  if (semitones === 0) return '';
  return semitones > 0 ? ` +${semitones}` : ` −${Math.abs(semitones)}`;
}

/** Selos de tom da música (sempre ícone + texto): "Tom A · culto", "Original G +2", "92 BPM". */
export function SongBadges({
  shownKey,
  isOfficial,
  originalKey,
}: {
  shownKey: string | null;
  /** O tom na tela é o tom oficial do culto? */
  isOfficial: boolean;
  originalKey: string | null;
}) {
  // BPM descoberto no áudio de referência que está no rodapé.
  const bpm = useSongAudio()?.selected?.bpm ?? null;
  if (!shownKey && !bpm) return null;
  const diff = shortestSemitones(originalKey, shownKey);
  return (
    <ul aria-label="Tom e andamento" className="flex flex-wrap gap-2">
      {shownKey && (
        <li>
          <Badge icon={Music} tone="key">
            {`Tom ${shownKey}${isOfficial ? ' · culto' : ''}`}
          </Badge>
        </li>
      )}
      {originalKey && shownKey && (
        <li>
          <Badge icon={History} tone="plain">
            {`Original ${originalKey}${signed(diff ?? 0)}`}
          </Badge>
        </li>
      )}
      {bpm ? (
        <li>
          <Badge icon={Activity} tone="plain">
            {`${bpm} BPM`}
          </Badge>
        </li>
      ) : null}
    </ul>
  );
}
