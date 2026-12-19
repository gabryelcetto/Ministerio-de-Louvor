// @vitest-environment happy-dom
// "Onde ouvir" na página da música e a rolagem automática. IDs e textos inventados.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCROLL_SPEED_STORAGE_KEY } from '@/lib/reading-prefs';
import { linkPlatform } from '@/lib/song-links';
import { fake } from '@/test/fake-supabase';
import { installFakeYouTube } from '@/test/fake-youtube';
import { SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';
import type { SongLink } from '../song-links';
import { SongPlayer } from './song-player';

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

installFakeYouTube();

const YOUTUBE = 'https://youtu.be/abcdefghijk';
const YOUTUBE_2 = 'https://youtu.be/ZZZZZZZZZZZ';
const SPOTIFY = 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC';
const DEEZER = 'https://www.deezer.com/track/123';
const CHANNEL = 'https://www.youtube.com/@canal';
const OTHER = 'https://exemplo.com/audio';

const link = (url: string, position = 0): SongLink => ({
  id: url,
  url,
  position,
  platform: linkPlatform(url),
});
const player = (urls: string[], canManage = false) =>
  render(<SongPlayer links={urls.map(link)} title="Hino de teste" canManage={canManage} />);

const iframes = () => [...document.querySelectorAll('iframe')];
// O player do YouTube entra depois de a API responder (uma microtarefa).
const listen = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Ouvir' }));
  });
const tab = (name: string) => screen.getByRole('tab', { name });
const tabs = () => screen.queryAllByRole('tab').map((t) => t.textContent);

afterEach(cleanup);

describe('<SongPlayer>', () => {
  it('uma aba por plataforma que a música tem, na ordem fixa', () => {
    player([OTHER, DEEZER, YOUTUBE, SPOTIFY]);
    expect(tabs()).toEqual(['YouTube', 'Spotify', 'Deezer', 'Outro']);
    expect(tab('YouTube').getAttribute('aria-selected')).toBe('true');
  });

  it('nenhum terceiro carrega antes do "Ouvir"', async () => {
    player([YOUTUBE, SPOTIFY]);
    expect(iframes()).toHaveLength(0);
    await listen();
    const [frame] = iframes();
    expect(iframes()).toHaveLength(1);
    expect(frame!.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abcdefghijk');
    expect(frame!.getAttribute('title')).toBe('Player do YouTube: Hino de teste');
    // Os outros players continuam num iframe simples, com as mesmas travas.
    fireEvent.click(tab('Spotify'));
    await listen();
    const [other] = iframes();
    expect(other!.getAttribute('loading')).toBe('lazy');
    expect(other!.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(other!.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin allow-presentation',
    );
    expect(other!.getAttribute('allow')).toBe('autoplay; encrypted-media');
  });

  it('trocar de aba fecha o player: um de cada vez', async () => {
    player([YOUTUBE, SPOTIFY, DEEZER]);
    await listen();
    fireEvent.click(tab('Spotify'));
    expect(iframes()).toHaveLength(0);
    await listen();
    expect(iframes().map((f) => f.getAttribute('src'))).toEqual([
      'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC',
    ]);
    // Teclado: as setas trocam de aba.
    fireEvent.keyDown(screen.getByRole('tablist', { name: 'Plataforma' }), { key: 'ArrowRight' });
    expect(tab('Deezer').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab('Deezer'));
    expect(iframes()).toHaveLength(0);
  });

  it('dois links da mesma plataforma: escolhe qual', async () => {
    player([YOUTUBE, YOUTUBE_2]);
    await listen();
    fireEvent.click(screen.getByRole('button', { name: 'Link 2' }));
    expect(iframes()).toHaveLength(0);
    await listen();
    expect(iframes()[0]!.getAttribute('src')).toBe(
      'https://www.youtube-nocookie.com/embed/ZZZZZZZZZZZ',
    );
  });

  it('com o player aberto fica fixo e recolhe sem recarregar nem esconder o iframe', async () => {
    player([YOUTUBE]);
    const region = screen.getByRole('region', { name: 'Onde ouvir' });
    expect(region.className).not.toContain('sticky');
    await listen();
    expect(region.className).toContain('sticky top-14');
    // Abas, ajuda e "Abrir em" rolam com a página, para o bloco preso não cobrir a cifra.
    expect(region.contains(screen.getByRole('tablist'))).toBe(false);
    expect(region.contains(screen.getByRole('link'))).toBe(false);
    const frame = iframes()[0]!;
    fireEvent.click(screen.getByRole('button', { name: 'Recolher' }));
    expect(iframes()[0]).toBe(frame);
    expect(frame.parentElement!.className).toContain('w-32');
    fireEvent.click(screen.getByRole('button', { name: 'Expandir' }));
    expect(frame.parentElement!.className).toContain('w-full');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar player' }));
    expect(iframes()).toHaveLength(0);
    expect(region.className).not.toContain('sticky');
  });

  it('mensagens de cada plataforma e o link "Abrir em"', () => {
    player([YOUTUBE, SPOTIFY, DEEZER], true);
    expect(screen.getByText(/Abra no YouTube ou adicione outro link/)).toBeTruthy();
    const open = () => screen.getByRole('link', { name: /^Abrir/ });
    expect(open().getAttribute('href')).toBe(YOUTUBE);
    expect(open().getAttribute('target')).toBe('_blank');
    expect(open().getAttribute('rel')).toBe('noopener noreferrer');
    for (const name of ['Spotify', 'Deezer']) {
      fireEvent.click(tab(name));
      expect(open().textContent).toBe(`Abrir em ${name}`);
      expect(
        screen.getByText(
          `Para ouvir inteira, entre no ${name} neste navegador; sem login toca só um trecho. No YouTube toca inteira.`,
        ),
      ).toBeTruthy();
    }
    cleanup();
    player([YOUTUBE]);
    expect(screen.queryByText(/adicione outro link/)).toBeNull();
    expect(
      screen.getByText('O vídeo não carregou ou está bloqueado? Abra no YouTube.'),
    ).toBeTruthy();
  });

  it.each([CHANNEL, OTHER, 'https://youtube.com.evil.com/watch?v=abcdefghijk'])(
    'link não suportado é um link comum: %s',
    (url) => {
      player([url]);
      expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull();
      expect(screen.getByRole('link').getAttribute('href')).toBe(url);
    },
  );

  it('sem link (ou só endereço que não é http) não mostra nada', () => {
    player([]);
    player(['javascript:alert(1)']);
    expect(screen.queryByRole('region', { name: 'Onde ouvir' })).toBeNull();
  });
});

// ------------------------------------------------------------------------------- Página da música

const stored = [
  { id: 'l2', song_id: SONG_ID, platform: 'spotify', url: SPOTIFY, position: 1, created_at: '2' },
  { id: 'l1', song_id: SONG_ID, platform: 'youtube', url: YOUTUBE, position: 0, created_at: '1' },
];

function openSong(as: 'admin' | 'member' = 'member', canManage = true) {
  return renderApp(`/repertorio/${SONG_ID}`, {
    as,
    setup: (s) => {
      const song = s.tables!.songs!.find((row) => row.id === SONG_ID)!;
      song.song_links = stored;
      s.tables!.song_links = [...stored];
      if (!canManage) s.rpc!.my_permissions = [];
    },
  });
}

describe('página da música: onde ouvir', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn(async () => ({ release: vi.fn(async () => undefined) })) },
    });
  });

  const manage = () => screen.queryByText(/^Links de onde ouvir/);

  it('o player fica na aba Ouvir, sem carregar nada de fora ao abrir', async () => {
    const { user } = openSong();
    await findHeading('Grande é o Senhor');
    // Na cifra não há nada de som à vista.
    expect(screen.queryByRole('region', { name: 'Onde ouvir' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Ouvir' }));
    expect(screen.getByRole('region', { name: 'Onde ouvir' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ouvir' })).toBeTruthy();
    expect(iframes()).toHaveLength(0);
  });

  it('o player aberto continua tocando (mesmo iframe) ao ler a cifra e fecha pelo botão', async () => {
    const { user } = openSong();
    await findHeading('Grande é o Senhor');
    await user.click(screen.getByRole('tab', { name: 'Ouvir' }));
    await user.click(screen.getByRole('button', { name: 'Ouvir' }));
    const frame = iframes()[0]!;
    await user.click(screen.getByRole('tab', { name: 'Cifra' }));
    // O vídeo continua à vista (regras do YouTube) e é o mesmo elemento: não recarrega.
    expect(iframes()[0]).toBe(frame);
    const region = screen.getByRole('region', { name: 'Onde ouvir' });
    expect(region.className).toContain('sticky');
    // A escolha de plataforma e o "Abrir em" só aparecem em Ouvir.
    expect(screen.queryByRole('tablist', { name: 'Plataforma' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Abrir em/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fechar player' }));
    expect(iframes()).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Onde ouvir' })).toBeNull();
  });

  it('quem edita adiciona e remove links; plataforma e autor ficam com o banco', async () => {
    const { user } = openSong();
    await findHeading('Grande é o Senhor');
    await user.click(screen.getByRole('tab', { name: 'Ouvir' }));
    await user.click(manage()!);
    expect(manage()!.textContent).toBe('Links de onde ouvir (2 de 5)');
    fireEvent.change(screen.getByLabelText('Adicionar link'), { target: { value: DEEZER } });
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() =>
      expect(
        fake.calls
          .filter((c) => c.name === 'song_links')
          .flatMap((c) => c.ops)
          .find((o) => o.method === 'insert')?.args[0],
      ).toEqual({ song_id: SONG_ID, url: DEEZER, position: 2 }),
    );
    await user.click(screen.getByRole('button', { name: `Remover link do YouTube: ${YOUTUBE}` }));
    await waitFor(() =>
      expect(
        fake.calls.some((c) => c.name === 'song_links' && c.ops.some((o) => o.method === 'delete')),
      ).toBe(true),
    );
  });

  it('sem songs.manage: ouve, mas não vê a edição dos links', async () => {
    const { user } = openSong('member', false);
    await findHeading('Grande é o Senhor');
    await user.click(screen.getByRole('tab', { name: 'Ouvir' }));
    expect(screen.getByRole('region', { name: 'Onde ouvir' })).toBeTruthy();
    expect(manage()).toBeNull();
  });
});

// ------------------------------------------------------------------------------ Rolagem automática

describe('página da música: rolagem automática', () => {
  let frames: FrameRequestCallback[] = [];
  const scrollBy = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    frames = [];
    scrollBy.mockReset();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {
      frames = [];
    });
    window.scrollBy = scrollBy as typeof window.scrollBy;
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      get: () => 5000,
    });
    // O fim da letra está bem abaixo dos controles.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return (
        this.hasAttribute('data-dock') ? { top: 500, bottom: 700 } : { top: 100, bottom: end }
      ) as DOMRect;
    });
    end = 3000;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  let end = 3000;

  /** Roda quadros de 100 ms. */
  const run = (count: number) =>
    act(() => {
      for (let i = 1; i <= count; i++) frames.shift()?.(i * 100);
    });
  const controls = () => within(screen.getByRole('group', { name: 'Rolagem automática' }));

  async function start() {
    openSong();
    await findHeading('Grande é o Senhor');
    fireEvent.click(controls().getByRole('button', { name: 'Rolar' }));
  }

  it('rola na velocidade média, sem animação, e para pelo botão', async () => {
    await start();
    run(6);
    expect(scrollBy).toHaveBeenCalledWith({ top: 2, behavior: 'instant' });
    fireEvent.click(controls().getByRole('button', { name: 'Parar' }));
    expect(controls().getByRole('button', { name: 'Rolar' })).toBeTruthy();
    scrollBy.mockReset();
    run(3);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('a velocidade escolhida em Detalhes vale para o "Rolar" e fica guardada', async () => {
    const { user } = openSong();
    await findHeading('Grande é o Senhor');
    // O dock não tem mais as 3 velocidades (cabe em 2 linhas): a escolha mora em Detalhes.
    expect(screen.queryByRole('radio', { name: 'Rápida' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Detalhes' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Rápida' }));
    expect(localStorage.getItem(SCROLL_SPEED_STORAGE_KEY)).toBe('rapida');
    fireEvent.click(controls().getByRole('button', { name: 'Rolar' }));
    run(3);
    expect(scrollBy).toHaveBeenCalledWith({ top: 4, behavior: 'instant' });
  });

  it.each([
    [
      'toque na letra',
      () => fireEvent.pointerDown(screen.getByRole('tablist', { name: 'Conteúdo da música' })),
    ],
    ['arrastar o dedo', () => fireEvent.touchStart(document.body)],
    ['roda do mouse', () => fireEvent.wheel(document.body)],
    ['tecla de rolagem', () => fireEvent.keyDown(document.body, { key: 'PageDown' })],
  ])('para com %s', async (_name, interrupt) => {
    await start();
    interrupt();
    expect(controls().getByRole('button', { name: 'Rolar' })).toBeTruthy();
  });

  it('tocar nos próprios controles ou outra tecla não para', async () => {
    await start();
    fireEvent.pointerDown(controls().getByRole('button', { name: 'Parar' }));
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(controls().getByRole('button', { name: 'Parar' })).toBeTruthy();
  });

  it('para no fim da letra', async () => {
    await start();
    run(2);
    end = 400;
    run(2);
    expect(controls().getByRole('button', { name: 'Rolar' })).toBeTruthy();
  });
});
