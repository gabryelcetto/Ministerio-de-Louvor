import { useMemo, useState, type ReactNode } from 'react';
import { HIGH_CONFIDENCE } from '@/lib/audio/key-detect';
import { clampPitch, formatSemitoneShift, shortestSemitones } from '@/lib/audio/semitones';
import { mediaTitle, useSongReferences } from '../api';
import { SongAudioContext, type SongAudioState } from '../song-audio';

/** Guarda qual áudio de referência está no dock e os ajustes de velocidade e tom. */
export function SongAudioProvider({
  songId,
  followSemitones,
  shownKey,
  children,
}: {
  songId: string;
  followSemitones: number | null;
  shownKey: string | null;
  children: ReactNode;
}) {
  const references = useSongReferences(songId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(true);
  const [manualPitch, setManualPitch] = useState(0);

  const list = useMemo(() => references.data ?? [], [references.data]);
  // Padrão: o primeiro (mais recente). Se o escolhido for apagado, volta ao primeiro.
  const selected = list.find((m) => m.id === selectedId) ?? list[0] ?? null;
  // O áudio transpõe a partir do tom DELE (descoberto ou confirmado), não do tom original da
  // música. Tom só "palpitado" com pouca certeza não vale: cai no tom original, como antes.
  const trusted =
    selected?.detectedKey &&
    (selected.keySource === 'manual' || (selected.keyConfidence ?? 0) >= HIGH_CONFIDENCE)
      ? selected.detectedKey
      : null;
  const fromAudioKey = trusted ? shortestSemitones(trusted, shownKey) : null;
  const effectiveFollow = fromAudioKey ?? followSemitones;
  const canFollow = effectiveFollow !== null;
  const pitch = canFollow && follow ? clampPitch(effectiveFollow) : manualPitch;
  const position = selected ? list.length - list.indexOf(selected) : 0;
  const caption =
    selected && trusted && shownKey
      ? `${mediaTitle('reference', selected.label, position)} · gravado em ${trusted}${
          trusted === shownKey ? '' : `, tocando em ${shownKey}`
        }`
      : undefined;

  const value: SongAudioState = {
    songId,
    references: list,
    ready: references.data !== undefined,
    audioKey: trusted,
    selected,
    select: setSelectedId,
    speed,
    setSpeed,
    follow: canFollow && follow,
    setFollow: (next) => {
      if (!next) setManualPitch(pitch);
      setFollow(next);
    },
    manualPitch,
    setManualPitch: (next) => {
      setFollow(false);
      setManualPitch(clampPitch(next));
    },
    followSemitones: effectiveFollow,
    followLabel:
      canFollow && shownKey ? `${shownKey}: ${formatSemitoneShift(effectiveFollow)}` : undefined,
    pitch,
    caption,
  };
  return <SongAudioContext.Provider value={value}>{children}</SongAudioContext.Provider>;
}
