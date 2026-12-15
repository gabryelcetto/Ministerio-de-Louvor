/**
 * Relógio da mídia que o modo Acompanhar segue. A tela só conhece esta interface: o vídeo do
 * YouTube (IFrame API) e o áudio de referência do app são dois adaptadores. Spotify e Deezer não
 * entram: os players deles não informam o tempo.
 */
export type ClockStatus = 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';

export type ClockErrorCode =
  /** O dono do vídeo não deixa tocar fora do YouTube (erros 101 e 150 da API). */
  | 'embed_blocked'
  /** Vídeo apagado ou privado (erro 100). */
  | 'not_found'
  /** Endereço inválido ou falha do player (erros 2 e 5). */
  | 'unavailable'
  /** O script do YouTube não carregou (sem internet, bloqueado). */
  | 'load_failed'
  /** O áudio não abriu ou não tocou. */
  | 'audio';

export interface ClockError {
  code: ClockErrorCode;
  /** Em português, pronta para mostrar. */
  message: string;
}

export interface ClockState {
  status: ClockStatus;
  error?: ClockError;
}

export interface MediaClock {
  play(): Promise<void>;
  pause(): void;
  /** Segundos desde o começo da mídia. */
  seek(seconds: number): void;
  /** Segundo atual da mídia (independe da velocidade). Barato: é lido a cada quadro. */
  currentTime(): number;
  /** Duração conhecida (0 = ainda não sabe). */
  duration(): number;
  /** Velocidade (ex.: 0,75 para marcar tempos). Ausente = a fonte não muda de velocidade. */
  setRate?(rate: number): void;
  /** Avisa já com o estado de agora e a cada mudança; devolve a função que cancela. */
  onState(listener: (state: ClockState) => void): () => void;
  destroy(): void;
}

export const CLOCK_MESSAGES: Record<ClockErrorCode, string> = {
  embed_blocked:
    'O dono deste vídeo não permite tocá-lo aqui. Escolha outro link ou use o áudio de referência.',
  not_found: 'Este vídeo foi apagado ou está privado. Escolha outro link.',
  unavailable: 'Não foi possível tocar este vídeo. Escolha outro link.',
  load_failed: 'Não foi possível carregar o player do YouTube. Confira a internet e tente de novo.',
  audio: 'Não foi possível tocar este áudio.',
};

export const clockError = (code: ClockErrorCode): ClockError => ({
  code,
  message: CLOCK_MESSAGES[code],
});

/** Lista de ouvintes comum aos adaptadores. */
export function createStateEmitter(initial: ClockState) {
  let state = initial;
  const listeners = new Set<(state: ClockState) => void>();
  return {
    get: () => state,
    set(next: ClockState) {
      if (next.status === state.status && next.error === state.error) return;
      state = next;
      for (const listener of [...listeners]) listener(state);
    },
    subscribe(listener: (state: ClockState) => void) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => listeners.clear(),
  };
}

/**
 * Adaptador do áudio de referência do app. Quem toca de fato é o `<audio>` (com SoundTouch, no
 * `useAudioEngine`); `start` é o que a tela usa para começar a tocar (o motor liga o SoundTouch no
 * primeiro toque, e isso exige um gesto da pessoa).
 */
export function createAudioClock(
  audio: HTMLAudioElement,
  start: () => Promise<void> = () => audio.play(),
): MediaClock {
  const events = createStateEmitter({ status: audio.readyState >= 1 ? 'ready' : 'loading' });
  const sync = () => {
    if (audio.error) events.set({ status: 'error', error: clockError('audio') });
    else if (audio.ended) events.set({ status: 'ended' });
    else if (!audio.paused) events.set({ status: 'playing' });
    else
      events.set({
        status: audio.readyState >= 1 ? (audio.currentTime > 0 ? 'paused' : 'ready') : 'loading',
      });
  };
  const names = [
    'loadedmetadata',
    'canplay',
    'play',
    'playing',
    'pause',
    'ended',
    'error',
  ] as const;
  for (const name of names) audio.addEventListener(name, sync);
  sync();

  return {
    async play() {
      try {
        await start();
      } catch {
        events.set({ status: 'error', error: clockError('audio') });
      }
    },
    pause: () => audio.pause(),
    seek(seconds) {
      audio.currentTime = Math.max(0, seconds);
    },
    currentTime: () => audio.currentTime || 0,
    duration: () => (Number.isFinite(audio.duration) ? audio.duration : 0),
    setRate(rate) {
      audio.playbackRate = rate;
    },
    onState: events.subscribe,
    destroy() {
      for (const name of names) audio.removeEventListener(name, sync);
      events.clear();
    },
  };
}
