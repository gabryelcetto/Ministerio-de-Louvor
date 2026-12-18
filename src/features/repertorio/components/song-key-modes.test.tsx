// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeState } from '@/test/fake-supabase';
import { SONG2_ID, SONG_ID } from '@/test/fixtures';
import { renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));
vi.mock('@/lib/audio/soundtouch', () => ({
  isSoundTouchSupported: () => false,
  attachSoundTouch: vi.fn(),
}));
// O happy-dom não carrega iframes: o player só precisa existir.
beforeEach(() => {
  localStorage.clear();
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
});

const VIDEO = 'https://youtu.be/abcdefghijk';

type Setup = (state: Partial<FakeState>) => void;
const songRow = (state: Partial<FakeState>, id: string) =>
  state.tables!.songs!.find((s) => s.id === id)!;
const withVideo =
  (id: string, detected: string | null): Setup =>
  (state) => {
    songRow(state, id).song_links = [
      {
        id: 'l1',
        platform: 'youtube',
        url: VIDEO,
        position: 0,
        created_at: '2026-01-01T00:00:00Z',
        detected_key: detected,
        key_source: detected ? 'manual' : null,
      },
    ];
  };
const noAudio: Setup = (state) => {
  state.tables!.media_files = [];
};
/** O áudio da fixture passa para a música sem tom nem cifra. */
const audioOnKeyless =
  (detected: string | null = null): Setup =>
  (state) => {
    const media = state.tables!.media_files![0]!;
    media.song_id = SONG2_ID;
    media.detected_key = detected;
    media.key_source = detected ? 'manual' : null;
  };
const all =
  (...steps: Setup[]): Setup =>
  (state) =>
    steps.forEach((step) => step(state));

async function open(songId: string, setup?: Setup, search = '?aba=ouvir') {
  const app = renderApp(`/repertorio/${songId}${search}`, { setup });
  const dock = await screen.findByRole('region', { name: 'Controles da música' });
  return { ...app, dock, q: within(dock) };
}
const tomButton = (dock: HTMLElement) =>
  dock.querySelector<HTMLButtonElement>('[data-tour="musica-tom"]')!;
const notice = () => screen.queryByText(/O som do vídeo não muda de tom\. Para tocar/);
const badge = () => screen.queryByText(/^Vídeo em .+ · cifra em/);

describe('tom: só vídeo, sem áudio enviado', () => {
  it('avisa na aba Ouvir, mostra o selo e a legenda diz que só a cifra muda', async () => {
    const { user, dock, q } = await open(SONG_ID, all(noAudio, withVideo(SONG_ID, 'F')));
    expect(await screen.findByRole('button', { name: 'Adicionar áudio' })).toBeTruthy();
    expect(notice()).toBeTruthy();
    // Player fechado: o selo já aparece (vídeo em F, cifra no tom do culto A).
    expect(badge()?.textContent).toBe('Vídeo em F · cifra em A (+4)');
    await user.click(tomButton(dock));
    expect(q.getByText('muda só a cifra · o vídeo toca em F')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Adicionar áudio' }));
    expect(document.activeElement?.hasAttribute('data-gravar')).toBe(true);
  });

  it('vídeo sem tom conhecido: a legenda usa o original e não há selo', async () => {
    const { user, dock, q } = await open(SONG_ID, all(noAudio, withVideo(SONG_ID, null)));
    await user.click(tomButton(dock));
    expect(q.getByText('muda só a cifra · o vídeo toca em G')).toBeTruthy();
    expect(badge()).toBeNull();
  });

  it('vídeo no mesmo tom da cifra: sem selo', async () => {
    await open(SONG_ID, all(noAudio, withVideo(SONG_ID, 'A')));
    expect(await screen.findByRole('button', { name: 'Adicionar áudio' })).toBeTruthy();
    expect(badge()).toBeNull();
  });
});

describe('tom: áudio enviado e música sem tom cadastrado', () => {
  it('o "Tom" funciona em passos e é o mesmo estado dos ajustes do áudio', async () => {
    const { user, dock, q } = await open(SONG2_ID, audioOnKeyless());
    const player = await screen.findByTestId('audio-player');
    const element = player.querySelector('audio');
    expect(tomButton(dock).disabled).toBe(false);
    await user.click(tomButton(dock));
    expect(q.getByText('Tom do áudio · a música não tem tom definido')).toBeTruthy();
    expect(q.getByRole('radio', { name: 'Tom −6' })).toBeTruthy();
    expect(q.getByRole('radio', { name: 'Tom +6' })).toBeTruthy();
    await user.click(q.getByRole('button', { name: 'Subir meio tom' }));
    expect(player.dataset.pitch).toBe('1');
    // Mexer no painel move a faixa do rodapé.
    await user.click(screen.getByRole('button', { name: 'Subir meio tom do áudio' }));
    expect(player.dataset.pitch).toBe('2');
    expect(q.getByRole('radio', { name: 'Tom +2' }).getAttribute('aria-checked')).toBe('true');
    await user.click(q.getByRole('button', { name: 'Original' }));
    expect(player.dataset.pitch).toBe('0');
    // Abrir e fechar a faixa não remonta o áudio.
    await user.click(tomButton(dock));
    expect(screen.getByTestId('audio-player')).toBe(player);
    expect(player.querySelector('audio')).toBe(element);
    expect(badge()).toBeNull();
    expect(notice()).toBeNull();
  });

  it('com o tom do áudio conhecido, a faixa mostra as notas', async () => {
    const { user, dock, q } = await open(SONG2_ID, audioOnKeyless('D'));
    await screen.findByTestId('audio-player');
    expect(tomButton(dock).textContent).toContain('D');
    await user.click(tomButton(dock));
    await user.click(q.getByRole('button', { name: 'Subir meio tom' }));
    expect(screen.getByTestId('audio-player').dataset.pitch).toBe('1');
    expect(tomButton(dock).textContent).toContain('Eb');
  });
});

describe('tom: os outros cenários', () => {
  it('áudio e tom cadastrado: a legenda de sempre, sem aviso', async () => {
    const { user, dock, q } = await open(SONG_ID, withVideo(SONG_ID, 'F'));
    await screen.findByTestId('audio-player');
    await user.click(tomButton(dock));
    expect(q.getByText('no tom oficial · áudio acompanha')).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it('cifra sem áudio nem vídeo: só a distância do tom oficial', async () => {
    const { user, dock, q } = await open(SONG_ID, noAudio);
    await user.click(tomButton(dock));
    expect(q.getByText('no tom oficial')).toBeTruthy();
    expect(notice()).toBeNull();
    expect(badge()).toBeNull();
  });

  it('cifra sem tom nenhum: o "Tom" sobe e desce a cifra em passos', async () => {
    const { user, dock, q, router } = await open(SONG2_ID, (state) => {
      noAudio(state);
      songRow(state, SONG2_ID).song_chords = { content: '[C]Linha de teste', review_status: null };
    });
    await user.click(tomButton(dock));
    expect(q.getByText('a música não tem tom definido')).toBeTruthy();
    await user.click(q.getByRole('button', { name: 'Subir meio tom' }));
    await waitFor(() => expect(router.state.location.search).toContain('st=1'));
  });

  it('sem cifra, tom nem áudio: "Tom" desativado; selo "Tom não definido" com "Definir"', async () => {
    const { user, dock } = await open(SONG2_ID, noAudio);
    expect(tomButton(dock).disabled).toBe(true);
    expect(screen.getByText('Tom não definido')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Definir o tom da música' }));
    expect(await screen.findByRole('heading', { name: 'Editar dados da música' })).toBeTruthy();
  });

  it('quem não edita vê o selo sem "Definir"', async () => {
    await open(SONG2_ID, (state) => {
      state.rpc!.my_permissions = [];
    });
    expect(screen.getByText('Tom não definido')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Definir o tom da música' })).toBeNull();
  });
});
