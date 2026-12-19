import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  attachSoundTouch,
  audioContextInfo,
  isSoundTouchSupported,
  onAudioContextState,
  preloadSoundTouch,
  unlockAudioContext,
  type PitchChain,
} from '@/lib/audio/soundtouch';

export type AudioEngine = 'soundtouch' | 'nativo' | 'parado';

/**
 * Motor de um <audio>: tocar/pausar, posição, duração, velocidade (playbackRate) e tom
 * (SoundTouch no AudioWorklet, ligado no primeiro toque). Usado pelo player completo (ensaio)
 * e pelo dock da tela da música.
 */
export function useAudioEngine({
  speed,
  pitch,
  durationSeconds,
}: {
  speed: number;
  /** Semitons (−6 a +6). */
  pitch: number;
  durationSeconds?: number | null;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const chainRef = useRef<PitchChain | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(durationSeconds ?? 0);
  const [engine, setEngine] = useState<AudioEngine>('parado');
  const [error, setError] = useState<string | null>(null);
  const [contextState, setContextState] = useState<string | null>(null);

  // Valores de agora, para quando o SoundTouch terminar de ligar (depois do toque).
  const latest = useRef({ speed, pitch });
  useEffect(() => {
    latest.current = { speed, pitch };
  }, [speed, pitch]);
  // Baixa o módulo com a página ociosa: no primeiro toque ele já está aqui.
  useEffect(() => preloadSoundTouch(), []);

  // Com o SoundTouch ligado, o som passa pelo AudioContext: se ele parar, o tom não chega.
  useEffect(() => {
    if (engine !== 'soundtouch') return;
    const read = () => setContextState(audioContextInfo()?.state ?? null);
    read();
    return onAudioContextState(read);
  }, [engine]);

  // Aplica tom e velocidade sempre que mudarem.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (chainRef.current) {
      chainRef.current.setSpeed(speed);
      chainRef.current.setSemitones(pitch);
    } else {
      // Sem SoundTouch (ou antes do primeiro play): velocidade nativa, sem mudar o tom.
      audio.preservesPitch = true;
      audio.playbackRate = speed;
    }
  }, [speed, pitch, engine]);

  const ensureEngine = async () => {
    const audio = audioRef.current;
    // Depois de uma falha, o próximo toque tenta de novo (o contexto do iPhone pode voltar).
    if (!audio || chainRef.current) return;
    if (!isSoundTouchSupported()) {
      setEngine('nativo');
      return;
    }
    try {
      chainRef.current = await attachSoundTouch(audio);
      chainRef.current.setSpeed(latest.current.speed);
      chainRef.current.setSemitones(latest.current.pitch);
      setEngine('soundtouch');
      setError(null);
    } catch {
      setEngine('nativo');
      setError('Mudar o tom não funciona neste navegador; a velocidade continua disponível.');
    }
  };

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    // iPhone: o play() e o AudioContext têm de sair do próprio toque, sem nenhum await antes.
    unlockAudioContext();
    const playing = audio.play();
    // O SoundTouch entra em seguida; se falhar, o som continua (sem mudar o tom), com aviso.
    void ensureEngine();
    try {
      await playing;
    } catch {
      setError('Não foi possível tocar este áudio.');
    }
  };

  const total = duration || durationSeconds || 0;

  const seekTo = (seconds: number) => {
    const audio = audioRef.current;
    if (audio) audio.currentTime = seconds;
  };

  const seekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(
      0,
      Math.min(total || audio.duration || 0, audio.currentTime + delta),
    );
  };

  /** Eventos do <audio> (espalhar no elemento junto com `ref={audioRef}`). */
  const audioProps = {
    preload: 'metadata' as const,
    crossOrigin: 'anonymous' as const,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onTimeUpdate: (e: SyntheticEvent<HTMLAudioElement>) => setTime(e.currentTarget.currentTime),
    onLoadedMetadata: (e: SyntheticEvent<HTMLAudioElement>) => {
      const d = e.currentTarget.duration;
      if (Number.isFinite(d) && d > 0) setDuration(d);
    },
    onError: () => setError('Não foi possível carregar o áudio.'),
  };

  return {
    audioRef,
    audioProps,
    playing,
    time,
    total,
    engine,
    /** O SoundTouch está ligado, mas o AudioContext parou: o tom não está valendo. */
    blocked:
      engine === 'soundtouch' && playing && contextState !== null && contextState !== 'running',
    /** O tom do áudio pode mudar? (no modo nativo, só a velocidade). */
    pitchAvailable: engine !== 'nativo',
    error,
    toggle,
    seekTo,
    seekBy,
  };
}
