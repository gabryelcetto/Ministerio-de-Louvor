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
const SHEET_LABEL = 'Cole a cifra ou a letra';
const UNAVAILABLE = 'Busca indisponível agora. Preencha manualmente.';
const LYRICS = 'Primeiro verso inventado\nSegundo verso inventado';
const SLOW = { timeout: 4000 };

const suggestion = {
  title: 'Luz da Manhã (Ao Vivo)',
  artist: 'Banda Exemplo',
  album: 'Disco',
  coverUrl: '',
  durationSec: 247,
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
    expect(value('Link de áudio ou vídeo')).toBe('');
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
    expect(value(SHEET_LABEL)).toBe('');

    await user.click(screen.getByRole('button', { name: 'Usar esta letra' }));
    expect(value(SHEET_LABEL)).toBe(LYRICS);
    expect(screen.queryByRole('button', { name: 'Usar esta letra' })).toBeNull();
    expect(fake.calls.some((c) => c.name === 'create_song')).toBe(false);
  });

  it('campo já preenchido: pede confirmação para substituir', async () => {
    const { user, type } = await open();
    fireEvent.change(screen.getByLabelText(SHEET_LABEL), { target: { value: 'meu rascunho' } });
    type('luz da');
    await chooseSuggestion(user);

    await user.click(await screen.findByRole('button', { name: 'Usar esta letra' }));
    const dialog = () => screen.findByRole('dialog', { name: 'Substituir o que está no campo?' });
    await user.click(within(await dialog()).getByRole('button', { name: 'Manter o que está' }));
    expect(value(SHEET_LABEL)).toBe('meu rascunho');

    await user.click(screen.getByRole('button', { name: 'Usar esta letra' }));
    await user.click(within(await dialog()).getByRole('button', { name: 'Substituir' }));
    expect(value(SHEET_LABEL)).toBe(LYRICS);
  });

  it('"Não usar" e letra não encontrada', async () => {
    const { user, type } = await open();
    type('luz da');
    await chooseSuggestion(user);
    await user.click(await screen.findByRole('button', { name: 'Não usar' }));
    expect(screen.getByText('Letra não usada.')).toBeTruthy();
    expect(value(SHEET_LABEL)).toBe('');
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
    expect(value('Link de áudio ou vídeo')).toBe(url);
    type('');
    expect(value('Link de áudio ou vídeo')).toBe('');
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

  it('não troca um link que a pessoa escreveu no campo', async () => {
    const { type } = await open();
    fireEvent.change(screen.getByLabelText('Link de áudio ou vídeo'), {
      target: { value: 'https://meu.exemplo/audio' },
    });
    type(url);
    type('');
    expect(value('Link de áudio ou vídeo')).toBe('https://meu.exemplo/audio');
  });

  it('link que não dá para ler: guarda o link e pede o nome', async () => {
    const { type } = await open({ link: () => ({ unreadable: true }) });
    type(url);
    expect(
      await screen.findByText('Não consegui ler esse link. Digite o nome da música.', {}, SLOW),
    ).toBeTruthy();
    expect(value('Link de áudio ou vídeo')).toBe(url);
  });

  it('site não aceito: mostra a mensagem do servidor', async () => {
    const { type } = await open({
      link: () => functionError(400, { error: 'Esse link não é aceito.' }),
    });
    type('https://exemplo.com/musica');
    expect(await screen.findByText('Esse link não é aceito.', {}, SLOW)).toBeTruthy();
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
    expect(fake.calls.find((c) => c.name === 'create_song')!.ops[0]!.args[0]).toMatchObject({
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
