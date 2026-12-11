// @vitest-environment happy-dom
// Player da tela da música. Os endereços são inventados: nada é carregado de verdade.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';
import { MediaPlayer } from './media-player';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const VIDEO = 'abcdefghijk';
const youtube = `https://youtu.be/${VIDEO}`;
const HINT = /o trecho é de 30 s/;

const frame = () => document.querySelector('iframe');

// Sem carregar a página de fora no DOM de teste (e sem avisar no console).
const { settings } = (window as unknown as { happyDOM: { settings: Record<string, boolean> } })
  .happyDOM;
settings.disableIframePageLoading = true;
settings.handleDisabledFileLoadingAsSuccess = true;

afterEach(cleanup);

describe('MediaPlayer', () => {
  it('só carrega o player depois de "Ouvir"', async () => {
    const user = userEvent.setup();
    render(<MediaPlayer url={youtube} title="Luz" />);
    expect(frame()).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ouvir' }));
    const player = screen.getByTitle('Player do YouTube: Luz');
    expect(player.getAttribute('src')).toBe(`https://www.youtube-nocookie.com/embed/${VIDEO}`);
    expect(player.getAttribute('loading')).toBe('lazy');
    expect(player.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(player.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin allow-presentation',
    );
    expect(player.getAttribute('allow')).toBe('autoplay');
    expect(player.className).toContain('aspect-video');
    expect(document.activeElement).toBe(player);
    expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull();
    expect(screen.getByRole('link', { name: /Abrir no YouTube/ }).getAttribute('href')).toBe(
      youtube,
    );
  });

  it.each([
    ['https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', 'Spotify', 'h-[152px]'],
    ['https://www.deezer.com/track/123', 'Deezer', 'h-[150px]'],
  ])('%s: altura própria e aviso dos 30 s', async (url, name, height) => {
    const user = userEvent.setup();
    render(<MediaPlayer url={url} title="Luz" />);
    expect(screen.getByText(HINT)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ouvir' }));
    expect(screen.getByTitle(`Player do ${name}: Luz`).className).toContain(height);
  });

  it('link sem player: só o link normal', () => {
    render(<MediaPlayer url="http://youtu.be/abcdefghijk" title="Luz" />);
    expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull();
    const link = screen.getByRole('link', { name: /Ouvir \/ assistir \(youtu\.be\)/ });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('trocar o link fecha o player anterior', async () => {
    const user = userEvent.setup();
    const view = render(<MediaPlayer url={youtube} title="Luz" />);
    await user.click(screen.getByRole('button', { name: 'Ouvir' }));
    view.rerender(<MediaPlayer url="https://youtu.be/zzzzzzzzzzz" title="Luz" />);
    expect(frame()).toBeNull();
  });

  it('na tela da música, abrir não carrega nada de fora', async () => {
    renderApp(`/repertorio/${SONG_ID}`, {
      as: 'member',
      setup: (s) => {
        s.tables!.songs!.find((song) => song.id === SONG_ID)!.media_url = youtube;
      },
    });
    await findHeading('Grande é o Senhor');
    expect(await screen.findByRole('button', { name: 'Ouvir' })).toBeTruthy();
    expect(frame()).toBeNull();
  });
});
