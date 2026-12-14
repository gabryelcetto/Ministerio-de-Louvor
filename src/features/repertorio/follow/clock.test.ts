import { describe, expect, it, vi } from 'vitest';
import { createAudioClock, createStateEmitter, type ClockState } from './clock';

function fakeAudio(init: Partial<HTMLAudioElement> = {}) {
  const target = new EventTarget();
  const audio = Object.assign(target, {
    readyState: 0,
    paused: true,
    ended: false,
    error: null,
    currentTime: 0,
    duration: NaN,
    playbackRate: 1,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    ...init,
  }) as unknown as HTMLAudioElement;
  return audio;
}

const fire = (audio: HTMLAudioElement, name: string) => audio.dispatchEvent(new Event(name));

describe('createStateEmitter', () => {
  it('avisa o estado atual ao assinar e só quando muda', () => {
    const emitter = createStateEmitter({ status: 'loading' });
    const seen: ClockState[] = [];
    const off = emitter.subscribe((s) => seen.push(s));
    emitter.set({ status: 'loading' });
    emitter.set({ status: 'ready' });
    off();
    emitter.set({ status: 'playing' });
    expect(seen.map((s) => s.status)).toEqual(['loading', 'ready']);
  });
});

describe('createAudioClock', () => {
  it('segue os eventos do <audio>', () => {
    const audio = fakeAudio();
    const clock = createAudioClock(audio);
    const seen: string[] = [];
    clock.onState((s) => seen.push(s.status));
    Object.assign(audio, { readyState: 4 });
    fire(audio, 'canplay');
    Object.assign(audio, { paused: false });
    fire(audio, 'playing');
    Object.assign(audio, { paused: true, currentTime: 5 });
    fire(audio, 'pause');
    Object.assign(audio, { ended: true });
    fire(audio, 'ended');
    expect(seen).toEqual(['loading', 'ready', 'playing', 'paused', 'ended']);
  });

  it('erro do áudio vira estado de erro em português', () => {
    const audio = fakeAudio();
    const clock = createAudioClock(audio);
    let last: ClockState = { status: 'loading' };
    clock.onState((s) => (last = s));
    Object.assign(audio, { error: { code: 4 } });
    fire(audio, 'error');
    expect(last.status).toBe('error');
    expect(last.error?.code).toBe('audio');
    expect(last.error?.message).toMatch(/áudio/);
  });

  it('play usa o início informado e erro dele vira estado de erro', async () => {
    const audio = fakeAudio();
    const start = vi.fn(() => Promise.reject(new Error('bloqueado')));
    const clock = createAudioClock(audio, start);
    let last: ClockState = { status: 'loading' };
    clock.onState((s) => (last = s));
    await clock.play();
    expect(start).toHaveBeenCalled();
    expect(last.status).toBe('error');
  });

  it('play sem início chama audio.play', async () => {
    const audio = fakeAudio();
    await createAudioClock(audio).play();
    expect(audio.play).toHaveBeenCalled();
  });

  it('seek não passa de zero para baixo; tempo e duração são seguros', () => {
    const audio = fakeAudio({ duration: Infinity } as Partial<HTMLAudioElement>);
    const clock = createAudioClock(audio);
    clock.seek(-3);
    expect(audio.currentTime).toBe(0);
    clock.seek(12.5);
    expect(clock.currentTime()).toBe(12.5);
    expect(clock.duration()).toBe(0);
    Object.assign(audio, { duration: 200 });
    expect(clock.duration()).toBe(200);
  });

  it('setRate muda a velocidade e destroy para de ouvir', () => {
    const audio = fakeAudio();
    const clock = createAudioClock(audio);
    clock.setRate?.(0.75);
    expect(audio.playbackRate).toBe(0.75);
    const listener = vi.fn();
    clock.onState(listener);
    listener.mockClear();
    clock.destroy();
    Object.assign(audio, { paused: false });
    fire(audio, 'playing');
    expect(listener).not.toHaveBeenCalled();
  });
});
