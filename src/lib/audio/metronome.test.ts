import { describe, expect, it } from 'vitest';
import {
  addTap,
  clampBpm,
  createMetronome,
  LOOKAHEAD_S,
  tapTempo,
  TICK_MS,
  type BeatEvent,
} from './metronome';

/** Relógio do áudio e temporizador falsos: o tempo só anda quando o teste manda. */
function rig() {
  let now = 0;
  let timer: (() => void) | null = null;
  const clicks: { at: number; accent: boolean }[] = [];
  const beats: BeatEvent[] = [];
  const metronome = createMetronome({
    now: () => now,
    click: (at, accent) => clicks.push({ at, accent }),
    onBeat: (event) => beats.push(event),
    setTimer: (fn) => {
      timer = fn;
      return 1;
    },
    clearTimer: () => {
      timer = null;
    },
  });
  const advance = (seconds: number) => {
    const end = now + seconds;
    while (now < end - 1e-9) {
      now = Math.min(end, now + TICK_MS / 1000);
      timer?.();
    }
  };
  return { metronome, clicks, beats, advance, hasTimer: () => timer !== null };
}

describe('metrônomo', () => {
  it('agenda cliques com a distância exata do andamento, pelo relógio do áudio', () => {
    const { metronome, clicks, advance } = rig();
    metronome.start({ bpm: 120, beatsPerBar: 4, countIn: 0 });
    advance(2.1);
    expect(clicks.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < clicks.length; i++) {
      expect(clicks[i]!.at - clicks[i - 1]!.at).toBeCloseTo(0.5, 9);
    }
  });

  it('só agenda o que cabe na janela de antecedência', () => {
    const { metronome, clicks } = rig();
    metronome.start({ bpm: 60, beatsPerBar: 4, countIn: 0 });
    expect(clicks.every((c) => c.at < LOOKAHEAD_S + 0.0001)).toBe(true);
  });

  it('o primeiro tempo do compasso é acentuado', () => {
    const { metronome, clicks, advance } = rig();
    metronome.start({ bpm: 240, beatsPerBar: 3, countIn: 0 });
    advance(2);
    expect(clicks.slice(0, 6).map((c) => c.accent)).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
    ]);
  });

  it('pré-contagem: N cliques marcados, depois o compasso começa no tempo 1', () => {
    const { metronome, beats, advance } = rig();
    metronome.start({ bpm: 240, beatsPerBar: 4, countIn: 2 });
    advance(2);
    expect(beats.slice(0, 2).map((b) => [b.beat, b.countIn])).toEqual([
      [1, true],
      [2, true],
    ]);
    expect(beats.slice(2, 6).map((b) => [b.beat, b.countIn])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
    ]);
  });

  it('avisa a tela só no instante do clique, não antes', () => {
    const { metronome, beats, advance } = rig();
    metronome.start({ bpm: 60, beatsPerBar: 4, countIn: 0 });
    advance(0.04);
    expect(beats).toHaveLength(0);
    advance(0.1);
    expect(beats).toHaveLength(1);
  });

  it('mudar o andamento no meio vale para os próximos cliques', () => {
    const { metronome, clicks, advance } = rig();
    metronome.start({ bpm: 60, beatsPerBar: 4, countIn: 0 });
    advance(1.5);
    metronome.setBpm(120);
    const before = clicks.length;
    advance(3);
    const after = clicks.slice(before + 1);
    expect(after[1]!.at - after[0]!.at).toBeCloseTo(0.5, 9);
  });

  it('parar cancela o temporizador e não agenda mais nada', () => {
    const { metronome, clicks, advance, hasTimer } = rig();
    metronome.start({ bpm: 120, beatsPerBar: 4, countIn: 0 });
    advance(1);
    metronome.stop();
    const total = clicks.length;
    advance(2);
    expect(clicks.length).toBe(total);
    expect(metronome.running).toBe(false);
    expect(hasTimer()).toBe(false);
  });

  it('limita o andamento a 30–300', () => {
    expect(clampBpm(5)).toBe(30);
    expect(clampBpm(999)).toBe(300);
    expect(clampBpm(91.6)).toBe(92);
    expect(clampBpm(NaN)).toBe(100);
  });
});

describe('tap tempo', () => {
  it('um toque só não diz nada', () => {
    expect(tapTempo([1000])).toBeNull();
  });

  it('toques a cada 500 ms são 120 BPM', () => {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
  });

  it('um toque fora do compasso não estraga (mediana)', () => {
    expect(tapTempo([0, 500, 1000, 1700, 2200, 2700])).toBe(120);
  });

  it('depois de uma pausa longa recomeça a contagem', () => {
    const taps = addTap(addTap([0, 500], 1000), 6000);
    expect(taps).toEqual([6000]);
  });

  it('guarda só os últimos toques', () => {
    let taps: number[] = [];
    for (let i = 0; i < 12; i++) taps = addTap(taps, i * 600);
    expect(taps).toHaveLength(6);
    expect(tapTempo(taps)).toBe(100);
  });
});
