import { Activity, Guitar, History, Music, VolumeX, type LucideIcon } from 'lucide-react';
import { useSongAudio } from '@/features/audio';
import { shortestSemitones } from '@/lib/audio/semitones';
import { transposeKey } from '@/lib/chords';

const CHIP =
  'inline-flex min-h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[0.8125rem]';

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
    <span className={`${CHIP} ${tone === 'key' ? 'font-semibold' : 'text-muted-foreground'}`}>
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

/**
 * A mesma linha de selos para toda música: "Tocando em A · culto", "Original G +2", "92 BPM"; sem
 * tom, "Tom não definido · Definir".
 */
export function SongBadges({
  playKey,
  origin,
  originalKey,
  capo,
  onCapo,
  onDefine,
  hasVideo,
}: {
  /** Tem vídeo do YouTube (cujo som não muda de tom)? */
  hasVideo: boolean;
  playKey: string | null;
  /** "culto", "seu tom", "oficial"… (vazio: escolhido agora). */
  origin: string;
  originalKey: string | null;
  capo: number;
  onCapo: () => void;
  /** Define o tom original (só para quem tem songs.manage). */
  onDefine?: () => void;
}) {
  // BPM descoberto no áudio de referência que está no rodapé.
  const audio = useSongAudio();
  const bpm = audio?.selected?.bpm ?? null;
  const videoOnly = hasVideo && Boolean(audio?.ready) && audio?.references.length === 0;
  const diff = shortestSemitones(originalKey, playKey);
  return (
    <ul aria-label="Tom e andamento" className="flex flex-wrap gap-2">
      {capo > 0 && (
        <li>
          <button
            type="button"
            onClick={onCapo}
            className={`${CHIP} min-h-11 font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
          >
            <Guitar aria-hidden="true" className="size-3.5 text-chord" />
            {playKey
              ? `Soa em ${playKey} · Capo ${capo}, formas de ${transposeKey(playKey, -capo)}`
              : `Capo ${capo}`}
          </button>
        </li>
      )}
      {playKey ? (
        capo === 0 && (
          <li>
            <Badge icon={Music} tone="key">
              {`Tocando em ${playKey}${origin ? ` · ${origin}` : ''}`}
            </Badge>
          </li>
        )
      ) : (
        <li className="inline-flex items-center gap-1">
          <Badge icon={Music} tone="plain">
            Tom não definido
          </Badge>
          {onDefine && (
            // Toque de 44px sem aumentar a linha dos selos.
            <button
              type="button"
              onClick={onDefine}
              aria-label="Definir o tom da música"
              className="-my-1.5 min-h-11 rounded-lg px-2 text-[0.8125rem] font-semibold text-brand-text underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Definir
            </button>
          )}
        </li>
      )}
      {originalKey && playKey && (
        <li>
          <Badge icon={History} tone="plain">
            {`Original ${originalKey}${signed(diff ?? 0)}`}
          </Badge>
        </li>
      )}
      {videoOnly && (
        <li>
          <Badge icon={VolumeX} tone="plain">
            Sem áudio · só a cifra muda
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
