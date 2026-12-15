// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClockState } from './clock';
import {
  createYouTubeClock,
  loadYouTubeApi,
  resetYouTubeApiForTests,
  youtubeErrorCode,
  YOUTUBE_API_SRC,
  YOUTUBE_PLAYER_HOST,
  type YouTubeWindow,
  type YTNamespace,
  type YTPlayerOptions,
} from './youtube-clock';

class FakePlayer {
  static last: FakePlayer | null = null;
  time = 0;
  rateCalls: number[] = [];
  seeks: number[] = [];
  destroyed = false;
  constructor(
    public element: HTMLElement,
    public options: YTPlayerOptions,
  ) {
    FakePlayer.last = this;
  }
  playVideo = vi.fn();
  pauseVideo = vi.fn();
  seekTo(s: number) {
    this.seeks.push(s);
    this.time = s;
  }
  getCurrentTime() {
    return this.time;
  }
  getDuration() {
    return 215;
  }
  setPlaybackRate(r: number) {
    this.rateCalls.push(r);
  }
  destroy() {
    this.destroyed = true;
  }
}
const api = { Player: FakePlayer } as unknown as YTNamespace;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  FakePlayer.last = null;
  resetYouTubeApiForTests();
  document.body.innerHTML = '';
});
afterEach(() => {
  delete (window as { YT?: unknown }).YT;
  delete (window as { onYouTubeIframeAPIReady?: unknown }).onYouTubeIframeAPIReady;
  vi.useRealTimers();
});

describe('youtubeErrorCode', () => {
  it.each([
    [101, 'embed_blocked'],
    [150, 'embed_blocked'],
    [100, 'not_found'],
    [2, 'unavailable'],
    [5, 'unavailable'],
    [999, 'unavailable'],
  ])('erro %i → %s', (data, code) => {
    expect(youtubeErrorCode(data)).toBe(code);
  });
});

describe('createYouTubeClock', () => {
  async function setup() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const clock = createYouTubeClock(host, 'abc123', { loadApi: () => Promise.resolve(api) });
    const states: ClockState[] = [];
    clock.onState((s) => states.push(s));
    await flush();
    return { host, clock, states, player: FakePlayer.last! };
  }

  it('usa o domínio sem cookies e o videoId', async () => {
    const { player, host } = await setup();
    expect(player.options.host).toBe(YOUTUBE_PLAYER_HOST);
    expect(player.options.videoId).toBe('abc123');
    expect(player.options.playerVars).toMatchObject({ playsinline: 1, rel: 0 });
    expect(host.children).toHaveLength(1);
  });

  it('segue os estados do player', async () => {
    const { player, states } = await setup();
    const events = player.options.events!;
    events.onReady?.();
    events.onStateChange?.({ data: 1 });
    events.onStateChange?.({ data: 2 });
    events.onStateChange?.({ data: 0 });
    expect(states.map((s) => s.status)).toEqual(['loading', 'ready', 'playing', 'paused', 'ended']);
  });

  it.each([101, 150, 100, 2, 5])('erro %i vira estado de erro com mensagem', async (code) => {
    const { player, states } = await setup();
    player.options.events!.onError?.({ data: code });
    const last = states[states.length - 1]!;
    expect(last.status).toBe('error');
    expect(last.error?.message.length).toBeGreaterThan(10);
  });

  it('erros 101 e 150 pedem outra fonte', async () => {
    const { player, states } = await setup();
    player.options.events!.onError?.({ data: 150 });
    expect(states[states.length - 1]!.error?.code).toBe('embed_blocked');
    expect(states[states.length - 1]!.error?.message).toMatch(/não permite/);
  });

  it('tempo: antes de pronto devolve o último pedido; depois lê do player', async () => {
    const { clock, player } = await setup();
    expect(clock.currentTime()).toBe(0);
    clock.seek(30);
    expect(clock.currentTime()).toBe(30);
    player.options.events!.onReady?.();
    player.time = 31.4;
    expect(clock.currentTime()).toBe(31.4);
    expect(clock.duration()).toBe(215);
  });

  it('velocidade pedida antes de ficar pronto vale ao ficar pronto', async () => {
    const { clock, player } = await setup();
    clock.setRate?.(0.75);
    expect(player.rateCalls).toEqual([]);
    player.options.events!.onReady?.();
    expect(player.rateCalls).toEqual([0.75]);
    clock.setRate?.(1);
    expect(player.rateCalls).toEqual([0.75, 1]);
  });

  it('play e pause chamam o player', async () => {
    const { clock, player } = await setup();
    await clock.play();
    clock.pause();
    expect(player.playVideo).toHaveBeenCalled();
    expect(player.pauseVideo).toHaveBeenCalled();
  });

  it('falha ao carregar a API vira erro load_failed', async () => {
    const host = document.createElement('div');
    const clock = createYouTubeClock(host, 'x', { loadApi: () => Promise.reject(new Error('x')) });
    let last: ClockState = { status: 'loading' };
    clock.onState((s) => (last = s));
    await flush();
    expect(last.error?.code).toBe('load_failed');
  });

  it('destroy antes da API chegar não cria o player e limpa o container', async () => {
    const host = document.createElement('div');
    let resolve!: (v: YTNamespace) => void;
    const clock = createYouTubeClock(host, 'x', {
      loadApi: () => new Promise<YTNamespace>((r) => (resolve = r)),
    });
    clock.destroy();
    resolve(api);
    await flush();
    expect(FakePlayer.last).toBeNull();
    expect(host.children).toHaveLength(0);
  });

  it('destroy destrói o player', async () => {
    const { clock, player, host } = await setup();
    clock.destroy();
    expect(player.destroyed).toBe(true);
    expect(host.children).toHaveLength(0);
  });
});

/** Janela falsa: o happy-dom tentaria baixar o script de verdade. */
function fakeWindow() {
  const scripts: Array<{ src: string; onerror?: () => void; removed: boolean; remove(): void }> =
    [];
  const win = {
    document: {
      createElement: () => {
        const script = {
          src: '',
          async: false,
          removed: false,
          onerror: undefined as (() => void) | undefined,
          remove() {
            script.removed = true;
          },
        };
        scripts.push(script);
        return script;
      },
      head: { appendChild: vi.fn() },
    },
  } as unknown as YouTubeWindow;
  return { win, scripts };
}

describe('loadYouTubeApi', () => {
  it('injeta o script e resolve quando a API avisa; chamadas seguintes reaproveitam', async () => {
    const { win, scripts } = fakeWindow();
    const first = loadYouTubeApi(win);
    const second = loadYouTubeApi(win);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.src).toBe(YOUTUBE_API_SRC);
    win.YT = api;
    win.onYouTubeIframeAPIReady!();
    await expect(first).resolves.toBe(api);
    await expect(second).resolves.toBe(api);
  });

  it('se a API já está na página, não injeta nada', async () => {
    const { win, scripts } = fakeWindow();
    win.YT = api;
    await expect(loadYouTubeApi(win)).resolves.toBe(api);
    expect(scripts).toHaveLength(0);
  });

  it('erro do script rejeita, tira o script e permite tentar de novo', async () => {
    const { win, scripts } = fakeWindow();
    const promise = loadYouTubeApi(win);
    scripts[0]!.onerror!();
    await expect(promise).rejects.toThrow();
    expect(scripts[0]!.removed).toBe(true);
    void loadYouTubeApi(win).catch(() => undefined);
    expect(scripts).toHaveLength(2);
  });

  it('mantém quem já esperava a API (onYouTubeIframeAPIReady anterior)', async () => {
    const { win } = fakeWindow();
    const previous = vi.fn();
    win.onYouTubeIframeAPIReady = previous;
    const promise = loadYouTubeApi(win);
    win.YT = api;
    win.onYouTubeIframeAPIReady!();
    await promise;
    expect(previous).toHaveBeenCalled();
  });

  it('estoura o tempo se nada responde', async () => {
    vi.useFakeTimers();
    const { win } = fakeWindow();
    const assertion = expect(loadYouTubeApi(win)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(15_001);
    await assertion;
  });
});
