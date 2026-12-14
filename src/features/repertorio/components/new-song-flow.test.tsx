// @vitest-environment happy-dom
// "Nova música" em 3 blocos e a barra fixa "Salvar música" / "Salvar e adicionar outra".
// Textos inventados.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fake } from '@/test/fake-supabase';
import { SONG2_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const CREATE = 'create_song_with_links';
const SEARCH_LABEL = 'Digite o nome da música ou cole um link';

async function open() {
  const utils = renderApp('/repertorio/nova', { as: 'member' });
  await findHeading('Nova música');
  await screen.findByLabelText('Título');
  return utils;
}
const type = (label: string, text: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const value = (label: string) =>
  (screen.getByLabelText(label) as HTMLInputElement | HTMLTextAreaElement).value;
const creates = () => fake.calls.filter((c) => c.name === CREATE);

describe('nova música: 3 blocos', () => {
  it('"1 Qual música?", "2 Letra e cifra" e "3 Onde ouvir", com "Mais detalhes" recolhido', async () => {
    await open();
    expect(screen.getByRole('region', { name: 'Qual música?' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Letra e cifra' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Onde ouvir' })).toBeTruthy();
    // A busca e o título são do bloco 1; o campo de link, do bloco 3.
    const first = within(screen.getByRole('region', { name: 'Qual música?' }));
    expect(first.getByLabelText(SEARCH_LABEL)).toBeTruthy();
    expect(first.getByLabelText('Título')).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Onde ouvir' })).getByLabelText('Adicionar link'),
    ).toBeTruthy();
    const details = screen.getByText('Mais detalhes').closest('details')!;
    expect(details.open).toBe(false);
  });

  it('Letra | Cifra: troca de aba sem perder o que foi digitado, e marca a aba preenchida', async () => {
    const { user } = await open();
    const tabs = within(screen.getByRole('tablist', { name: 'Letra ou cifra' }));
    expect(tabs.getByRole('tab', { name: 'Letra' }).getAttribute('aria-selected')).toBe('true');
    type('Letra', 'verso inventado');
    await user.click(tabs.getByRole('tab', { name: 'Cifra' }));
    expect(tabs.getByRole('tab', { name: 'Cifra' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: 'Cifra da música' }).hidden).toBe(false);
    // A área da aba fechada continua montada, só escondida.
    expect(
      (screen.getByLabelText('Letra').closest('[role="tabpanel"]') as HTMLElement).hidden,
    ).toBe(true);
    type('Cifra (acordes)', 'G D\nOutro verso inventado');
    await user.click(tabs.getByRole('tab', { name: 'Letra' }));
    expect(value('Letra')).toBe('verso inventado');
    expect(value('Cifra (acordes)')).toContain('Outro verso');
    // Setas trocam de aba.
    tabs.getByRole('tab', { name: 'Letra' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(tabs.getByRole('tab', { name: 'Cifra' }).getAttribute('aria-selected')).toBe('true');
  });

  it('a barra fixa tem as duas ações', async () => {
    await open();
    const bar = screen.getByRole('group', { name: 'Salvar' });
    expect(within(bar).getByRole('button', { name: 'Salvar música' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Salvar e adicionar outra' })).toBeTruthy();
    expect(bar.className).toContain('fixed');
    expect(bar.className).toContain('safe-area-inset-bottom');
  });
});

describe('nova música: salvar e adicionar outra', () => {
  async function fillSong(user: Awaited<ReturnType<typeof open>>['user']) {
    await user.click(screen.getByText('Mais detalhes'));
    type('Título', '  Canção inventada  ');
    type('Artista / autor', 'Banda Exemplo');
    type('Categoria', 'Louvor');
    type('Letra', 'Primeiro verso inventado');
    type('Adicionar link', 'https://youtu.be/abcdefghijk');
    fireEvent.keyDown(screen.getByLabelText('Adicionar link'), { key: 'Enter' });
  }

  it('grava, avisa com link para a música, limpa tudo menos a categoria e foca a busca', async () => {
    const { user, router } = await open();
    await fillSong(user);
    await user.click(screen.getByRole('button', { name: 'Salvar e adicionar outra' }));

    await waitFor(() => expect(creates()).toHaveLength(1));
    expect(creates()[0]!.ops[0]!.args[0]).toMatchObject({
      p_title: 'Canção inventada',
      p_artist: 'Banda Exemplo',
      p_category: 'Louvor',
      p_lyrics: 'Primeiro verso inventado',
      p_links: ['https://youtu.be/abcdefghijk'],
    });

    // Aviso para leitor de tela (região ao vivo) com o link para a música salva.
    const link = await screen.findByRole('link', { name: 'Canção inventada' });
    expect(link.getAttribute('href')).toBe(`/repertorio/${SONG2_ID}`);
    const live = link.closest('[aria-live="polite"]')!;
    expect(live.textContent).toContain('Música salva');

    // Tudo limpo; a categoria continua para a próxima.
    expect(value('Título')).toBe('');
    expect(value('Artista / autor')).toBe('');
    expect(value('Letra')).toBe('');
    expect(value('Cifra (acordes)')).toBe('');
    expect(value('Categoria')).toBe('Louvor');
    expect(
      within(screen.getByRole('region', { name: 'Onde ouvir' })).queryAllByRole('button', {
        name: /^Remover link/,
      }),
    ).toHaveLength(0);
    expect(screen.getByRole('tab', { name: 'Letra' }).getAttribute('aria-selected')).toBe('true');

    // O foco volta para a caixa de busca e a pessoa continua na mesma tela.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(SEARCH_LABEL)));
    expect(router.state.location.pathname).toBe('/repertorio/nova');
  });

  it('o aviso de alterações não salvas não dispara: nem a categoria que ficou conta', async () => {
    const { user, router } = await open();
    await fillSong(user);
    await user.click(screen.getByRole('button', { name: 'Salvar e adicionar outra' }));
    const link = await screen.findByRole('link', { name: 'Canção inventada' });
    expect(value('Categoria')).toBe('Louvor');

    await user.click(link);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG2_ID}`));
    expect(screen.queryByRole('dialog', { name: 'Sair sem salvar?' })).toBeNull();
  });

  it('digitar a próxima música volta a proteger contra sair sem salvar', async () => {
    const { user, router } = await open();
    await fillSong(user);
    await user.click(screen.getByRole('button', { name: 'Salvar e adicionar outra' }));
    await screen.findByRole('link', { name: 'Canção inventada' });
    type('Título', 'Próxima música');
    await router.navigate('/repertorio');
    expect(await screen.findByRole('dialog', { name: 'Sair sem salvar?' })).toBeTruthy();
  });

  it('em caso de erro nada é limpo e dá para tentar de novo', async () => {
    const { user, router } = await open();
    await fillSong(user);
    fake.fail('rpc', CREATE, { code: '42501', message: 'new row violates row-level security' });
    await user.click(screen.getByRole('button', { name: 'Salvar e adicionar outra' }));
    expect(await screen.findByText(/não tem permissão/)).toBeTruthy();
    expect(value('Título')).toBe('  Canção inventada  ');
    expect(value('Letra')).toBe('Primeiro verso inventado');
    expect(value('Categoria')).toBe('Louvor');
    expect(screen.queryByRole('link', { name: 'Canção inventada' })).toBeNull();
    expect(router.state.location.pathname).toBe('/repertorio/nova');
    // A trava do duplo toque foi solta: o botão continua ativo.
    expect(
      (screen.getByRole('button', { name: 'Salvar e adicionar outra' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it('duplo toque grava uma vez só', async () => {
    const { user } = await open();
    type('Título', 'Canção inventada');
    await user.dblClick(screen.getByRole('button', { name: 'Salvar e adicionar outra' }));
    await waitFor(() => expect(creates()).toHaveLength(1));
  });

  it('sem título: pede o título e não grava nem limpa', async () => {
    const { user } = await open();
    type('Letra', 'só um verso');
    await user.click(screen.getByRole('button', { name: 'Salvar e adicionar outra' }));
    expect(await screen.findByText(/Informe o título/)).toBeTruthy();
    expect(creates()).toHaveLength(0);
    expect(value('Letra')).toBe('só um verso');
  });

  it('"Salvar música" continua abrindo a música salva', async () => {
    const { user, router } = await open();
    type('Título', 'Canção inventada');
    await user.click(screen.getByRole('button', { name: 'Salvar música' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG2_ID}`));
    expect(creates()).toHaveLength(1);
  });
});
