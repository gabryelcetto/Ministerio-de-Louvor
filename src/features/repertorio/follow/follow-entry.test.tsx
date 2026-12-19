// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('./youtube-clock', () => ({
  createYouTubeClock: () => ({
    play: async () => undefined,
    pause: () => undefined,
    seek: () => undefined,
    currentTime: () => 0,
    duration: () => 0,
    onState: (l: (s: { status: 'ready' }) => void) => {
      l({ status: 'ready' });
      return () => undefined;
    },
    destroy: () => undefined,
  }),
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

beforeEach(() => {
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request: vi.fn().mockResolvedValue({ release: vi.fn(async () => undefined) }) },
  });
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  Element.prototype.scrollTo = vi.fn() as never;
  Element.prototype.scrollIntoView = vi.fn();
});

const withYoutube = (state: { tables?: Record<string, Record<string, unknown>[]> }) => {
  const song = state.tables!.songs!.find((s) => s.id === SONG_ID)!;
  song.song_links = [
    {
      id: 'l0000000-0000-4000-8000-000000000001',
      platform: 'youtube',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      position: 0,
      created_at: '2026-01-01T00:00:00Z',
    },
  ];
};

describe('música: entrada do modo Acompanhar', () => {
  it('o botão da aba Ouvir abre a tela cheia (?acompanhar=1) e o Voltar fecha', async () => {
    const { user, router } = renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      as: 'admin',
      setup: withYoutube,
    });
    await findHeading('Grande é o Senhor');
    await user.click(await screen.findByRole('button', { name: 'Acompanhar com a letra' }));
    expect(
      await screen.findByRole('dialog', { name: /Acompanhar Grande é o Senhor/ }),
    ).toBeTruthy();
    expect(router.state.location.search).toContain('acompanhar=1');

    await router.navigate(-1);
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.search).not.toContain('acompanhar');
  });

  it('Fechar desfaz a entrada do histórico', async () => {
    const { user, router } = renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      as: 'admin',
      setup: withYoutube,
    });
    await findHeading('Grande é o Senhor');
    await user.click(await screen.findByRole('button', { name: 'Acompanhar com a letra' }));
    await user.click(await screen.findByRole('button', { name: 'Fechar o modo Acompanhar' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.search).not.toContain('acompanhar');
  });

  it('aberto direto pelo endereço, Fechar só limpa o parâmetro', async () => {
    const { user, router } = renderApp(`/repertorio/${SONG_ID}?aba=ouvir&acompanhar=1`, {
      as: 'member',
      setup: withYoutube,
    });
    expect(await screen.findByRole('dialog', { name: /Acompanhar/ })).toBeTruthy();
    // Membro com songs.manage (padrão do app) pode marcar; sem tempos, o aviso aparece.
    expect(await screen.findByText(/ainda não tem tempos/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Fechar o modo Acompanhar' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.search).not.toContain('acompanhar');
  });
});
