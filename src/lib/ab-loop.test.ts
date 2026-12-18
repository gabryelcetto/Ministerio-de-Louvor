import { describe, expect, it, vi } from 'vitest';
import { formatClock, isValidLoop, loopFromLines, loopSeek, watchLoop } from './ab-loop';

describe('trecho A–B', () => {
  it('volta ao A quando passa do B; antes disso, não mexe', () => {
    const loop = { a: 10, b: 20 };
    expect(loopSeek(15, loop)).toBeNull();
    expect(loopSeek(19.96, loop)).toBe(10);
    expect(loopSeek(25, loop)).toBe(10);
  });

  it('sem trecho válido não repete (curto demais, ao contrário, vazio)', () => {
    expect(loopSeek(5, null)).toBeNull();
    expect(isValidLoop({ a: 10, b: 10.5 })).toBe(false);
    expect(isValidLoop({ a: 20, b: 10 })).toBe(false);
    expect(isValidLoop({ a: 10, b: 12 })).toBe(true);
  });

  it('trecho a partir das marcas do Acompanhar: do começo da linha ao começo da seguinte', () => {
    const times = [5, 9, null, 17, 24];
    expect(loopFromLines(times, 0, 1)).toEqual({ a: 5, b: 17 });
    expect(loopFromLines(times, 1, 1)).toEqual({ a: 9, b: 17 });
    expect(loopFromLines(times, 3, 0)).toEqual({ a: 5, b: 24 });
  });

  it('a última linha dura 4 s, ou até o fim da mídia se ele vier antes', () => {
    expect(loopFromLines([5, 9], 1, 1, 100)).toEqual({ a: 9, b: 13 });
    expect(loopFromLines([5, 9], 1, 1, 10.5)).toEqual({ a: 9, b: 10.5 });
    expect(loopFromLines([5, 9], 1, 1, 12)).toEqual({ a: 9, b: 12 });
  });

  it('linha sem marca não vira ponta do trecho', () => {
    expect(loopFromLines([5, null, 17], 1, 2)).toBeNull();
    expect(loopFromLines([5, null, 17], 0, 1)).toBeNull();
  });

  it('o vigia volta ao A no relógio do YouTube ou do áudio, e para quando mandam', () => {
    let time = 0;
    const seek = vi.fn((t: number) => {
      time = t;
    });
    let tick: () => void = () => undefined;
    const cleared = vi.fn();
    const stop = watchLoop({ currentTime: () => time, seek }, () => ({ a: 10, b: 20 }), {
      setTimer: (fn) => {
        tick = fn;
        return 1;
      },
      clearTimer: cleared,
    });
    time = 12;
    tick();
    expect(seek).not.toHaveBeenCalled();
    time = 20.02;
    tick();
    expect(seek).toHaveBeenCalledWith(10);
    stop();
    expect(cleared).toHaveBeenCalled();
  });

  it('formata o tempo', () => {
    expect(formatClock(65.04)).toBe('1:05.0');
    expect(formatClock(9.96)).toBe('0:10.0');
  });
});
