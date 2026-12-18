import { useMemo, useState, type ReactNode } from 'react';
import { HIGH_CONFIDENCE } from '@/lib/audio/key-detect';
import { clampPitch, shortestSemitones } from '@/lib/audio/semitones';
import { mediaTitle, useSongReferences } from '../api';
import { FINE_MAX, SongAudioContext, type SongAudioState } from '../song-audio';

/** Guarda qual áudio de referência está no dock, a velocidade e o ajuste fino. */
export function SongAudioProvider({
  songId,
  playKey,
  baseKey,
  steps,
  children,
}: {
  songId: string;
  /** Tom de tocar da música. */
  playKey: string | null;
  /** Tom em que a cifra está escrita (ou o original): vale quando o áudio não tem o dele. */
  baseKey: string | null;
  /** Passos escolhidos no dock quando não há tom de referência. */
  steps: number;
  children: ReactNode;
}) {
  const references = useSongReferences(songId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [fineBy, setFineBy] = useState<{ id: string; value: number } | null>(null);

  const list = useMemo(() => references.data ?? [], [references.data]);
  // Padrão: o primeiro (mais recente). Se o escolhido for apagado, volta ao primeiro.
  const selected = list.find((m) => m.id === selectedId) ?? list[0] ?? null;
  // Tom só "palpitado" com pouca certeza não vale: cai no tom da cifra.
  const trusted =
    selected?.detectedKey &&
    (selected.keySource === 'manual' || (selected.keyConfidence ?? 0) >= HIGH_CONFIDENCE)
      ? selected.detectedKey
      : null;
  const audioKey = trusted ?? baseKey;
  // O ajuste fino é de um áudio: trocar de gravação volta a zero.
  const fine = fineBy && fineBy.id === selected?.id ? fineBy.value : 0;
  // Do tom dele até o tom de tocar (sem um dos dois, os passos do dock), mais o ajuste fino.
  const pitch = clampPitch((shortestSemitones(audioKey, playKey) ?? steps) + fine);
  const position = selected ? list.length - list.indexOf(selected) : 0;
  const caption =
    selected && trusted && playKey
      ? `${mediaTitle('reference', selected.label, position)} · gravado em ${trusted}${
          trusted === playKey ? '' : `, tocando em ${playKey}`
        }`
      : undefined;

  const value: SongAudioState = {
    songId,
    references: list,
    ready: references.data !== undefined,
    selected,
    select: setSelectedId,
    speed,
    setSpeed,
    audioKey,
    audioKeySource: trusted
      ? selected?.keySource === 'manual'
        ? 'confirmado'
        : 'detectado'
      : baseKey
        ? 'cifra'
        : null,
    fine,
    setFine: (next) => {
      if (!selected) return;
      setFineBy({ id: selected.id, value: Math.max(-FINE_MAX, Math.min(FINE_MAX, next)) });
    },
    pitch,
    playKey,
    caption,
  };
  return <SongAudioContext.Provider value={value}>{children}</SongAudioContext.Provider>;
}
