import { Check, Play, TriangleAlert } from 'lucide-react';
import { formatSemitoneShift } from '@/lib/audio/semitones';
import { transposeKey } from '@/lib/chords';
import { useSongAudio } from '../song-audio';

/**
 * Diz, com o áudio escolhido, se o tom está mesmo valendo: antes do play, com o motor ativo ou
 * quando este aparelho não consegue mudar o tom.
 */
export function AudioToneStatus() {
  const audio = useSongAudio();
  if (!audio?.selected?.url) return null;
  const { engine, blocked, audioKey, pitch } = audio;
  const failed = engine === 'nativo' || blocked;
  const shift = formatSemitoneShift(pitch);
  const Icon = failed ? TriangleAlert : engine === 'parado' ? Play : Check;
  const text = failed
    ? 'Este aparelho não consegue mudar o tom do áudio'
    : engine === 'parado'
      ? 'Toque em Play para ativar o tom'
      : audioKey
        ? `Áudio gravado em ${audioKey} → tocando em ${transposeKey(audioKey, pitch)} (${shift})`
        : `Tom do áudio mudado em ${shift}`;
  return (
    <p
      role="status"
      data-testid="estado-do-tom"
      className="flex items-start gap-1.5 text-[0.8125rem] leading-tight text-muted-foreground"
    >
      <Icon
        aria-hidden="true"
        className={`mt-px size-3.5 shrink-0 ${failed ? 'text-destructive' : ''}`}
      />
      <span>{text}</span>
    </p>
  );
}
