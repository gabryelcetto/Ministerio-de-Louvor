// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SongAudioProvider } from '@/features/audio';
import { SONG_ID } from '@/test/fixtures';
import { renderWithProviders } from '@/test/render-app';
import type { SongDetail } from '../api';
import { FollowMode } from './follow-mode';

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
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined });
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  Element.prototype.scrollTo = vi.fn() as never;
});

const song = {
  id: SONG_ID,
  title: 'Grande é o Senhor',
  links: [],
  lyrics: 'Quão grande és Tu\nSenhor meu Deus',
  chords: null,
} as unknown as SongDetail;

describe('Modo Acompanhar: áudio de referência', () => {
  it('sem link, usa o áudio de referência do app e toca no player da própria tela', async () => {
    renderWithProviders(
      <SongAudioProvider songId={SONG_ID} playKey={null} baseKey={null} steps={0}>
        <FollowMode
          song={song}
          links={[]}
          semitones={0}
          baseKey={null}
          fontPx={20}
          canMark={false}
          onClose={() => undefined}
        />
      </SongAudioProvider>,
      {
        setup: (state) => {
          state.tables!.media_files = [
            {
              id: 'm0000000-0000-4000-8000-000000000001',
              kind: 'reference',
              label: 'Voz guia',
              storage_path: 'ref/a.webm',
              mime_type: 'audio/webm',
              duration_seconds: 180,
              size_bytes: 1000,
              created_at: '2026-01-01T00:00:00Z',
              created_by: null,
              song_id: SONG_ID,
              author: null,
            },
          ];
        },
      },
    );
    const dialog = await screen.findByRole('dialog', { name: /Acompanhar/ });
    expect(await screen.findByText('Áudio: Voz guia')).toBeTruthy();
    const audio = dialog.querySelector('audio');
    expect(audio?.getAttribute('src')).toContain('ref/a.webm');
    expect(screen.queryByTestId('follow-video')).toBeNull();
    expect(await screen.findByText(/ainda não tem tempos/)).toBeTruthy();
    // Sem permissão para marcar: nada de "Marcar tempos".
    expect(screen.queryByRole('button', { name: 'Marcar tempos' })).toBeNull();
  });
});
