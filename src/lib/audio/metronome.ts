/**
 * Metrônomo com pré-contagem. Os cliques são agendados no relógio do áudio (`AudioContext`)
 * com antecedência ("lookahead"): um temporizador comum (`setTimeout`) só acorda a cada
 * ~25 ms para agendar os próximos cliques — a precisão vem do relógio do áudio, não dele.
 * Sem React e sem DOM: o relógio, o som e o temporizador entram por `MetronomeDeps`.
 */

export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const DEFAULT_BPM = 100;
/** Quanto do futuro já fica agendado (segundos). */
export const LOOKAHEAD_S = 0.12;
/** De quanto em quanto tempo o agendador acorda (ms). */
export const TICK_MS = 25;
export const MAX_COUNT_IN = 4;

export const clampBpm = (bpm: number): number =>
  Number.isFinite(bpm) ? Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bpm))) : DEFAULT_BPM;

export interface BeatEvent {
  /** Instante (relógio do áudio) em que o clique toca. */
  at: number;
  /** 1 = primeiro tempo do compasso (ou da pré-contagem). */
  beat: number;
  /** Faz parte da pré-contagem? */
  countIn: boolean;
}

export interface MetronomeDeps {
  /** Relógio do áudio, em segundos (`audioContext.currentTime`). */
  now: () => number;
  /** Agenda o som de um clique no instante `at`. */
  click: (at: number, accent: boolean) => void;
  /** Chamado no instante do clique (para o pisca visual). */
  onBeat?: (event: BeatEvent) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface MetronomeConfig {
  bpm: number;
  /** Tempos por compasso (o 1º tem o clique mais forte). */
  beatsPerBar: number;
  /** Cliques de pré-contagem antes de começar (0 a 4). */
  countIn: number;
}

export interface Metronome {
  start(config: MetronomeConfig): void;
  stop(): void;
  /** Muda o andamento sem parar (vale a partir do próximo clique). */
  setBpm(bpm: number): void;
  readonly running: boolean;
}

export function createMetronome(deps: MetronomeDeps): Metronome {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle as number));
  let timer: unknown = null;
  let running = false;
  let bpm = DEFAULT_BPM;
  let beatsPerBar = 4;
  let countInLeft = 0;
  let countInTotal = 0;
  let beat = 0;
  let next = 0;
  let pending: BeatEvent[] = [];

  const tick = () => {
    if (!running) return;
    const now = deps.now();
    while (next < now + LOOKAHEAD_S) {
      const inCount = countInLeft > 0;
      const length = inCount ? countInTotal : beatsPerBar;
      const number = inCount ? countInTotal - countInLeft + 1 : (beat % length) + 1;
      deps.click(next, number === 1);
      pending.push({ at: next, beat: number, countIn: inCount });
      if (inCount) countInLeft -= 1;
      else beat += 1;
      next += 60 / bpm;
    }
    // Avisa a tela só no instante do clique (a fila guarda o que já foi agendado).
    const due = pending.filter((event) => event.at <= now);
    pending = pending.filter((event) => event.at > now);
    for (const event of due) deps.onBeat?.(event);
    timer = setTimer(tick, TICK_MS);
  };

  return {
    start(config) {
      this.stop();
      bpm = clampBpm(config.bpm);
      beatsPerBar = Math.max(1, Math.min(12, Math.round(config.beatsPerBar)));
      countInTotal = countInLeft = Math.max(0, Math.min(MAX_COUNT_IN, Math.round(config.countIn)));
      beat = 0;
      pending = [];
      next = deps.now() + 0.05;
      running = true;
      tick();
    },
    stop() {
      running = false;
      pending = [];
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
    setBpm(value) {
      bpm = clampBpm(value);
    },
    get running() {
      return running;
    },
  };
}

/** Clique sintetizado: um "tec" curto (agudo no primeiro tempo). Não usa arquivo de som. */
export function playClick(ctx: BaseAudioContext, at: number, accent: boolean): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.9 : 0.6, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.06);
}

// ---------------------------------------------------------------------------------------- Tap tempo

/** Toques mais antigos que isto (ms) recomeçam a contagem. */
export const TAP_RESET_MS = 2000;
export const TAP_KEEP = 6;

/** Junta o novo toque aos anteriores; passou muito tempo desde o último, recomeça. */
export function addTap(taps: readonly number[], at: number): number[] {
  const last = taps[taps.length - 1];
  const base = last !== undefined && at - last > TAP_RESET_MS ? [] : [...taps];
  return [...base, at].slice(-TAP_KEEP);
}

/** Andamento pelos toques (mediana dos intervalos); precisa de pelo menos 2 toques. */
export function tapTempo(taps: readonly number[]): number | null {
  if (taps.length < 2) return null;
  const gaps = taps.slice(1).map((t, i) => t - taps[i]!);
  const sorted = [...gaps].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return median > 0 ? clampBpm(60000 / median) : null;
}
