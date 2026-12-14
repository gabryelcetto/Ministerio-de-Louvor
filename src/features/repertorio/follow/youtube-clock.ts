/**
 * Adaptador do YouTube (IFrame Player API) para o modo Acompanhar.
 *
 * - O script `https://www.youtube.com/iframe_api` só é carregado quando o modo abre (nunca com a
 *   página da música). A política de segurança libera `script-src https://www.youtube.com`.
 * - O player é o do `youtube-nocookie.com` e fica sempre à vista (o YouTube exige no mínimo
 *   200×200 px): quem monta a tela cuida do tamanho do `host`.
 * - Erros 101 e 150 (o dono não deixa embutir), 100 (apagado/privado), 2 e 5 viram mensagens em
 *   português; a tela mostra e oferece outra fonte.
 */
import { clockError, createStateEmitter, type ClockErrorCode, type MediaClock } from './clock';

export const YOUTUBE_API_SRC = 'https://www.youtube.com/iframe_api';
export const YOUTUBE_PLAYER_HOST = 'https://www.youtube-nocookie.com';
const API_TIMEOUT_MS = 15_000;

/** Só o que usamos da API (a biblioteca não traz tipos). */
export interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setPlaybackRate(rate: number): void;
  destroy(): void;
}
export interface YTPlayerEvent {
  data: number;
}
export interface YTPlayerOptions {
  host?: string;
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: () => void;
    onStateChange?: (event: YTPlayerEvent) => void;
    onError?: (event: YTPlayerEvent) => void;
  };
}
export interface YTNamespace {
  Player: new (element: HTMLElement, options: YTPlayerOptions) => YTPlayer;
}

export type YouTubeWindow = Window & {
  YT?: Partial<YTNamespace>;
  onYouTubeIframeAPIReady?: () => void;
};

/** Estados do player (YT.PlayerState). */
const STATE = { ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;

let apiPromise: Promise<YTNamespace> | null = null;

/** Carrega a API uma vez só. Falha (sem rede, bloqueio, tempo) → rejeita e deixa tentar de novo. */
export function loadYouTubeApi(win: YouTubeWindow = window as YouTubeWindow): Promise<YTNamespace> {
  if (win.YT?.Player) return Promise.resolve(win.YT as YTNamespace);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previous = win.onYouTubeIframeAPIReady;
    const timer = setTimeout(() => fail(), API_TIMEOUT_MS);
    const script = win.document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      win.onYouTubeIframeAPIReady = previous;
      apiPromise = null;
      reject(new Error('youtube-api'));
    };
    win.onYouTubeIframeAPIReady = () => {
      previous?.();
      clearTimeout(timer);
      if (win.YT?.Player) resolve(win.YT as YTNamespace);
      else fail();
    };
    script.src = YOUTUBE_API_SRC;
    script.async = true;
    script.onerror = fail;
    win.document.head.appendChild(script);
  });
  return apiPromise;
}

/** Só para os testes: esquece a API carregada. */
export function resetYouTubeApiForTests() {
  apiPromise = null;
}

const ERROR_CODES: Record<number, ClockErrorCode> = {
  2: 'unavailable',
  5: 'unavailable',
  100: 'not_found',
  101: 'embed_blocked',
  150: 'embed_blocked',
};

export function youtubeErrorCode(data: number): ClockErrorCode {
  return ERROR_CODES[data] ?? 'unavailable';
}

/**
 * Cria o player dentro de `host` (que a tela deixa com pelo menos 200×200 px e sempre visível).
 * O relógio nasce em "carregando" e passa a "pronto" quando a API avisa.
 */
export function createYouTubeClock(
  host: HTMLElement,
  videoId: string,
  { loadApi = loadYouTubeApi }: { loadApi?: () => Promise<YTNamespace> } = {},
): MediaClock {
  const events = createStateEmitter({ status: 'loading' });
  let player: YTPlayer | null = null;
  let ready = false;
  let destroyed = false;
  let rate = 1;
  let lastTime = 0;

  const mount = document.createElement('div');
  mount.style.width = '100%';
  mount.style.height = '100%';
  host.appendChild(mount);

  void loadApi().then(
    (api) => {
      if (destroyed) return;
      player = new api.Player(mount, {
        host: YOUTUBE_PLAYER_HOST,
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            ready = true;
            if (rate !== 1) player?.setPlaybackRate(rate);
            events.set({ status: 'ready' });
          },
          onStateChange: ({ data }) => {
            if (data === STATE.playing) events.set({ status: 'playing' });
            else if (data === STATE.paused) events.set({ status: 'paused' });
            else if (data === STATE.ended) events.set({ status: 'ended' });
            else if (data === STATE.cued) events.set({ status: 'ready' });
          },
          onError: ({ data }) =>
            events.set({ status: 'error', error: clockError(youtubeErrorCode(data)) }),
        },
      });
    },
    () => {
      if (!destroyed) events.set({ status: 'error', error: clockError('load_failed') });
    },
  );

  return {
    async play() {
      player?.playVideo();
    },
    pause() {
      player?.pauseVideo();
    },
    seek(seconds) {
      lastTime = Math.max(0, seconds);
      player?.seekTo(lastTime, true);
    },
    currentTime() {
      if (!ready || !player) return lastTime;
      const t = player.getCurrentTime();
      if (Number.isFinite(t)) lastTime = t;
      return lastTime;
    },
    duration() {
      if (!ready || !player) return 0;
      const d = player.getDuration();
      return Number.isFinite(d) ? d : 0;
    },
    setRate(next) {
      rate = next;
      if (ready) player?.setPlaybackRate(next);
    },
    onState: events.subscribe,
    destroy() {
      destroyed = true;
      events.clear();
      try {
        player?.destroy();
      } catch {
        // O iframe pode já ter saído da página.
      }
      player = null;
      mount.remove();
    },
  };
}
