import { useState } from 'react';
import { formatSemitoneShift, formatSpeed } from '@/lib/audio/semitones';
import { audioContextInfo } from '@/lib/audio/soundtouch';
import { deviceFamily } from '../../../../supabase/functions/_shared/account.ts';
import { useSongAudio } from '../song-audio';

const ENGINES = {
  soundtouch: 'SoundTouch',
  nativo: 'nativo (sem tom)',
  parado: 'ainda não ligado',
};

/** Para quem edita entender por que o tom não muda num aparelho. Sem nenhum dado pessoal. */
export function AudioDiagnostics() {
  const audio = useSongAudio();
  const [open, setOpen] = useState(false);
  if (!audio?.selected) return null;
  const { engine, pitch, speed } = audio;
  const context = open ? audioContextInfo() : null;
  const device = deviceFamily(navigator.userAgent);
  const rows: [string, string][] = [
    ['Motor', ENGINES[engine]],
    ['AudioContext', context?.state ?? 'não criado'],
    ['Taxa de amostragem', context ? `${context.sampleRate} Hz` : '—'],
    ['Tom aplicado', engine === 'soundtouch' ? formatSemitoneShift(pitch) : '0'],
    ['Velocidade aplicada', formatSpeed(speed)],
    ['Navegador', `${device.browser} · ${device.os}`],
  ];
  return (
    <details
      className="rounded-xl border bg-card px-4"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
        Diagnóstico do áudio
      </summary>
      {open && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 pb-3 text-[0.8125rem]">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}
