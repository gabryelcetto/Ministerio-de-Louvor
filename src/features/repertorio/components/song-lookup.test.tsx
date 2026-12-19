// @vitest-environment happy-dom
// "Nova música" com a busca no YouTube ou link colado. Nenhuma letra real: só texto inventado.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake, functionError } from '@/test/fake-supabase';
import { SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';
import { lookupErrorMessage, pastedLink, songLength } from '../song-lookup';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const SEARCH_LABEL = 'Nome da música ou link do YouTube';
const LYRICS_LABEL = 'Letra';
const CHORDS_LABEL = 'Cifra (acordes)';
const CREATE = 'create_song_with_links';
const UNAVAILABLE = 'Busca indisponível agora. Preencha manualmente.';
const LYRICS = 'Primeiro verso inventado\nSegundo verso inventado';
const SLOW = { timeout: 4000 };
const VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk';

const video = {
  videoId: 'abcdefghijk',
  title: 'Banda Exemplo - Luz da Manhã (Clipe Oficial)',
  channel: 'Banda Exemplo',
  durationSec: 247,
  thumbUrl: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg',
  bestMatch: false,
};

type Body = { action: string; q?: string; url?: string };

/** Abre a tela com a função de busca de mentira. */
async function open(
  answers: Partial<Record<string, (body: Body) => unknown>> = {},
  { saved = true } = {},
) {
  const utils = renderApp('/repertorio/nova', {
    as: 'member',
    setup: (s) => {
      const songs = s.rpc!.search_songs as { title: string }[];
      // Como no banco: só o que contém o texto.
      s.rpc!.search_songs = ({ q }: { q?: unknown }) => ({
        data: saved
          ? songs.filter((song) => song.title.toLowerCase().includes(String(q).toLowerCase()))
          : [],
        error: null,
      });
    },
  });
  const sent: Body[] = [];
  const defaults: Record<string, (body: Body) => unknown> = {
    videos: () => ({ youtube: [video] }),
    link: () => ({ titleGuess: 'Grande é o Senhor', artistGuess: 'Banda Exemplo' }),
    lyrics: () => ({ found: true, lyrics: LYRICS }),
  };
  fake.onInvoke(async (name, options) => {
    expect(name).toBe('song-lookup');
    const body = options.body as Body;
    sent.push(body);
    const result = (answers[body.action] ?? defaults[body.action]!)(body);
    return result instanceof Error ? { data: null, error: result } : { data: result, error: null };
  });
  await findHeading('Nova música');
  await screen.findByLabelText('Título');
  const box = screen.getByLabelText(SEARCH_LABEL);
  const type = (value: string) => fireEvent.change(box, { target: { value } });
  const search = async (value: string) => {
    type(value);
    fireEvent.keyDown(box, { key: 'Enter' });
  };
  return { ...utils, sent, box, type, search };
}

const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
const type = (label: string, text: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
/** Colar de verdade: o evento de colar e depois a mudança do campo. */
const paste = (label: string, text: string) => {
  // `false` = o app tratou a colagem (converteu); senão o navegador insere o texto.
  const native = fireEvent.paste(screen.getByLabelText(label), {
    clipboardData: { getData: () => text },
  });
  if (native) type(label, text);
};
const saved = () => fake.calls.find((c) => c.name === CREATE)?.ops[0]!.args[0];
const save = (user: Awaited<ReturnType<typeof open>>['user']) =>
  user.click(screen.getByRole('button', { name: 'Salvar música' }));

async function chooseVideo(user: Awaited<ReturnType<typeof open>>['user']) {
  const list = await screen.findByRole('list', { name: 'Vídeos encontrados' }, SLOW);
  await user.click(within(list).getByRole('button', { name: /Luz da Manhã/ }));
}

describe('nova música: busca no YouTube', () => {
  it('mostra o que já está no repertório; o YouTube só é consultado ao tocar em Buscar', async () => {
    const { user, sent } = await open();
    await user.type(screen.getByLabelText(SEARCH_LABEL), 'grande');

    const savedList = await screen.findByRole('list', { name: 'Já no repertório' }, SLOW);
    const link = within(savedList).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/repertorio/${SONG_ID}`);
    expect(sent).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    const list = await screen.findByRole('list', { name: 'Vídeos encontrados' }, SLOW);
    expect(list.textContent).toContain('04:07 · Banda Exemplo');
    expect(within(list).getByRole('link').getAttribute('href')).toBe(VIDEO);
    expect(sent).toEqual([{ action: 'videos', q: 'grande' }]);
    expect(value('Título')).toBe('');
    // O Spotify e o "cadastrar manualmente" saíram.
    expect(screen.queryByRole('link', { name: /Spotify/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /cadastrar manualmente/i })).toBeNull();
    expect(screen.queryByText('Onde ouvir')).toBeNull();
  });

  it('menos de 3 letras não busca; sem resultado avisa', async () => {
    const { type, search, sent } = await open(
      { videos: () => ({ youtube: [] }) },
      { saved: false },
    );
    type('lu');
    expect(screen.getByRole('button', { name: 'Buscar' })).toHaveProperty('disabled', true);
    expect(await screen.findByText('Digite pelo menos 3 letras.', {}, SLOW)).toBeTruthy();
    expect(sent).toEqual([]);
    await search('luz');
    expect(await screen.findByText('Nenhum vídeo encontrado.', {}, SLOW)).toBeTruthy();
  });

  it('abrir a música salva não pede confirmação', async () => {
    const { user, router, type } = await open();
    type('grande');
    const savedList = await screen.findByRole('list', { name: 'Já no repertório' }, SLOW);
    await user.click(within(savedList).getByRole('link'));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG_ID}`));
  });

  it('escolher preenche título, artista e vídeo, sugere a letra e salva só ao confirmar', async () => {
    const { user, search, sent } = await open();
    await search('luz da');
    await chooseVideo(user);

    expect(value('Título')).toBe('Luz da Manhã');
    expect(value('Artista / autor')).toBe('Banda Exemplo');
    expect(screen.getByText('Vídeo escolhido')).toBeTruthy();
    expect(
      await screen.findByRole('heading', { name: 'Letra encontrada — confira antes de usar' }),
    ).toBeTruthy();
    // A duração do vídeo não vai para a busca de letra (o clipe costuma ser mais longo).
    expect(sent.at(-1)).toEqual({
      action: 'lyrics',
      title: 'Luz da Manhã',
      artist: 'Banda Exemplo',
    });
    expect(value(LYRICS_LABEL)).toBe('');
    expect(saved()).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Usar esta letra' }));
    expect(value(LYRICS_LABEL)).toBe(LYRICS);
    await save(user);
    await waitFor(() => expect(saved()).toMatchObject({ p_links: [VIDEO] }));
  });

  it('letra já preenchida: pede confirmação, e a cifra não muda', async () => {
    const { user, search } = await open();
    type(LYRICS_LABEL, 'meu rascunho');
    type(CHORDS_LABEL, 'G D\nacorde inventado');
    await search('luz da');
    await chooseVideo(user);

    await user.click(await screen.findByRole('button', { name: 'Usar esta letra' }));
    const dialog = () => screen.findByRole('dialog', { name: 'Substituir a letra?' });
    await user.click(within(await dialog()).getByRole('button', { name: 'Manter o que está' }));
    expect(value(LYRICS_LABEL)).toBe('meu rascunho');

    await user.click(screen.getByRole('button', { name: 'Usar esta letra' }));
    await user.click(within(await dialog()).getByRole('button', { name: 'Substituir' }));
    expect(value(LYRICS_LABEL)).toBe(LYRICS);
    expect(value(CHORDS_LABEL)).toBe('G D\nacorde inventado');
  });

  it('"Não usar" e letra não encontrada', async () => {
    const { user, search } = await open();
    await search('luz da');
    await chooseVideo(user);
    await user.click(await screen.findByRole('button', { name: 'Não usar' }));
    expect(screen.getByText('Letra não usada.')).toBeTruthy();
    expect(value(LYRICS_LABEL)).toBe('');
  });

  it('sem letra, explica o que fazer', async () => {
    const { user, search } = await open({ lyrics: () => ({ found: false }) });
    await search('luz da');
    await chooseVideo(user);
    expect(
      await screen.findByText('Não achei a letra. Cole a letra ou a cifra abaixo.'),
    ).toBeTruthy();
  });

  it('Enter busca e não salva a música', async () => {
    const { user, box } = await open();
    await user.type(box, 'luz{Enter}');
    expect(await screen.findByRole('list', { name: 'Vídeos encontrados' }, SLOW)).toBeTruthy();
    expect(screen.queryByText(/Informe o título/)).toBeNull();
  });

  it.each([
    ['not_configured', /ainda não está ativada/],
    ['quota', /limite de buscas de hoje acabou/],
  ])('%s: explica e deixa o caminho do YouTube + colar o link', async (reason, message) => {
    const { search } = await open({ videos: () => ({ youtube: null, reason }) });
    await search('Pão & Vida');
    expect(await screen.findByText(message, {}, SLOW)).toBeTruthy();
    const link = screen.getByRole('link', { name: /^Procurar no YouTube/ });
    expect(link.getAttribute('href')).toBe(
      'https://www.youtube.com/results?search_query=P%C3%A3o%20%26%20Vida',
    );
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('nova música: link colado', () => {
  const url = 'https://youtu.be/abcdefghijk';

  it('guarda o vídeo, lê o nome e preenche título e artista', async () => {
    const { user, type, sent } = await open();
    type(url);
    await waitFor(() => expect(value('Título')).toBe('Grande é o Senhor'), SLOW);
    expect(value('Artista / autor')).toBe('Banda Exemplo');
    expect(sent).toEqual([{ action: 'link', url }]);
    await save(user);
    await waitFor(() => expect(saved()).toMatchObject({ p_links: [url] }));
  });

  it('não troca o título já digitado; "Tirar vídeo" remove', async () => {
    const { user, type: search } = await open();
    type('Título', 'Meu título');
    search(url);
    expect(await screen.findByText('Vídeo guardado. Confira o título abaixo.', {}, SLOW));
    expect(value('Título')).toBe('Meu título');
    await user.click(screen.getByRole('button', { name: 'Tirar vídeo' }));
    await save(user);
    await waitFor(() => expect(saved()).toMatchObject({ p_links: [] }));
  });

  it('link que não dá para ler: guarda o vídeo e pede o título', async () => {
    const { type } = await open({ link: () => ({ unreadable: true }) });
    type(url);
    expect(
      await screen.findByText('Não consegui ler esse vídeo. Escreva o título abaixo.', {}, SLOW),
    ).toBeTruthy();
    expect(screen.getByText('Vídeo escolhido')).toBeTruthy();
  });

  it('link que não é do YouTube é recusado, sem consultar o servidor', async () => {
    const { type, sent } = await open();
    type('https://open.spotify.com/track/abc');
    expect(
      await screen.findByText('Esse link não é do YouTube. Digite o nome da música.', {}, SLOW),
    ).toBeTruthy();
    expect(screen.queryByText('Vídeo escolhido')).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('nova música: letra e cifra separadas', () => {
  const SHEET = 'G          D\nPalavra inventada';
  const submit = async (utils: Awaited<ReturnType<typeof open>>) => {
    type('Título', 'Hino de teste');
    await save(utils.user);
    await waitFor(() => expect(saved()).toBeDefined());
    return saved() as { p_lyrics: string; p_chords: string };
  };

  it('colar na cifra preenche a letra vazia, sem acordes', async () => {
    await open();
    paste(CHORDS_LABEL, SHEET);
    expect(value(LYRICS_LABEL)).toBe('Palavra inventada');
    expect(value(CHORDS_LABEL)).toBe('[G]Palavra inv[D]entada');
  });

  it('digitar na cifra preenche a letra vazia só ao sair do campo', async () => {
    await open();
    type(CHORDS_LABEL, SHEET);
    expect(value(LYRICS_LABEL)).toBe('');
    fireEvent.blur(screen.getByLabelText(CHORDS_LABEL));
    expect(value(LYRICS_LABEL)).toBe('Palavra inventada');
  });

  it('nunca sobrescreve uma letra já preenchida', async () => {
    await open();
    type(LYRICS_LABEL, 'minha letra');
    paste(CHORDS_LABEL, SHEET);
    fireEvent.blur(screen.getByLabelText(CHORDS_LABEL));
    expect(value(LYRICS_LABEL)).toBe('minha letra');
    expect(screen.queryByRole('button', { name: /Usar a letra como base/ })).toBeNull();
  });

  it('"Usar a letra como base da cifra" só com a cifra vazia', async () => {
    const { user } = await open();
    const button = () => screen.queryByRole('button', { name: 'Usar a letra como base da cifra' });
    expect(button()).toBeNull();
    type(LYRICS_LABEL, 'verso inventado');
    await user.click(button()!);
    expect(value(CHORDS_LABEL)).toBe('verso inventado');
    expect(value(LYRICS_LABEL)).toBe('verso inventado');
    expect(button()).toBeNull();
  });

  it('salva só a letra', async () => {
    const utils = await open();
    type(LYRICS_LABEL, 'só a letra');
    expect(await submit(utils)).toMatchObject({ p_lyrics: 'só a letra', p_chords: '' });
  });

  it('salva só a cifra, se a pessoa apagar a letra preenchida', async () => {
    const utils = await open();
    paste(CHORDS_LABEL, SHEET);
    type(LYRICS_LABEL, '');
    const sent = await submit(utils);
    expect(sent.p_lyrics).toBe('');
    expect(sent.p_chords).toContain('[G]');
  });

  it('salva as duas', async () => {
    const utils = await open();
    paste(CHORDS_LABEL, SHEET);
    type(LYRICS_LABEL, 'letra corrigida à mão');
    const sent = await submit(utils);
    expect(sent.p_lyrics).toBe('letra corrigida à mão');
    expect(sent.p_chords).toContain('[G]');
  });
});

describe('nova música: atalhos de busca', () => {
  const link = (name: RegExp) => screen.queryByRole('link', { name }) as HTMLAnchorElement | null;

  it('a cifra: só quando há título, com o texto codificado e em outra aba', async () => {
    await open();
    expect(link(/^Procurar a cifra na internet/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Pão & Vida #1?' } });
    fireEvent.change(screen.getByLabelText('Artista / autor'), { target: { value: 'João' } });
    const anchor = link(/^Procurar a cifra na internet/)!;
    expect(anchor.getAttribute('href')).toBe(
      'https://www.google.com/search?q=cifra+P%C3%A3o%20%26%20Vida%20%231%3F%20Jo%C3%A3o',
    );
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('nova música: busca fora do ar', () => {
  it.each([
    ['função não publicada', () => functionError(404, { code: 'NOT_FOUND' })],
    ['serviço de fora', () => functionError(502, { error: 'A busca está indisponível agora.' })],
    ['sem rede', () => new TypeError('Failed to fetch')],
  ])('%s: avisa e o cadastro só com o título funciona', async (_name, failure) => {
    const { user, router, search } = await open({ videos: failure });
    await search('Canção sem busca');
    expect(await screen.findByText(UNAVAILABLE, {}, SLOW)).toBeTruthy();
    type('Título', 'Canção sem busca');
    await save(user);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/repertorio\/b/));
    expect(saved()).toMatchObject({ p_title: 'Canção sem busca' });
  });

  it('falha só na letra', async () => {
    const { user, search } = await open({
      lyrics: () => new FunctionsHttpError(new Response('x', { status: 500 })),
    });
    await search('luz da');
    await chooseVideo(user);
    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy();
    expect(value('Título')).toBe('Luz da Manhã');
  });
});

describe('ajudas da busca', () => {
  it('reconhece o link colado', () => {
    expect(pastedLink('Luz da Manhã')).toBeNull();
    expect(pastedLink('youtube é legal')).toBeNull();
    expect(pastedLink('Ouça: https://youtu.be/abc.')).toEqual({
      raw: 'https://youtu.be/abc',
      lookup: 'https://youtu.be/abc',
    });
    expect(pastedLink('http://youtu.be/abc')?.lookup).toBe('https://youtu.be/abc');
    expect(pastedLink('www.youtube.com/watch?v=1')?.lookup).toBe(
      'https://www.youtube.com/watch?v=1',
    );
    expect(pastedLink(' music.youtube.com/watch?v=1 ')?.lookup).toBe(
      'https://music.youtube.com/watch?v=1',
    );
  });

  it('duração e mensagens de erro', () => {
    expect([5, 247, 3600].map(songLength)).toEqual(['00:05', '04:07', '60:00']);
    expect(lookupErrorMessage(new Error('x'))).toBe(UNAVAILABLE);
  });
});
