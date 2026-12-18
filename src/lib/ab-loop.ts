/**
 * Repetir um trecho (A–B): contas sem DOM nem React. O trecho vem de duas linhas da letra
 * (com os tempos do modo Acompanhar) ou de dois pontos marcados à mão.
 */
import { LAST_LINE_S } from '@/lib/follow-timing';

export interface Loop {
  a: number;
  b: number;
}

/** Menor trecho que vale repetir (segundos). */
export const MIN_LOOP_S = 1;

export const isValidLoop = (loop: Loop | null): loop is Loop =>
  loop !== null &&
  Number.isFinite(loop.a) &&
  Number.isFinite(loop.b) &&
  loop.b - loop.a >= MIN_LOOP_S;

/** Se o relógio passou do B, para onde voltar (o A); senão `null`. */
export function loopSeek(time: number, loop: Loop | null, margin = 0.05): number | null {
  if (!isValidLoop(loop)) return null;
  return time >= loop.b - margin ? loop.a : null;
}

/**
 * Do tempo de cada linha cantada (`null` = sem marca) para o trecho que vai do começo da linha
 * `from` ao fim da linha `to` (= começo da próxima linha marcada; na última, a duração ou
 * `LAST_LINE_S` depois). `null` se faltar tempo numa das pontas ou o trecho for curto demais.
 */
export function loopFromLines(
  times: readonly (number | null)[],
  from: number,
  to: number,
  duration: number | null = null,
): Loop | null {
  const first = Math.min(from, to);
  const last = Math.max(from, to);
  const a = times[first];
  if (a === null || a === undefined) return null;
  if (times[last] === null || times[last] === undefined) return null;
  let b: number | null = null;
  for (let i = last + 1; i < times.length; i++) {
    const t = times[i];
    if (t !== null && t !== undefined && t > a) {
      b = t;
      break;
    }
  }
  b ??= duration && duration > times[last]! ? Math.min(duration, times[last]! + LAST_LINE_S) : null;
  b ??= times[last]! + LAST_LINE_S;
  const loop = { a, b };
  return isValidLoop(loop) ? loop : null;
}

export interface LoopClock {
  currentTime(): number;
  seek(seconds: number): void;
}

/**
 * Vigia o relógio da mídia e volta ao A quando passa do B (vale para o áudio do app e para o
 * relógio do YouTube). Devolve a função que para de vigiar. `getLoop` é lido a cada passada, então
 * mudar A ou B no meio do trecho vale na hora.
 */
export function watchLoop(
  clock: LoopClock,
  getLoop: () => Loop | null,
  options: {
    intervalMs?: number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (handle: unknown) => void;
  } = {},
): () => void {
  const { intervalMs = 40 } = options;
  const setTimer = options.setTimer ?? ((fn, ms) => setInterval(fn, ms));
  const clearTimer = options.clearTimer ?? ((h) => clearInterval(h as number));
  const handle = setTimer(() => {
    const back = loopSeek(clock.currentTime(), getLoop());
    if (back !== null) clock.seek(back);
  }, intervalMs);
  return () => clearTimer(handle);
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 10) / 10);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}
