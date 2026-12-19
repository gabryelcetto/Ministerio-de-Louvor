// @vitest-environment happy-dom
// Um tom só: cifra, legenda e áudio saem dele. Músicas, tons e textos inventados.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake, type FakeState } from '@/test/fake-supabase';
import { SERVICE_ID, SONG2_ID, SONG_ID } from '@/test/fixtures';
import { installFakeYouTube } from '@/test/fake-youtube';
import { renderApp } from '@/test/render-app';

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

let youtube: ReturnType<typeof installFakeYouTube>;
beforeEach(() => {
  localStorage.clear();
  youtube = installFakeYouTube();
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
});

/** Cifra inventada escrita em G. */
const SHEET = '{key: G}\n[G]Linha de [C]teste [D]aqui [G]fim';

type Setup = (state: Partial<FakeState>) => void;
const songRow = (state: Partial<FakeState>, id: string) =>
  state.tables!.songs!.find((s) => s.id === id)!;
const sheet =
  (id: string, content = SHEET): Setup =>
  (state) => {
    songRow(state, id).song_chords = { content, review_status: 'official' };
  };
const withVideo =
  (id: string, detected: string | null): Setup =>
  (state) => {
    songRow(state, id).song_links = [
      {
        id: 'l1',
        platform: 'youtube',
        url: 'https://youtu.be/abcdefghijk',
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
/** O áudio da fixture vai para a música dada, com o tom (ou sem). */
const audio =
  (id: string, detected: string | null): Setup =>
  (state) => {
    const media = state.tables!.media_files![0]!;
    media.song_id = id;
    media.detected_key = detected;
    media.key_source = detected ? 'manual' : null;
  };
const all =
  (...steps: Setup[]): Setup =>
  (state) =>
    steps.forEach((step) => step(state));

async function open(songId: string, setup?: Setup, search = '?aba=cifra', as?: 'member') {
  const app = renderApp(`/repertorio/${songId}${search}`, { setup, as });
  const dock = await screen.findByRole('region', { name: 'Controles da música' });
  return { ...app, dock, q: within(dock) };
}
const tomButton = (dock: HTMLElement) =>
  dock.querySelector<HTMLButtonElement>('[data-tour="musica-tom"]')!;
// Só os acordes da cifra (o rodapé usa a mesma cor no símbolo do tom).
const chords = () =>
  [...document.querySelectorAll('span.text-chord')]
    .filter((e) => !e.closest('[data-dock]') && e.textContent?.trim())
    .map((e) => e.textContent);
const written = (table: string, method: string) =>
  fake.calls
    .filter((c) => c.name === table)
    .flatMap((c) => c.ops)
    .find((o) => o.method === method)?.args[0];
const badges = () => screen.getByRole('list', { name: 'Tom e andamento' }).textContent;

describe('vídeo', () => {
  it('abrir o vídeo não muda a cifra; "Tocar em F" muda e a legenda diz', async () => {
    const { user, dock, q, router } = await open(
      SONG_ID,
      all(noAudio, sheet(SONG_ID), withVideo(SONG_ID, 'F')),
      '?aba=ouvir',
    );
    await user.click(await screen.findByRole('button', { name: 'Ouvir' }));
    await user.click(screen.getByRole('tab', { name: 'Cifra' }));
    expect(chords()).toEqual(['A', 'D', 'E', 'A']); // oficial A
    expect(screen.getByText('Vídeo em F')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tocar em F' }));
    expect(chords()).toEqual(['F', 'Bb', 'C', 'F']);
    expect(router.state.location.search).toContain('tom=F');
    expect(screen.getByText('Vídeo em F ✓')).toBeTruthy();
    await user.click(tomButton(dock));
    expect(q.getByText(/^Tom do vídeo · muda só a cifra · o vídeo toca em F$/)).toBeTruthy();
    expect(badges()).toContain('Tocando em F · vídeo');
  });

  it('só vídeo: a velocidade do rodapé vale no YouTube depois de "Ouvir"', async () => {
    const { user, q } = await open(SONG_ID, all(noAudio, withVideo(SONG_ID, null)), '?aba=ouvir');
    const speed = () => q.getByRole('button', { name: /^Velocidade/ }) as HTMLButtonElement;
    expect(speed().disabled).toBe(true);
    expect(speed().title).toBe('Toque em Ouvir para mudar a velocidade do vídeo');
    await user.click(await screen.findByRole('button', { name: 'Ouvir' }));
    await user.click(speed());
    // O vídeo só muda em passos de 25%.
    expect(q.getByText('O vídeo do YouTube só muda em passos de 25%.')).toBeTruthy();
    await user.click(q.getByRole('button', { name: '75%' }));
    await waitFor(() => expect(youtube.setPlaybackRate).toHaveBeenLastCalledWith(0.75));
    expect(screen.getByText('o tom do vídeo não muda')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adicionar áudio' })).toBeTruthy();
  });
});

describe('áudio', () => {
  it('parte do tom dele até o tom de tocar e não é remontado pela faixa', async () => {
    const { user, dock, q } = await open(SONG_ID, all(sheet(SONG_ID), audio(SONG_ID, 'D')));
    const player = await screen.findByTestId('audio-player');
    const element = player.querySelector('audio');
    expect(player.dataset.pitch).toBe('-5'); // D → A
    await user.click(tomButton(dock));
    expect(q.getByText('Tom oficial · áudio acompanha')).toBeTruthy();
    expect(q.getByText(/artificial/)).toBeTruthy();
    await user.click(tomButton(dock));
    expect(screen.getByTestId('audio-player')).toBe(player);
    expect(player.querySelector('audio')).toBe(element);
  });

  it('sem tom nenhum: passos sobre o áudio e "Definir" leva ao tom dele', async () => {
    const { user, dock, q, router } = await open(SONG2_ID, audio(SONG2_ID, null));
    const player = await screen.findByTestId('audio-player');
    await user.click(tomButton(dock));
    expect(q.getByRole('radio', { name: 'Tom −6' })).toBeTruthy();
    await user.click(q.getByRole('button', { name: 'Subir meio tom' }));
    expect(player.dataset.pitch).toBe('1');
    expect(q.getByText('Defina o tom do áudio para ele acompanhar a cifra')).toBeTruthy();
    await user.click(q.getByRole('button', { name: 'Definir' }));
    expect(router.state.location.search).toContain('aba=ouvir');
    expect(await screen.findByLabelText('Tom do áudio')).toBeTruthy();
  });
});

describe('meu tom', () => {
  const mine: Setup = (state) => {
    state.tables!.member_song_keys = [{ song_id: SONG_ID, key: 'E' }];
  };

  it('vale antes do oficial e dá para remover', async () => {
    const { user, dock, q } = await open(SONG_ID, all(noAudio, sheet(SONG_ID), mine));
    await waitFor(() => expect(chords()).toEqual(['E', 'A', 'B', 'E']));
    expect(badges()).toContain('Tocando em E · seu tom');
    await user.click(tomButton(dock));
    expect(q.getByRole('radio', { name: 'Tom E, −3, meu tom' })).toBeTruthy();
    expect(q.queryByRole('button', { name: 'Salvar como meu tom' })).toBeNull();
    await user.click(q.getByRole('button', { name: 'Remover meu tom' }));
    await waitFor(() => expect(chords()).toEqual(['A', 'D', 'E', 'A']));
  });

  it('salva o tom escolhido', async () => {
    const { user, dock, q } = await open(SONG_ID, noAudio, '?tom=C', 'member');
    await user.click(tomButton(dock));
    await user.click(q.getByRole('button', { name: 'Salvar como meu tom' }));
    await waitFor(() =>
      expect(written('member_song_keys', 'upsert')).toEqual({ song_id: SONG_ID, key: 'C' }),
    );
  });

  it('vindo de escala: tom do dia e "Salvar como tom do culto"', async () => {
    const { user, dock, q } = await open(
      SONG_ID,
      all(noAudio, mine, (state) => {
        const service = state.tables!.events!.find((e) => e.id === SERVICE_ID)!;
        const item = (service.event_songs as Record<string, unknown>[]).find(
          (s) => (s.song as { id: string }).id === SONG_ID,
        )!;
        item.key_for_event = 'B';
      }),
      `?evento=${SERVICE_ID}`,
    );
    await user.click(tomButton(dock));
    expect(await q.findByText(/^Tom do culto de domingo/)).toBeTruthy();
    expect(q.queryByRole('button', { name: 'Salvar como tom do culto' })).toBeNull();
    await user.click(q.getByRole('button', { name: 'Subir meio tom' }));
    await user.click(q.getByRole('button', { name: 'Salvar como tom do culto' }));
    await waitFor(() => expect(written('event_songs', 'update')).toEqual({ key_for_event: 'C' }));
  });
});

describe('música sem tom', () => {
  it('"Tom" desativado sem cifra nem áudio; "Definir" sugere e salva o original', async () => {
    const { user, dock } = await open(SONG2_ID, noAudio, '?aba=letra');
    expect(tomButton(dock).disabled).toBe(true);
    expect(badges()).toContain('Tom não definido');
    await user.click(screen.getByRole('button', { name: 'Definir o tom da música' }));
    await user.selectOptions(screen.getByLabelText('Tom original'), 'D');
    await user.click(screen.getByRole('button', { name: 'Salvar tom original' }));
    await waitFor(() => expect(written('songs', 'update')).toEqual({ original_key: 'D' }));
  });

  it('cifra sem tom escrito: passos, com o tom sugerido pelos acordes no "Definir"', async () => {
    const { user, dock, q, router } = await open(
      SONG2_ID,
      all(noAudio, sheet(SONG2_ID, '[E]um [A]dois [B]três [E]fim')),
    );
    await user.click(tomButton(dock));
    expect(q.getByText('a música não tem tom definido')).toBeTruthy();
    await user.click(q.getByRole('button', { name: 'Subir meio tom' }));
    await waitFor(() => expect(router.state.location.search).toContain('st=1'));
    await user.click(screen.getByRole('button', { name: 'Definir o tom da música' }));
    expect((screen.getByLabelText('Tom original') as HTMLSelectElement).value).toBe('E');
  });

  it('quem não edita vê o selo sem "Definir"', async () => {
    await open(SONG2_ID, (state) => {
      state.rpc!.my_permissions = [];
    });
    expect(screen.queryByRole('button', { name: 'Definir o tom da música' })).toBeNull();
  });
});

describe('tom em que a cifra está escrita', () => {
  const inE = '[E]um [A]dois [B]três [E]fim';

  it('cifra salva com suspeita: confirmar grava o {key:}', async () => {
    const { user } = await open(SONG_ID, all(noAudio, sheet(SONG_ID, inE)));
    await user.click(await screen.findByRole('button', { name: 'Confirmar o tom desta cifra' }));
    expect(screen.getByText(/parece estar em E, mas o tom original é G/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(written('song_chords', 'upsert')).toMatchObject({ content: `{key: E}\n${inE}` }),
    );
  });

  it('ao salvar pelo editor, pergunta antes de gravar', async () => {
    const { user } = await open(SONG_ID, noAudio);
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar cifra' }));
    const field = screen.getByRole('textbox', { name: 'Cifra' });
    await user.clear(field);
    await user.type(field, '[[E]um [[B]dois [[E]fim');
    await user.click(screen.getByRole('button', { name: 'Salvar cifra' }));
    expect(screen.getByText('Em que tom a cifra está escrita?')).toBeTruthy();
    expect(written('song_chords', 'upsert')).toBeUndefined();
    await user.click(screen.getByRole('radio', { name: 'G' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(written('song_chords', 'upsert')).toMatchObject({
        content: '{key: G}\n[E]um [B]dois [E]fim',
      }),
    );
  });
});

describe('capotraste', () => {
  it('mostra as formas, diz onde soa e fica no aparelho', async () => {
    const { user } = await open(SONG_ID, all(noAudio, sheet(SONG_ID)));
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Capo' }));
    await user.selectOptions(screen.getByLabelText('Casa do capotraste'), '2');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(chords()).toEqual(['G', 'C', 'D', 'G']);
    expect(badges()).toContain('Soa em A · Capo 2, formas de G');
    expect(localStorage.getItem(`louvor.capo.${SONG_ID}`)).toBe('2');
  });
});
