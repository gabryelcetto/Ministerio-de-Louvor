// @vitest-environment happy-dom
// Envio em lote, etiqueta e filtro "Sem áudio", BPM no cartão e aviso de espaço. Dados inventados.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeUploadXhr, installBrowserFakes } from '@/test/browser-fakes';
import { fake, type FakeState } from '@/test/fake-supabase';
import { SONG2_ID, SONG_ID } from '@/test/fixtures';
import { renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));
vi.mock('@/lib/audio/key-detect-client', () => ({
  analyzeBlob: vi.fn(async () => ({ tom: 'G', confianca: 0.9, bpm: 92, origem: 'perfil' })),
}));

beforeEach(() => {
  localStorage.clear();
  installBrowserFakes();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const file = (name: string, size = 10) => {
  const f = new File([new Uint8Array(1)], name, { type: 'audio/mpeg' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('envio em lote', () => {
  it('sugere pelo nome, deixa trocar, recusa o grande e segue depois de uma falha', async () => {
    const send = FakeUploadXhr.prototype.send;
    let sent = 0;
    vi.spyOn(FakeUploadXhr.prototype, 'send').mockImplementation(function (
      this: FakeUploadXhr,
      ...args
    ) {
      FakeUploadXhr.status = ++sent === 2 ? 500 : 200;
      send.apply(this, args);
    });
    const { user } = renderApp('/repertorio/enviar-audios');
    const input = await screen.findByLabelText('Arquivos de áudio');
    await screen.findByTestId('espaco-dos-audios');
    await user.upload(input, [
      file('01 - grande e o senhor.mp3'),
      file('gravacao-002.mp3'),
      file('musica sem cifra.mp3'),
      file('enorme.mp3', 46 * 1024 * 1024),
    ]);
    const queue = within(screen.getByRole('list', { name: 'Fila de envio' }));
    expect(queue.getByText(/o limite é 45 MB/)).toBeTruthy();
    const selects = queue.getAllByLabelText('Música') as HTMLSelectElement[];
    await waitFor(() => expect(selects[0]!.value).toBe(SONG_ID));
    expect(selects[1]!.value).toBe('');
    expect(selects[2]!.value).toBe(SONG2_ID);
    // Nada sai antes do botão; o sem música fica de fora até a pessoa escolher.
    expect(sent).toBe(0);
    expect(screen.getByRole('button', { name: 'Enviar 2 áudios' })).toBeTruthy();
    await user.selectOptions(selects[1]!, SONG2_ID);
    await user.click(screen.getByRole('button', { name: 'Enviar 3 áudios' }));

    await waitFor(() => expect(queue.getAllByText(/^Enviado em/)).toHaveLength(2));
    expect(sent).toBe(3);
    expect(queue.getAllByRole('alert')).toHaveLength(2); // a falha do meio e o grande
    expect(screen.getByRole('button', { name: 'Enviar 1 áudio' })).toBeTruthy();
    // Tom e BPM em segundo plano.
    await waitFor(() =>
      expect(fake.calls.filter((c) => c.name === 'set_media_key').length).toBeGreaterThan(0),
    );
  });
});

const withVideoNoAudio = (state: Partial<FakeState>) => {
  state.tables!.media_files = [];
  state.tables!.song_links = [
    { song_id: SONG_ID, platform: 'youtube' },
    { song_id: SONG2_ID, platform: 'youtube' },
  ];
};

describe('repertório', () => {
  it('etiqueta, contagem, filtro "Sem áudio" e BPM no cartão', async () => {
    const { user } = renderApp('/repertorio', {
      setup: (state) => {
        withVideoNoAudio(state);
        state.tables!.media_files = [
          { song_id: SONG2_ID, kind: 'reference', bpm: 92, created_at: '2026-01-02T00:00:00Z' },
        ];
      },
    });
    const list = within(await screen.findByRole('list', { name: 'Músicas' }));
    expect(await screen.findByText(/^1 de \d+ músicas com áudio$/)).toBeTruthy();
    expect(list.getByText('92 BPM')).toBeTruthy();
    expect(await list.findByText('Sem áudio · só a cifra muda')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Sem áudio' }));
    expect(list.queryByText('Música sem cifra')).toBeNull();
    expect(list.getByText('Grande é o Senhor')).toBeTruthy();
    expect(list.queryByText('92 BPM')).toBeNull();
  });

  it('na tela da música: selo, busca de playback e copiar o link', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      setup: (state) => {
        state.tables!.media_files = [];
        state.tables!.songs![0]!.song_links = [
          {
            id: 'l1',
            platform: 'youtube',
            url: 'https://youtu.be/abcdefghijk',
            position: 0,
            created_at: '2026-01-01T00:00:00Z',
          },
        ];
      },
    });
    expect(await screen.findByText('Sem áudio · só a cifra muda')).toBeTruthy();
    const search = screen.getByRole('link', { name: /Procurar playback/ });
    expect(search.getAttribute('href')).toContain('youtube.com/results?search_query=');
    expect(decodeURIComponent(search.getAttribute('href')!)).toContain('playback');
    expect(search.getAttribute('rel')).toBe('noopener noreferrer');
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Copiar link do vídeo' }));
    expect(copy).toHaveBeenCalledWith('https://youtu.be/abcdefghijk');
  });
});

describe('aviso de espaço', () => {
  const MB = 1024 * 1024;
  it.each([
    [100, 'ok', /Há espaço de sobra/],
    [800, 'warn', /está acabando/],
    [950, 'blocked', /Sem espaço para áudios novos/],
  ])('%i MB usados: faixa %s', async (used, level, text) => {
    renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      as: 'member',
      setup: (state) => {
        state.rpc!.get_storage_usage = { total_bytes: used * MB, block_bytes: 921 * MB };
      },
    });
    const notice = await screen.findByTestId('espaco-dos-audios');
    expect(notice.dataset.level).toBe(level);
    expect(notice.textContent).toMatch(text);
  });
});
