import { createContext, useContext } from 'react';
import type { MediaItem } from './api';
import type { AudioEngine } from './use-audio-engine';

/** Como está o motor de um áudio: é o rodapé que toca, as outras telas só leem. */
export interface EngineInfo {
  id: string;
  engine: AudioEngine;
  blocked: boolean;
}

/**
 * Áudio de referência na tela da música: qual está no dock, velocidade e ajuste fino. O tom não é
 * escolhido aqui: ele vem do tom de tocar da música (o dock, embaixo), e o áudio é levado do tom
 * DELE até esse tom.
 */
export interface SongAudioState {
  songId: string;
  references: MediaItem[];
  /** A lista de áudios já chegou (antes disso "vazia" não quer dizer "sem áudio"). */
  ready: boolean;
  selected: MediaItem | null;
  select: (id: string) => void;
  speed: number;
  setSpeed: (speed: number) => void;
  /** Tom em que o áudio escolhido está (null = desconhecido: o dock sobe e desce em passos). */
  audioKey: string | null;
  audioKeySource: 'detectado' | 'confirmado' | 'cifra' | null;
  /** Ajuste fino (−2…+2) para gravação levemente desafinada; soma ao acompanhamento. */
  fine: number;
  setFine: (fine: number) => void;
  /** Tom aplicado no áudio agora (semitons). */
  pitch: number;
  /** Tom de tocar da música (null = sem tom). */
  playKey: string | null;
  /** Motor do áudio escolhido ('parado' antes do primeiro play). */
  engine: AudioEngine;
  /** O AudioContext parou com o motor ligado. */
  blocked: boolean;
  reportEngine: (info: EngineInfo) => void;
}

export const FINE_MAX = 2;

export const SongAudioContext = createContext<SongAudioState | null>(null);

/** Estado do áudio da música (null fora da tela da música). */
export function useSongAudio(): SongAudioState | null {
  return useContext(SongAudioContext);
}

/** Atalhos do chip de velocidade do dock: 100% → 75% → 50% → 100%. */
export const SPEED_CYCLE = [1, 0.75, 0.5] as const;

export function nextSpeed(current: number): number {
  const index = SPEED_CYCLE.findIndex((s) => Math.abs(s - current) < 0.001);
  return SPEED_CYCLE[(index + 1) % SPEED_CYCLE.length] ?? 1;
}
