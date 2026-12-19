// @vitest-environment happy-dom
// Linha de estado do tom do áudio, aviso do vídeo e motivo dos erros ao salvar. Dados inventados.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake, type FakeState } from '@/test/fake-supabase';
import { SONG_ID } from '@/test/fixtures';
import { installFakeYouTube } from '@/test/fake-youtube';
import { renderApp } from '@/test/render-app';

const motor = vi.hoisted(() => ({ supported: true, state: 'running' }));
vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));
vi.mock('@/lib/audio/soundtouch', () => ({
  preloadSoundTouch: () => () => undefined,
  unlockAudioContext: () => undefined,
  isSoundTouchSupported: () => motor.supported,
  attachSoundTouch: async () => ({ setSpeed: () => undefined, setSemitones: () => undefined }),
  audioContextInfo: () => ({ state: motor.state, sampleRate: 48000 }),
  onAudioContextState: () => () => undefined,
}));

beforeEach(() => {
  localStorage.clear();
  installFakeYouTube();
  motor.supported = true;
  motor.state = 'running';
  HTMLMediaElement.prototype.play = vi.fn(async function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'));
  });
  HTMLMediaElement.prototype.pause = vi.fn();
});

const song = (state: Partial<FakeState>) => state.tables!.songs!.find((s) => s.id === SONG_ID)!;
const chart = (state: Partial<FakeState>) => {
  song(state).song_chords = { content: '{key: G}\n[G]Linha de teste', review_status: 'official' };
};
/** Áudio da fixture nesta música, gravado em G (a música tem oficial A). */
const withAudio = (state: Partial<FakeState>) => {
  chart(state);
  Object.assign(state.tables!.media_files![0]!, {
    song_id: SONG_ID,
    detected_key: 'G',
    key_source: 'manual',
  });
};
const videoOnly = (key: string) => (state: Partial<FakeState>) => {
  chart(state);
  state.tables!.media_files = [];
  song(state).song_links = [
    {
      id: 'l1',
      platform: 'youtube',
      url: 'https://youtu.be/abcdefghijk',
      position: 0,
      created_at: '2026-01-01T00:00:00Z',
      detected_key: key,
      key_source: 'manual',
    },
  ];
};

async function open(setup: (s: Partial<FakeState>) => void, search = '?aba=cifra') {
  const app = renderApp(`/repertorio/${SONG_ID}${search}`, { setup });
  const dock = await screen.findByRole('region', { name: 'Controles da música' });
  return { ...app, dock, q: within(dock) };
}
const status = () => screen.getByTestId('estado-do-tom').textContent;
const play = (q: ReturnType<typeof within>) => q.getByRole('button', { name: /^Tocar / });
const tom = (dock: HTMLElement) =>
  dock.querySelector<HTMLButtonElement>('[data-tour="musica-tom"]')!;

describe('estado do tom do áudio', () => {
  it('antes do play pede o toque; com o motor ativo diz de onde para onde', async () => {
    const { user, q } = await open(withAudio);
    await screen.findByTestId('audio-player');
    expect(status()).toBe('Toque em Play para ativar o tom');
    await user.click(play(q));
    await waitFor(() => expect(status()).toBe('Áudio gravado em G → tocando em A (+2)'));
  });

  it.each([
    ['sem AudioWorklet (motor nativo)', false, 'running'],
    ['AudioContext parado', true, 'interrupted'],
  ])('%s: avisa que este aparelho não muda o tom', async (_nome, supported, state) => {
    motor.supported = supported;
    motor.state = state;
    const { user, q } = await open(withAudio);
    await screen.findByTestId('audio-player');
    await user.click(play(q));
    await waitFor(() => expect(status()).toBe('Este aparelho não consegue mudar o tom do áudio'));
  });

  it('Detalhes: o diagnóstico fica recolhido e mostra motor, contexto e tom aplicado', async () => {
    const { user } = await open(withAudio, '?aba=detalhes');
    const summary = await screen.findByText('Diagnóstico do áudio');
    expect(screen.queryByText('Taxa de amostragem')).toBeNull();
    await user.click(summary);
    expect(await screen.findByText('48000 Hz')).toBeTruthy();
    expect(screen.getByText('ainda não ligado')).toBeTruthy();
  });
});

describe('só vídeo', () => {
  it('avisa quando o tom tocado difere do vídeo e leva a adicionar áudio', async () => {
    const { user, dock, q, router } = await open(videoOnly('F'));
    await user.click(tom(dock));
    expect(q.getByText(/não muda de tom \(continua em F\)\. Para ouvir em A/)).toBeTruthy();
    await user.click(q.getByRole('button', { name: 'Adicionar áudio' }));
    expect(router.state.location.search).toContain('aba=ouvir');
  });

  it('mesmo tom do vídeo: sem aviso', async () => {
    const { user, dock, q } = await open(videoOnly('A'));
    await user.click(tom(dock));
    expect(q.queryByText(/não muda de tom/)).toBeNull();
  });
});

describe('erro ao salvar o tom', () => {
  it.each([
    ['PGRST205', 'Atualização do banco pendente. Avise o administrador.'],
    ['42501', 'Você não tem permissão para isso. Fale com um administrador.'],
    ['', 'Sem conexão. Tente de novo.'],
  ])('erro %s aparece no rodapé com o motivo', async (code, message) => {
    const { user, dock, q } = await open(withAudio);
    fake.fail('from', 'member_song_keys', { code, message: code ? 'x' : 'Failed to fetch' });
    await user.click(tom(dock));
    await user.click(q.getByRole('button', { name: 'Salvar como meu tom' }));
    expect(await q.findByText(message)).toBeTruthy();
  });
});
