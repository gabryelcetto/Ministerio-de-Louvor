// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { SONG_ID } from '@/test/fixtures';
import { renderWithProviders } from '@/test/render-app';
import { lineFingerprint, setFingerprint } from '@/lib/follow-timing';
import type { SongDetail } from '../api';
import type { ClockState } from './clock';
import { FollowMode } from './follow-mode';

/** Relógio de mentira: o teste decide o tempo e o estado. */
const h = vi.hoisted(() => {
  const state = {
    clock: null as null | {
      time: number;
      status: ClockState;
      seeks: number[];
      rates: number[];
      plays: number;
      pauses: number;
      emit: (s: ClockState) => void;
    },
  };
  return state;
});

vi.mock('./youtube-clock', () => ({
  createYouTubeClock: () => {
    const listeners = new Set<(s: ClockState) => void>();
    const fakeClock = {
      time: 0,
      status: { status: 'ready' } as ClockState,
      seeks: [] as number[],
      rates: [] as number[],
      plays: 0,
      pauses: 0,
      emit(s: ClockState) {
        fakeClock.status = s;
        listeners.forEach((l) => l(s));
      },
    };
    h.clock = fakeClock;
    return {
      play: async () => {
        fakeClock.plays += 1;
        fakeClock.emit({ status: 'playing' });
      },
      pause: () => {
        fakeClock.pauses += 1;
        fakeClock.emit({ status: 'paused' });
      },
      seek: (s: number) => {
        fakeClock.seeks.push(s);
        fakeClock.time = s;
      },
      currentTime: () => fakeClock.time,
      duration: () => 200,
      setRate: (r: number) => fakeClock.rates.push(r),
      onState: (l: (s: ClockState) => void) => {
        listeners.add(l);
        l(fakeClock.status);
        return () => listeners.delete(l);
      },
      destroy: () => undefined,
    };
  },
}));
vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));
vi.mock('@/lib/audio/soundtouch', () => ({
  audioContextInfo: () => null,
  onAudioContextState: () => () => undefined,
  preloadSoundTouch: () => () => undefined,
  unlockAudioContext: () => undefined,
  isSoundTouchSupported: () => false,
  attachSoundTouch: vi.fn(),
}));

const LINES = ['Quão grande és Tu', 'Senhor meu Deus', 'Então minh’alma canta'];
const FPS = LINES.map(lineFingerprint);
const LINK = {
  id: 'l0000000-0000-4000-8000-000000000001',
  platform: 'youtube' as const,
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  position: 0,
};

const song = (extra: Partial<SongDetail> = {}): SongDetail =>
  ({
    id: SONG_ID,
    title: 'Grande é o Senhor',
    artist: null,
    category: null,
    original_key: null,
    official_key: null,
    notes: null,
    created_by: null,
    archived_at: null,
    created_at: '',
    updated_at: '',
    links: [LINK],
    lyrics: LINES.join('\n'),
    chords: null,
    chordsStatus: null,
    ...extra,
  }) as SongDetail;

const timingsRow = (over: Record<string, unknown> = {}) => ({
  id: 't0000000-0000-4000-8000-000000000001',
  song_id: SONG_ID,
  source_kind: 'link',
  source_id: LINK.id,
  marks: [
    { line: 0, t: 10, fp: FPS[0] },
    { line: 1, t: 20, fp: FPS[1] },
    { line: 2, t: 30, fp: FPS[2] },
  ],
  offset_ms: 0,
  chords_fp: setFingerprint(FPS),
  origin: 'manual',
  updated_at: '2026-12-15T10:00:00Z',
  ...over,
});

function open(
  options: {
    timings?: boolean;
    as?: 'admin' | 'member';
    canMark?: boolean;
    onClose?: () => void;
    row?: Record<string, unknown>;
    song?: SongDetail;
  } = {},
) {
  const { timings = true, as = 'admin', canMark = true, onClose = vi.fn(), row, song: s } = options;
  const utils = renderWithProviders(
    <FollowMode
      song={s ?? song()}
      links={[LINK]}
      semitones={0}
      baseKey={null}
      fontPx={20}
      canMark={canMark}
      onClose={onClose}
    />,
    {
      as,
      setup: (state) => {
        state.tables!.song_timings = timings ? [timingsRow(row)] : [];
      },
    },
  );
  return { ...utils, onClose };
}

/** Espera a tela abrir e o relógio existir (ele nasce depois do contêiner do vídeo). */
const dialog = async () => {
  const found = await screen.findByRole('dialog', { name: /Acompanhar Grande é o Senhor/ });
  await waitFor(() => expect(h.clock).not.toBeNull());
  return found;
};
const clock = () => h.clock!;

beforeEach(() => {
  h.clock = null;
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: vi.fn().mockResolvedValue({ release: vi.fn(async () => undefined) }) },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollTo = vi.fn() as never;
  Element.prototype.scrollIntoView = vi.fn();
});

describe('Modo Acompanhar: seguir', () => {
  it('abre em tela cheia, com o vídeo sempre à vista (≥200×200) e a página de trás inerte', async () => {
    document.body.insertAdjacentHTML('afterbegin', '<div id="root"></div>');
    open();
    const d = await dialog();
    expect(d.getAttribute('aria-modal')).toBe('true');
    const video = await screen.findByTestId('follow-video');
    expect(video.className).toMatch(/min-h-\[200px\]/);
    expect(video.className).toMatch(/min-w-\[200px\]/);
    expect(document.getElementById('root')?.hasAttribute('inert')).toBe(true);
    document.getElementById('root')?.remove();
  });

  it('sem tempos: avisa "ainda sem tempos; marque para acompanhar" e oferece Rolar', async () => {
    open({ timings: false });
    await dialog();
    expect(await screen.findByText(/ainda não tem tempos; marque para acompanhar/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rolar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Marcar tempos' })).toBeTruthy();
  });

  it('com tempos: acende a linha cantada e grava o avanço em --follow-p', async () => {
    open();
    await dialog();
    await screen.findByRole('button', { name: /Quão grande és Tu/ });
    act(() => {
      clock().time = 15;
    });
    const active = await waitFor(() => {
      const el = document.querySelector('[data-active="true"]') as HTMLElement | null;
      expect(el?.textContent).toContain('Quão grande és Tu');
      return el!;
    });
    expect(active.getAttribute('aria-current')).toBe('true');
    await waitFor(() => expect(active.style.getPropertyValue('--follow-p')).toBe('0.500'));
    act(() => {
      clock().time = 25;
    });
    await waitFor(() =>
      expect(document.querySelector('[data-active="true"]')?.textContent).toContain(
        'Senhor meu Deus',
      ),
    );
  });

  it('o ajuste global (offset) atrasa o destaque', async () => {
    open({ row: { offset_ms: 2000 } });
    await dialog();
    act(() => {
      clock().time = 11; // 11 − 2 s = 9 s: ainda antes da primeira linha
    });
    await new Promise((r) => setTimeout(r, 60));
    expect(document.querySelector('[data-active="true"]')).toBeNull();
    act(() => {
      clock().time = 12.5;
    });
    await waitFor(() => expect(document.querySelector('[data-active="true"]')).not.toBeNull());
  });

  it('tocar numa linha pula o vídeo para o tempo dela', async () => {
    const { user } = open({ row: { offset_ms: 1000 } });
    await dialog();
    await user.click(await screen.findByRole('button', { name: /Senhor meu Deus/ }));
    expect(clock().seeks).toEqual([21]);
  });

  it('com prefers-reduced-motion: destaque da linha inteira, sem rolagem suave', async () => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    open();
    await dialog();
    act(() => {
      clock().time = 12;
    });
    const active = await waitFor(() => {
      const el = document.querySelector('[data-active="true"]') as HTMLElement | null;
      expect(el).not.toBeNull();
      return el!;
    });
    await waitFor(() => expect(active.style.getPropertyValue('--follow-p')).toBe('1.000'));
    const calls = (Element.prototype.scrollTo as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.every((c) => (c[0] as ScrollToOptions).behavior === 'auto')).toBe(true);
  });

  it('rolar à mão pausa o acompanhamento e avisa', async () => {
    open();
    await dialog();
    const region = await screen.findByRole('region', { name: 'Letra' });
    act(() => {
      clock().time = 12;
    });
    fireEvent.wheel(region);
    expect(await screen.findByText(/Rolagem manual/)).toBeTruthy();
  });

  it('vídeo bloqueado (erro 101/150): mostra a mensagem em português', async () => {
    open();
    await dialog();
    await screen.findByRole('button', { name: 'Tocar' });
    act(() => {
      clock().emit({
        status: 'error',
        error: { code: 'embed_blocked', message: 'O dono deste vídeo não permite tocá-lo aqui.' },
      });
    });
    expect((await screen.findByRole('alert')).textContent).toMatch(/não permite/);
  });

  it('Esc e o botão Fechar chamam onClose', async () => {
    const { user, onClose } = open();
    await dialog();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Fechar o modo Acompanhar' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('quem não edita não vê Marcar tempos, só o aviso para pedir a quem cuida', async () => {
    open({ timings: false, as: 'member', canMark: false });
    await dialog();
    expect(await screen.findByText(/Peça a quem cuida do repertório/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Marcar tempos' })).toBeNull();
  });

  it('letra que mudou depois dos tempos: avisa', async () => {
    open({ row: { chords_fp: 'deadbeef' } });
    await dialog();
    expect(
      await screen.findByText(/A letra mudou depois que os tempos foram marcados/),
    ).toBeTruthy();
  });

  it('sem link nem áudio: explica o que falta', async () => {
    renderWithProviders(
      <FollowMode
        song={song({ links: [] })}
        links={[]}
        semitones={0}
        baseKey={null}
        fontPx={20}
        canMark
        onClose={() => undefined}
      />,
    );
    expect(await screen.findByText(/precisa de um link do YouTube ou de um áudio/)).toBeTruthy();
  });
});

describe('Modo Acompanhar: marcar e revisar', () => {
  async function startMarking(user: ReturnType<typeof open>['user']) {
    await dialog();
    await user.click(await screen.findByRole('button', { name: 'Marcar tempos' }));
    return screen.findByTestId('follow-marking');
  }

  it('marca cada linha 0,3 s antes do toque, a 0,75×, e abre a revisão no fim', async () => {
    const { user } = open({ timings: false });
    await startMarking(user);
    expect(clock().rates).toContain(0.75);
    expect(screen.getByText('Linha 1 de 3')).toBeTruthy();
    for (const t of [10.5, 20, 30.4]) {
      act(() => {
        clock().time = t;
      });
      await user.click(screen.getByRole('button', { name: 'Próxima linha' }));
    }
    const review = await screen.findByTestId('follow-review');
    expect(within(review).getByTestId('tempo-0').textContent).toBe('0:10,2');
    expect(within(review).getByTestId('tempo-1').textContent).toBe('0:19,7');
    expect(within(review).getByTestId('tempo-2').textContent).toBe('0:30,1');
    expect(clock().rates.at(-1)).toBe(1);
  });

  it('Espaço também marca; Desfazer volta uma linha', async () => {
    const { user } = open({ timings: false });
    await startMarking(user);
    act(() => {
      clock().time = 5;
    });
    await user.keyboard(' ');
    expect(await screen.findByText('Linha 2 de 3')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Desfazer última' }));
    expect(await screen.findByText('Linha 1 de 3')).toBeTruthy();
  });

  it('revisão: ajuste fino e geral; salvar cria o registro só com impressões digitais', async () => {
    const { user } = open({ timings: false });
    await startMarking(user);
    for (const t of [10.3, 20.3, 30.3]) {
      act(() => {
        clock().time = t;
      });
      await user.click(screen.getByRole('button', { name: 'Próxima linha' }));
    }
    const review = await screen.findByTestId('follow-review');
    await user.click(within(review).getByRole('button', { name: 'Linha 1 +0,5 s' }));
    await user.click(within(review).getByRole('button', { name: 'Linha 2 −0,1 s' }));
    await user.click(within(review).getByRole('button', { name: 'Ajuste geral +0,5 s' }));
    expect(within(review).getByTestId('tempo-0').textContent).toBe('0:10,5');
    expect(within(review).getByTestId('tempo-1').textContent).toBe('0:19,9');

    await user.click(within(review).getByRole('button', { name: 'Salvar tempos' }));
    await waitFor(() => expect(fake.writes('song_timings', 'insert')).toHaveLength(1));
    const [row] = fake.writes('song_timings', 'insert') as Record<string, unknown>[];
    expect(row).toMatchObject({
      song_id: SONG_ID,
      source_kind: 'link',
      source_id: LINK.id,
      offset_ms: 500,
      origin: 'manual',
      chords_fp: setFingerprint(FPS),
    });
    expect(row!.marks).toEqual([
      { line: 0, t: 10.5, fp: FPS[0] },
      { line: 1, t: 19.9, fp: FPS[1] },
      { line: 2, t: 30, fp: FPS[2] },
    ]);
    // Nada de texto de letra no que vai para o banco.
    expect(JSON.stringify(row)).not.toMatch(/grande|Senhor|Então/i);
    expect(await screen.findByText('Tempos salvos.')).toBeTruthy();
  });

  it('com tempos já salvos, "Ajustar tempos" atualiza o mesmo registro (sem upsert)', async () => {
    const { user } = open();
    await dialog();
    await user.click(await screen.findByRole('button', { name: 'Ajustar tempos' }));
    const review = await screen.findByTestId('follow-review');
    await user.click(within(review).getByRole('button', { name: 'Linha 3 +0,1 s' }));
    await user.click(within(review).getByRole('button', { name: 'Salvar tempos' }));
    await waitFor(() => expect(fake.writes('song_timings', 'update')).toHaveLength(1));
    expect(fake.writes('song_timings', 'insert')).toHaveLength(0);
    expect(fake.writes('song_timings', 'upsert')).toHaveLength(0);
    const [values] = fake.writes('song_timings', 'update') as Record<string, unknown>[];
    expect(values).not.toHaveProperty('song_id');
    expect(values).not.toHaveProperty('source_id');
    expect((values!.marks as { t: number }[])[2]!.t).toBe(30.1);
  });

  it('marca órfã (linha que não existe mais) fica guardada e só sai se a pessoa pedir', async () => {
    const orphan = { line: 5, t: 50, fp: 'abcdef12' };
    const { user } = open({
      row: {
        marks: [
          { line: 0, t: 10, fp: FPS[0] },
          { line: 1, t: 20, fp: FPS[1] },
          { line: 2, t: 30, fp: FPS[2] },
          orphan,
        ],
      },
    });
    await dialog();
    expect(await screen.findByText(/1 marca\(s\) sem linha/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ajustar tempos' }));
    const review = await screen.findByTestId('follow-review');
    expect(within(review).getByText(/1 marca\(s\) sem linha correspondente/)).toBeTruthy();
    await user.click(within(review).getByRole('button', { name: 'Salvar tempos' }));
    await waitFor(() => expect(fake.writes('song_timings', 'update')).toHaveLength(1));
    const [first] = fake.writes('song_timings', 'update') as { marks: unknown[] }[];
    expect(first!.marks).toContainEqual(orphan);
  });

  it('remover as órfãs é explícito', async () => {
    const orphan = { line: 5, t: 50, fp: 'abcdef12' };
    const { user } = open({
      row: { marks: [{ line: 0, t: 10, fp: FPS[0] }, orphan], chords_fp: setFingerprint(FPS) },
    });
    await dialog();
    await user.click(await screen.findByRole('button', { name: 'Ajustar tempos' }));
    const review = await screen.findByTestId('follow-review');
    await user.click(within(review).getByRole('button', { name: 'Remover estas marcas' }));
    await user.click(within(review).getByRole('button', { name: 'Salvar tempos' }));
    await waitFor(() => expect(fake.writes('song_timings', 'update')).toHaveLength(1));
    const [values] = fake.writes('song_timings', 'update') as { marks: unknown[] }[];
    expect(values!.marks).not.toContainEqual(orphan);
  });

  it('fechar com tempos sem salvar pede confirmação', async () => {
    const { user, onClose } = open({ timings: false });
    await startMarking(user);
    act(() => {
      clock().time = 4;
    });
    await user.click(screen.getByRole('button', { name: 'Próxima linha' }));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByRole('alertdialog', { name: 'Tempos sem salvar' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Descartar e sair' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('erro ao salvar aparece em português e os tempos continuam na tela', async () => {
    const { user } = open({ timings: false });
    fake.fail('from', 'song_timings', { code: '42501', message: 'permission denied' }, 'insert');
    await startMarking(user);
    for (const t of [1, 2, 3]) {
      act(() => {
        clock().time = t;
      });
      await user.click(screen.getByRole('button', { name: 'Próxima linha' }));
    }
    const review = await screen.findByTestId('follow-review');
    await user.click(within(review).getByRole('button', { name: 'Salvar tempos' }));
    expect(await within(review).findByRole('alert')).toBeTruthy();
    expect(within(review).getByTestId('tempo-0')).toBeTruthy();
  });
});
