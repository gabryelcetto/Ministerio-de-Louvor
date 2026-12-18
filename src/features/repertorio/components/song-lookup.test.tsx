// @vitest-environment happy-dom
// "Nova música" com a busca por nome ou link. Nenhuma letra real: só texto inventado.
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

const SEARCH_LABEL = 'Digite o nome da música ou cole um link';
const LYRICS_LABEL = 'Letra';
const CHORDS_LABEL = 'Cifra (acordes)';
const CREATE = 'create_song_with_links';
const UNAVAILABLE = 'Busca indisponível agora. Preencha manualmente.';
const LYRICS = 'Primeiro verso inventado\nSegundo verso inventado';
const SLOW = { timeout: 4000 };

const suggestion = {
  title: 'Luz da Manhã (Ao Vivo)',
  artist: 'Banda Exemplo',
  album: 'Disco',
  coverUrl: '',
  durationSec: 247,
  deezerId: 123,
  deezerUrl: 'https://www.deezer.com/track/123',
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
    search: () => ({ results: [suggestion] }),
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
  return { ...utils, sent, box, type };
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
/** Endereços em "Onde ouvir". */
const links = () =>
  within(screen.getByRole('region', { name: 'Onde ouvir' }))
    .queryAllByRole('button', { name: /^Remover link/ })
    .map((button) => button.textContent!.replace(/^Remover link do [^:]+: /, ''));
const addLink = (url: string) => {
  type('Adicionar link', url);
  fireEvent.keyDown(screen.getByLabelText('Adicionar link'), { key: 'Enter' });
};
const saved = () => fake.calls.find((c) => c.name === CREATE)?.ops[0]!.args[0];

async function chooseSuggestion(user: Awaited<ReturnType<typeof open>>['user']) {
  const list = await screen.findByRole('list', { name: 'Sugestões' }, SLOW);
  await user.click(within(list).getByRole('button', { name: /Luz da Manhã/ }));
}

describe('nova música: busca por nome', () => {
  it('mostra primeiro o que já está no repertório e depois as sugestões', async () => {
    const { user, sent } = await open();
    await user.type(screen.getByLabelText(SEARCH_LABEL), 'grande');

    const saved = await screen.findByRole('list', { name: 'Já no repertório' }, SLOW);
    const link = within(saved).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/repertorio/${SONG_ID}`);
    expect(link.textContent).toContain('Já está no repertório');
    const list = await screen.findByRole('list', { name: 'Sugestões' }, SLOW);
    expect(list.textContent).toContain('Banda Exemplo');
    expect(list.textContent).toContain('04:07');
    expect(saved.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await screen.findByText('1 já no repertório e 1 sugestão.')).toBeTruthy();
    // O debounce junta a digitação num pedido só.
    expect(sent).toEqual([{ action: 'search', q: 'grande' }]);
    expect(value('Título')).toBe('');
  });

  it('menos de 3 letras não busca; sem resultado avisa', async () => {
    const { type, sent } = await open({ search: () => ({ results: [] }) }, { saved: false });
    type('lu');
    expect(await screen.findByText('Digite pelo menos 3 letras.', {}, SLOW)).toBeTruthy();
    expect(sent).toEqual([]);
    type('luz');
    expect(await screen.findByText('Nenhuma música encontrada.', {}, SLOW)).toBeTruthy();
  });

  it('abrir a música salva não pede confirmação', async () => {
    const { user, router, type } = await open();
    type('grande');
    const saved = await screen.findByRole('list', { name: 'Já no repertório' }, SLOW);
    await user.click(within(saved).getByRole('link'));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG_ID}`));
  });

  it('escolher preenche título e artista, sugere a letra e salva só ao confirmar', async () => {
    const { user, type, sent } = await open();
    type('luz da');
    await chooseSuggestion(user);

    expect(value('Título')).toBe('Luz da Manhã');
    expect(value('Artista / autor')).toBe('Banda Exemplo');
    // Sem link nenhum, entra o da música no Deezer (o player aparece na tela da música).
    expect(links()).toEqual([suggestion.deezerUrl]);
    expect(screen.getByText(/O link do Deezer foi guardado em “Onde ouvir”\./)).toBeTruthy();
    expect(
      await screen.findByRole('heading', { name: 'Letra encontrada — confira antes de usar' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Letra encontrada' }).textContent).toBe(LYRICS);
    expect(sent.at(-1)).toEqual({
      action: 'lyrics',
      title: suggestion.title,
      artist: suggestion.artist,
      durationSec: 247,
    });
    // Nada foi para o campo nem para o banco sem confirmar.
    expect(value(LYRICS_LABEL)).toBe('');

    await user.click(screen.getByRole('button', { name: 'Usar esta letra' }));
    expect(value(LYRICS_LABEL)).toBe(LYRICS);
    expect(value(CHORDS_LABEL)).toBe('');
    expect(screen.queryByRole('button', { name: 'Usar esta letra' })).toBeNull();
    expect(saved()).toBeUndefined();
  });

  it('letra já preenchida: pede confirmação, e a cifra não muda', async () => {
    const { user, type: search } = await open();
    type(LYRICS_LABEL, 'meu rascunho');
    type(CHORDS_LABEL, 'G D\nacorde inventado');
    search('luz da');
    await chooseSuggestion(user);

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
    const { user, type } = await open();
    type('luz da');
    await chooseSuggestion(user);
    await user.click(await screen.findByRole('button', { name: 'Não usar' }));
    expect(screen.getByText('Letra não usada.')).toBeTruthy();
    expect(value(LYRICS_LABEL)).toBe('');
  });

  it('sem letra, explica o que fazer', async () => {
    const { user, type } = await open({ lyrics: () => ({ found: false }) });
    type('luz da');
    await chooseSuggestion(user);
    expect(
      await screen.findByText('Não achei a letra. Cole a letra ou a cifra abaixo.'),
    ).toBeTruthy();
  });

  it('"cadastrar manualmente" leva o que foi digitado para o título', async () => {
    const { user, type } = await open({ search: () => ({ results: [] }) });
    type('Canção nova da igreja');
    await user.click(screen.getByRole('button', { name: 'Não achei, cadastrar manualmente' }));
    expect(value('Título')).toBe('Canção nova da igreja');
    expect(document.activeElement).toBe(screen.getByLabelText('Título'));
  });

  it('Enter na busca não salva a música', async () => {
    const { user, box } = await open();
    await user.type(box, 'luz{Enter}');
    expect(await screen.findByRole('list', { name: 'Sugestões' }, SLOW)).toBeTruthy();
    expect(screen.queryByText(/Informe o título/)).toBeNull();
  });
});

describe('nova música: link colado', () => {
  const url = 'https://youtu.be/abcdefghijk';

  it('descobre o nome, busca por ele e guarda o link', async () => {
    const { type, sent } = await open();
    type(url);
    expect(await screen.findByRole('list', { name: 'Sugestões' }, SLOW)).toBeTruthy();
    expect(sent).toEqual([
      { action: 'link', url },
      { action: 'search', q: 'Grande é o Senhor Banda Exemplo' },
    ]);
    // A música salva é procurada só pelo título.
    expect(screen.getByRole('list', { name: 'Já no repertório' })).toBeTruthy();
    expect(links()).toEqual([url]);
    type('');
    expect(links()).toEqual([]);
  });

  it('nada com título + artista: tenta só o título', async () => {
    const { type, sent } = await open({
      search: ({ q }) => ({ results: q === 'Grande é o Senhor' ? [suggestion] : [] }),
    });
    type(url);
    expect(await screen.findByRole('list', { name: 'Sugestões' }, SLOW)).toBeTruthy();
    expect(sent.map((b) => b.q).slice(1)).toEqual([
      'Grande é o Senhor Banda Exemplo',
      'Grande é o Senhor',
    ]);
  });

  it('não mexe nos links que a pessoa adicionou', async () => {
    const { type: search } = await open();
    addLink('https://meu.exemplo/audio');
    search(url);
    expect(links()).toEqual(['https://meu.exemplo/audio', url]);
    search('');
    expect(links()).toEqual(['https://meu.exemplo/audio']);
  });

  it('link que não dá para ler: guarda o link e pede o nome', async () => {
    const { type } = await open({ link: () => ({ unreadable: true }) });
    type(url);
    expect(
      await screen.findByText('Não consegui ler esse link. Digite o nome da música.', {}, SLOW),
    ).toBeTruthy();
    expect(links()).toEqual([url]);
  });

  it('site não aceito: mostra a mensagem do servidor', async () => {
    const { type } = await open({
      link: () => functionError(400, { error: 'Esse link não é aceito.' }),
    });
    type('https://exemplo.com/musica');
    expect(await screen.findByText('Esse link não é aceito.', {}, SLOW)).toBeTruthy();
  });
});

describe('nova música: onde ouvir', () => {
  const pasted = 'https://youtu.be/abcdefghijk';

  async function choose(utils: Awaited<ReturnType<typeof open>>, text = 'luz da') {
    utils.type(text);
    await chooseSuggestion(utils.user);
  }
  const save = (utils: Awaited<ReturnType<typeof open>>) =>
    utils.user.click(screen.getByRole('button', { name: 'Salvar música' }));

  it('com link colado ou adicionado, o do Deezer não entra', async () => {
    const utils = await open();
    await choose(utils, pasted);
    expect(value('Título')).toBe('Luz da Manhã');
    expect(links()).toEqual([pasted]);
    expect(screen.queryByText(/O link do Deezer foi guardado/)).toBeNull();

    utils.type('');
    addLink('https://meu.exemplo/audio');
    await choose(utils);
    expect(links()).toEqual(['https://meu.exemplo/audio']);
  });

  it('busca nova desfaz o link da sugestão; colar um link o substitui', async () => {
    const utils = await open();
    await choose(utils);
    utils.type('outra');
    expect(links()).toEqual([]);
    await choose(utils);
    expect(links()).toEqual([suggestion.deezerUrl]);
    utils.type(pasted);
    expect(links()).toEqual([pasted]);
  });

  it('"cadastrar manualmente" desfaz o link da sugestão', async () => {
    const utils = await open();
    await choose(utils);
    await utils.user.click(
      screen.getByRole('button', { name: 'Não achei, cadastrar manualmente' }),
    );
    expect(links()).toEqual([]);
  });

  it('adiciona, mostra a plataforma, recusa o inválido e o repetido, remove e para em 5', async () => {
    await open();
    const section = within(screen.getByRole('region', { name: 'Onde ouvir' }));
    addLink('exemplo.org/sem-protocolo');
    expect(section.getByRole('alert').textContent).toBe('Use um link começando com https://');
    addLink(pasted);
    addLink(pasted);
    expect(section.getByRole('alert').textContent).toBe('Esse link já está na lista.');
    addLink('https://open.spotify.com/track/abc');
    addLink('https://exemplo.org/1');
    const list = section.getByRole('list', { name: 'Links da música' });
    expect(list.textContent).toContain('YouTube');
    expect(list.textContent).toContain('Spotify');
    expect(list.textContent).toContain('Outro');
    addLink('https://exemplo.org/2');
    addLink('https://exemplo.org/3');
    expect(links()).toHaveLength(5);
    expect(section.queryByLabelText('Adicionar link')).toBeNull();
    expect(section.getByText('Máximo de 5 links por música.')).toBeTruthy();
    fireEvent.click(section.getByRole('button', { name: `Remover link do YouTube: ${pasted}` }));
    expect(links()).not.toContain(pasted);
  });

  it('salva os links na ordem, inclusive o digitado e não adicionado', async () => {
    const utils = await open();
    await choose(utils);
    addLink(pasted);
    type('Adicionar link', ' https://exemplo.org/pendente ');
    await save(utils);
    await waitFor(() =>
      expect(saved()).toMatchObject({
        p_links: [suggestion.deezerUrl, pasted, 'https://exemplo.org/pendente'],
      }),
    );
  });

  it('função ainda sem deezerUrl: preenche o resto e não adiciona link', async () => {
    const old = { ...suggestion, deezerId: undefined, deezerUrl: undefined };
    const utils = await open({ search: () => ({ results: [old] }) });
    await choose(utils);
    expect(value('Título')).toBe('Luz da Manhã');
    expect(links()).toEqual([]);
  });
});

describe('nova música: letra e cifra separadas', () => {
  const SHEET = 'G          D\nPalavra inventada';
  const save = async (utils: Awaited<ReturnType<typeof open>>) => {
    type('Título', 'Hino de teste');
    await utils.user.click(screen.getByRole('button', { name: 'Salvar música' }));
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
    expect(await save(utils)).toMatchObject({ p_lyrics: 'só a letra', p_chords: '' });
  });

  it('salva só a cifra, se a pessoa apagar a letra preenchida', async () => {
    const utils = await open();
    paste(CHORDS_LABEL, SHEET);
    type(LYRICS_LABEL, '');
    const sent = await save(utils);
    expect(sent.p_lyrics).toBe('');
    expect(sent.p_chords).toContain('[G]');
  });

  it('salva as duas', async () => {
    const utils = await open();
    paste(CHORDS_LABEL, SHEET);
    type(LYRICS_LABEL, 'letra corrigida à mão');
    const sent = await save(utils);
    expect(sent.p_lyrics).toBe('letra corrigida à mão');
    expect(sent.p_chords).toContain('[G]');
  });
});

describe('nova música: atalhos de busca', () => {
  const link = (name: RegExp) => screen.queryByRole('link', { name }) as HTMLAnchorElement | null;
  const YOUTUBE = /^Procurar no YouTube/;
  const SPOTIFY = /^Procurar no Spotify/;
  const CHORDS = /^Procurar a cifra na internet/;

  it('só aparecem quando há o que procurar, com o texto codificado e em outra aba', async () => {
    const { type } = await open({ search: () => ({ results: [] }) });
    expect(link(YOUTUBE)).toBeNull();
    expect(link(SPOTIFY)).toBeNull();
    expect(link(CHORDS)).toBeNull();

    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Pão & Vida #1?' } });
    fireEvent.change(screen.getByLabelText('Artista / autor'), { target: { value: 'João' } });
    const encoded = 'P%C3%A3o%20%26%20Vida%20%231%3F%20Jo%C3%A3o';
    expect(link(YOUTUBE)!.getAttribute('href')).toBe(
      `https://www.youtube.com/results?search_query=${encoded}`,
    );
    expect(link(CHORDS)!.getAttribute('href')).toBe(
      `https://www.google.com/search?q=cifra+${encoded}`,
    );
    expect(link(SPOTIFY)!.getAttribute('href')).toBe(`https://open.spotify.com/search/${encoded}`);
    for (const anchor of [link(YOUTUBE)!, link(SPOTIFY)!, link(CHORDS)!]) {
      expect(anchor.getAttribute('target')).toBe('_blank');
      expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(
      screen.getByText(/Copie o link do vídeo ou da música e cole no campo de link/),
    ).toBeTruthy();
    expect(screen.getByText('Copie a cifra e cole no campo “Cifra (acordes)”.')).toBeTruthy();

    // O que está sendo buscado na caixa vale mais que o formulário, no atalho do vídeo.
    type('outra busca');
    await waitFor(
      () => expect(link(YOUTUBE)!.getAttribute('href')).toContain('=outra%20busca'),
      SLOW,
    );
  });

  it('depois de escolher, procuram a música escolhida', async () => {
    const { user, type } = await open();
    type('luz da');
    await chooseSuggestion(user);
    const query = 'Luz%20da%20Manh%C3%A3%20Banda%20Exemplo';
    expect(link(YOUTUBE)!.getAttribute('href')).toContain(`=${query}`);
    expect(link(CHORDS)!.getAttribute('href')).toContain(`=cifra+${query}`);
  });
});

describe('nova música: busca fora do ar', () => {
  it.each([
    ['função não publicada', () => functionError(404, { code: 'NOT_FOUND' })],
    ['serviço de fora', () => functionError(502, { error: 'A busca está indisponível agora.' })],
    ['sem rede', () => new TypeError('Failed to fetch')],
  ])('%s: avisa e o cadastro manual funciona', async (_name, failure) => {
    const { user, router, type } = await open({ search: failure });
    type('Canção sem busca');
    expect(await screen.findByText(UNAVAILABLE, {}, SLOW)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Não achei, cadastrar manualmente' }));
    await user.click(screen.getByRole('button', { name: 'Salvar música' }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/repertorio\/b/));
    expect(saved()).toMatchObject({
      p_title: 'Canção sem busca',
    });
  });

  it('falha só na letra', async () => {
    const { user, type } = await open({
      lyrics: () => new FunctionsHttpError(new Response('x', { status: 500 })),
    });
    type('luz da');
    await chooseSuggestion(user);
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
