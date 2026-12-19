// @vitest-environment happy-dom
// Sugestões de links do YouTube ("Onde ouvir"): na Nova música e na página da música.
// Nenhuma resposta real do YouTube: só vídeos inventados.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake, functionError } from '@/test/fake-supabase';
import { SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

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

const SLOW = { timeout: 4000 };
const CREATE = 'create_song_with_links';

const video = (n: number, over: object = {}) => ({
  videoId: `video${String(n).padStart(6, '0')}`,
  title: `Luz da Manhã ${n}`,
  channel: `Canal ${n}`,
  durationSec: 247,
  thumbUrl: `https://i.ytimg.com/vi/video${String(n).padStart(6, '0')}/mqdefault.jpg`,
  bestMatch: false,
  ...over,
});
const THREE = [video(1, { bestMatch: true }), video(2), video(3, { durationSec: 3725 })];
const url = (n: number) => `https://www.youtube.com/watch?v=video${String(n).padStart(6, '0')}`;

type Body = { action: string; title?: string; artist?: string; durationSec?: number };
type Answer = (body: Body) => unknown;

const DEEZER_RESULT = {
  title: 'Luz da Manhã (Ao Vivo)',
  artist: 'Banda Exemplo',
  album: 'Disco',
  coverUrl: '',
  durationSec: 247,
  deezerId: 123,
  deezerUrl: 'https://www.deezer.com/track/123',
};

async function openNew(links: Answer = () => ({ youtube: THREE })) {
  const utils = renderApp('/repertorio/nova', { as: 'member' });
  const sent: Body[] = [];
  fake.onInvoke(async (_name, options) => {
    const body = options.body as Body;
    sent.push(body);
    if (body.action === 'search') return { data: { results: [DEEZER_RESULT] }, error: null };
    if (body.action !== 'links') return { data: { results: [] }, error: null };
    const result = links(body);
    return result instanceof Error ? { data: null, error: result } : { data: result, error: null };
  });
  await findHeading('Nova música');
  await screen.findByLabelText('Título');
  const asked = () => sent.filter((b) => b.action === 'links');
  const title = (text: string) =>
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: text } });
  return { ...utils, sent, asked, title };
}

const region = () => screen.getByRole('region', { name: 'Sugestões do YouTube' });
const ask = (user: { click: (el: Element) => Promise<void> }) =>
  user.click(within(region()).getByRole('button', { name: 'Sugerir links do YouTube' }));
const cards = () =>
  within(screen.getByRole('list', { name: 'Vídeos sugeridos' })).getAllByRole('listitem');
const addedLinks = () =>
  within(screen.getByRole('region', { name: 'Onde ouvir' }))
    .queryAllByRole('button', { name: /^Remover link/ })
    .map((b) => b.textContent!.replace(/^Remover link do [^:]+: /, ''));

describe('sugestões na nova música', () => {
  it('só busca quando a pessoa pede, e só com título', async () => {
    const { user, asked, title } = await openNew();
    const button = within(region()).getByRole('button', {
      name: 'Sugerir links do YouTube',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    title('Luz da Manhã');
    await waitFor(() => expect(button.disabled).toBe(false));
    // Digitar não gasta cota: nada foi pedido até agora.
    expect(asked()).toEqual([]);

    await user.click(button);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(asked()).toEqual([{ action: 'links', title: 'Luz da Manhã', artist: '' }]);
  });

  it('depois de escolher uma música na busca, manda a duração dela; editar o título a tira', async () => {
    const { user, asked, title } = await openNew();
    fireEvent.change(screen.getByLabelText('Digite o nome da música ou cole um link'), {
      target: { value: 'luz da' },
    });
    const list = await screen.findByRole('list', { name: 'Sugestões' }, SLOW);
    await user.click(within(list).getByRole('button', { name: /Luz da Manhã/ }));
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(asked()).toEqual([
      { action: 'links', title: 'Luz da Manhã', artist: 'Banda Exemplo', durationSec: 247 },
    ]);

    title('Luz da Manhã 2');
    await user.click(await within(region()).findByRole('button', { name: 'Buscar de novo' }));
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1]).toEqual({
      action: 'links',
      title: 'Luz da Manhã 2',
      artist: 'Banda Exemplo',
    });
  });

  it('mostra capa, título, canal, duração e o selo só na mais parecida', async () => {
    const { user, title } = await openNew();
    title('Luz da Manhã');
    fireEvent.change(screen.getByLabelText('Artista / autor'), { target: { value: 'Banda' } });
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);

    const [first, second, third] = cards();
    expect(within(first!).getByText('Mais parecida')).toBeTruthy();
    expect(within(first!).getByText('Luz da Manhã 1')).toBeTruthy();
    expect(first!.textContent).toContain('Canal 1 · 04:07');
    expect(within(second!).queryByText('Mais parecida')).toBeNull();
    expect(third!.textContent).toContain('62:05');
    const img = first!.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://i.ytimg.com/vi/video000001/mqdefault.jpg');
    expect(img.getAttribute('alt')).toBe('');
    expect(screen.getAllByText('Mais parecida')).toHaveLength(1);
  });

  it('capa de outro endereço nunca é usada: a capa sai sempre do ID do vídeo', async () => {
    const { user, title } = await openNew(() => ({
      youtube: [video(1, { thumbUrl: 'https://evil.example/x.jpg' })],
    }));
    title('Luz da Manhã');
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(cards()[0]!.querySelector('img')!.getAttribute('src')).toBe(
      'https://i.ytimg.com/vi/video000001/mqdefault.jpg',
    );
  });

  it('nunca adiciona sozinho; "Adicionar" põe o link na lista e marca o vídeo', async () => {
    const { user, title } = await openNew();
    title('Luz da Manhã');
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(addedLinks()).toEqual([]);

    await user.click(within(cards()[1]!).getByRole('button', { name: /^Adicionar:/ }));
    expect(addedLinks()).toEqual([url(2)]);
    const done = within(cards()[1]!).getByRole('button', {
      name: /^Já adicionado:/,
    }) as HTMLButtonElement;
    expect(done.disabled).toBe(true);
    expect(within(cards()[0]!).getByRole('button', { name: /^Adicionar:/ })).toBeTruthy();

    // Vai junto com a música, pelo mesmo caminho dos outros links.
    await user.click(screen.getByRole('button', { name: 'Salvar música' }));
    await waitFor(() => expect(fake.calls.some((c) => c.name === CREATE)).toBe(true));
    expect(fake.calls.find((c) => c.name === CREATE)!.ops[0]!.args[0]).toMatchObject({
      p_links: [url(2)],
    });
  });

  it('vídeo que já está na lista (mesmo em outro formato de link) vem desativado', async () => {
    const { user, title } = await openNew();
    title('Luz da Manhã');
    fireEvent.change(screen.getByLabelText('Adicionar link'), {
      target: { value: 'https://youtu.be/video000002' },
    });
    fireEvent.keyDown(screen.getByLabelText('Adicionar link'), { key: 'Enter' });
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    const done = within(cards()[1]!).getByRole('button', { name: /^Já adicionado:/ });
    expect((done as HTMLButtonElement).disabled).toBe(true);
  });

  it('com 5 links, os botões ficam desativados e avisa o máximo', async () => {
    const { user, title } = await openNew();
    title('Luz da Manhã');
    for (let n = 10; n < 15; n++) {
      fireEvent.change(screen.getByLabelText('Adicionar link'), {
        target: { value: `https://exemplo.com/audio${n}` },
      });
      fireEvent.keyDown(screen.getByLabelText('Adicionar link'), { key: 'Enter' });
    }
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    for (const card of cards()) {
      expect((within(card).getByRole('button') as HTMLButtonElement).disabled).toBe(true);
    }
    expect(within(region()).getByText(/remova um para adicionar outro/)).toBeTruthy();
    expect(addedLinks()).toHaveLength(5);
  });

  it('mostra "Buscando…" enquanto espera', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const pending = new Promise((resolve) => (finish = resolve));
    const { user, title } = await openNew(() => pending as never);
    title('Luz da Manhã');
    await ask(user);
    expect((await within(region()).findByRole('status')).textContent).toBe('Buscando sugestões…');
    finish({ youtube: THREE });
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(within(region()).queryByText('Buscando sugestões…')).toBeNull();
  });

  it.each([
    ['sem resultado', { youtube: [] }, /Nenhuma sugestão encontrada/],
    ['chave não criada', { youtube: null, reason: 'not_configured' }, /ainda não foram ativadas/],
    ['limite do dia', { youtube: null, reason: 'quota' }, /limite de sugestões de hoje acabou/],
  ])('%s: explica e não mostra cartões', async (_name, answer, message) => {
    const { user, title } = await openNew(() => answer);
    title('Luz da Manhã');
    await ask(user);
    expect((await within(region()).findByRole('status', {}, SLOW)).textContent).toMatch(message);
    expect(screen.queryByRole('list', { name: 'Vídeos sugeridos' })).toBeNull();
    // Os botões de busca continuam lá.
    expect(screen.getByRole('link', { name: /^Procurar no YouTube/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Procurar no Spotify/ })).toBeTruthy();
  });

  it.each([
    ['erro do servidor', () => functionError(502, { error: 'A busca está indisponível agora.' })],
    ['resposta fora do formato', () => ({ youtube: 'x' })],
    ['vídeo malformado', () => ({ youtube: [{ videoId: 'curto' }] })],
  ])('%s: avisa e deixa tentar de novo', async (_name, answer) => {
    let calls = 0;
    const { user, title } = await openNew(() => {
      calls += 1;
      return calls === 1 ? answer() : { youtube: THREE };
    });
    title('Luz da Manhã');
    await ask(user);
    expect((await within(region()).findByRole('alert', {}, SLOW)).textContent).toBe(
      'Busca indisponível agora. Preencha manualmente.',
    );
    await user.click(within(region()).getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(calls).toBe(2);
  });

  it('mudar o título não busca de novo sozinho; o botão oferece buscar de novo', async () => {
    const { user, asked, title } = await openNew();
    title('Luz da Manhã');
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(within(region()).queryByRole('button', { name: /Buscar de novo/ })).toBeNull();

    title('Outra Música');
    const again = await within(region()).findByRole('button', { name: 'Buscar de novo' });
    expect(asked()).toHaveLength(1);
    await user.click(again);
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1]!.title).toBe('Outra Música');
  });

  it('o Spotify é só um atalho: abre a busca em outra aba, sem chamar a função', async () => {
    const { title, sent } = await openNew();
    title('Pão & Vida');
    fireEvent.change(screen.getByLabelText('Artista / autor'), { target: { value: 'João' } });
    const spotify = screen.getByRole('link', { name: /^Procurar no Spotify/ });
    expect(spotify.getAttribute('href')).toBe(
      'https://open.spotify.com/search/P%C3%A3o%20%26%20Vida%20Jo%C3%A3o',
    );
    expect(spotify.getAttribute('target')).toBe('_blank');
    expect(spotify.getAttribute('rel')).toBe('noopener noreferrer');
    expect(sent.filter((b) => b.action === 'links')).toEqual([]);
  });
});

describe('sugestões na página da música', () => {
  const stored = [
    { id: 'l1', song_id: SONG_ID, platform: 'youtube', url: url(1), position: 0, created_at: '1' },
  ];

  async function openSong() {
    const utils = renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      as: 'admin',
      setup: (s) => {
        s.tables!.songs!.find((row) => row.id === SONG_ID)!.song_links = stored;
        s.tables!.song_links = [...stored];
      },
    });
    const sent: Body[] = [];
    fake.onInvoke(async (_name, options) => {
      sent.push(options.body as Body);
      return { data: { youtube: THREE }, error: null };
    });
    await findHeading('Grande é o Senhor');
    return { ...utils, sent };
  }

  it('busca com o título e o artista da música; adicionar grava em song_links', async () => {
    const { user, sent } = await openSong();
    await user.click(screen.getByText(/^Links de onde ouvir/));
    await ask(user);
    await screen.findByRole('list', { name: 'Vídeos sugeridos' }, SLOW);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ action: 'links', title: 'Grande é o Senhor' });

    // O que já está nos links vem marcado; o resto, não.
    expect(within(cards()[0]!).getByRole('button', { name: /^Já adicionado:/ })).toBeTruthy();
    await user.click(within(cards()[1]!).getByRole('button', { name: /^Adicionar:/ }));
    await waitFor(() =>
      expect(
        fake.calls
          .filter((c) => c.name === 'song_links')
          .flatMap((c) => c.ops)
          .find((o) => o.method === 'insert')?.args[0],
      ).toEqual({ song_id: SONG_ID, url: url(2), position: 1 }),
    );
  });

  it('só quem pode editar os links vê as sugestões', async () => {
    renderApp(`/repertorio/${SONG_ID}?aba=ouvir`, {
      as: 'member',
      setup: (s) => {
        s.rpc!.my_permissions = [];
      },
    });
    await findHeading('Grande é o Senhor');
    expect(screen.queryByRole('region', { name: 'Sugestões do YouTube' })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Procurar no Spotify/ })).toBeNull();
  });
});
