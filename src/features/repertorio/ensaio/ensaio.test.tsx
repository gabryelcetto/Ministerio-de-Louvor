// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MicrophoneError, openMicrophone } from '@/lib/audio/microphone';
import type { MediaClock } from '../follow/clock';
import { LoopControls } from './loop-section';
import { MetronomeSection } from './metronome-section';
import { TunerSection } from './tuner-section';

vi.mock('@/lib/audio/microphone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/audio/microphone')>()),
  openMicrophone: vi.fn(),
}));

/** AudioContext de mentira: o relógio só anda quando o teste manda. */
class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  currentTime = 0;
  sampleRate = 44100;
  destination = { name: 'destino' };
  resume = vi.fn(async () => undefined);
  close = vi.fn(async () => undefined);
  oscillators: { start: ReturnType<typeof vi.fn>; frequency: { value: number } }[] = [];
  /** O que o analisador "ouve" (amostras do bloco). */
  heard: (i: number, rate: number) => number = () => 0;
  sourceConnect = vi.fn((node: unknown) => node);
  constructor() {
    FakeAudioContext.last = this;
  }
  createOscillator() {
    const osc = {
      frequency: { value: 0 },
      connect: vi.fn((node: unknown) => node),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    return {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn((node: unknown) => node),
    };
  }
  createAnalyser() {
    return {
      fftSize: 2048,
      getFloatTimeDomainData: (out: Float32Array) => {
        for (let i = 0; i < out.length; i++) out[i] = this.heard(i, this.sampleRate);
      },
    };
  }
  createMediaStreamSource() {
    return { connect: this.sourceConnect };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudioContext.last = null;
  vi.stubGlobal('AudioContext', FakeAudioContext);
  window.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(openMicrophone).mockReset();
});

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

/** Anda o relógio do áudio e deixa o agendador acordar. */
const tick = (ctx: FakeAudioContext, to: number) => {
  act(() => {
    ctx.currentTime = to;
    vi.advanceTimersByTime(25);
  });
};

describe('metrônomo', () => {
  it('±1 BPM e limites de 30 a 300', () => {
    render(<MetronomeSection />);
    const field = screen.getByLabelText('Andamento em BPM') as HTMLInputElement;
    expect(field.value).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: 'Aumentar 1 BPM' }));
    expect(field.value).toBe('101');
    fireEvent.click(screen.getByRole('button', { name: 'Diminuir 1 BPM' }));
    fireEvent.click(screen.getByRole('button', { name: 'Diminuir 1 BPM' }));
    expect(field.value).toBe('99');
    fireEvent.change(field, { target: { value: '1000' } });
    expect(field.value).toBe('300');
    fireEvent.change(field, { target: { value: '3' } });
    expect(field.value).toBe('30');
  });

  it('tap tempo: toques a cada 500 ms dão 120 BPM', () => {
    render(<MetronomeSection />);
    const now = vi.spyOn(performance, 'now');
    for (const t of [1000, 1500, 2000, 2500]) {
      now.mockReturnValue(t);
      fireEvent.click(screen.getByRole('button', { name: /Toque no ritmo/ }));
    }
    expect((screen.getByLabelText('Andamento em BPM') as HTMLInputElement).value).toBe('120');
  });

  it('pré-contagem, pisca e parar: o som é agendado no relógio do áudio', async () => {
    render(<MetronomeSection />);
    fireEvent.change(screen.getByLabelText('Andamento em BPM'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pré-contagem de 2 tempos' }));
    await click('Iniciar metrônomo');
    const ctx = FakeAudioContext.last!;
    expect(ctx.resume).toHaveBeenCalled();
    // Cliques com início marcado no futuro (relógio do áudio), não "agora".
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    expect(ctx.oscillators[0]!.start).toHaveBeenCalledWith(expect.any(Number));

    tick(ctx, 0.06);
    expect(screen.getByRole('status', { name: 'Pré-contagem 1' })).toBeTruthy();
    tick(ctx, 0.56);
    expect(screen.getByRole('status', { name: 'Pré-contagem 2' })).toBeTruthy();
    tick(ctx, 1.06);
    expect(screen.getByRole('status', { name: 'Tempo 1' })).toBeTruthy();

    await click('Parar metrônomo');
    expect(screen.getByRole('status', { name: 'Parado' })).toBeTruthy();
    const scheduled = ctx.oscillators.length;
    tick(ctx, 3);
    expect(ctx.oscillators.length).toBe(scheduled);
  });

  it('mudar o andamento tocando vale para os próximos cliques', async () => {
    render(<MetronomeSection />);
    await click('Iniciar metrônomo');
    const ctx = FakeAudioContext.last!;
    tick(ctx, 0.06);
    fireEvent.change(screen.getByLabelText('Andamento em BPM'), { target: { value: '60' } });
    tick(ctx, 1.6);
    const starts = ctx.oscillators.map((o) => o.start.mock.calls[0]![0] as number);
    const last = starts.length - 1;
    expect(starts[last]! - starts[last - 1]!).toBeCloseTo(1, 6);
  });

  it('sai da tela: para de agendar e fecha o áudio', async () => {
    const { unmount } = render(<MetronomeSection />);
    await click('Iniciar metrônomo');
    const ctx = FakeAudioContext.last!;
    unmount();
    expect(ctx.close).toHaveBeenCalled();
  });
});

function fakeStream() {
  const track = { stop: vi.fn() };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

describe('afinador', () => {
  it('só abre o microfone depois do toque e mostra nota e cents', async () => {
    const { stream } = fakeStream();
    vi.mocked(openMicrophone).mockResolvedValue(stream);
    render(<TunerSection />);
    expect(openMicrophone).not.toHaveBeenCalled();
    await click('Ligar afinador');
    expect(openMicrophone).toHaveBeenCalledTimes(1);
    const ctx = FakeAudioContext.last!;
    ctx.heard = (i, rate) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate);
    act(() => void vi.advanceTimersByTime(60));
    expect(screen.getByLabelText('Nota ouvida').textContent).toBe('A4');
    expect(screen.getByText(/cents/).textContent).toMatch(/Afinado|Grave|Agudo/);
  });

  it('um pouco agudo: pede para descer; o Lá de referência muda a leitura', async () => {
    const { stream } = fakeStream();
    vi.mocked(openMicrophone).mockResolvedValue(stream);
    render(<TunerSection />);
    await click('Ligar afinador');
    const ctx = FakeAudioContext.last!;
    const hz = 440 * 2 ** (30 / 1200);
    ctx.heard = (i, rate) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate);
    act(() => void vi.advanceTimersByTime(60));
    expect(screen.getByText(/Agudo/)).toBeTruthy();
    // Com o Lá em 448, a mesma nota (≈447,7 Hz) passa a ficar afinada.
    fireEvent.change(screen.getByLabelText('Lá de referência em Hz'), { target: { value: '448' } });
    act(() => void vi.advanceTimersByTime(60));
    expect(screen.getByText(/^Afinado/)).toBeTruthy();
  });

  it('não liga o microfone ao alto-falante e fecha tudo ao desligar e ao sair', async () => {
    const { stream, track } = fakeStream();
    vi.mocked(openMicrophone).mockResolvedValue(stream);
    const { unmount } = render(<TunerSection />);
    await click('Ligar afinador');
    const ctx = FakeAudioContext.last!;
    expect(ctx.sourceConnect).toHaveBeenCalledTimes(1);
    expect(ctx.sourceConnect.mock.calls[0]![0]).not.toBe(ctx.destination);
    await click('Desligar afinador');
    expect(track.stop).toHaveBeenCalled();
    expect(ctx.close).toHaveBeenCalled();

    await click('Ligar afinador');
    const second = FakeAudioContext.last!;
    unmount();
    expect(second.close).toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalledTimes(2);
  });

  it('microfone negado: explica e não fica ligado', async () => {
    vi.mocked(openMicrophone).mockRejectedValue(new MicrophoneError('negado'));
    render(<TunerSection />);
    await click('Ligar afinador');
    expect(screen.getByRole('alert').textContent).toContain('bloqueado');
    expect(screen.getByRole('button', { name: 'Ligar afinador' })).toBeTruthy();
  });

  it('diz que nada é gravado nem enviado', () => {
    render(<TunerSection />);
    expect(screen.getByText(/nada é gravado nem enviado/)).toBeTruthy();
  });
});

function fakeClock(duration = 120) {
  let time = 0;
  const seek = vi.fn((t: number) => {
    time = t;
  });
  const clock: MediaClock = {
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
    seek,
    currentTime: () => time,
    duration: () => duration,
    onState: (listener) => {
      listener({ status: 'paused' });
      return () => undefined;
    },
    destroy: vi.fn(),
  };
  return { clock, seek, setTime: (t: number) => (time = t) };
}

describe('repetir trecho (A–B)', () => {
  it('marca A e B ouvindo; ao ligar vai para o A e, passando do B, volta ao A', async () => {
    const { clock, seek, setTime } = fakeClock();
    render(<LoopControls clock={clock} times={[]} lines={[]} />);
    setTime(10);
    await click('Marcar A aqui');
    setTime(20);
    await click('Marcar B aqui');
    await click('Repetir o trecho');
    expect(seek).toHaveBeenCalledWith(10);
    expect(
      screen.getByRole('button', { name: 'Repetindo o trecho' }).getAttribute('aria-pressed'),
    ).toBe('true');

    seek.mockClear();
    setTime(15);
    act(() => void vi.advanceTimersByTime(80));
    expect(seek).not.toHaveBeenCalled();
    setTime(20.02);
    act(() => void vi.advanceTimersByTime(80));
    expect(seek).toHaveBeenCalledWith(10);

    // Desligar para de vigiar.
    await click('Repetindo o trecho');
    seek.mockClear();
    setTime(25);
    act(() => void vi.advanceTimersByTime(200));
    expect(seek).not.toHaveBeenCalled();
  });

  it('B colado no A não repete e avisa', async () => {
    const { clock, setTime } = fakeClock();
    render(<LoopControls clock={clock} times={[]} lines={[]} />);
    setTime(10);
    await click('Marcar A aqui');
    setTime(10.4);
    await click('Marcar B aqui');
    expect(screen.getByRole('alert').textContent).toContain('pelo menos 1 segundo');
    expect(
      (screen.getByRole('button', { name: 'Repetir o trecho' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('ajuste fino de 0,1 s no A e no B', async () => {
    const { clock, setTime } = fakeClock();
    render(<LoopControls clock={clock} times={[]} lines={[]} />);
    setTime(10);
    await click('Marcar A aqui');
    await click('A +0.1 s');
    expect(screen.getByText('0:10.1')).toBeTruthy();
    await click('A −0.1 s');
    await click('A −0.1 s');
    expect(screen.getByText('0:09.9')).toBeTruthy();
  });

  it('com as marcas do modo Acompanhar, escolhe por linhas da letra', () => {
    const { clock } = fakeClock();
    render(
      <LoopControls
        clock={clock}
        times={[5, 9, null, 17]}
        lines={['Primeira linha', 'Segunda linha', 'Sem marca', 'Quarta linha']}
      />,
    );
    fireEvent.change(screen.getByLabelText('Do começo da linha'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Até o fim da linha'), { target: { value: '1' } });
    expect(screen.getAllByText('0:05.0').length).toBeGreaterThan(0);
    expect(screen.getByText('0:17.0', { selector: 'span' })).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Repetir o trecho' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    // Linha sem marca não aparece como opção.
    expect(screen.queryByText(/Sem marca/)).toBeNull();
  });

  it('limpar tira o trecho e desliga a repetição', async () => {
    const { clock, setTime } = fakeClock();
    render(<LoopControls clock={clock} times={[]} lines={[]} />);
    setTime(10);
    await click('Marcar A aqui');
    setTime(30);
    await click('Marcar B aqui');
    await click('Repetir o trecho');
    await click('Limpar');
    expect(
      (screen.getByRole('button', { name: 'Repetir o trecho' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
