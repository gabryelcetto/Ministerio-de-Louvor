// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { SONG_ID } from '@/test/fixtures';
import { renderWithProviders } from '@/test/render-app';
import type { MediaItem } from '../api';
import { KeyRow } from './key-row';
import { ReferenceAudios } from './reference-audios';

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
const analyzeBlob = vi.fn();
vi.mock('@/lib/audio/key-detect-client', () => ({
  analyzeBlob: (...args: unknown[]) => analyzeBlob(...args),
}));

const item = (extra: Partial<MediaItem> = {}): MediaItem => ({
  id: 'm1',
  kind: 'reference',
  storagePath: 'reference/x.mp3',
  mimeType: 'audio/mpeg',
  durationSeconds: 100,
  sizeBytes: 1000,
  createdAt: '2026-01-04T10:00:00Z',
  createdBy: 'u1',
  label: null,
  author: null,
  url: 'https://arquivos.test/x.mp3',
  detectedKey: null,
  keyConfidence: null,
  keySource: null,
  bpm: null,
  ...extra,
});

function row(props: Partial<Parameters<typeof KeyRow>[0]> = {}) {
  const onDiscover = vi.fn();
  const onSet = vi.fn(async () => undefined);
  render(
    <KeyRow
      item={item()}
      canWrite
      analyzing={false}
      disabled={false}
      onDiscover={onDiscover}
      onSet={onSet}
      {...props}
    />,
  );
  return { onDiscover, onSet };
}

describe('KeyRow', () => {
  it('analisando: "Analisando tom…"', () => {
    row({ analyzing: true });
    expect(screen.getByRole('status').textContent).toContain('Analisando tom…');
  });

  it('confiança alta: selo "Tom G detectado" e o BPM', () => {
    row({ item: item({ detectedKey: 'G', keyConfidence: 0.9, keySource: 'auto', bpm: 92 }) });
    expect(screen.getByText('Tom G detectado')).toBeTruthy();
    expect(screen.getByText('92 BPM')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
  });

  it('confiança baixa: "Parece estar em Bb" com Confirmar e Corrigir', async () => {
    const user = userEvent.setup();
    const { onSet } = row({
      item: item({ detectedKey: 'Bb', keyConfidence: 0.4, keySource: 'auto' }),
    });
    expect(screen.getByText('Parece estar em Bb')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onSet).toHaveBeenCalledWith('Bb');

    await user.click(screen.getByRole('button', { name: 'Corrigir' }));
    await user.selectOptions(screen.getByLabelText('Tom do áudio'), 'D');
    await user.click(screen.getByRole('button', { name: 'Salvar tom' }));
    expect(onSet).toHaveBeenLastCalledWith('D');
  });

  it('corrigido à mão vale como certo', () => {
    row({ item: item({ detectedKey: 'A', keyConfidence: 1, keySource: 'manual' }) });
    expect(screen.getByText('Tom A confirmado')).toBeTruthy();
  });

  it('áudio antigo: "Descobrir tom", um por vez', async () => {
    const user = userEvent.setup();
    const { onDiscover } = row();
    await user.click(screen.getByRole('button', { name: 'Descobrir tom' }));
    expect(onDiscover).toHaveBeenCalledTimes(1);
  });

  it('com outra análise em andamento o botão fica desligado', () => {
    row({ disabled: true });
    expect(
      (screen.getByRole('button', { name: 'Descobrir tom' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('quem não pode gravar não vê botões', () => {
    row({ canWrite: false });
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ReferenceAudios: tom automático', () => {
  beforeEach(() => {
    analyzeBlob.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Blob(['x'], { type: 'audio/mpeg' }))),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('"Descobrir tom" baixa o áudio, analisa e grava tom, origem, confiança e BPM', async () => {
    analyzeBlob.mockResolvedValue({ tom: 'G', confianca: 0.9, bpm: 92, origem: 'cifra' });
    const { user } = renderWithProviders(
      <ReferenceAudios songId={SONG_ID} followSemitones={2} shownKey="A" />,
      { as: 'member' },
    );
    await user.click(await screen.findByRole('button', { name: 'Descobrir tom' }));
    await waitFor(() =>
      expect(fake.calls.find((c) => c.name === 'set_media_key')?.ops[0]?.args[0]).toEqual({
        p_media_id: 'm1',
        p_key: 'G',
        p_confidence: 0.9,
        p_source: 'auto',
        p_bpm: 92,
      }),
    );
    expect(analyzeBlob).toHaveBeenCalledTimes(1);
  });

  it('análise sem tom claro mostra o motivo e não grava tom', async () => {
    analyzeBlob.mockResolvedValue({
      tom: null,
      confianca: 0,
      bpm: null,
      origem: 'perfil',
      motivo: 'silencio',
    });
    const { user } = renderWithProviders(
      <ReferenceAudios songId={SONG_ID} followSemitones={2} shownKey="A" />,
      { as: 'member' },
    );
    await user.click(await screen.findByRole('button', { name: 'Descobrir tom' }));
    expect(await screen.findByText(/parece estar em silêncio/)).toBeTruthy();
    expect(fake.calls.some((c) => c.name === 'set_media_key')).toBe(false);
  });
});
