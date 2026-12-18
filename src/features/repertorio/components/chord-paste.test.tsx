// @vitest-environment happy-dom
// Colar cifra (campo e botão), busca do Cifra Club e rascunho da Nova música. Textos inventados.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SONG2_ID, SONG_ID } from '@/test/fixtures';
import { findHeading, renderApp } from '@/test/render-app';
import { cifraClubSearchUrl } from '../song-lookup';
import { NO_CHORDS, PASTE_BY_HAND } from '../chord-paste-texts';

vi.mock('@/services/supabase', async () => ({
  supabase: (await import('@/test/fake-supabase')).fake.client,
}));

const DRAFT_KEY = 'louvor:rascunho-nova-musica';
const SHEET = 'G       D\nUm verso inventado';
const CONVERTED = '[G]Um verso[D] inventado';
const NOTICE = 'Convertemos a cifra colada.';

async function openNew() {
  const utils = renderApp('/repertorio/nova', { as: 'member' });
  await findHeading('Nova música');
  await screen.findByLabelText('Título');
  return utils;
}
const field = (label: string) => screen.getByLabelText<HTMLTextAreaElement>(label);
const type = (label: string, text: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const paste = (target: HTMLElement, text: string) =>
  fireEvent.paste(target, { clipboardData: { getData: () => text } });
// Depois de abrir a tela: o user-event põe a própria área de transferência no navigator.
function clipboard(readText: (() => Promise<string>) | null) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: readText ? { readText } : undefined,
  });
}
const pasteButton = () => screen.getByRole('button', { name: 'Colar cifra copiada' });
// O campo fica na aba Cifra, que começa escondida.
const openChordsTab = () => fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }));

describe('cifraClubSearchUrl', () => {
  const query = (url: string) => new URL(url).searchParams.get('q');

  it('apara, junta título e artista e codifica acentos, espaços e aspas', () => {
    expect(cifraClubSearchUrl('  Canção "Nova" & fé  ', ' Banda Exemplo ')).toBe(
      `https://www.cifraclub.com.br/?q=${encodeURIComponent('Canção "Nova" & fé Banda Exemplo')}`,
    );
    expect(query(cifraClubSearchUrl('Só título'))).toBe('Só título');
  });

  it('corta em 120 caracteres sem partir um emoji ao meio', () => {
    expect(query(cifraClubSearchUrl('a'.repeat(300), 'b'))).toHaveLength(120);
    expect(Array.from(query(cifraClubSearchUrl('🎵'.repeat(200)))!)).toHaveLength(120);
  });
});

describe('colar no campo de cifra', () => {
  it('converte na hora, preenche a letra vazia e desfaz', async () => {
    await openNew();
    openChordsTab();
    paste(field('Cifra (acordes)'), SHEET);
    expect(field('Cifra (acordes)').value).toBe(CONVERTED);
    expect(field('Letra').value).toBe('Um verso inventado');
    expect(screen.getByText(NOTICE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(field('Cifra (acordes)').value).toBe(SHEET);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('ChordPro e letra ficam por conta do navegador', async () => {
    await openNew();
    for (const text of ['[G]Já em [D]ChordPro', 'só uma letra']) {
      // `true` = ninguém chamou preventDefault.
      expect(paste(field('Cifra (acordes)'), text)).toBe(true);
    }
    expect(field('Cifra (acordes)').value).toBe('');
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('o campo aceita o teclado do iPhone sem zoom nem correção', async () => {
    await openNew();
    const chords = field('Cifra (acordes)');
    expect(chords.className).toContain('text-base');
    expect(chords.className).toContain('md:text-sm');
    for (const name of ['autocapitalize', 'autocorrect', 'autocomplete']) {
      expect(chords.getAttribute(name)).toBe('off');
    }
    expect(chords.getAttribute('spellcheck')).toBe('false');
  });

  it('no editor de cifra: converte o que foi colado sobre o trecho selecionado', async () => {
    const { user } = renderApp(`/repertorio/${SONG_ID}`, { as: 'admin' });
    await findHeading('Grande é o Senhor');
    await user.click(await screen.findByRole('button', { name: 'Mais opções' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar cifra' }));
    const chords = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cifra' });
    chords.setSelectionRange(0, chords.value.length);
    paste(chords, SHEET);
    expect(chords.value).toBe(CONVERTED);
    expect(screen.getByText(NOTICE)).toBeTruthy();
    const link = screen.getByRole('link', { name: /Procurar no Cifra Club/ });
    expect(link.getAttribute('href')).toBe(cifraClubSearchUrl('Grande é o Senhor', 'Hinário'));
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('botão "Colar cifra copiada"', () => {
  it('só lê a área de transferência no toque e acrescenta sem apagar', async () => {
    await openNew();
    const readText = vi.fn().mockResolvedValue(SHEET);
    openChordsTab();
    clipboard(readText);
    type('Cifra (acordes)', 'o que eu já tinha');
    expect(readText).not.toHaveBeenCalled();
    fireEvent.click(pasteButton());
    await screen.findByText(NOTICE);
    expect(field('Cifra (acordes)').value).toBe(`o que eu já tinha\n\n${CONVERTED}`);
  });

  it('sem acordes: avisa e não mexe no campo', async () => {
    await openNew();
    openChordsTab();
    clipboard(() => Promise.resolve('um texto qualquer'));
    type('Cifra (acordes)', 'o que eu já tinha');
    fireEvent.click(pasteButton());
    await screen.findByText(NO_CHORDS);
    expect(field('Cifra (acordes)').value).toBe('o que eu já tinha');
  });

  it.each([
    ['negada', () => Promise.reject(new Error('NotAllowedError'))],
    ['inexistente', null],
  ])('área de transferência %s: foca o campo e ensina a colar', async (_name, readText) => {
    await openNew();
    openChordsTab();
    clipboard(readText);
    fireEvent.click(pasteButton());
    await screen.findByText(PASTE_BY_HAND);
    expect(document.activeElement).toBe(field('Cifra (acordes)'));
  });
});

describe('Cifra Club na Nova música', () => {
  it('só habilita com título de 2 letras', async () => {
    await openNew();
    const name = /Procurar no Cifra Club/;
    openChordsTab();
    expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    type('Título', 'Fé');
    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(cifraClubSearchUrl('Fé'));
  });
});

describe('rascunho da Nova música', () => {
  const draft = {
    values: {
      title: 'Canção inventada',
      artist: 'Banda Exemplo',
      category: '',
      originalKey: 'D',
      notes: '',
    },
    chords: CONVERTED,
    lyrics: 'Um verso inventado',
    sheetTab: 'cifra',
    officialKey: '',
    keyTouched: true,
    links: [],
    linkDraft: '',
  };

  it('volta como estava depois de o app recarregar', async () => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    await openNew();
    expect(field('Título').value).toBe('Canção inventada');
    expect(field('Cifra (acordes)').value).toBe(CONVERTED);
    expect(field('Letra').value).toBe('Um verso inventado');
    expect(screen.getByLabelText<HTMLSelectElement>('Tom').value).toBe('D');
  });

  it('grava o que foi digitado e apaga ao salvar', async () => {
    const { user, router } = await openNew();
    type('Título', 'Canção inventada');
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toContain('Canção inventada'));
    await user.click(screen.getByRole('button', { name: 'Salvar música' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/repertorio/${SONG2_ID}`));
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('apaga ao sair da tela; rascunho estragado é ignorado', async () => {
    sessionStorage.setItem(DRAFT_KEY, '{"values":');
    const { unmount } = await openNew();
    expect(field('Título').value).toBe('');
    type('Título', 'Outra');
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toContain('Outra'));
    unmount();
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});
